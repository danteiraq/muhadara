/**
 * pdf-worker.js — عامل ويب لاستخراج النص من PDF عبر pdfjs-dist.
 * يُحمَّل pdf.js من assets/vendor داخل العامل نفسه، ثم يعمل عامله الداخلي
 * (pdf.worker.min.mjs) بشكل متداخل. لا يصل أي بايت من الملف إلى الشبكة.
 */

let pdfjsPromise = null;

function loadPdfjs() {
  if (!pdfjsPromise) {
    const pdfUrl = new URL('../vendor/pdf.min.mjs', import.meta.url).href;
    const workerUrl = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    pdfjsPromise = import(/* webpackIgnore: true */ pdfUrl).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      return lib;
    });
  }
  return pdfjsPromise;
}

function errorPayload(error) {
  const name = error?.name || 'Error';
  let code = 'PDF_FAILED';
  if (name === 'PasswordException' || /password/i.test(error?.message || '')) {
    code = 'PDF_PASSWORD';
  } else if (name === 'InvalidPDFException' || name === 'MissingPDFException') {
    code = 'PDF_CORRUPT';
  } else if (name === 'UnexpectedResponseException') {
    code = 'PDF_CORRUPT';
  }
  return {
    code,
    name,
    message: String(error?.message || 'PDF_ERROR').slice(0, 300)
  };
}

function joinLineParts(parts) {
  let line = '';
  for (const part of parts) {
    const value = String(part || '');
    if (!value) continue;
    if (!line) {
      line = value;
    } else if (/\s$/.test(line) || /^\s/.test(value) || /[-–—]$/.test(line)) {
      line += value;
    } else {
      line += ` ${value}`;
    }
  }
  return line.replace(/\s+/g, ' ').trim();
}

function textContentToText(content) {
  const items = (content?.items || []).filter(
    (item) => item && typeof item.str === 'string' && item.str.length > 0
  );
  if (!items.length) return '';
  const lines = [];
  let current = null;

  for (const item of items) {
    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    const y = Number(transform[5]) || 0;
    const fontSize = Math.max(
      1,
      Math.abs(Number(transform[3]) || 0),
      Math.abs(Number(item.height) || 0),
      8
    );
    const tolerance = Math.max(2.5, fontSize * 0.38);
    if (!current || Math.abs(current.y - y) > tolerance) {
      current = { y, parts: [] };
      lines.push(current);
    }
    current.parts.push(item.str);
    if (item.hasEOL) current = null;
  }

  return lines
    .map((line) => joinLineParts(line.parts))
    .filter((line) => line.length > 0)
    .join('\n');
}

/** عناصر النص مع مواضعها، لوضع ترجمة PDF الذي يحافظ على التخطيط. */
function textContentToLayoutItems(content) {
  const items = [];
  for (const item of content?.items || []) {
    const text = String(item?.str || '');
    if (!text.trim()) continue;
    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    const fontSize = Math.max(1, Math.abs(Number(transform[3]) || 0), 6);
    items.push({
      text,
      x: Number(transform[4]) || 0,
      y: Number(transform[5]) || 0,
      width: Math.max(0, Math.abs(Number(item.width) || 0)),
      height: Math.max(fontSize, Math.abs(Number(item.height) || 0)),
      fontSize
    });
  }
  return items;
}

async function getMetadata(doc) {
  try {
    const meta = await doc.getMetadata();
    const info = meta?.info || {};
    return {
      title: String(info.Title || '').slice(0, 300),
      author: String(info.Author || '').slice(0, 300),
      subject: String(info.Subject || '').slice(0, 300),
      creator: String(info.Creator || '').slice(0, 300),
      producer: String(info.Producer || '').slice(0, 300),
      creationDate: String(info.CreationDate || '').slice(0, 100)
    };
  } catch {
    return {};
  }
}

async function openDocument(lib, buffer) {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const loadingTask = lib.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: false,
    verbosity: 0
  });
  const doc = await loadingTask.promise;
  return doc;
}

async function handleInspect(id, buffer) {
  const lib = await loadPdfjs();
  const doc = await openDocument(lib, buffer);
  try {
    const meta = await getMetadata(doc);
    self.postMessage({
      id,
      ok: true,
      type: 'inspect',
      numPages: doc.numPages,
      meta
    });
  } finally {
    await doc.destroy().catch(() => {});
  }
}

async function handleExtract(id, buffer, from, to) {
  const lib = await loadPdfjs();
  const doc = await openDocument(lib, buffer);
  const total = doc.numPages;
  const start = Math.max(1, Math.min(total, Number(from) || 1));
  const end = Math.max(start, Math.min(total, Number(to) || total));
  const meta = await getMetadata(doc);
  const pages = [];

  try {
    for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
      let text = '';
      try {
        const page = await doc.getPage(pageNumber);
        const content = await page.getTextContent({
          includeMarkedContent: false,
          disableNormalization: false
        });
        text = textContentToText(content);
        page.cleanup();
      } catch {
        text = '';
      }
      const compact = text.replace(/\s+/g, '');
      pages.push({
        page: pageNumber,
        text,
        empty: compact.length < 12
      });
      self.postMessage({
        id,
        ok: true,
        type: 'progress',
        phase: 'extract',
        page: pageNumber,
        total
      });
    }
    self.postMessage({
      id,
      ok: true,
      type: 'extract',
      numPages: total,
      pages,
      meta
    });
  } finally {
    await doc.destroy().catch(() => {});
  }
}

async function handleLayout(id, buffer, from, to) {
  const lib = await loadPdfjs();
  const doc = await openDocument(lib, buffer);
  const total = doc.numPages;
  const start = Math.max(1, Math.min(total, Number(from) || 1));
  const end = Math.max(start, Math.min(total, Number(to) || total));
  const pages = [];
  try {
    for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
      let pageData = { page: pageNumber, width: 0, height: 0, items: [] };
      try {
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent({
          includeMarkedContent: false,
          disableNormalization: false
        });
        pageData = {
          page: pageNumber,
          width: viewport.width,
          height: viewport.height,
          items: textContentToLayoutItems(content)
        };
        page.cleanup();
      } catch {
        /* صفحة بلا نص قابل للقراءة */
      }
      pages.push(pageData);
      self.postMessage({
        id,
        ok: true,
        type: 'progress',
        phase: 'layout',
        page: pageNumber,
        total
      });
    }
    self.postMessage({ id, ok: true, type: 'layout', numPages: total, pages });
  } finally {
    await doc.destroy().catch(() => {});
  }
}

self.addEventListener('message', async (event) => {
  const data = event.data || {};
  const { id, type, buffer, from, to } = data;
  if (!id || !type) return;
  try {
    if (type === 'inspect') {
      await handleInspect(id, buffer);
    } else if (type === 'extract') {
      await handleExtract(id, buffer, from, to);
    } else if (type === 'layout') {
      await handleLayout(id, buffer, from, to);
    } else {
      self.postMessage({ id, ok: false, error: { code: 'PDF_FAILED', name: 'Error', message: 'UNKNOWN_TASK' } });
    }
  } catch (error) {
    self.postMessage({ id, ok: false, error: errorPayload(error) });
  }
});
