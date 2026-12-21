#!/usr/bin/env bash
set -euo pipefail

source /etc/profile.d/modules.sh
module load nodejs/22.17.0 go

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}/.."

echo "=== 1. npm install ==="
npm install

echo "=== 2. License audit ==="
node scripts/audit_licenses.mjs

echo "=== 3. TypeScript check ==="
npx tsc --noEmit

echo "=== 4. Vitest unit tests ==="
npx vitest run

echo "=== 5. Build dist/ and cross-compile release/ ==="
bash scripts/build_release.sh

echo "=== 6. Go launcher tests ==="
(cd launcher && go test -v ./...)

echo "=== 7. Release binary inspection ==="
file release/*

echo "=== 8. Playwright Chromium E2E tests ==="
npx playwright test

rm -rf "/home/edoardo.giacopuzzi/.gemini/antigravity/scratch/teamwork_tmp/3d6a4adf-99f2-4a27-a279-c4ee54bdad0c"
