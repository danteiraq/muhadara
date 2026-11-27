/**
 * utils.js — أدوات مشتركة: DOM آمن، نصوص عربية، تنزيلات، تخزين محلي، أخطاء مفهومة.
 */

import { DB, ERROR_MESSAGES, LIMITS, STORAGE_KEYS } from './config.js';

/* ------------------------------------------------------------------ */
/* DOM آمن                                                             */
/* ------------------------------------------------------------------ */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/**
 * ينشئ عنصراً دون استخدام innerHTML مع نص غير موثوق.
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @param {Array<Node|string>|string|Node} [children]
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class' || key === 'className') {
      node.className = String(value);
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'dataset') {
      for (const [dataKey, dataValue] of Object.entries(value)) {
        if (dataValue !== undefined && dataValue !== null) node.dataset[dataKey] = String(dataValue);
      }
    } else if (key === 'style' && typeof value === 'object') {
      for (const [styleKey, styleValue] of Object.entries(value)) {
        if (styleValue !== undefined && styleValue !== null) node.style.setProperty(styleKey, String(styleValue));
      }
    } else if (key === 'on' && typeof value === 'object') {
      for (const [eventName, handler] of Object.entries(value)) {
        if (typeof handler === 'function') node.addEventListener(eventName, handler);
      }
    } else if (key === 'attrs' && typeof value === 'object') {
      for (const [attrName, attrValue] of Object.entries(value)) {
        if (attrValue === false || attrValue === null || attrValue === undefined) continue;
        node.setAttribute(attrName, attrValue === true ? '' : String(attrValue));
      }
    } else if (key in node && typeof node[key] !== 'function') {
      try {
        node[key] = value;
      } catch {
        node.setAttribute(key, String(value));
      }
    } else {
      node.setAttribute(key, String(value));
    }
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(node, children) {
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  if (!node) return node;
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function setHidden(node, hidden) {
  if (!node) return;
  node.hidden = Boolean(hidden);
}

export function on(target, eventName, handler, options) {
  if (!target) return () => {};
  target.addEventListener(eventName, handler, options);
  return () => target.removeEventListener(eventName, handler, options);
}

export function getMeta(name, fallback = '') {
  const meta = document.querySelector(`meta[name="${CSS.escape(name)}"]`);
  return meta?.getAttribute('content') || fallback;
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    target.closest('[contenteditable="true"]') !== null
  );
}

/* ------------------------------------------------------------------ */
/* نصوص عربية                                                          */
/* ------------------------------------------------------------------ */

const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;

/** يزيل التشكيل والتطويل ويوحّد الحروف لأغراض المطابقة فقط. */
export function normalizeForMatch(text) {
  return String(text || '')
    .replace(ARABIC_DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

export function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function arabicRatio(text) {
  const value = String(text || '');
  const letters = value.match(/\p{L}/gu) || [];
  if (!letters.length) return 0;
  const arabic = value.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || [];
  return arabic.length / letters.length;
}

export function isMostlyArabic(text, threshold = 0.45) {
  return arabicRatio(text) >= threshold;
}

export function wordCount(text) {
  const value = String(text || '').trim();
  if (!value) return 0;
  return value.split(/\s+/u).length;
}

export function splitSentences(text) {
  const value = normalizeWhitespace(text);
  if (!value) return [];
  const sentences = [];
  for (const block of value.split(/\n+/)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/(?<=[.!?؟…])\s+/u);
    for (const part of parts) {
      const sentence = part.replace(/\s+/g, ' ').trim();
      if (sentence.length >= 2) sentences.push(sentence);
    }
  }
  return sentences;
}

export function truncate(text, maxLength, ellipsis = '…') {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= maxLength) return value;
  const cut = value.slice(0, Math.max(0, maxLength - ellipsis.length));
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}${ellipsis}`;
}

export function stripMarkdown(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~#>]+/g, ' ')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function uniqueBy(items, keyFn) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function sanitizeFileName(value, fallback = 'محاضرة') {
  const cleaned = String(value || '')
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function dateStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function timeStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}-${pad(date.getMinutes())}`;
}

export function formatDate(value, withTime = true) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'تاريخ غير معروف';
  try {
    return new Intl.DateTimeFormat('ar', {
      dateStyle: 'medium',
      ...(withTime ? { timeStyle: 'short' } : {})
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} بايت`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} ك.ب`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} م.ب`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} ج.ب`;
}

export function formatPercent(ratio) {
  const value = Math.max(0, Math.min(1, Number(ratio) || 0));
  return `${Math.round(value * 100)}٪`;
}

/* ------------------------------------------------------------------ */
/* أرقام وعشوائية حتمية                                                */
/* ------------------------------------------------------------------ */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

export function hashString(value) {
  let hash = 2166136261;
  const text = String(value || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------------ */
/* وقت وإلغاء                                                          */
/* ------------------------------------------------------------------ */

export function abortError(message = 'Aborted') {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error) {
  return Boolean(error && (error.name === 'AbortError' || error.code === 'CANCELLED'));
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(abortError());
    };
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function withTimeout(promise, ms, code = 'TIMEOUT') {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error('TIMEOUT');
        error.code = code;
        reject(error);
      }, ms);
    })
  ]).finally(() => clearTimeout(timer));
}

/* ------------------------------------------------------------------ */
/* ملفات وتنزيلات                                                      */
/* ------------------------------------------------------------------ */

export async function readFileHeader(file, length = 1024) {
  const slice = file.slice(0, Math.min(length, file.size));
  const buffer = await slice.arrayBuffer();
  return new Uint8Array(buffer);
}

export function hasPdfHeader(bytes) {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i <= limit - 5; i += 1) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return url;
}

export function downloadText(text, fileName, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([String(text)], { type: mimeType });
  return downloadBlob(blob, fileName);
}

/* ------------------------------------------------------------------ */
/* تخزين محلي بسيط                                                     */
/* ------------------------------------------------------------------ */

export function loadSetting(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveSetting(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const settings = {
  get theme() {
    return loadSetting(STORAGE_KEYS.theme, 'dark');
  },
  set theme(value) {
    saveSetting(STORAGE_KEYS.theme, value);
  },
  get mode() {
    return loadSetting(STORAGE_KEYS.mode, 'summary');
  },
  set mode(value) {
    saveSetting(STORAGE_KEYS.mode, value);
  },
  get motion() {
    return loadSetting(STORAGE_KEYS.motion, 'auto');
  },
  set motion(value) {
    saveSetting(STORAGE_KEYS.motion, value);
  },
  get narration() {
    return loadSetting(STORAGE_KEYS.narration, 'auto');
  },
  set narration(value) {
    saveSetting(STORAGE_KEYS.narration, value);
  },
  get aiLanguage() {
    return loadSetting(STORAGE_KEYS.aiLanguage, 'iraqi');
  },
  set aiLanguage(value) {
    saveSetting(STORAGE_KEYS.aiLanguage, value);
  },
};

/* ------------------------------------------------------------------ */
/* IndexedDB — سجل المحاضرات                                           */
/* ------------------------------------------------------------------ */

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      const error = new Error('NO_INDEXEDDB');
      error.code = 'DB_UNAVAILABLE';
      reject(error);
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB.name, DB.version);
    } catch {
      const error = new Error('DB_OPEN_FAILED');
      error.code = 'DB_FAILED';
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      const tx = request.transaction;
      const history = database.objectStoreNames.contains(DB.store)
        ? tx.objectStore(DB.store)
        : database.createObjectStore(DB.store, { keyPath: 'id' });
      if (!history.indexNames.contains('createdAt')) history.createIndex('createdAt', 'createdAt');
      if (!history.indexNames.contains('mode')) history.createIndex('mode', 'mode');
      if (!history.indexNames.contains('dedupeKey')) history.createIndex('dedupeKey', 'dedupeKey');
      if (!database.objectStoreNames.contains(DB.cacheStore)) {
        const cache = database.createObjectStore(DB.cacheStore, { keyPath: 'key' });
        cache.createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => {
      const error = new Error('DB_OPEN_FAILED');
      error.code = 'DB_FAILED';
      reject(error);
    };
    request.onblocked = () => {
      const error = new Error('DB_BLOCKED');
      error.code = 'DB_FAILED';
      reject(error);
    };
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function dbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      const error = new Error('DB_REQUEST_FAILED');
      error.code = request.error?.name === 'QuotaExceededError' ? 'DB_QUOTA' : 'DB_FAILED';
      reject(error);
    };
  });
}

/** تجزئة نصية ثابتة لمفاتيح الكاش، دون إرسال أي شيء إلى الشبكة. */
export async function hashCacheKey(value) {
  const text = String(value ?? '');
  if (globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      /* نستخدم البديل البسيط أدناه */
    }
  }
  let left = 0x811c9dc5;
  let right = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    left = Math.imul(left ^ code, 0x01000193) >>> 0;
    right = Math.imul(right + code + index, 0x85ebca6b) >>> 0;
  }
  return `fallback-${left.toString(16)}-${right.toString(16)}`;
}

/** قراءة قيمة من كاش النتائج المحلي. */
export async function getCache(key) {
  try {
    const database = await openDB();
    const tx = database.transaction(DB.cacheStore, 'readonly');
    const record = await dbRequest(tx.objectStore(DB.cacheStore).get(String(key)));
    return record?.value ?? null;
  } catch {
    return null;
  }
}

/** حفظ قيمة في كاش النتائج مع تحديد عدد العناصر تلقائياً. */
export async function setCache(key, value) {
  const database = await openDB();
  const now = new Date().toISOString();
  const tx = database.transaction(DB.cacheStore, 'readwrite');
  await dbRequest(
    tx.objectStore(DB.cacheStore).put({
      key: String(key),
      value,
      createdAt: now
    })
  );
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(Object.assign(new Error('DB_CACHE_FAILED'), { code: 'DB_FAILED' }));
  });

  try {
    const read = database.transaction(DB.cacheStore, 'readonly');
    const entries = await dbRequest(read.objectStore(DB.cacheStore).getAll());
    const extra = entries
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .slice(0, Math.max(0, entries.length - LIMITS.maxCachedDocs));
    if (extra.length) {
      const clean = database.transaction(DB.cacheStore, 'readwrite');
      for (const entry of extra) clean.objectStore(DB.cacheStore).delete(entry.key);
      await new Promise((resolve) => {
        clean.oncomplete = () => resolve();
        clean.onerror = () => resolve();
      });
    }
  } catch {
    /* التنظيف اختياري ولا يفشل الحفظ */
  }
  return true;
}

/** مسح كاش النتائج فقط، مع الإبقاء على سجل المحاضرات. */
export async function clearCache() {
  const database = await openDB();
  const tx = database.transaction(DB.cacheStore, 'readwrite');
  await dbRequest(tx.objectStore(DB.cacheStore).clear());
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(Object.assign(new Error('DB_CACHE_CLEAR_FAILED'), { code: 'DB_FAILED' }));
  });
}

/** عدد عناصر كاش النتائج. */
export async function countCache() {
  try {
    const database = await openDB();
    const tx = database.transaction(DB.cacheStore, 'readonly');
    return await dbRequest(tx.objectStore(DB.cacheStore).count());
  } catch {
    return 0;
  }
}

export async function saveLecture(doc) {
  const database = await openDB();
  const now = new Date().toISOString();
  const dedupeKey = String(doc.dedupeKey || '');
  let previous = null;
  if (dedupeKey) {
    const lookup = database.transaction(DB.store, 'readonly');
    previous = await dbRequest(lookup.objectStore(DB.store).index('dedupeKey').get(dedupeKey));
  }
  const record = {
    id: previous?.id || doc.id || uid('lec'),
    createdAt: previous?.createdAt || doc.createdAt || now,
    updatedAt: now,
    title: doc.title || 'محاضرة بدون عنوان',
    mode: doc.mode || 'summary',
    engine: doc.engine || 'local',
    pages: doc.source?.pages || 0,
    chars: doc.source?.chars || 0,
    fileName: doc.source?.fileName || '',
    dedupeKey,
    doc
  };
  if (doc && typeof doc === 'object') {
    doc.id = record.id;
    doc.createdAt = record.createdAt;
  }
  const tx = database.transaction(DB.store, 'readwrite');
  await dbRequest(tx.objectStore(DB.store).put(record));
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const error = new Error('DB_TX_FAILED');
      error.code = tx.error?.name === 'QuotaExceededError' ? 'DB_QUOTA' : 'DB_FAILED';
      reject(error);
    };
    tx.onabort = () => {
      const error = new Error('DB_TX_ABORTED');
      error.code = 'DB_FAILED';
      reject(error);
    };
  });
  return record;
}

export async function listLectures(limit = LIMITS.maxHistoryItems) {
  const database = await openDB();
  const tx = database.transaction(DB.store, 'readonly');
  const records = await dbRequest(tx.objectStore(DB.store).getAll());
  return records
    .filter((record) => record && record.doc)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, limit);
}

export async function getLecture(id) {
  const database = await openDB();
  const tx = database.transaction(DB.store, 'readonly');
  return dbRequest(tx.objectStore(DB.store).get(id));
}

export async function deleteLecture(id) {
  const database = await openDB();
  const tx = database.transaction(DB.store, 'readwrite');
  await dbRequest(tx.objectStore(DB.store).delete(id));
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(Object.assign(new Error('DB_DELETE_FAILED'), { code: 'DB_FAILED' }));
  });
}

export async function clearLectures() {
  const database = await openDB();
  const tx = database.transaction(DB.store, 'readwrite');
  await dbRequest(tx.objectStore(DB.store).clear());
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(Object.assign(new Error('DB_CLEAR_FAILED'), { code: 'DB_FAILED' }));
  });
}

export async function countLectures() {
  try {
    const database = await openDB();
    const tx = database.transaction(DB.store, 'readonly');
    return await dbRequest(tx.objectStore(DB.store).count());
  } catch {
    return 0;
  }
}

/* ------------------------------------------------------------------ */
/* أخطاء مفهومة                                                        */
/* ------------------------------------------------------------------ */

export function codedError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

export function friendlyError(error) {
  if (!error) return ERROR_MESSAGES.GENERIC;
  if (typeof error === 'string' && ERROR_MESSAGES[error]) return ERROR_MESSAGES[error];
  if (error.code && ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
  if (error.name === 'AbortError') return ERROR_MESSAGES.CANCELLED;
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return ERROR_MESSAGES.REC_FAILED;
  }
  if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
    return ERROR_MESSAGES.REC_FAILED;
  }
  if (error.name === 'NotSupportedError') return ERROR_MESSAGES.REC_UNSUPPORTED;
  if (error instanceof TypeError) return ERROR_MESSAGES.NETWORK;
  return ERROR_MESSAGES.GENERIC;
}

export function errorCode(error, fallback = 'GENERIC') {
  return error?.code || fallback;
}

/* ------------------------------------------------------------------ */
/* متفرقات                                                             */
/* ------------------------------------------------------------------ */

export function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(String(text));
  }
  return new Promise((resolve, reject) => {
    try {
      const area = document.createElement('textarea');
      area.value = String(text);
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (ok) resolve();
      else reject(new Error('COPY_FAILED'));
    } catch (error) {
      reject(error);
    }
  });
}

export function getBuildInfo() {
  return {
    version: getMeta('app-version', 'dev'),
    hash: getMeta('build-hash', 'dev'),
    pdfWorker: getMeta('pdf-worker', 'assets/js/pdf-worker.js'),
    isDev: getMeta('app-env', 'dev') === 'dev'
  };
}

export function nowIso() {
  return new Date().toISOString();
}

export function normalizeForSearch(text) {
  return normalizeForMatch(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined) return [];
  return [value];
}

export function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

export { LIMITS };
