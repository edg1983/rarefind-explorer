package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func testDistFS() fstest.MapFS {
	return fstest.MapFS{
		"index.html": {Data: []byte("<!doctype html><html><body>OK</body></html>")},
		"assets/app.js": {
			Data: []byte("console.log('variant_explorer');"),
		},
		"assets/app.css": {
			Data: []byte("body { color: #000; }"),
		},
	}
}

func TestStaticServingAndSpaFallback(t *testing.T) {
	handler := newAppHandler(testDistFS(), "")

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "OK") {
		t.Fatalf("GET / expected 200 OK, got %d (%q)", rec.Code, rec.Body.String())
	}

	reqJS := httptest.NewRequest(http.MethodGet, "/assets/app.js", nil)
	recJS := httptest.NewRecorder()
	handler.ServeHTTP(recJS, reqJS)
	if recJS.Code != http.StatusOK || !strings.Contains(recJS.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("GET /assets/app.js unexpected status=%d ct=%q", recJS.Code, recJS.Header().Get("Content-Type"))
	}

	reqSpa := httptest.NewRequest(http.MethodGet, "/variants/FAM1", nil)
	recSpa := httptest.NewRecorder()
	handler.ServeHTTP(recSpa, reqSpa)
	if recSpa.Code != http.StatusOK || !strings.Contains(recSpa.Body.String(), "OK") {
		t.Fatalf("SPA fallback expected 200 with index.html, got %d", recSpa.Code)
	}

	reqMissingAsset := httptest.NewRequest(http.MethodGet, "/assets/missing.js", nil)
	recMissing := httptest.NewRecorder()
	handler.ServeHTTP(recMissing, reqMissingAsset)
	if recMissing.Code != http.StatusNotFound {
		t.Fatalf("Missing asset expected 404, got %d", recMissing.Code)
	}
}

func TestDataDirManifestAndTraversalGuard(t *testing.T) {
	tmpDir := t.TempDir()
	outsideFile := filepath.Join(filepath.Dir(tmpDir), "secret.parquet")
	if err := os.WriteFile(outsideFile, []byte("SECRET"), 0o600); err != nil {
		t.Fatalf("write outside file: %v", err)
	}
	defer os.Remove(outsideFile)

	allowedFile := filepath.Join(tmpDir, "FAM1.candidates.parquet")
	if err := os.WriteFile(allowedFile, []byte("PAR1"), 0o600); err != nil {
		t.Fatalf("write allowed file: %v", err)
	}
	ignoredFile := filepath.Join(tmpDir, "notes.sh")
	if err := os.WriteFile(ignoredFile, []byte("echo hi"), 0o600); err != nil {
		t.Fatalf("write ignored file: %v", err)
	}

	handler := newAppHandler(testDistFS(), tmpDir)

	// Manifest lists only allowed genomics files
	recList := httptest.NewRecorder()
	handler.ServeHTTP(recList, httptest.NewRequest(http.MethodGet, "/api/data-files", nil))
	if recList.Code != http.StatusOK {
		t.Fatalf("/api/data-files expected 200, got %d", recList.Code)
	}
	var parsed struct {
		Files []string `json:"files"`
	}
	if err := json.Unmarshal(recList.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("unmarshal /api/data-files: %v", err)
	}
	if len(parsed.Files) != 1 || parsed.Files[0] != "FAM1.candidates.parquet" {
		t.Fatalf("unexpected /api/data-files payload: %+v", parsed.Files)
	}

	// Valid /data/ fetch
	recOk := httptest.NewRecorder()
	handler.ServeHTTP(recOk, httptest.NewRequest(http.MethodGet, "/data/FAM1.candidates.parquet", nil))
	if recOk.Code != http.StatusOK || recOk.Body.String() != "PAR1" {
		t.Fatalf("GET /data/FAM1.candidates.parquet expected 200 PAR1, got %d %q", recOk.Code, recOk.Body.String())
	}
	if nosniff := recOk.Header().Get("X-Content-Type-Options"); nosniff != "nosniff" {
		t.Fatalf("GET /data/FAM1.candidates.parquet expected X-Content-Type-Options=nosniff, got %q", nosniff)
	}

	// Non-allowlisted files in data-dir must be rejected (T-G11)
	configFile := filepath.Join(tmpDir, "cohort.toml")
	if err := os.WriteFile(configFile, []byte("encryption_password = \"SECRET\"\n"), 0o600); err != nil {
		t.Fatalf("write config file: %v", err)
	}
	evilHtml := filepath.Join(tmpDir, "evil.html")
	if err := os.WriteFile(evilHtml, []byte("<html><script>alert(1)</script></html>"), 0o600); err != nil {
		t.Fatalf("write evil html: %v", err)
	}
	for _, blocked := range []string{"/data/cohort.toml", "/data/evil.html", "/data/notes.sh"} {
		recBlocked := httptest.NewRecorder()
		handler.ServeHTTP(recBlocked, httptest.NewRequest(http.MethodGet, blocked, nil))
		if recBlocked.Code != http.StatusForbidden {
			t.Fatalf("blocked %q expected 403 Forbidden, got %d", blocked, recBlocked.Code)
		}
	}

	// Traversal attempts must be rejected
	for _, attack := range []string{
		"/data/../secret.parquet",
		"/data/%2e%2e/secret.parquet",
		"/data/subdir/../../secret.parquet",
		"/data/..%5csecret.parquet",
	} {
		recAttack := httptest.NewRecorder()
		handler.ServeHTTP(recAttack, httptest.NewRequest(http.MethodGet, attack, nil))
		if recAttack.Code != http.StatusForbidden && recAttack.Code != http.StatusBadRequest {
			t.Fatalf("traversal %q expected 403/400, got %d", attack, recAttack.Code)
		}
	}
}
