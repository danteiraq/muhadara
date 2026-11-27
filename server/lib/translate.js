/**
 * translate.js — ترجمة مقاطع النص عبر Google أو Gemini، من الخادم فقط.
 * تُحفظ المصفوفة الأصلية بالترتيب؛ لا تُعرَض نتائج تجريبية كأنها حقيقية.
 */

import { CONFIG } from '../config.js';
import { translateWithGemini } from './gemini.js';
import {
  ApiError,
  fetchWithTimeout,
  mapFetchError,
  withRetry
} from './util.js';

const TARGETS = Object.freeze({
  ar: 'العربية',
  en: 'الإنجليزية',
  fr: 'الفرنسية',
  de: 'الألمانية',
  es: 'الإسبانية',
  tr: 'التركية',
  ku: 'الكردية',
  fa: 'الفارسية',
  ur: 'الأوردية',
  hi: 'الهندية',
  zh: 'الصينية',
  ja: 'اليابانية',
  ru: 'الروسية'
});

export function translationTargets() {
  return Object.entries(TARGETS).map(([code, label]) => ({ code, label }));
}

function decodeHtml(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

async function translateGoogleBatch(batch, { source, target }) {
  if (!CONFIG.translate.googleKey) {
    throw new ApiError(
      503,
      'NOT_CONFIGURED',
      'محرك Google Translate غير مفعّل على الخادم. أضف GOOGLE_TRANSLATE_API_KEY أو استخدم محرك الذكاء الاصطناعي.',
      { retryable: false }
    );
  }
  const url = `${CONFIG.translate.googleBase}?key=${encodeURIComponent(CONFIG.translate.googleKey)}`;
  let response;
  try {
    response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: batch,
          source: source === 'auto' ? undefined : source,
          target,
          format: 'text'
        })
      },
      CONFIG.translate.timeoutMs
    );
  } catch (error) {
    throw mapFetchError(error, 'TRANSLATE_FAILED', 'تعذّر الاتصال بخدمة Google Translate.');
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(502, 'TRANSLATE_FAILED', 'أعادت خدمة الترجمة استجابة غير مفهومة.', { retryable: true });
  }
  if (!response.ok || body?.error) {
    const message = body?.error?.message || `HTTP ${response.status}`;
    throw mapFetchError(
      Object.assign(new Error(message), { status: response.status }),
      'TRANSLATE_FAILED',
      'تعذّرت الترجمة عبر Google.'
    );
  }
  const translations = body?.data?.translations || [];
  if (!Array.isArray(translations) || translations.length !== batch.length) {
    throw new ApiError(502, 'TRANSLATE_FAILED', 'عدد الترجمات لا يطابق عدد المقاطع. أعد المحاولة.', {
      retryable: true
    });
  }
  return translations.map((item) => decodeHtml(item?.translatedText || ''));
}

export async function translateSegments({ segments, source = 'auto', target = 'ar', engine = 'gemini' }) {
  if (!Array.isArray(segments) || !segments.length) {
    throw new ApiError(400, 'INVALID_INPUT', 'لا توجد مقاطع للترجمة.');
  }
  if (segments.length > CONFIG.limits.maxSegments) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      `الحد الأقصى ${CONFIG.limits.maxSegments} مقطعاً في المرة الواحدة. ضيّق نطاق الصفحات.`
    );
  }
  const clean = segments.map((segment) => String(segment ?? '').replace(/\u0000/g, '').trim());
  for (const segment of clean) {
    if (segment.length > CONFIG.limits.maxSegmentChars) {
      throw new ApiError(
        400,
        'INVALID_INPUT',
        `أحد المقاطع أطول من ${CONFIG.limits.maxSegmentChars} حرفاً. اختر تقسيماً أدق.`
      );
    }
  }
  if (!TARGETS[target]) {
    throw new ApiError(400, 'INVALID_INPUT', 'اللغة الهدف غير مدعومة.');
  }
  const chosen = engine === 'google' ? 'google' : 'gemini';
  if (chosen === 'gemini' && !CONFIG.gemini.apiKey) {
    throw new ApiError(
      503,
      'NOT_CONFIGURED',
      'محرك الذكاء الاصطناعي غير مفعّل على الخادم. أضف GEMINI_API_KEY أو استخدم Google إن كان مهيأً.',
      { retryable: false }
    );
  }

  const size = CONFIG.limits.translateBatch;
  const output = [];
  for (let index = 0; index < clean.length; index += size) {
    const batch = clean.slice(index, index + size);
    const translated = await withRetry(
      () =>
        chosen === 'google'
          ? translateGoogleBatch(batch, { source, target })
          : translateWithGemini(batch, { source, target }),
      { attempts: 2, delayMs: 1000 }
    );
    for (let offset = 0; offset < batch.length; offset += 1) {
      output.push(String(translated[offset] || '').trim() || batch[offset]);
    }
  }

  return {
    translations: output,
    engine: chosen,
    target,
    source,
    count: output.length,
    engineLabel: chosen === 'google' ? 'Google Translate' : `Gemini (${CONFIG.gemini.model})`
  };
}
