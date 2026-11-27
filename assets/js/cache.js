/**
 * cache.js — تخزين نتائج المعالجة محلياً في IndexedDB.
 *
 * الهدف عملي وصريح: إذا أعاد المستخدم فتح الملف نفسه أو نطاق الصفحات نفسه
 * فلا تُعاد قراءة PDF، وإذا أعاد تشغيل نفس النص في نفس الوضع فلا يُعاد
 * تحليل TF-IDF. لا توجد طلبات شبكية، ولا تُخزَّن نسخة من ملف PDF.
 */

import { ENGINE_VERSION } from './config.js';
import { getCache, hashCacheKey, setCache } from './utils.js';

/** مفتاح استخراج النص: هوية الملف + نطاق الصفحات + إصدار المحرك. */
export async function extractionCacheKey(file, range) {
  const meta = [
    String(file?.name || ''),
    String(file?.size || 0),
    String(file?.lastModified || 0),
    String(range?.from || 1),
    String(range?.to || 1)
  ].join('|');
  return `extract:${ENGINE_VERSION}:${await hashCacheKey(meta)}`;
}

/** مفتاح المستند: تجزئة النص + الوضع + إصدار المحرك + نوع المحرك. */
export async function documentCacheKey(text, mode, variant = 'local') {
  return `doc:${ENGINE_VERSION}:${String(variant || 'local')}:${String(mode || 'summary')}:${await hashCacheKey(text || '')}`;
}

export async function loadCachedExtraction(key) {
  try {
    const value = await getCache(key);
    if (!value || typeof value.cleaned?.text !== 'string') return null;
    return value;
  } catch {
    return null;
  }
}

export async function saveCachedExtraction(key, { cleaned, scan = null, acceptedScanned = false }) {
  return setCache(key, {
    cleaned: {
      text: String(cleaned?.text || ''),
      pages: Array.isArray(cleaned?.pages) ? cleaned.pages : [],
      stats: cleaned?.stats || null,
      notice: cleaned?.notice || ''
    },
    scan,
    acceptedScanned: Boolean(acceptedScanned),
    engineVersion: ENGINE_VERSION,
    savedAt: new Date().toISOString()
  });
}

export async function loadCachedDocument(key) {
  try {
    const value = await getCache(key);
    const doc = value?.doc;
    if (!doc || !Array.isArray(doc.sections) || !doc.sections.length) return null;
    if (value.engineVersion && value.engineVersion !== ENGINE_VERSION) return null;
    return {
      doc,
      slides: Array.isArray(value.slides) && value.slides.length ? value.slides : null
    };
  } catch {
    return null;
  }
}

export async function saveCachedDocument(key, doc, slides = []) {
  return setCache(key, {
    doc,
    slides: Array.isArray(slides) ? slides : [],
    engineVersion: ENGINE_VERSION,
    savedAt: new Date().toISOString()
  });
}
