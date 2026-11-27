/**
 * tts.js — توليد الصوت العراقي عبر خادم «لهجتنا» على Hugging Face.
 * المتصفح لا يتصل بـ Hugging Face مباشرة؛ الخادم يستخدم @gradio/client،
 * ثم يرسل ملف الصوت الناتج إلى الواجهة. لا يُدمج الصوت داخل WebM.
 */

import { Client } from '@gradio/client';
import { CONFIG } from '../config.js';
import { ApiError, fetchWithTimeout, mapFetchError, withRetry } from './util.js';

const SPACE_URL = `https://${CONFIG.tts.space}.hf.space`;
const ENDPOINT = '/generate_tts_audio';

let clientPromise = null;

function statusText(status) {
  const stage = status?.stage || status?.status || '';
  const queue = Number.isFinite(status?.position) ? ` (الصف ${status.position})` : '';
  return stage ? `حالة مساحة الصوت: ${stage}${queue}` : '';
}

async function getClient() {
  if (!clientPromise) {
    clientPromise = Client.connect(CONFIG.tts.space, {
      ...(CONFIG.tts.token ? { token: CONFIG.tts.token } : {}),
      ...(process.env.TTS_STATUS !== 'off'
        ? {
            space_status: (status) => {
              const text = statusText(status);
              if (text) console.log(`[tts] ${text}`);
            }
          }
        : {})
    }).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

function audioLocation(data) {
  const value = Array.isArray(data) ? data[0] : data;
  const raw = typeof value === 'string' ? value : value?.url || value?.path || '';
  if (!raw) return '';
  try {
    return new URL(raw, SPACE_URL).href;
  } catch {
    return '';
  }
}

function extensionFrom(contentType, url) {
  if (/wav/i.test(contentType) || /\.wav/i.test(url)) return 'wav';
  if (/mpeg|mp3/i.test(contentType) || /\.mp3/i.test(url)) return 'mp3';
  if (/ogg/i.test(contentType) || /\.ogg/i.test(url)) return 'ogg';
  if (/flac/i.test(contentType) || /\.flac/i.test(url)) return 'flac';
  return 'wav';
}

async function generateOnce(text) {
  let app;
  try {
    app = await getClient();
  } catch (error) {
    clientPromise = null;
    throw mapFetchError(error, 'TTS_FAILED', 'تعذّر الاتصال بمساحة الصوت على Hugging Face.');
  }

  let prediction;
  try {
    prediction = await app.predict(ENDPOINT, [
      text,
      CONFIG.tts.languageId,
      null,
      0.5,
      0.8,
      42,
      0.5,
      1.75
    ]);
  } catch (error) {
    clientPromise = null;
    throw mapFetchError(
      error,
      'TTS_FAILED',
      'تعذّر توليد الصوت العراقي. قد تكون المساحة نائمة أو مزدحمة؛ أعد المحاولة بعد قليل.'
    );
  }

  const url = audioLocation(prediction?.data);
  if (!url) {
    throw new ApiError(502, 'TTS_FAILED', 'لم تُرجع مساحة الصوت ملفاً صوتياً. أعد المحاولة.', {
      retryable: true
    });
  }

  let audioResponse;
  try {
    audioResponse = await fetchWithTimeout(
      url,
      { headers: { Accept: 'audio/*,*/*' } },
      CONFIG.tts.timeoutMs
    );
  } catch (error) {
    throw mapFetchError(error, 'TTS_FAILED', 'تعذّر تنزيل ملف الصوت الناتج من Hugging Face.');
  }
  if (!audioResponse.ok) {
    throw new ApiError(502, 'TTS_FAILED', `تعذّر تنزيل الصوت (HTTP ${audioResponse.status}).`, {
      retryable: audioResponse.status >= 500
    });
  }

  const bytes = Buffer.from(await audioResponse.arrayBuffer());
  if (!bytes.length) {
    throw new ApiError(502, 'TTS_FAILED', 'ملف الصوت الناتج فارغ. أعد المحاولة.', { retryable: true });
  }

  return {
    bytes,
    contentType: audioResponse.headers.get('content-type') || 'audio/wav',
    extension: extensionFrom(audioResponse.headers.get('content-type') || '', url),
    space: CONFIG.tts.space,
    endpoint: ENDPOINT
  };
}

export function isTtsConfigured() {
  return Boolean(CONFIG.tts.space);
}

/** يولّد مقطعاً واحداً. الواجهة تطلب المقاطع بالترتيب وتعرض التقدم. */
export async function synthesize(text) {
  const cleaned = String(text || '').replace(/\u0000/g, '').trim();
  if (!cleaned) throw new ApiError(400, 'INVALID_INPUT', 'نص الصوت فارغ.');
  if (cleaned.length > CONFIG.tts.maxChars) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      `النص أطول من ${CONFIG.tts.maxChars} حرفاً. قسّمه إلى مقاطع أصغر.`
    );
  }
  return withRetry(() => generateOnce(cleaned), { attempts: 2, delayMs: 1500 });
}
