/**
 * ai.js — المحرك السحابي الاختياري عبر Pollinations (OpenAI-compatible).
 * يُرسل النص المستخرج فقط، بعد موافقة صريحة، ولا يُرسل ملف PDF أبداً.
 */

import { CLOUD, LIMITS, MODE_MAP, OLLAMA } from './config.js';
import { parseCloudDocument } from './summarize.js';
import {
  abortError,
  clamp,
  codedError,
  isAbortError,
  sleep,
  truncate
} from './utils.js';

function buildSchema() {
  return `{
  "title": "عنوان المحاضرة بالعربية",
  "titleEn": "Lecture title in English",
  "subjectAr": "المادة الدراسية بالعربية، مثل الرياضيات أو الفيزياء أو التاريخ",
  "subjectEn": "Subject name in English, e.g. Mathematics",
  "notice": "تنبيه اختياري أو null",
  "sections": [
    {
      "heading": "عنوان فرعي",
      "headingEn": "Section title in English",
      "paragraphs": ["فقرة شرح"],
      "paragraphsEn": ["The same paragraph in simple English"],
      "bullets": ["نقطة موجزة"],
      "bulletsEn": ["The same point in English"],
      "definitions": [{"term": "المصطلح", "definition": "تعريفه", "termEn": "English term"}],
      "questions": [{"question": "السؤال", "answer": "الإجابة النموذجية"}]
    }
  ],
  "keyTerms": [{"term": "المصطلح", "gloss": "مقابله أو شرحه"}]
}`;
}

export function buildCloudPrompt({ text, mode, title }) {
  const modeInfo = MODE_MAP[mode] || MODE_MAP.summary;
  const input = truncate(text, LIMITS.maxCloudChars, '…');
  return `أنت محرر أكاديمي عربي متخصص في تبسيط المحاضرات الجامعية.
المهمة: ${modeInfo.prompt}
العنوان المقترح للمحاضرة: «${truncate(title || 'محاضرة', 120)}».

قواعد صارمة:
1. تحدّد المادة الدراسية من النص (مثل الرياضيات، الفيزياء، الكيمياء، الأحياء، التاريخ، الأدب، الاقتصاد، علوم الحاسوب، القانون...)، وضع اسمها بالعربية في subjectAr وبالإنجليزية في subjectEn حتى في الأوضاع غير ثنائية اللغة. إن لم تستطع التحديد فاكتب «موضوع عام» و«General Studies».
2. اكتب كل المحتوى العربي بالفصحى السليمة، دون عامية.
3. لا تختلق معلومات أو مصادر أو أرقاماً غير موجودة في النص. إذا كان النص ناقصاً فاذكر ذلك في notice.
4. حافظ على المصطلحات العلمية الإنجليزية بين قوسين بعد مقابلها العربي عند الحاجة، مثل: «الاستدلال (Inference)».
5. أعد كائن JSON صالحاً فقط، دون أي شرح قبله أو بعده، ودون أي أقواس برمجية.
6. استخدم البنية التالية حرفياً:
${buildSchema()}
7. اجعل عدد الأقسام بين ٢ و٨، والنقاط في كل قسم بين ٢ و٨، والأسئلة في وضع الأسئلة بين ٤ و١٢ إجمالاً. ضع إجابة كل سؤال في الحقل answer.
8. في وضع «أسئلة»، اجعل الحقل questions هو الأساس، وضع الأسئلة دون إجاباتها داخل نص السؤال؛ الإجابة في الحقل المخصص.
9. في وضع «ترجمة»، ترجم النص كاملاً إلى العربية الفصحى، ولا تختصر الأفكار، وأبقِ المصطلحات الإنجليزية بين قوسين.
10. في وضع «شرح كامل»، اجعل paragraphs مفصّلة تغطي كل فكرة، وأضف خلاصة قصيرة في bullets.
11. في وضع «شرح الأستاذ»، اكتب paragraphs بجمل قصيرة ومنطوقة كأن الأستاذ يلقيها في محاضرة، واجعل لكل قسم سؤال تحقق واحداً على الأقل في questions مع إجابته، وضع الخلاصة في bullets. اجعل النص مناسبة لتحويله إلى تعليق صوتي لكل شريحة.
12. في وضع «شرح عربي وإنجليزي»، املأ titleEn وheadingEn وparagraphsEn وbulletsEn وtermEn بمقابل إنجليزي كامل ودقيق لكل فقرة ونقطة وعنوان، لا بأسماء المصطلحات فقط. اجعل الإنجليزية بسيطة وواضحة لطلاب المدارس والجامعات، وغطِّ المادة كلها باللغتين.
13. في الأوضاع الأخرى يمكنك ترك الحقول الإنجليزية فارغة أو null.
14. لا تضع أي محتوى خارج JSON.

النص المستخرج من المحاضرة:
"""
${input}
"""`;
}

function normalizeContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') return part.text || part.content || '';
        return '';
      })
      .join('\n');
  }
  if (content && typeof content === 'object') {
    if (typeof content.text === 'string') return content.text;
    try {
      return JSON.stringify(content);
    } catch {
      return '';
    }
  }
  return '';
}

function mapHttpError(status, body) {
  if (status === 429) return codedError('CLOUD_RATE');
  if (status === 401 || status === 403) return codedError('CLOUD_AUTH');
  if (status === 402) {
    const message = String(body || '').toLowerCase();
    if (message.includes('limit') || message.includes('rate')) return codedError('CLOUD_RATE');
    return codedError('CLOUD_FAILED');
  }
  if (status >= 500) return codedError('CLOUD_FAILED');
  return codedError('CLOUD_FAILED');
}

export async function generateCloudDocument({
  text,
  mode,
  title,
  source = {},
  fileName = '',
  signal,
  onStatus
}) {
  if (!text || !String(text).trim()) throw codedError('TEXT_TOO_SHORT');
  if (signal?.aborted) throw abortError();

  const originalLength = String(text).length;
  const truncated = originalLength > LIMITS.maxCloudChars;
  const prompt = buildCloudPrompt({ text, mode, title });
  const body = {
    model: CLOUD.model,
    messages: [
      {
        role: 'system',
        content:
          'أنت محرر أكاديمي عربي دقيق ومتعدد التخصصات. تتعرّف على المادة الدراسية، تلتزم بإخراج JSON صالح فقط، لا تختلق معلومات، وتكتب بالعربية الفصحى. في الوضع ثنائي اللغة تكتب مقابلاً إنجليزياً كاملاً ودقيقاً.'
      },
      { role: 'user', content: prompt }
    ],
    temperature: CLOUD.temperature,
    max_tokens: CLOUD.maxTokens,
    response_format: { type: 'json_object' }
  };

  let lastError = null;
  for (let attempt = 0; attempt <= CLOUD.maxRetries; attempt += 1) {
    if (signal?.aborted) throw abortError();
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onExternalAbort, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLOUD.timeoutMs);

    try {
      onStatus?.(
        attempt === 0
          ? 'جارٍ الاتصال بالمحرك السحابي…'
          : 'إعادة المحاولة مع المحرك السحابي…'
      );
      const response = await fetch(CLOUD.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: 'no-store',
        referrerPolicy: 'no-referrer'
      });

      if (!response.ok) {
        let errorBody = '';
        try {
          errorBody = await response.text();
        } catch {
          errorBody = '';
        }
        if (response.status >= 500 && attempt < CLOUD.maxRetries) {
          lastError = mapHttpError(response.status, errorBody);
          await sleep(CLOUD.retryDelayMs, signal);
          continue;
        }
        throw mapHttpError(response.status, errorBody);
      }

      onStatus?.('جارٍ قراءة استجابة المحرك السحابي…');
      const payload = await response.json();
      if (payload?.error) {
        const message = String(payload.error.message || payload.error || '').toLowerCase();
        if (message.includes('limit') || message.includes('rate')) throw codedError('CLOUD_RATE');
        throw codedError('CLOUD_FAILED');
      }
      const content = normalizeContent(payload?.choices?.[0]?.message?.content);
      if (!content.trim()) throw codedError('CLOUD_EMPTY');

      onStatus?.('جارٍ تنظيم الناتج…');
      const doc = parseCloudDocument(content, {
        mode,
        title,
        source,
        fileName,
        notice: truncated
          ? `تمت معالجة أول ${LIMITS.maxCloudChars.toLocaleString('ar')} حرفاً من النص لأن الملف أطول من الحد المسموح للمحرك السحابي.`
          : null
      });
      return {
        doc,
        raw: content,
        truncated,
        originalLength,
        usage: payload?.usage || null
      };
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw abortError();
      if (timedOut) {
        lastError = codedError('CLOUD_TIMEOUT');
      } else if (error?.code) {
        lastError = error;
      } else if (error instanceof TypeError) {
        lastError = codedError('CLOUD_FAILED');
      } else {
        lastError = codedError('CLOUD_FAILED');
      }
      if (attempt < CLOUD.maxRetries && lastError.code !== 'CLOUD_RATE' && lastError.code !== 'CLOUD_AUTH') {
        try {
          await sleep(CLOUD.retryDelayMs, signal);
        } catch {
          throw abortError();
        }
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw lastError || codedError('CLOUD_FAILED');
}

function ollamaEndpoint(baseUrl, path) {
  const raw = String(baseUrl || OLLAMA.defaultBase).trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw codedError('OLLAMA_BAD_URL');
  }
  if (!/^https?:$/.test(url.protocol)) throw codedError('OLLAMA_BAD_URL');
  if (
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    url.protocol === 'http:' &&
    /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)
  ) {
    throw codedError('OLLAMA_MIXED_CONTENT');
  }
  return `${url.origin}${path}`;
}

/** قراءة النماذج المتاحة في خادم Ollama المحلي. */
export async function probeOllama({ baseUrl = OLLAMA.defaultBase, signal } = {}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), OLLAMA.probeTimeoutMs);
  try {
    const response = await fetch(ollamaEndpoint(baseUrl, OLLAMA.tagsPath), {
      signal: controller.signal,
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw codedError('OLLAMA_UNREACHABLE');
    const payload = await response.json();
    const models = (Array.isArray(payload?.models) ? payload.models : [])
      .map((item) => String(item?.name || item?.model || '').trim())
      .filter(Boolean);
    return { ok: true, models, model: models[0] || '' };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw abortError();
    if (error?.code) throw error;
    throw codedError('OLLAMA_UNREACHABLE');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * توليد المستند عبر Ollama المحلي. لا يُرسل أي شيء إلى الإنترنت،
 * ويُعاد استخدام محلل الناتج نفسه المستخدم للمحرك السحابي.
 */
export async function generateOllamaDocument({
  text,
  mode,
  title,
  baseUrl = OLLAMA.defaultBase,
  model = OLLAMA.defaultModel,
  source = {},
  fileName = '',
  signal,
  onStatus
}) {
  if (!text || !String(text).trim()) throw codedError('TEXT_TOO_SHORT');
  if (signal?.aborted) throw abortError();

  const originalLength = String(text).length;
  const truncated = originalLength > LIMITS.maxCloudChars;
  const prompt = buildCloudPrompt({ text, mode, title });
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onExternalAbort, { once: true });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, OLLAMA.timeoutMs);

  try {
    onStatus?.('جارٍ الاتصال بـ Ollama…');
    const response = await fetch(ollamaEndpoint(baseUrl, OLLAMA.chatPath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model: String(model || OLLAMA.defaultModel).trim(),
        stream: false,
        format: 'json',
        messages: [
          {
            role: 'system',
            content:
              'أنت محرر أكاديمي عربي دقيق. تلتزم بإخراج كائن JSON صالح فقط، ولا تختلق معلومات، وتكتب بالعربية الفصحى.'
          },
          { role: 'user', content: prompt }
        ],
        options: { temperature: CLOUD.temperature, num_predict: CLOUD.maxTokens }
      }),
      signal: controller.signal,
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    });

    if (!response.ok) {
      let body = '';
      try {
        body = String(await response.text()).slice(0, 400);
      } catch {
        body = '';
      }
      if (response.status === 404) throw codedError('OLLAMA_FAILED');
      throw codedError('OLLAMA_FAILED');
    }

    onStatus?.('جارٍ قراءة استجابة Ollama…');
    const payload = await response.json();
    if (payload?.error) throw codedError('OLLAMA_FAILED');
    const content = normalizeContent(payload?.message?.content ?? payload?.response ?? payload);
    if (!content.trim()) throw codedError('OLLAMA_FAILED');

    onStatus?.('جارٍ تنظيم الناتج…');
    const doc = parseCloudDocument(content, {
      mode,
      title,
      source,
      fileName,
      engine: 'ollama',
      notice: truncated
        ? `تمت معالجة أول ${LIMITS.maxCloudChars.toLocaleString('ar')} حرفاً من النص لأن الملف أطول من الحد المسموح للنموذج.`
        : null
    });
    return {
      doc,
      raw: content,
      truncated,
      originalLength,
      usage: null,
      model: payload?.model || model
    };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw abortError();
    if (error?.code) throw error;
    if (timedOut) throw codedError('OLLAMA_FAILED');
    if (error instanceof TypeError) throw codedError('OLLAMA_UNREACHABLE');
    throw codedError('OLLAMA_FAILED');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * فحص خفيف للاتصال دون استهلاك حصة توليد كاملة.
 * يُستخدم فقط عند طلب المستخدم من الواجهة.
 */
export async function probeCloud({ signal } = {}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), Math.min(CLOUD.timeoutMs, 20000));
  try {
    const response = await fetch(CLOUD.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: CLOUD.model,
        messages: [{ role: 'user', content: 'أعد كلمة: جاهز' }],
        max_tokens: 8,
        temperature: 0
      }),
      signal: controller.signal,
      cache: 'no-store'
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function cloudTextLimit() {
  return clamp(LIMITS.maxCloudChars, 1000, 50000);
}
