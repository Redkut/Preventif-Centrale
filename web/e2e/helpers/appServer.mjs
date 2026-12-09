import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const E2E_ROOT = path.resolve(__dirname, '..');
export const WEB_ROOT = path.resolve(E2E_ROOT, '..');
export const BASE_PATH = '/Preventif-Centrale/';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function normalizeBaseUrl(rawUrl) {
  const u = new URL(rawUrl);
  if (!u.pathname.endsWith('/')) {
    u.pathname += '/';
  }
  return u.toString();
}

export async function startAppServer(options = {}) {
  if (process.env.E2E_BASE_URL && !options.distDir) {
    const baseUrl = normalizeBaseUrl(process.env.E2E_BASE_URL);
    return {
      mode: 'external',
      baseUrl,
      close: async () => {},
    };
  }

  const sourceDist = options.distDir ? path.resolve(options.distDir) : path.join(WEB_ROOT, 'dist');
  const indexHtmlPath = path.join(sourceDist, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(
      `[appServer] Build introuvable : "${indexHtmlPath}" est absent et E2E_BASE_URL n'est pas défini. Exécutez "npm run build" dans web/ ou définissez E2E_BASE_URL.`
    );
  }

  const mode = options.mode || process.env.E2E_SERVER_MODE || 'static';
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (mode === 'vite-preview') {
    const viteBin = path.join(WEB_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    if (!fs.existsSync(viteBin)) {
      throw new Error(`[appServer] vite-preview impossible : "${viteBin}" introuvable.`);
    }
    const port = await getFreePort();
    const child = spawn(
      process.execPath,
      [viteBin, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
      { cwd: WEB_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const baseUrl = `http://127.0.0.1:${port}${BASE_PATH}`;

    await new Promise((resolve, reject) => {
      const deadline = Date.now() + 15000;
      const check = () => {
        http
          .get(baseUrl, (res) => {
            res.resume();
            if (res.statusCode && res.statusCode < 500) {
              resolve();
            } else if (Date.now() > deadline) {
              reject(new Error(`vite preview HTTP ${res.statusCode}`));
            } else {
              setTimeout(check, 200);
            }
          })
          .on('error', () => {
            if (Date.now() > deadline) {
              reject(new Error('Timeout attente vite preview'));
            } else {
              setTimeout(check, 200);
            }
          });
      };
      child.on('exit', (code) => {
        reject(new Error(`vite preview terminé prématurément (code ${code})`));
      });
      setTimeout(check, 250);
    });

    return {
      mode: 'vite-preview',
      baseUrl,
      close: async () => {
        if (!child.killed) {
          try {
            if (process.platform === 'win32' && child.pid) {
              execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
                stdio: 'ignore',
              });
            } else {
              child.kill('SIGKILL');
            }
          } catch {
            // ignore already exited
          }
        }
      },
    };
  }

  const snapshotDir = path.join(E2E_ROOT, '.tmp', `dist-${runId}`);
  copyDirRecursive(sourceDist, snapshotDir);

  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(reqUrl.pathname);

      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (pathname === '/' || pathname === '/Preventif-Centrale') {
        res.writeHead(302, { Location: BASE_PATH });
        res.end();
        return;
      }

      if (!pathname.startsWith(BASE_PATH)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const relPath = pathname.slice(BASE_PATH.length).replace(/^\/+/, '');
      const candidatePath = path.resolve(snapshotDir, relPath || 'index.html');

      if (candidatePath !== snapshotDir && !candidatePath.startsWith(snapshotDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      let fileToServe = candidatePath;
      if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
        const ext = path.extname(relPath);
        if (ext && ext !== '.html') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(`Asset not found: ${relPath}`);
          return;
        }
        fileToServe = path.join(snapshotDir, 'index.html');
      }

      const ext = path.extname(fileToServe).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const content = fs.readFileSync(fileToServe);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      });
      res.end(content);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(err));
    }
  });

  await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}${BASE_PATH}`;

  return {
    mode: 'static',
    baseUrl,
    snapshotDir,
    close: async () => {
      try {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(() => resolve()));
      } finally {
        fs.rmSync(snapshotDir, { recursive: true, force: true });
      }
    },
  };
}
