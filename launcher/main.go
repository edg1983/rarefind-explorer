package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"time"
)

//go:embed all:dist
var embeddedDist embed.FS

func init() {
	_ = mime.AddExtensionType(".js", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".mjs", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".css", "text/css; charset=utf-8")
	_ = mime.AddExtensionType(".wasm", "application/wasm")
	_ = mime.AddExtensionType(".svg", "image/svg+xml")
	_ = mime.AddExtensionType(".json", "application/json; charset=utf-8")
	_ = mime.AddExtensionType(".html", "text/html; charset=utf-8")
}

func isAllowedDataFile(name string) bool {
	lower := strings.ToLower(name)
	return strings.HasSuffix(lower, ".parquet") ||
		strings.HasSuffix(lower, ".parquet.enc") ||
		strings.HasSuffix(lower, ".tsv") ||
		strings.HasSuffix(lower, ".txt") ||
		strings.HasSuffix(lower, ".csv") ||
		strings.HasSuffix(lower, ".bed")
}

func listDataFiles(dataDir string) ([]string, error) {
	if dataDir == "" {
		return nil, nil
	}
	absRoot, err := filepath.Abs(dataDir)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(absRoot)
	if err != nil || !info.IsDir() {
		return nil, fmt.Errorf("data-dir %q is not an accessible directory", dataDir)
	}

	var files []string
	err = filepath.WalkDir(absRoot, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if !isAllowedDataFile(d.Name()) {
			return nil
		}
		rel, relErr := filepath.Rel(absRoot, p)
		if relErr != nil {
			return nil
		}
		files = append(files, filepath.ToSlash(rel))
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	return files, nil
}

func resolveSafeDataPath(dataDir string, reqRelPath string) (string, error) {
	if dataDir == "" {
		return "", errors.New("data-dir not configured")
	}
	if strings.ContainsRune(reqRelPath, '\\') || strings.ContainsRune(reqRelPath, '\x00') {
		return "", errors.New("invalid path characters")
	}
	cleaned := path.Clean("/" + reqRelPath)
	if cleaned == "/" {
		return "", errors.New("empty file path")
	}
	rel := strings.TrimPrefix(cleaned, "/")
	for _, seg := range strings.Split(rel, "/") {
		if seg == ".." || seg == "." || seg == "" {
			return "", errors.New("invalid path segment")
		}
	}

	absRoot, err := filepath.Abs(dataDir)
	if err != nil {
		return "", err
	}
	resolvedRoot, err := filepath.EvalSymlinks(absRoot)
	if err != nil {
		resolvedRoot = absRoot
	}

	joined := filepath.Join(resolvedRoot, filepath.FromSlash(rel))
	relCheck, err := filepath.Rel(resolvedRoot, joined)
	if err != nil || strings.HasPrefix(relCheck, "..") || filepath.IsAbs(relCheck) {
		return "", errors.New("path escapes data-dir")
	}

	resolvedTarget, err := filepath.EvalSymlinks(joined)
	if err != nil {
		return "", err
	}
	relResolved, err := filepath.Rel(resolvedRoot, resolvedTarget)
	if err != nil || strings.HasPrefix(relResolved, "..") || filepath.IsAbs(relResolved) {
		return "", errors.New("symlink escapes data-dir")
	}

	st, err := os.Stat(resolvedTarget)
	if err != nil || st.IsDir() {
		return "", os.ErrNotExist
	}
	return resolvedTarget, nil
}

func loadConfigFile(configPath string) ([]byte, string, error) {
	if configPath == "" {
		return nil, "", nil
	}
	absPath, err := filepath.Abs(configPath)
	if err != nil {
		return nil, "", err
	}
	data, err := os.ReadFile(absPath)
	if err != nil {
		return nil, "", fmt.Errorf("failed to read --config %q: %w", configPath, err)
	}
	var js json.RawMessage
	if err := json.Unmarshal(data, &js); err != nil {
		return nil, "", fmt.Errorf("invalid JSON in --config %q: %w", configPath, err)
	}
	return data, filepath.Base(absPath), nil
}

const panelAppBaseURL = "https://panelapp.genomicsengland.co.uk/api/v1/panels/"

func isSafePanelAppSubpath(sub string) bool {
	if strings.Contains(sub, "..") || strings.ContainsRune(sub, '\\') || strings.ContainsRune(sub, '\x00') {
		return false
	}
	for _, r := range sub {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '/' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

func newAppHandler(distFS fs.FS, dataDir string, configData []byte, configFileName string) http.Handler {
	mux := http.NewServeMux()
	fileServer := http.FileServer(http.FS(distFS))

	mux.HandleFunc("/api/config", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		if len(configData) == 0 {
			_, _ = w.Write([]byte(`{"configured":false}`))
			return
		}
		resp := map[string]any{
			"configured": true,
			"fileName":   configFileName,
			"config":     json.RawMessage(configData),
		}
		_ = json.NewEncoder(w).Encode(resp)
	})

	mux.HandleFunc("/api/panelapp/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		sub := strings.TrimPrefix(r.URL.Path, "/api/panelapp/")
		if !isSafePanelAppSubpath(sub) {
			http.Error(w, "Invalid PanelApp path", http.StatusBadRequest)
			return
		}
		targetURL, err := url.Parse(panelAppBaseURL + sub)
		if err != nil {
			http.Error(w, "Invalid PanelApp URL", http.StatusBadRequest)
			return
		}
		targetURL.RawQuery = r.URL.RawQuery
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		upstreamReq, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL.String(), nil)
		if err != nil {
			http.Error(w, "Failed to build PanelApp request", http.StatusInternalServerError)
			return
		}
		upstreamReq.Header.Set("Accept", "application/json")
		resp, err := http.DefaultClient.Do(upstreamReq)
		if err != nil {
			http.Error(w, "Failed to contact PanelApp API: "+err.Error(), http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, io.LimitReader(resp.Body, 25<<20))
	})

	mux.HandleFunc("/api/data-files", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if dataDir == "" {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_, _ = w.Write([]byte(`{"files":[]}`))
			return
		}
		files, err := listDataFiles(dataDir)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]any{"files": files})
	})

	mux.HandleFunc("/data/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		rawEscaped := r.URL.RawPath
		if rawEscaped == "" {
			rawEscaped = r.URL.Path
		}
		if strings.Contains(strings.ToLower(rawEscaped), "%2e%2e") || strings.Contains(rawEscaped, "..") {
			http.Error(w, "Forbidden path", http.StatusForbidden)
			return
		}
		rel := strings.TrimPrefix(r.URL.Path, "/data/")
		if !isAllowedDataFile(path.Base(rel)) {
			http.Error(w, "Forbidden file type", http.StatusForbidden)
			return
		}
		target, err := resolveSafeDataPath(dataDir, rel)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				http.NotFound(w, r)
			} else {
				http.Error(w, "Forbidden path", http.StatusForbidden)
			}
			return
		}
		if !isAllowedDataFile(filepath.Base(target)) {
			http.Error(w, "Forbidden file type", http.StatusForbidden)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, target)
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cleanPath := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}

		if info, err := fs.Stat(distFS, cleanPath); err == nil && !info.IsDir() {
			if ext := path.Ext(cleanPath); ext != "" {
				if ct := mime.TypeByExtension(ext); ct != "" {
					w.Header().Set("Content-Type", ct)
				}
			}
			fileServer.ServeHTTP(w, r)
			return
		}

		// Do not SPA-fallback missing /assets/ or /api/ paths
		if strings.HasPrefix(cleanPath, "assets/") || strings.HasPrefix(cleanPath, "api/") {
			http.NotFound(w, r)
			return
		}

		// SPA fallback to index.html
		indexBytes, err := fs.ReadFile(distFS, "index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(indexBytes)
	})

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rawEscaped := r.URL.RawPath
		if rawEscaped == "" {
			rawEscaped = r.URL.Path
		}
		if strings.HasPrefix(r.URL.Path, "/data/") || strings.HasPrefix(rawEscaped, "/data/") {
			lowerRaw := strings.ToLower(rawEscaped)
			if strings.Contains(lowerRaw, "%2e%2e") ||
				strings.Contains(rawEscaped, "..") ||
				strings.Contains(lowerRaw, "%5c") ||
				strings.ContainsRune(rawEscaped, '\\') {
				http.Error(w, "Forbidden path", http.StatusForbidden)
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/api/panelapp/") || strings.HasPrefix(rawEscaped, "/api/panelapp/") {
			lowerRaw := strings.ToLower(rawEscaped)
			if strings.Contains(lowerRaw, "%2e%2e") ||
				strings.Contains(rawEscaped, "..") ||
				strings.Contains(lowerRaw, "%5c") ||
				strings.ContainsRune(rawEscaped, '\\') {
				http.Error(w, "Invalid PanelApp path", http.StatusBadRequest)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func openBrowser(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("cmd", "/c", "start", "", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	return cmd.Start()
}

func main() {
	port := flag.Int("port", 0, "TCP port to bind on 127.0.0.1 (default 0 picks an ephemeral free port)")
	noOpen := flag.Bool("no-open", false, "Do not open the web browser automatically")
	dataDir := flag.String("data-dir", "", "Optional directory containing cohort_analysis .parquet/.enc/GADO files")
	configPath := flag.String("config", "", "Optional path to Variant Explorer JSON session configuration file")
	flag.Parse()

	if *dataDir != "" {
		st, err := os.Stat(*dataDir)
		if err != nil || !st.IsDir() {
			log.Fatalf("Invalid --data-dir %q: must be an existing directory", *dataDir)
		}
	}

	configData, configFileName, err := loadConfigFile(*configPath)
	if err != nil {
		log.Fatalf("%v", err)
	}

	distFS, err := fs.Sub(embeddedDist, "dist")
	if err != nil {
		log.Fatalf("Failed to load embedded dist filesystem: %v", err)
	}

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("Failed to listen on %s: %v", addr, err)
	}

	actualAddr := ln.Addr().(*net.TCPAddr)
	url := fmt.Sprintf("http://127.0.0.1:%d", actualAddr.Port)
	fmt.Printf("Listening on %s\n", url)
	_ = os.Stdout.Sync()

	if !*noOpen {
		_ = openBrowser(url)
	}

	srv := &http.Server{
		Handler:           newAppHandler(distFS, *dataDir, configData, configFileName),
		ReadHeaderTimeout: 10 * time.Second,
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-stop
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	}()

	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Server error: %v", err)
	}
}
