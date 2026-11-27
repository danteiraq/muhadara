/**
 * config.js — إعدادات خادم مُحاضرة.
 * المفاتيح تُقرأ من متغيرات البيئة فقط، ولا تُكتب في أي ملف واجهة أو مستودع.
 * ملف server/.env اختياري للعمل المحلي، وهو مستبعد من Git.
 */

import { readFileSync } from 'node:fs';

function loadLocalEnv() {
  if (process.env.MUHADARA_SKIP_ENV_FILE === '1') return;
  try {
    const content = readFileSync(new URL('./.env', import.meta.url), 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match || Object.hasOwn(process.env, match[1])) continue;
      const value = match[2].trim().replace(/^['"]|['"]$/g, '');
      if (value) process.env[match[1]] = value;
    }
  } catch {
    /* لا يوجد ملف .env؛ متغيرات البيئة من المضيف كافية. */
  }
}

loadLocalEnv();

function integer(name, fallback, min, max) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

function list(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://danteiraq.github.io'
];

export const CONFIG = Object.freeze({
  host: process.env.HOST || '0.0.0.0',
  port: integer('PORT', 8787, 1, 65535),
  allowedOrigins: list('ALLOWED_ORIGINS', defaultOrigins),
  maxBodyBytes: integer('MAX_BODY_BYTES', 2_000_000, 10_000, 20_000_000),
  gemini: Object.freeze({
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    base: (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
    timeoutMs: integer('GEMINI_TIMEOUT_MS', 120_000, 10_000, 600_000)
  }),
  translate: Object.freeze({
    googleKey: process.env.GOOGLE_TRANSLATE_API_KEY || '',
    googleBase: (process.env.GOOGLE_TRANSLATE_API_BASE || 'https://translation.googleapis.com/language/translate/v2').replace(/\/+$/, ''),
    timeoutMs: integer('TRANSLATE_TIMEOUT_MS', 60_000, 10_000, 300_000)
  }),
  tts: Object.freeze({
    space: process.env.TTS_SPACE || 'oddadmix/lahgtna-chatterbox-demo',
    token: process.env.HF_TOKEN || '',
    timeoutMs: integer('TTS_TIMEOUT_MS', 180_000, 20_000, 900_000),
    maxChars: integer('TTS_MAX_CHARS', 700, 80, 2000),
    languageId: 'iq'
  }),
  limits: Object.freeze({
    maxTextChars: 240_000,
    chunkChars: 12_000,
    maxChunks: 24,
    maxSegments: 400,
    maxSegmentChars: 1200,
    translateBatch: 16
  })
});

export const LANGUAGE_CODES = Object.freeze({
  ar: 'ar',
  'ar-iq': 'ar',
  en: 'en',
  fr: 'fr',
  de: 'de',
  es: 'es',
  tr: 'tr',
  ku: 'ku',
  fa: 'fa',
  ur: 'ur',
  hi: 'hi',
  zh: 'zh',
  ja: 'ja',
  ru: 'ru'
});

export function normalizeLanguageCode(value, fallback = 'ar') {
  const raw = String(value || '').trim().toLowerCase();
  return LANGUAGE_CODES[raw] || fallback;
}
