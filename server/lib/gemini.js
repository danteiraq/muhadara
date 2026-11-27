/**
 * gemini.js — استدعاء Gemini من الخادم فقط.
 * النص يُرسل إلى Google بعد موافقة الطالب في الواجهة. المفتاح لا يغادر الخادم.
 */

import { CONFIG } from '../config.js';
import {
  ApiError,
  asStringArray,
  chunkText,
  fetchWithTimeout,
  mapFetchError,
  parseJsonLoose,
  uniqueStrings,
  withRetry
} from './util.js';

const LANGUAGE_RULES = Object.freeze({
  iraqi:
    'اكتب كل الشرح بالعربية العراقية الواضحة والطبيعية (لهجة العراق المفهومة). لا تكتب جملاً بالفصحى المتكلفة، ولا تترك نصاً إنجليزياً إلا إذا كان مصطلحاً أصلياً بين علامتي تنصيص مع شرح عربي فوري.',
  msa: 'اكتب كل الشرح بالعربية الفصحى المبسطة والواضحة، بجمل قصيرة.',
  en: 'Write the whole explanation in simple, clear English. Keep Arabic terms only as names with a short gloss.'
});

function languageRule(language) {
  return LANGUAGE_RULES[language] || LANGUAGE_RULES.iraqi;
}

export function isGeminiConfigured() {
  return Boolean(CONFIG.gemini.apiKey);
}

async function rawGenerate(prompt, { temperature = 0.35, maxOutputTokens = 12_000 } = {}) {
  if (!isGeminiConfigured()) {
    throw new ApiError(
      503,
      'NOT_CONFIGURED',
      'خدمة Gemini غير مفعّلة على الخادم. أضف GEMINI_API_KEY في متغيرات البيئة ثم أعد تشغيل الخادم.',
      { retryable: false }
    );
  }

  const url = `${CONFIG.gemini.base}/models/${encodeURIComponent(CONFIG.gemini.model)}:generateContent`;
  let response;
  try {
    response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': CONFIG.gemini.apiKey
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens,
            responseMimeType: 'application/json'
          }
        })
      },
      CONFIG.gemini.timeoutMs
    );
  } catch (error) {
    throw mapFetchError(error, 'GEMINI_FAILED', 'تعذّر الاتصال بـ Gemini. تحقق من الإنترنت ثم أعد المحاولة.');
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(502, 'GEMINI_FAILED', 'أعاد Gemini استجابة غير مفهومة. أعد المحاولة.', { retryable: true });
  }

  if (!response.ok) {
    throw mapFetchError(
      Object.assign(new Error(body?.error?.message || `HTTP ${response.status}`), { status: response.status }),
      'GEMINI_FAILED',
      'تعذّر الحصول على نتيجة من Gemini.'
    );
  }

  const text = (body?.candidates || [])
    .flatMap((candidate) => candidate?.content?.parts || [])
    .map((part) => part?.text || '')
    .join('\n')
    .trim();

  if (!text) {
    throw new ApiError(502, 'GEMINI_FAILED', 'أعاد Gemini نتيجة فارغة. أعد المحاولة.', { retryable: true });
  }
  return text;
}

function generateJson(prompt, options) {
  return withRetry(() => rawGenerate(prompt, options), { attempts: 2, delayMs: 1200 });
}

export async function analyzeText(text) {
  const prompt = `أنت محلل مستندات. حلّل النص التالي وأعد كائناً JSON فقط بالشكل:
{"language":"ar","languageName":"العربية","topic":"موضوع قصير","materialType":"نوع المادة","confidence":"high"}

القيم المسموحة لـ language: ar, en, fr, de, es, tr, ku, fa, other.
materialType واحدة من: محاضرة أكاديمية، درس مدرسي، تقرير، بحث، دليل عملي، نص أدبي، أخرى.
لا تكتب أي شيء خارج JSON.

النص:
"""
${text.slice(0, 30_000)}
"""`;

  const data = parseJsonLoose(await generateJson(prompt, { temperature: 0.1 }));
  const allowed = new Set(['ar', 'en', 'fr', 'de', 'es', 'tr', 'ku', 'fa', 'other']);
  return {
    language: allowed.has(data?.language) ? data.language : 'other',
    languageName: String(data?.languageName || 'غير محدد').slice(0, 80),
    topic: String(data?.topic || 'موضوع عام').slice(0, 160),
    materialType: String(data?.materialType || 'أخرى').slice(0, 80),
    confidence: ['high', 'medium', 'low'].includes(data?.confidence) ? data.confidence : 'medium',
    engine: 'gemini',
    model: CONFIG.gemini.model
  };
}

const MODE_RULES = Object.freeze({
  summary: 'ركّز على ملخص منظم للنقاط الأساسية، ثم اذكر المصطلحات المهمة.',
  questions: 'ركّز على أسئلة امتحان تغطي النص، مع الإجابة الصحيحة وشرح قصير للإجابة.',
  explain: 'اكتب شرحاً تعليمياً منظماً كأنه محاضرة، مع أمثلة مبنية على النص نفسه فقط.',
  professor: 'اكتب شرح أستاذ: مقدمة قصيرة، أفكار متسلسلة، سؤال تحقق، ثم خلاصة.',
  bilingual: 'اشرح بالعربية، واذكر المصطلحات الأجنبية كأسماء فقط مع شرح عربي لكل منها.',
  translate: 'اشرح النص الأجنبي بالعربية واربط كل فكرة بالمصطلح الأصلي الوارد.'
});

function explainPrompt(chunk, { mode, language }) {
  const rule = MODE_RULES[mode] || MODE_RULES.explain;
  return `أنت أستاذ جامعي صبور. ${rule}

${languageRule(language)}

قواعد صارمة:
- استخدم الملف المرفق أدناه فقط كمصدر؛ لا تخترع معلومات خارجية.
- لا تذكر أنك ذكاء اصطناعي، ولا تكتب تعليمات أو ملاحظات جانبية.
- أعد كائناً JSON فقط بهذا الشكل بالضبط:
{"title":"عنوان قصير","summary":["نقطة","نقطة"],"lecture":["فقرة شرح","فقرة شرح"],"terms":[{"term":"مصطلح","definition":"شرح المصطلح"}],"questions":[{"question":"سؤال","answer":"الجواب الصحيح","explanation":"لماذا هذا الجواب"}]}
- summary و lecture و terms و questions مصفوفات؛ لا تستخدم كائنات بدلها.
- اجعل عدد الأسئلة من 3 إلى 6، وعدد المصطلحات من 2 إلى 6.

مصدر النص:
"""
${chunk}
"""`;
}

function normalizePart(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    title: String(data.title || '').replace(/\s+/g, ' ').trim(),
    summary: asStringArray(data.summary, 30),
    lecture: asStringArray(data.lecture, 40),
    terms: (Array.isArray(data.terms) ? data.terms : [])
      .map((item) => ({
        term: String(item?.term || '').replace(/\s+/g, ' ').trim(),
        definition: String(item?.definition || item?.meaning || '').replace(/\s+/g, ' ').trim()
      }))
      .filter((item) => item.term && item.definition),
    questions: (Array.isArray(data.questions) ? data.questions : [])
      .map((item) => ({
        question: String(item?.question || item?.q || '').replace(/\s+/g, ' ').trim(),
        answer: String(item?.answer || item?.a || '').replace(/\s+/g, ' ').trim(),
        explanation: String(item?.explanation || item?.why || '').replace(/\s+/g, ' ').trim()
      }))
      .filter((item) => item.question && item.answer)
  };
}

function mergeParts(parts) {
  const terms = new Map();
  const questions = new Map();
  for (const part of parts) {
    for (const term of part.terms) {
      const key = term.term.toLocaleLowerCase('ar').replace(/[\s\p{P}]/gu, '');
      if (key && !terms.has(key)) terms.set(key, term);
    }
    for (const question of part.questions) {
      const key = question.question.toLocaleLowerCase('ar').replace(/[\s\p{P}]/gu, '');
      if (key && !questions.has(key)) questions.set(key, question);
    }
  }
  return {
    title: parts.find((part) => part.title)?.title || '',
    summary: uniqueStrings(parts.flatMap((part) => part.summary), 18),
    lecture: uniqueStrings(parts.flatMap((part) => part.lecture), 32),
    terms: [...terms.values()].slice(0, 14),
    questions: [...questions.values()].slice(0, 16)
  };
}

export async function explainText({ text, mode = 'explain', language = 'iraqi' }) {
  const chunks = chunkText(text, CONFIG.limits.chunkChars, CONFIG.limits.maxChunks);
  if (!chunks.length) throw new ApiError(400, 'INVALID_INPUT', 'النص فارغ.');

  const results = [];
  for (let index = 0; index < chunks.length; index += 1) {
    const parsed = parseJsonLoose(await generateJson(explainPrompt(chunks[index], { mode, language })));
    results.push(normalizePart(parsed));
  }
  const merged = mergeParts(results);
  if (!merged.summary.length && !merged.lecture.length) {
    throw new ApiError(502, 'GEMINI_FAILED', 'لم يُنتج Gemini شرحاً قابلاً للاستخدام. أعد المحاولة.', {
      retryable: true
    });
  }
  return {
    ...merged,
    language,
    mode,
    engine: 'gemini',
    model: CONFIG.gemini.model,
    chunks: chunks.length,
    notice:
      chunks.length > 1
        ? `قُسّم النص إلى ${chunks.length} أجزاء، ثم جُمعت النتائج بترتيبها الأصلي.`
        : ''
  };
}

export async function translateWithGemini(segments, { source = 'auto', target = 'ar' }) {
  const list = JSON.stringify(segments);
  const prompt = `أنت مترجم أدبي دقيق. ترجم كل عنصر في المصفوفة إلى اللغة المطلوبة، واحفظ الترتيب والعدد تماماً.

اللغة المصدر: ${source === 'auto' ? 'اكتشفها تلقائياً' : source}
اللغة الهدف: ${target}
قواعد: لا تضف شروحات، لا تحذف عناصر، لا تدمج عنصرين، ولا تترجم الأسماء العلمية إلا إلى الصيغة العربية المتعارف عليها عند وجودها.
أعد مصفوفة JSON من الإنجليزية/العربية فقط بنفس عدد العناصر، هكذا: ["ترجمة 1","ترجمة 2"]

المصفوفة المطلوبة:
${list}`;

  const parsed = parseJsonLoose(await generateJson(prompt, { temperature: 0.2, maxOutputTokens: 8000 }));
  const translated = asStringArray(parsed, segments.length + 10).slice(0, segments.length);
  while (translated.length < segments.length) translated.push('');
  return translated;
}
