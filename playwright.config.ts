import { defineConfig } from '@playwright/test';
import fs from 'node:fs';

function resolveChromiumPath(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/home/edoardo.giacopuzzi/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    '/home/edoardo.giacopuzzi/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  ].filter(Boolean) as string[];
  return candidates.find((p) => fs.existsSync(p));
}

const executablePath = resolveChromiumPath();

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    headless: true,
    acceptDownloads: true,
    launchOptions: executablePath ? { executablePath } : {},
  },
});
