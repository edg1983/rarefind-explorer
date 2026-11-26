import React, { useEffect, useRef, useState } from 'react';
import { LoadedParquetFile } from '../types/variant';
import { isCvarenc1Bytes } from '../lib/crypto';
import { loadCohortFileBytes } from '../lib/parquetLoader';

export interface PendingEncryptedFile {
  fileName: string;
  bytes: Uint8Array;
}

interface FileLoaderProps {
  loadedFiles: LoadedParquetFile[];
  onFilesLoaded: (files: LoadedParquetFile[]) => void;
  onRemoveFile: (fileId: string) => void;
  onClearAll: () => void;
  sessionConfigLabel?: string | null;
  sessionConfigError?: string | null;
  onLoadSessionConfigFile?: (file: File) => void | Promise<void>;
  onExportSessionConfig?: () => void;
}

export const FileLoader: React.FC<FileLoaderProps> = ({
  loadedFiles,
  onFilesLoaded,
  onRemoveFile,
  onClearAll,
  sessionConfigLabel,
  sessionConfigError,
  onLoadSessionConfigFile,
  onExportSessionConfig,
}) => {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pendingEncrypted, setPendingEncrypted] = useState<PendingEncryptedFile[]>([]);
  const [passwordInput, setPasswordInput] = useState('');
  const [applyToAll, setApplyToAll] = useState(true);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [dataDirFiles, setDataDirFiles] = useState<string[]>([]);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    // Probe Go launcher --data-dir manifest if running from standalone binary
    fetch('/api/data-files')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.files) && data.files.length > 0) {
          setDataDirFiles(data.files.map(String));
        }
      })
      .catch(() => {
        // Not running with --data-dir; ignore silently
      });
  }, []);

  async function processRawBuffers(items: Array<{ fileName: string; bytes: Uint8Array }>) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const decoded: LoadedParquetFile[] = [];
    const encryptedQueue: PendingEncryptedFile[] = [];
    const errs: string[] = [];

    for (const item of items) {
      const lower = item.fileName.toLowerCase();
      if (!lower.endsWith('.parquet') && !lower.endsWith('.parquet.enc') && !lower.endsWith('.enc')) {
        continue;
      }
      if (isCvarenc1Bytes(item.bytes) || lower.endsWith('.enc')) {
        encryptedQueue.push({ fileName: item.fileName, bytes: item.bytes });
      } else {
        try {
          const loaded = await loadCohortFileBytes(item.bytes, item.fileName);
          decoded.push(loaded);
        } catch (err) {
          errs.push(`${item.fileName}: ${(err as Error).message}`);
        }
      }
    }

    if (decoded.length > 0) {
      onFilesLoaded(decoded);
      setStatusMessage(`Loaded ${decoded.length} Parquet file(s).`);
    }
    if (encryptedQueue.length > 0) {
      setPendingEncrypted((prev) => [...prev, ...encryptedQueue]);
      setUnlockError(null);
    }
    if (errs.length > 0) {
      setErrorMessage(errs.join(' | '));
    }
    setBusy(false);
  }

  async function handleFileList(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const items: Array<{ fileName: string; bytes: Uint8Array }> = [];
    for (const file of Array.from(fileList)) {
      const buf = await file.arrayBuffer();
      items.push({ fileName: file.name, bytes: new Uint8Array(buf) });
    }
    await processRawBuffers(items);
  }

  async function handleAutoLoadDataDir() {
    if (dataDirFiles.length === 0) return;
    setBusy(true);
    const items: Array<{ fileName: string; bytes: Uint8Array }> = [];
    for (const relPath of dataDirFiles) {
      if (!/\.parquet(\.enc)?$/i.test(relPath)) continue;
      const res = await fetch(`/data/${encodeURIComponent(relPath).replace(/%2F/g, '/')}`);
      if (res.ok) {
        const ab = await res.arrayBuffer();
        items.push({ fileName: relPath, bytes: new Uint8Array(ab) });
      }
    }
    await processRawBuffers(items);
  }

  async function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pendingEncrypted.length === 0) return;
    setBusy(true);
    setUnlockError(null);

    const remaining: PendingEncryptedFile[] = [];
    const unlocked: LoadedParquetFile[] = [];
    const errs: string[] = [];

    const targets = applyToAll ? pendingEncrypted : [pendingEncrypted[0]];
    const untouched = applyToAll ? [] : pendingEncrypted.slice(1);

    for (const item of targets) {
      try {
        const loaded = await loadCohortFileBytes(item.bytes, item.fileName, passwordInput);
        unlocked.push(loaded);
      } catch (err) {
        errs.push(`${item.fileName}: ${(err as Error).message}`);
        remaining.push(item);
      }
    }

    if (unlocked.length > 0) {
      onFilesLoaded(unlocked);
      setStatusMessage(`Decrypted and loaded ${unlocked.length} encrypted file(s).`);
    }

    const nextQueue = [...remaining, ...untouched];
    setPendingEncrypted(nextQueue);
    if (errs.length > 0) {
      setUnlockError(errs[0]);
    } else {
      setPasswordInput('');
    }
    setBusy(false);
  }

  return (
    <section className="loader-panel" aria-label="Cohort Parquet File Loader">
      <div className="loader-controls">
        <div
          className={`dropzone ${dragActive ? 'dropzone-active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFileList(e.dataTransfer.files);
          }}
        >
          <p className="dropzone-title">
            Drop <code>.candidates.parquet[.enc]</code> &amp; <code>.clinvar.parquet[.enc]</code> files here
          </p>
          <div className="loader-btn-row">
            <label className="btn-primary file-btn">
              Select Parquet / .enc Files
              <input
                type="file"
                multiple
                data-testid="parquet-file-input"
                accept=".parquet,.enc,.parquet.enc"
                onChange={(e) => {
                  void handleFileList(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="btn-secondary file-btn">
              Select Output Folder
              <input
                ref={folderInputRef}
                type="file"
                multiple
                data-testid="parquet-folder-input"
                onChange={(e) => {
                  void handleFileList(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {dataDirFiles.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleAutoLoadDataDir()}
                disabled={busy}
              >
                Load --data-dir ({dataDirFiles.filter((f) => /\.parquet(\.enc)?$/i.test(f)).length})
              </button>
            )}
            {onLoadSessionConfigFile && (
              <label className="btn-secondary file-btn" title="Load Session Config JSON (AF fields, custom presets, custom genes)">
                Load Config
                <input
                  type="file"
                  data-testid="session-config-file-input"
                  accept=".json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onLoadSessionConfigFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {onExportSessionConfig && (
              <button
                type="button"
                className="btn-secondary"
                data-testid="export-session-config-btn"
                onClick={onExportSessionConfig}
              >
                Export Config
              </button>
            )}
            {loadedFiles.length > 0 && (
              <button type="button" className="btn-ghost" onClick={onClearAll}>
                Clear Session
              </button>
            )}
          </div>
        </div>
      </div>

      {sessionConfigLabel && (
        <p className="status-banner info" data-testid="session-config-status" role="status">
          Session Config active: <strong>{sessionConfigLabel}</strong>
        </p>
      )}
      {sessionConfigError && (
        <p className="status-banner error" data-testid="session-config-error" role="alert">
          {sessionConfigError}
        </p>
      )}
      {busy && <p className="status-banner info" role="status">Processing cohort files...</p>}
      {statusMessage && <p className="status-banner success" role="status">{statusMessage}</p>}
      {errorMessage && <p className="status-banner error" role="alert">{errorMessage}</p>}

      {pendingEncrypted.length > 0 && (
        <form
          className="unlock-box"
          onSubmit={(e) => void handleUnlockSubmit(e)}
          aria-label="Decrypt CVARENC1 File"
        >
          <div className="unlock-header">
            <strong>Encrypted Files Pending Unlock ({pendingEncrypted.length})</strong>
            <span className="muted-text">
              Next: <code>{pendingEncrypted[0].fileName}</code>
            </span>
          </div>
          <div className="unlock-row">
            <label className="sr-only" htmlFor="cvarenc1-password-input">
              Decryption Password
            </label>
            <input
              id="cvarenc1-password-input"
              data-testid="decrypt-password-input"
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter CVARENC1 password..."
              autoFocus
            />
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={applyToAll}
                onChange={(e) => setApplyToAll(e.target.checked)}
              />
              Apply to all ({pendingEncrypted.length})
            </label>
            <button
              type="submit"
              className="btn-primary"
              data-testid="decrypt-submit-btn"
              disabled={busy}
            >
              Unlock &amp; Load
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setPendingEncrypted([]);
                setUnlockError(null);
              }}
            >
              Cancel
            </button>
          </div>
          {unlockError && (
            <p className="status-banner error" data-testid="decrypt-error" role="alert">
              {unlockError}
            </p>
          )}
        </form>
      )}

      {loadedFiles.length > 0 && (
        <div className="loaded-chips" aria-label="Loaded Files">
          {loadedFiles.map((lf) => (
            <span key={lf.id} className="file-chip">
              <span className={`badge ${lf.metadata.table_type === 'clinvar' ? 'badge-clinvar' : 'badge-cand'}`}>
                {lf.metadata.table_type}
              </span>
              <strong>{lf.metadata.family_id}</strong> ({lf.rowCount} rows)
              {lf.encrypted && <span className="badge badge-enc">ENC</span>}
              <button
                type="button"
                className="chip-close"
                aria-label={`Remove ${lf.fileName}`}
                onClick={() => onRemoveFile(lf.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
};
