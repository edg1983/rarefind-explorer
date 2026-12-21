#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${REPO_ROOT}"

echo "==> Building production web bundle (dist/)..."
npm run build

if [[ ! -f "${REPO_ROOT}/dist/index.html" ]]; then
  echo "ERROR: dist/index.html missing after npm run build" >&2
  exit 1
fi

echo "==> Syncing dist/ into launcher/dist/ for go:embed..."
rm -rf "${REPO_ROOT}/launcher/dist"
cp -R "${REPO_ROOT}/dist" "${REPO_ROOT}/launcher/dist"

mkdir -p "${REPO_ROOT}/release"
rm -f "${REPO_ROOT}/release"/variant_explorer-*

cd "${REPO_ROOT}/launcher"

echo "==> Building standalone Go binaries (CGO_ENABLED=0)..."
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "${REPO_ROOT}/release/rarefind-explorer-linux-amd64" .
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "${REPO_ROOT}/release/rarefind-explorer-darwin-amd64" .
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags="-s -w" -o "${REPO_ROOT}/release/rarefind-explorer-darwin-arm64" .
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "${REPO_ROOT}/release/rarefind-explorer-windows-amd64.exe" .

echo "==> Release artifacts built successfully:"
ls -lh "${REPO_ROOT}/release"
