/**
 * pdf-extract.js — واجهة استخراج النص من PDF، وتنظيفه، واكتشاف الملفات الممسوحة.
 * كل قراءة PDF تتم داخل Web Worker؛ لا يُرفع الملف إلى أي مكان.
 */

import { LIMITS } from './config.js';
import {
  abortError,
  codedError,
  hasPdfHeader,
  normalizeWhitespace,
  readFileHeader
} from './utils.js';

export class PdfExtractor {
  constructor(workerUrl) {
    this.workerUrl = workerUrl;
    this.activeWorker = null;
    this.seq = 0;
  }

  terminate() {
    if (this.activeWorker) {
      try {
        this.activeWorker.terminate();
      } catch {
        /* ignore */
      }
      this.activeWorker = null;
    }
  }

  async inspect(file, { signal } = {}) {
    return this._run('inspect', file, { signal });
  }

  async extract(file, { from, to, onProgress, signal } = {}) {
    return this._run('extract', file, { from, to, onProgress, signal });
  }

  /** مواضع النص لكل صفحة، تُستخدم فقط في وضع ترجمة PDF. */
  async layout(file, { from, to, onProgress, signal } = {}) {
    return this._run('layout', file, { from, to, onProgress, signal });
  }

  async _run(type, file, { from, to, onProgress, signal } = {}) {
    if (!file) throw codedError('FILE_EMPTY');
    if (signal?.aborted) throw abortError();
    if (!this.workerUrl) throw codedError('PDF_FAILED');

    const id = `pdf_${++this.seq}_${Date.now()}`;
    let worker = null;
    try {
      const buffer = await file.arrayBuffer();
      if (signal?.aborted) throw abortError();
      if (!buffer.byteLength) throw codedError('FILE_EMPTY');

      worker = new Worker(this.workerUrl, { type: 'module', name: 'muhadara-pdf' });
      this.activeWorker = worker;

      return await new Promise((resolve, reject) => {
        let settled = false;

        const cleanup = () => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          try {
            worker.terminate();
          } catch {
            /* ignore */
          }
          if (this.activeWorker === worker) this.activeWorker = null;
        };

        const fail = (error) => {
          cleanup();
          reject(error);
        };

        const succeed = (value) => {
          cleanup();
          resolve(value);
        };

        const onAbort = () => fail(abortError());

        worker.addEventListener('message', (event) => {
          const data = event.data || {};
          if (data.id !== id) return;
          if (!data.ok) {
            const error = codedError(data.error?.code || 'PDF_FAILED');
            error.detail = data.error?.message;
            fail(error);
            return;
          }
          if (data.type === 'progress') {
            onProgress?.({
              page: data.page,
              total: data.total,
              ratio: data.total ? data.page / data.total : 0
            });
            return;
          }
          if (data.type === 'inspect') {
            succeed({ numPages: data.numPages, meta: data.meta || {} });
            return;
          }
          if (data.type === 'extract') {
            succeed({
              numPages: data.numPages,
              pages: Array.isArray(data.pages) ? data.pages : [],
              meta: data.meta || {}
            });
            return;
          }
          if (data.type === 'layout') {
            succeed({
              numPages: data.numPages,
              pages: Array.isArray(data.pages) ? data.pages : []
            });
          }
        });

        worker.addEventListener('error', () => {
          fail(codedError('PDF_FAILED'));
        });
        worker.addEventListener('messageerror', () => {
          fail(codedError('PDF_FAILED'));
        });

        if (signal) signal.addEventListener('abort', onAbort, { once: true });

        try {
          worker.postMessage({ id, type, buffer, from, to }, [buffer]);
        } catch {
          fail(codedError('PDF_FAILED'));
        }
      });
    } catch (error) {
      if (worker) {
        try {
          worker.terminate();
        } catch {
          /* ignore */
        }
        if (this.activeWorker === worker) this.activeWorker = null;
      }
      throw error;
    }
  }
}

export async function validatePdfFile(file) {
  if (!file) throw codedError('FILE_EMPTY');
  if (!(file instanceof File) && !(file instanceof Blob)) throw codedError('NOT_PDF');
  if (!file.size) throw codedError('FILE_EMPTY');
  if (file.size > LIMITS.maxFileBytes) throw codedError('FILE_TOO_LARGE');

  const name = typeof file.name === 'string' ? file.name : '';
  if (!name || !/\.pdf$/i.test(name)) throw codedError('NOT_PDF');

  const header = await readFileHeader(file, 1024);
  if (!hasPdfHeader(header)) throw codedError('NOT_PDF_HEADER');
  return true;
}

export function validatePageRange(fromValue, toValue, numPages) {
  const total = Number(numPages) || 0;
  if (total < 1) throw codedError('PDF_FAILED');
  const from = Number.parseInt(fromValue, 10);
  const to = Number.parseInt(toValue, 10);
  if (!Number.isFinite(from) || !Number.isFinite(to)) throw codedError('RANGE_INVALID');
  if (from < 1 || to < 1 || from > total || to > total || from > to) {
    throw codedError('RANGE_INVALID');
  }
  return { from, to, count: to - from + 1 };
}

export function detectScannedPages(pages) {
  const total = Array.isArray(pages) ? pages.length : 0;
  if (!total) {
    return { total: 0, empty: 0, ratio: 0, scanned: true };
  }
  let empty = 0;
  for (const page of pages) {
    const compact = String(page?.text || '').replace(/\s+/g, '');
    if (page?.empty || compact.length < 12) empty += 1;
  }
  const ratio = empty / total;
  return {
    total,
    empty,
    ratio,
    scanned: ratio >= 0.5
  };
}

const PAGE_NUMBER_RE =
  /^\s*(?:[-–—•·]\s*)?(?:(?:صفحة|صفحه|page|p\.?|pg\.?)\s*)?\d{1,4}\s*(?:(?:من|of|\/)\s*\d{1,4})?\s*(?:[-–—•·]\s*)?$/iu;

const BARE_NUMBER_RE = /^\s*\d{1,3}\s*$/u;
const URL_RE = /^(?:https?:\/\/|www\.)\S+$/iu;
const EMAIL_RE = /^[\w.+-]+@[\w.-]+\.\w{2,}$/u;

function normalizeRepeatKey(line) {
  return String(line)
    .replace(/\d+/g, '#')
    .replace(/[ \t]+/g, ' ')
    .replace(/[|•·–—]/g, ' ')
    .trim()
    .toLowerCase();
}

function isLikelyHeading(line) {
  const value = line.trim();
  if (!value || value.length > 90) return false;
  if (/[.!?؟…]$/u.test(value)) return false;
  if (/:$/u.test(value)) return true;
  if (/^(?:#{1,6}\s+)/u.test(value)) return true;
  if (
    /^(?:الفصل|الباب|المحور|الوحدة|المقدمة|مقدمة|الخاتمة|خاتمة|التمهيد|تمهيد|الخلاصة|خلاصة|تعريف|تعاريف|مثال|أمثلة|ملاحظة|ملاحظات|نتائج|النتائج|المنهج|المنهجية|الهدف|الأهداف|المفاهيم|المصطلحات|تمارين|أسئلة|المراجع|المصادر)\b/u.test(
      value
    )
  ) {
    return true;
  }
  if (/^(?:chapter|section|part|unit|introduction|conclusion|summary|definition|example|method|methodology|results|discussion|references|objectives|outline)\b/i.test(value)) {
    return true;
  }
  if (value.length <= 48 && /^[\p{Lu}\p{Lt}\s\d.,:&-]+$/u.test(value) && /[A-Z]{2,}/.test(value)) {
    return true;
  }
  return false;
}

function splitPageIntoBlocks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let current = [];
  let sawBlank = false;

  const flush = () => {
    if (current.length) {
      blocks.push(current.join('\n'));
      current = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/[ \t]+/g, ' ').trim();
    if (!line) {
      sawBlank = true;
      flush();
      continue;
    }
    if (sawBlank && current.length === 0) sawBlank = false;
    if (isLikelyHeading(line) && current.length > 0) {
      flush();
    }
    current.push(line);
    if (isLikelyHeading(line) && !/:$/u.test(line)) {
      flush();
    }
  }
  flush();
  return blocks;
}

function joinBlockLines(block) {
  const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
  let result = '';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!result) {
      result = line;
      continue;
    }
    if (/[\p{L}]-$/u.test(result) && /^\p{L}/u.test(line)) {
      result = result.slice(0, -1) + line;
    } else if (/[،؛:،]$/u.test(result) || /^[،؛:]/u.test(line)) {
      result += ` ${line}`;
    } else {
      result += ` ${line}`;
    }
  }
  return result;
}

/**
 * ينظّف نص الصفحات: يحذف أرقام الصفحات والترويسات/التذييلات المتكررة،
 * يصلح الكلمات المقطوعة بالشرطة، ويوحّد المسافات والأسطر.
 * @param {Array<{page:number,text:string,empty?:boolean}>} pages
 */
export function cleanExtractedText(pages) {
  const list = Array.isArray(pages) ? pages : [];
  const pageLines = list.map((page) =>
    String(page?.text || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
  );

  const frequency = new Map();
  if (pageLines.length >= 3) {
    for (const lines of pageLines) {
      const seenOnPage = new Set();
      for (const line of lines) {
        if (line.length > 120 || line.length < 2) continue;
        if (PAGE_NUMBER_RE.test(line) || BARE_NUMBER_RE.test(line)) continue;
        const key = normalizeRepeatKey(line);
        if (!key || seenOnPage.has(key)) continue;
        seenOnPage.add(key);
        frequency.set(key, (frequency.get(key) || 0) + 1);
      }
    }
  }

  const threshold = Math.max(2, Math.ceil(pageLines.length * 0.38));
  const repeated = new Set(
    [...frequency.entries()].filter(([, count]) => count >= threshold).map(([key]) => key)
  );

  let removedLines = 0;
  const cleanedPages = [];

  for (let index = 0; index < list.length; index += 1) {
    const kept = [];
    for (const line of pageLines[index]) {
      const key = normalizeRepeatKey(line);
      const isPageNumber = PAGE_NUMBER_RE.test(line) || BARE_NUMBER_RE.test(line);
      const isRepeated = repeated.has(key) && line.length <= 120;
      if (isPageNumber || isRepeated) {
        removedLines += 1;
        continue;
      }
      if (URL_RE.test(line) || EMAIL_RE.test(line)) {
        kept.push(line);
        continue;
      }
      kept.push(line);
    }

    const joined = kept.join('\n');
    const blocks = splitPageIntoBlocks(joined)
      .map((block) => joinBlockLines(block))
      .map((block) =>
        block
          .replace(/\s+([،؛:.!?؟])/gu, '$1')
          .replace(/([،؛:])(?=\S)/gu, '$1 ')
          .replace(/[ \t]{2,}/g, ' ')
          .trim()
      )
      .filter((block) => block.length > 0);

    const text = blocks.join('\n\n');
    cleanedPages.push({
      page: list[index]?.page || index + 1,
      text,
      empty: text.replace(/\s+/g, '').length < 12
    });
  }

  const text = normalizeWhitespace(cleanedPages.map((page) => page.text).filter(Boolean).join('\n\n'));
  const emptyPages = cleanedPages.filter((page) => page.empty).length;
  const words = text ? text.split(/\s+/u).length : 0;

  return {
    text,
    pages: cleanedPages,
    stats: {
      pages: cleanedPages.length,
      emptyPages,
      chars: text.length,
      words,
      removedLines
    }
  };
}
