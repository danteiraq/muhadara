/**
 * util.js — أدوات مشتركة للخادم: أخطاء مفهومة، قراءة JSON، إعادة محاولة، ومهلة.
 */

import { CONFIG } from '../config.js';

export class ApiError extends Error {
  constructor(status, code, message, { retryable = false, detail = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.detail = detail;
  }
}

export function invalid(message, detail = '') {
  return new ApiError(400, 'INVALID_INPUT', message, { detail });
}

export function notConfigured(service, hint) {
  return new ApiError(
    503,
    'NOT_CONFIGURED',
    `خدمة ${service} غير مفعّلة على الخادم. ${hint || 'اطلب من مدير الموقع إعداد متغيرات البيئة.'}`,
    { retryable: false }
  );
}

export function upstream(code, message, detail = '') {
  return new ApiError(502, code, message, { retryable: true, detail });
}

function statusFromText(text) {
  const match = String(text || '').match(/\b(429|5\d\d)\b/);
  return match ? Number(match[1]) : 0;
}

export function mapFetchError(error, fallbackCode, fallbackMessage) {
  const status = Number(error?.status || statusFromText(error?.message)) || 0;
  if (error?.name === 'AbortError' || /timeout/i.test(String(error?.message))) {
    return new ApiError(504, 'TIMEOUT', 'استغرق الطلب وقتاً طويلاً. حاول مرة ثانية بعد قليل.', {
      retryable: true
    });
  }
  if (status === 429 || /rate limit|quota|resource_exhausted|too many requests/i.test(String(error?.message))) {
    return new ApiError(
      429,
      'RATE_LIMITED',
      'وصلت إلى حد الاستخدام المجاني أو الخدمة مزدحمة حالياً. انتظر قليلاً وأعد المحاولة؛ لن يحدث ترقية تلقائية لخطة مدفوعة.',
      { retryable: true }
    );
  }
  if (status >= 500 || /overloaded|unavailable|econnreset|fetch failed|network/i.test(String(error?.message))) {
    return upstream(fallbackCode, fallbackMessage, String(error?.message || '').slice(0, 300));
  }
  return upstream(fallbackCode, fallbackMessage, String(error?.message || '').slice(0, 300));
}

export async function fetchWithTimeout(url, init = {}, timeoutMs = 60_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const externalSignal = init.signal;
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', () => controller.abort());
  }
}

export async function withRetry(task, { attempts = 2, delayMs = 900 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task(attempt);
    } catch (error) {
      lastError = error;
      if (error instanceof ApiError && !error.retryable) throw error;
      if (attempt + 1 >= attempts) break;
      await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

/** قراءة جسم الطلب مع سقف صارم، حتى لا يُرفع ملف PDF كاملاً إلى الخادم. */
export async function readJson(request, maxBytes = CONFIG.maxBodyBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > maxBytes) {
      throw invalid('الطلب أكبر من الحد المسموح. أرسل نصاً مختصراً بدل ملف PDF كامل.');
    }
    chunks.push(chunk);
  }
  if (!total) throw invalid('الجسم فارغ. أرسل بيانات JSON صالحة.');
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid('تعذّر قراءة JSON. تأكد من إرسال طلب صالح.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw invalid('يجب أن يكون الطلب كائناً JSON.');
  }
  return parsed;
}

export function cleanTextInput(value, maxChars) {
  const text = typeof value === 'string' ? value.replace(/\u0000/g, '').trim() : '';
  if (!text) throw invalid('النص فارغ. اختر ملفاً يحتوي نصاً قابلاً للاستخراج.');
  if (text.length > maxChars) {
    throw invalid(`النص طويل جداً. الحد الأقصى ${maxChars} حرفاً في الطلب الواحد.`);
  }
  return text;
}

/** تقسيم النص على حدود الفقرات ثم الجمل قدر الإمكان. */
export function chunkText(text, chunkChars, maxChunks) {
  const source = String(text || '').trim();
  if (!source) return [];
  if (source.length <= chunkChars) return [source];

  const paragraphs = source.split(/\n\s*\n+/).map((part) => part.trim()).filter(Boolean);
  const chunks = [];
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length > chunkChars) {
      pushCurrent();
      const sentences = paragraph.split(/(?<=[.!?؟。])\s+/u);
      let piece = '';
      for (const sentence of sentences) {
        if ((piece + ' ' + sentence).trim().length > chunkChars && piece) {
          chunks.push(piece.trim());
          piece = sentence;
        } else {
          piece = `${piece} ${sentence}`.trim();
        }
      }
      if (piece) chunks.push(piece.trim());
      continue;
    }
    if ((current + '\n\n' + paragraph).trim().length > chunkChars) pushCurrent();
    current = current ? `${current}\n\n${paragraph}` : paragraph;
  }
  pushCurrent();

  const limited = chunks.slice(0, maxChunks);
  if (limited.length < chunks.length) {
    limited[limited.length - 1] += '\n\n[تم إيقاف النص هنا بسبب حد عدد الأجزاء المسموح.]';
  }
  return limited;
}

export function stripJsonEnvelope(raw) {
  let text = String(raw || '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const firstObject = text.indexOf('{');
  const firstArray = text.indexOf('[');
  let start = -1;
  if (firstObject >= 0 && (firstArray < 0 || firstObject < firstArray)) start = firstObject;
  else if (firstArray >= 0) start = firstArray;
  if (start <= 0) return text;
  const openChar = text[start];
  const closeChar = openChar === '{' ? '}' : ']';
  const end = text.lastIndexOf(closeChar);
  return end > start ? text.slice(start, end + 1) : text;
}

export function parseJsonLoose(raw) {
  const cleaned = stripJsonEnvelope(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const repaired = cleaned.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(repaired);
  }
}

export function asStringArray(value, limit = 40) {
  if (!Array.isArray(value)) {
    if (typeof value === 'string' && value.trim()) {
      return value.split(/\n+/).map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean).slice(0, limit);
    }
    return [];
  }
  return value
    .map((item) => (typeof item === 'string' ? item : item?.text || item?.point || item?.sentence || ''))
    .map((item) => String(item).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, limit);
}

export function uniqueStrings(values, limit = 40) {
  const seen = new Set();
  const out = [];
  for (const value of asStringArray(values, limit * 2)) {
    const key = value.toLocaleLowerCase('ar').replace(/[\s\p{P}]/gu, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}
