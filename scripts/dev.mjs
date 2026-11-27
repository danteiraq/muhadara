/**
 * dev.mjs — مشغّل خادم محلي للتطوير والمعاينة.
 *
 * يحاول أولاً تشغيل خادم Python (scripts/dev-server.py) لأنه أسرع وأبسط،
 * فإن لم يتوفر Python أو فشل، يعمل خادم Node مدمج لضمان التشغيل على ويندوز.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const IS_PREVIEW = process.argv.includes('--dist');
const PORT = Number(process.env.PORT || (IS_PREVIEW ? 4173 : 5173));
const HOST = process.env.HOST || '127.0.0.1';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
  ['.webm', 'video/webm'],
  ['.glb', 'model/gltf-binary'],
  ['.vrm', 'application/octet-stream'],
  ['.mp3', 'audio/mpeg'],
  ['.map', 'application/json; charset=utf-8']
]);

function headers(type) {
  return {
    'Content-Type': MIME.get(type) || 'application/octet-stream',
    'Cache-Control': 'no-store, max-age=0',
    'Service-Worker-Allowed': '/',
    'X-Content-Type-Options': 'nosniff'
  };
}

function startNodeServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('\0')) throw new Error('invalid path');
      if (pathname.endsWith('/')) pathname += 'index.html';

      let filePath = path.resolve(DIST, `.${pathname}`);
      if (!filePath.startsWith(DIST + path.sep) && filePath !== DIST) {
        res.writeHead(403).end('Forbidden');
        return;
      }

      let info = await stat(filePath).catch(() => null);
      if (!info || !info.isFile()) {
        // مسارات التطبيق بدون امتداد تعود إلى index.html.
        if (!path.extname(pathname)) {
          filePath = path.join(DIST, 'index.html');
          info = await stat(filePath);
        } else {
          res.writeHead(404).end('Not found');
          return;
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, headers(ext));
      createReadStream(filePath).pipe(res);
    } catch {
      res.writeHead(500).end('Server error');
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(
      `${IS_PREVIEW ? 'معاينة' : 'تطوير'} مُحاضرة (خادم Node): http://${HOST}:${PORT}/`
    );
  });
}

function tryPython() {
  return new Promise((resolve) => {
    const script = path.join(ROOT, 'scripts', 'dev-server.py');
    const commands = [
      { command: 'python', args: [script, '--root', DIST, '--port', String(PORT), '--host', HOST] },
      { command: 'py', args: ['-3', script, '--root', DIST, '--port', String(PORT), '--host', HOST] }
    ];

    let index = 0;
    const attempt = () => {
      if (index >= commands.length) {
        resolve(false);
        return;
      }
      const { command, args } = commands[index++];
      const child = spawn(command, args, { stdio: 'inherit', windowsHide: true });
      let settled = false;

      const fail = () => {
        if (settled) return;
        settled = true;
        attempt();
      };
      child.once('error', fail);
      child.once('exit', (code) => {
        if (code !== 0) fail();
      });
      setTimeout(() => {
        if (!settled && child.exitCode === null) {
          settled = true;
          // نجح Python؛ العملية تبقى إلى أن يُغلقها المستخدم.
          process.on('SIGINT', () => child.kill('SIGINT'));
        }
      }, 600);
    };
    attempt();
  });
}

async function main() {
  const ok = await tryPython();
  if (!ok) startNodeServer();
}

main().catch((error) => {
  console.error('تعذّر تشغيل الخادم:', error?.message || error);
  process.exitCode = 1;
});
