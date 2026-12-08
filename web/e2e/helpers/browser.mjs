import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { E2E_ROOT } from './appServer.mjs';

export const DEFAULT_CHROME_PATH =
  'C:\\Users\\Redfak\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';

export function resolveChromePath() {
  const candidates = [
    process.env.E2E_CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    DEFAULT_CHROME_PATH,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
      : null,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `[browser] Chrome introuvable. Chemins vérifiés : ${candidates.join(', ')}. Définissez E2E_CHROME_PATH.`
  );
}

export async function launchHeadlessBrowser() {
  const executablePath = resolveChromePath();
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--disable-extensions',
      '--disable-background-networking',
    ],
  });
}

export async function createIsolatedContext(browser, options = {}) {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const downloadsDir =
    options.downloadsDir || path.join(E2E_ROOT, '.tmp', 'downloads', runId);
  fs.mkdirSync(downloadsDir, { recursive: true });

  const context = await browser.newContext({
    viewport: options.viewport || { width: 1440, height: 900 },
    acceptDownloads: true,
    locale: 'fr-FR',
    ...options.contextOptions,
  });

  if (options.initLocalStorage && typeof options.initLocalStorage === 'object') {
    await context.addInitScript((entries) => {
      for (const [k, v] of Object.entries(entries)) {
        window.localStorage.setItem(k, v);
      }
    }, options.initLocalStorage);
  }

  return {
    context,
    downloadsDir,
    async newPage() {
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      return page;
    },
    async cleanup() {
      try {
        await context.close();
      } finally {
        fs.rmSync(downloadsDir, { recursive: true, force: true });
      }
    },
  };
}

export async function captureDownload(page, triggerAction, downloadsDir) {
  fs.mkdirSync(downloadsDir, { recursive: true });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    triggerAction(),
  ]);
  const filename = download.suggestedFilename() || `download-${Date.now()}`;
  const targetPath = path.join(downloadsDir, filename);
  await download.saveAs(targetPath);
  return { filename, filePath: targetPath };
}

export function cleanE2eTmpRoot() {
  const tmpDir = path.join(E2E_ROOT, '.tmp');
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
