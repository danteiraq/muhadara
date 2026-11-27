/**
 * index.js — خادم مُحاضرة HTTP بدون أطر عمل.
 * الواجهة ثابتة على GitHub Pages؛ هذا الخادم يتولى Gemini ولهجتنا والترجمة،
 * وكل المفاتيح تأتي من متغيرات البيئة ولا تظهر في المتصفح أو المستودع.
 */

import { createServer } from 'node:http';
import { CONFIG } from './config.js';
import { analyzeText, explainText, isGeminiConfigured } from './lib/gemini.js';
import { isTtsConfigured, synthesize } from './lib/tts.js';
import { translationTargets, translateSegments } from './lib/translate.js';
import { ApiError, cleanTextInput, invalid, readJson } from './lib/util.js';

function applyCors(request, response) {
  const origin = String(request.headers.origin || '');
  if (origin && CONFIG.allowedOrigins.includes(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Access-Control-Max-Age', '600');
  }
}

function sendJson(response, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(body);
}

function sendAudio(response, audio, fileName) {
  response.writeHead(200, {
    'Content-Type': audio.contentType,
    'Content-Length': audio.bytes.length,
    'Content-Disposition': `inline; filename="${fileName}"`,
    'X-Audio-Extension': audio.extension,
    'X-TTS-Space': audio.space,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(audio.bytes);
}

function pathOf(request) {
  try {
    return new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return '/';
  }
}

const routes = {
  '/api/health': async (request, response) => {
    const gemini = isGeminiConfigured();
    const google = Boolean(CONFIG.translate.googleKey);
    sendJson(response, 200, {
      ok: true,
      service: 'muhadara-server',
      version: '1.0.0',
      services: {
        gemini: {
          configured: gemini,
          model: CONFIG.gemini.model,
          note: gemini
            ? 'قد تستخدم الطلبات المجانية لتحسين منتجات Google؛ راجع الشروط والأسعار الحالية.'
            : 'GEMINI_API_KEY غير مضبوط.'
        },
        translation: {
          gemini: gemini,
          google,
          targets: translationTargets()
        },
        tts: {
          configured: isTtsConfigured(),
          space: CONFIG.tts.space,
          endpoint: '/generate_tts_audio',
          languageId: CONFIG.tts.languageId,
          note: 'مساحة عامة على Hugging Face؛ الإتاحة والحدود قد تتغير.'
        }
      },
      limits: {
        maxTextChars: CONFIG.limits.maxTextChars,
        maxSegments: CONFIG.limits.maxSegments,
        ttsMaxChars: CONFIG.tts.maxChars
      }
    });
  },

  '/api/analyze': async (request, response) => {
    const body = await readJson(request);
    const text = cleanTextInput(body.text, CONFIG.limits.maxTextChars);
    sendJson(response, 200, await analyzeText(text));
  },

  '/api/explain': async (request, response) => {
    const body = await readJson(request);
    const text = cleanTextInput(body.text, CONFIG.limits.maxTextChars);
    const modes = new Set(['summary', 'questions', 'explain', 'professor', 'bilingual', 'translate']);
    const languages = new Set(['iraqi', 'msa', 'en']);
    if (body.mode && !modes.has(String(body.mode))) {
      throw invalid('وضع الشرح غير مدعوم.');
    }
    if (body.language && !languages.has(String(body.language))) {
      throw invalid('لغة الشرح غير مدعومة. الاختيارات: عراقية، فصحى، إنجليزية.');
    }
    sendJson(
      response,
      200,
      await explainText({
        text,
        mode: String(body.mode || 'explain'),
        language: String(body.language || 'iraqi')
      })
    );
  },

  '/api/tts': async (request, response) => {
    const body = await readJson(request);
    const text = cleanTextInput(body.text, CONFIG.tts.maxChars);
    const audio = await synthesize(text);
    sendAudio(response, audio, `muhadara-tts.${audio.extension}`);
  },

  '/api/translate': async (request, response) => {
    const body = await readJson(request);
    if (body.consent !== true) {
      throw new ApiError(
        403,
        'CONSENT_REQUIRED',
        'يلزم موافقة صريحة قبل إرسال نص الملف إلى خدمة ترجمة خارجية.',
        { retryable: false }
      );
    }
    const result = await translateSegments({
      segments: body.segments,
      source: String(body.source || 'auto'),
      target: String(body.target || 'ar'),
      engine: String(body.engine || 'gemini')
    });
    sendJson(response, 200, result);
  }
};

const server = createServer(async (request, response) => {
  const started = Date.now();
  applyCors(request, response);
  const route = pathOf(request);

  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }

  const handler = routes[route];
  if (!handler) {
    sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'المسار غير موجود.', retryable: false } });
    return;
  }
  if (request.method !== 'POST' && route !== '/api/health') {
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'الطريقة غير مسموحة.', retryable: false } });
    return;
  }

  try {
    await handler(request, response);
  } catch (error) {
    if (response.headersSent) {
      response.end();
    } else if (error instanceof ApiError) {
      sendJson(response, error.status, {
        error: {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          detail: error.detail || undefined
        }
      });
    } else {
      console.error('[error]', error?.stack || error);
      sendJson(response, 500, {
        error: { code: 'INTERNAL', message: 'خطأ غير متوقع في الخادم. أعد المحاولة.', retryable: true }
      });
    }
  } finally {
    console.log(`[${new Date().toISOString()}] ${request.method} ${route} ${response.statusCode} ${Date.now() - started}ms`);
  }
});

server.listen(CONFIG.port, CONFIG.host, () => {
  console.log(`خادم مُحاضرة جاهز على http://${CONFIG.host}:${CONFIG.port}`);
  console.log(`Gemini: ${isGeminiConfigured() ? CONFIG.gemini.model : 'غير مفعّل'} | TTS: ${CONFIG.tts.space} | Google Translate: ${CONFIG.translate.googleKey ? 'مفعّل' : 'غير مفعّل'}`);
  console.log(`المصادر المسموحة: ${CONFIG.allowedOrigins.join(', ')}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
