/**
 * build.mjs — بناء تطبيق «مُحاضرة» كوقع ثابت.
 *
 * وضع التطوير (--dev):
 *   نسخ مباشر للملفات غير المجمّعة وغير المشوّشة + nginx-style SW.
 * وضع الإنتاج:
 *   esbuild (تجميع + تصغير) → javascript-obfuscator → أسماء ملفات مشوّشة (hash)
 *   → تحديث index.html و sw.js تلقائياً.
 */

import { build as esbuildBuild } from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { createHash } from 'node:crypto';
import {
  cp,
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const IS_DEV = process.argv.includes('--dev');

const PATHS = {
  index: path.join(ROOT, 'index.html'),
  manifest: path.join(ROOT, 'manifest.webmanifest'),
  sw: path.join(ROOT, 'sw.js'),
  nojekyll: path.join(ROOT, '.nojekyll'),
  css: path.join(ROOT, 'assets', 'css', 'styles.css'),
  app: path.join(ROOT, 'assets', 'js', 'app.js'),
  worker: path.join(ROOT, 'assets', 'js', 'pdf-worker.js'),
  assets: path.join(ROOT, 'assets'),
  vendorSource: path.join(ROOT, 'node_modules', 'pdfjs-dist', 'build'),
  vendorTarget: path.join(ROOT, 'assets', 'vendor')
};

const VENDOR_FILES = ['pdf.min.mjs', 'pdf.worker.min.mjs'];

function shortHash(...parts) {
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 10);
}

function toPosix(relativePath) {
  return relativePath.split(path.sep).join('/');
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(target) {
  await mkdir(target, { recursive: true });
}

/** يحقن رابط المستودع من بيئة GitHub Actions في index.html. */
function injectRepoUrl(html) {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const server = (process.env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/+$/, '');
  const value = repo ? `${server}/${repo}` : '';
  return html.replace(/(<meta name="repo-url" content=")[^"]*(">)/, (_, prefix, suffix) =>
    `${prefix}${escapeAttribute(value)}${suffix}`
  );
}

function escapeAttribute(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * رابط الخادم يُحقن من متغير البيئة API_BASE_URL عند البناء، في ميتا خاصة
 * وفي connect-src؛ المستخدم يستطيع تغييره لاحقاً من لوحة الإعدادات.
 * لا تُحقن أي مفاتيح API في الواجهة أبداً.
 */
function buildCsp(apiBase) {
  let configuredOrigin = '';
  try {
    configuredOrigin = apiBase ? new URL(apiBase).origin : '';
  } catch {
    configuredOrigin = '';
  }
  const connect = [
    "'self'",
    ...(configuredOrigin ? [configuredOrigin] : []),
    'https:',
    'http://localhost:8787',
    'http://127.0.0.1:8787',
    'http://localhost:4173',
    'http://127.0.0.1:4173'
  ];
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    "media-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "manifest-src 'self'"
  ].join('; ');
}

function injectApiBase(html) {
  const apiBase = String(process.env.API_BASE_URL || process.env.MUHADARA_API_BASE || '').replace(/\/+$/, '');
  return html
    .replace(/(<meta name="api-base" content=")[^"]*(">)/, (_, prefix, suffix) =>
      `${prefix}${escapeAttribute(apiBase)}${suffix}`
    )
    .replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/, (_, prefix, suffix) =>
      `${prefix}${escapeAttribute(buildCsp(apiBase))}${suffix}`
    );
}

async function walk(base, current = base, output = []) {
  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) {
      await walk(base, full, output);
    } else if (entry.isFile()) {
      output.push(toPosix(path.relative(base, full)));
    }
  }
  return output;
}

/** ينسخ ملفات pdf.js من node_modules إلى assets/vendor وإلىdist. */
async function ensureVendor() {
  await ensureDir(PATHS.vendorTarget);
  await ensureDir(path.join(DIST, 'assets', 'vendor'));
  for (const name of VENDOR_FILES) {
    const source = path.join(PATHS.vendorSource, name);
    if (!(await exists(source))) {
      throw new Error(`لم يُعثر على ${name} في pdfjs-dist. شغّل npm install أولاً.`);
    }
    await copyFile(source, path.join(PATHS.vendorTarget, name));
    await copyFile(source, path.join(DIST, 'assets', 'vendor', name));
  }
}

/** إخراج ملف من esbuild إلى الذاكرة. */
async function bundle(entryPoint, options = {}) {
  const result = await esbuildBuild({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    target: ['es2020'],
    legalComments: 'none',
    logLevel: 'silent',
    sourcemap: false,
    outfile: 'bundle.js',
    ...options
  });
  const file = result.outputFiles.find((item) => /\.(js|css|mjs)$/.test(item.path));
  if (!file) throw new Error(`لم يُنتج esbuild ملفاً من ${entryPoint}`);
  return file.text;
}

/** تشويش آمن للتطبيق: بلا eval وبلا renameGlobals. */
function obfuscate(code) {
  return JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    log: false,
    renameGlobals: false,
    rotateStringArray: true,
    seed: 'muhadara-2026',
    selfDefending: false,
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.72,
    target: 'browser',
    transformObjectKeys: false,
    unicodeEscapeSequence: false
  }).getObfuscatedCode();
}

async function generateServiceWorker(buildHash) {
  const template = await readFile(PATHS.sw, 'utf8');
  const files = await walk(DIST);
  const precache = files
    .filter((name) => name !== 'sw.js' && name !== '.nojekyll')
    .map((name) => JSON.stringify(`./${name}`));

  const output = template
    .replace('__CACHE_VERSION__', buildHash)
    .replace('/* __PRECACHE__ */', precache.length ? `\n  ${precache.join(',\n')}\n` : '');

  await writeFile(path.join(DIST, 'sw.js'), output, 'utf8');
  return precache.length + 1;
}

async function buildDev() {
  await cp(PATHS.assets, path.join(DIST, 'assets'), { recursive: true });
  // في وضع التطوير يُجمّع app.js دون تشويش لتسهيل التصحيح.
  const devApp = await bundle(PATHS.app, { minify: false });
  await writeFile(path.join(DIST, 'assets', 'js', 'app.js'), devApp, 'utf8');
  for (const name of ['index.html', 'manifest.webmanifest', 'sw.js']) {
    await copyFile(path.join(ROOT, name), path.join(DIST, name));
  }
  const html = injectApiBase(injectRepoUrl(await readFile(path.join(DIST, 'index.html'), 'utf8')));
  await writeFile(path.join(DIST, 'index.html'), html, 'utf8');
  if (await exists(PATHS.nojekyll)) {
    await copyFile(PATHS.nojekyll, path.join(DIST, '.nojekyll'));
  }

  const count = await generateServiceWorker('dev');
  return {
    mode: 'تطوير',
    buildHash: 'dev',
    precache: count,
    files: ['index.html', 'assets/js/app.js', 'assets/js/pdf-worker.js', 'assets/css/styles.css']
  };
}

async function buildProd() {
  const packageJson = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const version = packageJson.version || '1.0.0';

  let appCode = await bundle(PATHS.app, { minify: true });
  appCode = obfuscate(appCode);
  const appHash = shortHash(appCode);

  let workerCode = await bundle(PATHS.worker, { minify: true });
  const workerHash = shortHash(workerCode);

  const cssCode = await bundle(PATHS.css, {
    minify: true,
    outfile: 'bundle.css',
    loader: { '.css': 'css' }
  });
  const cssHash = shortHash(cssCode);

  const buildHash = shortHash(appCode, workerCode, cssCode, version);
  const appFile = `assets/js/app.${appHash}.js`;
  const workerFile = `assets/js/pdf-worker.${workerHash}.js`;
  const cssFile = `assets/css/styles.${cssHash}.css`;

  await ensureDir(path.join(DIST, 'assets', 'js'));
  await ensureDir(path.join(DIST, 'assets', 'css'));
  await writeFile(path.join(DIST, appFile), appCode, 'utf8');
  await writeFile(path.join(DIST, workerFile), workerCode, 'utf8');
  await writeFile(path.join(DIST, cssFile), cssCode, 'utf8');

  for (const name of ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'icon-maskable-512.png', 'garou-background.mp4']) {
    const source = path.join(ROOT, 'assets', name);
    if (await exists(source)) await copyFile(source, path.join(DIST, 'assets', name));
  }
  await copyFile(PATHS.manifest, path.join(DIST, 'manifest.webmanifest'));
  if (await exists(PATHS.nojekyll)) {
    await copyFile(PATHS.nojekyll, path.join(DIST, '.nojekyll'));
  }

  let html = await readFile(PATHS.index, 'utf8');
  html = injectApiBase(injectRepoUrl(html))
    .replace('href="assets/css/styles.css"', `href="${cssFile}"`)
    .replace('src="assets/js/app.js"', `src="${appFile}"`)
    .replace(
      /(<meta name="pdf-worker" content=")[^"]*(">)/,
      `$1${workerFile}$2`
    )
    .replace(/(<meta name="app-version" content=")[^"]*(">)/, `$1${version}$2`)
    .replace(/(<meta name="app-env" content=")[^"]*(">)/, '$1prod$2')
    .replace(/(<meta name="build-hash" content=")[^"]*(">)/, `$1${buildHash}$2`);
  await writeFile(path.join(DIST, 'index.html'), html, 'utf8');

  const count = await generateServiceWorker(buildHash);
  return {
    mode: 'إنتاج',
    buildHash,
    precache: count,
    files: [appFile, workerFile, cssFile]
  };
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await ensureDir(DIST);
  await ensureVendor();

  const summary = IS_DEV ? await buildDev() : await buildProd();

  console.log(`تم بناء «مُحاضرة» بنجاح [${summary.mode}]`);
  console.log(`  رقم البناء: ${summary.buildHash}`);
  console.log(`  ملفات محدّثة: ${summary.files.join('، ')}`);
  console.log(`  عناصر الكاش: ${summary.precache}`);
  console.log(`  المخرجات: ${toPosix(path.relative(ROOT, DIST))}`);
}

main().catch((error) => {
  console.error('فشل البناء:', error?.message || error);
  process.exitCode = 1;
});
