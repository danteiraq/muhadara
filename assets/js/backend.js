/**
 * backend.js — عميل الواجهة للخادم المنفصل.
 * الواجهة ثابتة على GitHub Pages؛ الخادم وحده يحمل مفاتيح Gemini ويتصل بـ Hugging Face.
 * لا يوجد أي طلب شبكي هنا إلا إذا أدخل المستخدم رابط خادم أو عُيّن رابط عند البناء.
 */

import { API } from './config.js';

export class BackendError extends Error {
  constructor(code, message, { status = 0, retryable = false, detail = '' } = {}) {
    super(message);
    this.name = 'BackendError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.detail = detail;
  }
}

let healthCache = null;
let healthAt = 0;

function metaBase() {
  try {
    return document.querySelector('meta[name="api-base"]')?.getAttribute('content')?.trim() || '';
  } catch {
    return '';
  }
}

export function getApiBase() {
  let stored = '';
  try {
    stored = localStorage.getItem(API.storageKey) || '';
  } catch {
    stored = '';
  }
  return String(stored || metaBase() || '').replace(/\/+$/, '');
}

export function setApiBase(value) {
  const normalized = String(value || '').trim().replace(/\/+$/, '');
  if (normalized && !/^https?:\/\//i.test(normalized)) {
    throw new BackendError('INVALID_URL', 'اكتب رابطاً يبدأ بـ https:// أو http://.');
  }
  try {
    if (normalized) localStorage.setItem(API.storageKey, normalized);
    else localStorage.removeItem(API.storageKey);
  } catch {
    /* التخزين قد يكون معطلاً؛ الرابط يبقى صالحاً لهذه الجلسة فقط */
  }
  healthCache = null;
  healthAt = 0;
  return normalized;
}

export function isBackendConfigured() {
  return Boolean(getApiBase());
}

/**
 * طلب JSON أو صوت مع مهلة وإلغاء فعلي.
 */
export async function apiFetch(path, { method = 'GET', body, signal, binary = false, timeoutMs = API.timeoutMs } = {}) {
  const base = getApiBase();
  if (!base) {
    throw new BackendError('BACKEND_NOT_CONFIGURED', 'ما في خادم مربوط بهذا الموقع.', {
      retryable: false
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abort, { once: true });
  }

  try {
    const init = {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      signal: controller.signal
    };
    if (body !== undefined) init.body = JSON.stringify(body);

    let response;
    try {
      response = await fetch(`${base}${path}`, init);
    } catch (error) {
      if (error?.name === 'AbortError' && signal?.aborted) {
        throw new BackendError('CANCELLED', 'أُلغيت العملية.', { retryable: false });
      }
      if (error?.name === 'AbortError') {
        throw new BackendError('TIMEOUT', 'استغرق الخادم وقتاً طويلاً. أعد المحاولة.', {
          retryable: true
        });
      }
      throw new BackendError('BACKEND_UNREACHABLE', 'تعذّر الوصول إلى الخادم. تأكد من أنه شغال.', {
        retryable: true
      });
    }

    if (!response.ok) {
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        /* ignore */
      }
      const error = payload?.error || {};
      throw new BackendError(
        error.code || `HTTP_${response.status}`,
        error.message || 'تعذّر إكمال طلب الخادم.',
        {
          status: response.status,
          retryable:
            typeof error.retryable === 'boolean' ? error.retryable : response.status >= 500,
          detail: String(error.detail || '')
        }
      );
    }

    if (binary) {
      const blob = await response.blob();
      if (!blob.size) throw new BackendError('TTS_FAILED', 'ملف الصوت فارغ.', { retryable: true });
      return {
        blob,
        contentType: response.headers.get('content-type') || blob.type || 'audio/wav',
        extension: response.headers.get('x-audio-extension') || 'wav',
        space: response.headers.get('x-tts-space') || ''
      };
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', abort);
  }
}

export async function getHealth({ force = false, signal } = {}) {
  const now = Date.now();
  if (!force && healthCache && now - healthAt < API.healthTtlMs) return healthCache;
  try {
    healthCache = await apiFetch('/api/health', { signal, timeoutMs: 8000 });
    healthAt = now;
    return healthCache;
  } catch (error) {
    healthCache = {
      ok: false,
      error: { code: error.code, message: error.message, retryable: error.retryable },
      services: {}
    };
    healthAt = now;
    return healthCache;
  }
}

export function serviceStatus(health, name) {
  if (!health?.ok) return false;
  if (name === 'gemini') return Boolean(health.services?.gemini?.configured);
  if (name === 'google') return Boolean(health.services?.translation?.google);
  if (name === 'tts') return Boolean(health.services?.tts?.configured);
  return false;
}

export function explainText({ text, mode, language, signal }) {
  return apiFetch('/api/explain', {
    method: 'POST',
    body: { text, mode, language, consent: true },
    signal
  });
}

export function analyzeText({ text, signal }) {
  return apiFetch('/api/analyze', { method: 'POST', body: { text }, signal });
}

export function synthesize({ text, signal }) {
  return apiFetch('/api/tts', { method: 'POST', body: { text }, signal, binary: true });
}

export function translateSegments({ segments, target, source = 'auto', engine = 'gemini', signal }) {
  return apiFetch('/api/translate', {
    method: 'POST',
    body: { segments, target, source, engine, consent: true },
    signal
  });
}

export function backendErrorMessage(error, fallback = 'AI_FAILED') {
  const messages = {
    BACKEND_NOT_CONFIGURED: 'ما في خادم مربوط بهذا الموقع. افتح الإعدادات وأدخل رابط الخادم، أو استخدم المعالجة المحلية.',
    BACKEND_UNREACHABLE: 'تعذّر الوصول إلى الخادم. تأكد من أنه شغال وأن رابطه صحيح، ثم أعد المحاولة.',
    NOT_CONFIGURED: 'الخدمة غير مفعّلة على الخادم. راجع متغيرات البيئة عند مدير الموقع.',
    RATE_LIMITED:
      'وصلت إلى حد الاستخدام المجاني أو الخدمة مزدحمة. انتظر وأعد المحاولة؛ ما في ترقية تلقائية لخطة مدفوعة.',
    TIMEOUT: 'استغرق الطلب وقتاً طويلاً. أعد المحاولة بعد قليل.',
    CONSENT_REQUIRED: 'يلزم تفعيل الموافقة قبل إرسال النص إلى خدمة خارجية.',
    CANCELLED: 'أُلغيت العملية.'
  };
  return messages[error?.code] || error?.message || fallback;
}
