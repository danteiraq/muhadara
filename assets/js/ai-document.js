/**
 * ai-document.js — تحويل نتيجة Gemini إلى النموذج الموحّد `LectureDoc`.
 * كل النص المعروض يأتي من الخادم، ويُوسم صراحةً بمحرك Gemini،
 * فلا يُعرض كأنه نتيجة المحرك المحلي الاستخراجي.
 */

import { GENERAL_SUBJECT } from './config.js';
import { nowIso, truncate, uid } from './utils.js';

function lines(values, limit) {
  return (Array.isArray(values) ? values : [])
    .map((value) => String(value || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, limit);
}

/**
 * @param {object} result نتيجة /api/explain
 * @param {{title:string, text:string, range:object, mode:string, language:string, analysis?:object, fileName?:string}} meta
 */
export function buildAiDocument(result, meta) {
  const summary = lines(result?.summary, 22);
  const lecture = lines(result?.lecture, 30);
  const terms = (Array.isArray(result?.terms) ? result.terms : [])
    .map((item) => ({
      term: String(item?.term || '').replace(/\s+/g, ' ').trim(),
      definition: String(item?.definition || '').replace(/\s+/g, ' ').trim()
    }))
    .filter((item) => item.term && item.definition)
    .slice(0, 14);
  const questions = (Array.isArray(result?.questions) ? result.questions : [])
    .map((item) => ({
      question: String(item?.question || '').replace(/\s+/g, ' ').trim(),
      answer: String(item?.answer || '').replace(/\s+/g, ' ').trim(),
      explanation: String(item?.explanation || '').replace(/\s+/g, ' ').trim()
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 16);

  const sections = [];
  if (summary.length) {
    sections.push({ heading: 'الخلاصة من Gemini', paragraphs: [], bullets: summary, definitions: [], questions: [] });
  }
  if (lecture.length) {
    sections.push({ heading: 'شرح المحاضرة', paragraphs: lecture, bullets: [], definitions: terms, questions: [] });
  }
  if (questions.length) {
    sections.push({
      heading: 'أسئلة التمرين',
      paragraphs: ['الأجوبة والتفسير في نهاية المستند.'],
      bullets: [],
      definitions: [],
      questions
    });
  }
  if (!sections.length) {
    sections.push({
      heading: 'شرح المحاضرة',
      paragraphs: [truncate(String(meta?.text || ''), 600)],
      bullets: [],
      definitions: [],
      questions: []
    });
  }

  const analysis = meta?.analysis || {};
  const topic = String(analysis.topic || '').trim();
  const materialType = String(analysis.materialType || '').trim();
  const notices = [
    'هذا الشرح مولّد من Gemini عبر الخادم، وليس من المحرك المحلي الاستخراجي.',
    result?.notice || '',
    Number(result?.chunks) > 1 ? result.notice : '',
    analysis.confidence === 'low' ? 'تعريف اللغة والموضوع غير مؤكد؛ راجع النص الأصلي.' : ''
  ].filter(Boolean);

  return {
    version: 2,
    id: uid('lec'),
    title: String(result?.title || meta?.title || 'محاضرة').slice(0, 120),
    subtitle: `شرح Gemini • ${topic || materialType || 'موضوع عام'}`,
    mode: meta?.mode || 'explain',
    engine: 'gemini',
    language: meta?.language || 'iraqi',
    bilingual: meta?.mode === 'bilingual',
    subject: GENERAL_SUBJECT,
    titleEn: '',
    createdAt: nowIso(),
    source: {
      fileName: meta?.fileName || '',
      pages: Number(meta?.range?.count) || 0,
      chars: String(meta?.text || '').length,
      words: String(meta?.text || '').split(/\s+/u).filter(Boolean).length,
      language: analysis.language || 'auto'
    },
    analysis: {
      language: analysis.language || '',
      languageName: analysis.languageName || '',
      topic,
      materialType,
      confidence: analysis.confidence || 'medium',
      engine: analysis.engine || 'gemini',
      model: analysis.model || result?.model || ''
    },
    ai: {
      model: result?.model || analysis.model || '',
      chunks: Number(result?.chunks) || 1,
      language: meta?.language || 'iraqi',
      notice: result?.notice || ''
    },
    notice: notices.join(' '),
    sections,
    keyTerms: terms.map(({ term, definition }) => ({ term, gloss: definition })),
    stats: {
      sentences: summary.length + lecture.length,
      sections: sections.length,
      questions: questions.length
    }
  };
}
