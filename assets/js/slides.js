/**
 * slides.js — بناء شرائح المحاضرة السبعة بشكل حتمي من نموذج المستند.
 * أنواع الشرائح: غلاف، قسم، نقاط، تعريف، أسئلة، ملخص، خاتمة.
 */

import { ENGINE_LABELS, LIMITS, MODE_MAP } from './config.js';
import { clamp, normalizeWhitespace, splitSentences, truncate, uid } from './utils.js';

const MIN_SECONDS = LIMITS.minSlideSeconds;
const MAX_SECONDS = LIMITS.maxSlideSeconds;

export function estimateSlideDuration(text, { min = MIN_SECONDS, max = MAX_SECONDS } = {}) {
  const words = String(text || '').trim().split(/\s+/u).filter(Boolean).length;
  const seconds = 1.8 + words / 2.35;
  return Math.round(clamp(seconds, min, max) * 10) / 10;
}

function narration(text, limit = 340) {
  return truncate(normalizeWhitespace(text), limit);
}

/** التعليق كله عربي، حتى في الوضع الذي يعرض مصطلحات إنجليزية على الشريحة. */
function bilingualNarration(doc, arabicText, _englishText, limit = 520) {
  return narration(arabicText, Math.min(360, limit));
}

function makeSlide(type, data) {
  const slide = {
    id: uid('slide'),
    type,
    kicker: '',
    title: '',
    subtitle: '',
    bullets: [],
    term: '',
    definition: '',
    question: '',
    answer: '',
    english: [],
    narration: '',
    duration: MIN_SECONDS,
    ...data
  };
  if (!slide.narration) slide.narration = narration(slide.title);
  slide.duration = estimateSlideDuration(slide.narration);
  return slide;
}

function sectionBullets(section) {
  const bullets = (section.bullets || [])
    .map((bullet) => truncate(normalizeWhitespace(bullet), 260))
    .filter(Boolean);
  if (bullets.length) return bullets;
  const paragraphs = (section.paragraphs || []).join(' ');
  return splitSentences(paragraphs)
    .map((sentence) => truncate(sentence, 240))
    .filter(Boolean);
}

function sectionEnglishBullets(section) {
  return (section.bulletsEn || section.paragraphsEn || [])
    .map((item) => truncate(normalizeWhitespace(item), 240))
    .filter(Boolean);
}

function chunk(items, size) {
  const result = [];
  for (let i = 0; i < items.length; i += size) {
    const part = items.slice(i, i + size);
    if (part.length) result.push(part);
  }
  return result;
}

function buildCover(doc) {
  const modeLabel = MODE_MAP[doc.mode]?.short || 'محاضرة';
  const introByMode = {
    summary: 'نلخّص لكم أهم الأفكار بسرعة.',
    questions: 'بنمرّ على أسئلة مراجعة تغطي أهم الأفكار.',
    explain: 'نشرح الأفكار خطوة بخطوة كما جاية بالملف.',
    professor: 'نشرح المادة بأسلوب الأستاذ، مع أمثلة وأسئلة تحقق وخلاصة.',
    bilingual: 'الشرح كله بالعربي، والمصطلحات الإنجليزية نوضّحها بالعربي.',
    translate: 'النص الإنجليزي بنشرحه بالعربي، بلا ترجمة حرفية.'
  };
  return makeSlide('cover', {
    kicker: doc.subject ? `${modeLabel} • ${doc.subject.ar}` : modeLabel,
    title: doc.title,
    subtitle: doc.subtitle,
    english: [],
    meta: {
      pages: doc.source?.pages || 0,
      engine: ENGINE_LABELS[doc.engine] || ENGINE_LABELS.local,
      date: doc.createdAt
    },
    narration: bilingualNarration(
      doc,
      `أهلاً بيكم بمحاضرة «${doc.title}». ${introByMode[doc.mode] || ''}`,
      ''
    )
  });
}

function buildSectionSlides(doc, section, index) {
  const heading = section.heading || `القسم ${index + 1}`;
  const bullets = sectionBullets(section);
  const slides = [];

  const summaryLine =
    truncate(bullets[0] || (section.paragraphs || [])[0] || '', 150) ||
    'بنمرّ بالقسم هذا على الأفكار الأساسية والتفاصيل المهمة.';
  const spokenParagraphs = (section.paragraphs || [])
    .map((paragraph) => String(paragraph || '').trim())
    .filter((paragraph) => paragraph.length > 20 && /[\u0600-\u06FF]/.test(paragraph));
  const sectionNarration =
    doc.mode === 'professor' && spokenParagraphs.length
      ? `${heading}. ${spokenParagraphs.join(' ')}`
      : `نروح لـ ${heading}. ${summaryLine}`;
  slides.push(
    makeSlide('section', {
      kicker: `القسم ${index + 1}`,
      title: heading,
      subtitle: summaryLine,
      english: [],
      narration: bilingualNarration(
        doc,
        sectionNarration,
        [section.headingEn, ...(section.paragraphsEn || []).slice(0, 1)].filter(Boolean).join(' ')
      )
    })
  );

  if (bullets.length) {
    const groups = chunk(bullets, LIMITS.maxBulletsPerSlide);
    const englishGroups = chunk(sectionEnglishBullets(section), LIMITS.maxBulletsPerSlide);
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
      const group = groups[groupIndex];
      slides.push(
        makeSlide('bullets', {
          kicker: heading,
          title: groupIndex === 0 ? 'أهم النقاط' : `أهم النقاط (${groupIndex + 1})`,
          bullets: group,
          english: [],
          narration: bilingualNarration(
            doc,
            `${groupIndex === 0 ? 'أهم النقاط بـ' : 'ونكمل النقاط بـ'} ${heading}: ${group
              .slice(0, 3)
              .join('؛ ')}.`,
            ''
          )
        })
      );
    }
  }

  const definitions = (section.definitions || []).slice(0, 2);
  for (const definition of definitions) {
    slides.push(
      makeSlide('definition', {
        kicker: 'تعريف',
        title: definition.term,
        term: definition.term,
        definition: definition.definition,
        english: [],
        narration: bilingualNarration(
          doc,
          `تعريف ${definition.term}: ${truncate(definition.definition, 230)}`,
          ''
        )
      })
    );
  }

  const questions = (section.questions || []).slice(0, 2);
  for (const question of questions) {
    slides.push(
      makeSlide('questions', {
        kicker: 'سؤال مراجعة',
        title: 'سؤال',
        question: question.question,
        answer: question.answer,
        narration: `سؤال: ${truncate(question.question, 160)}. الجواب من النص: ${truncate(
          question.answer,
          190
        )}`
      })
    );
  }

  return slides;
}

function buildFallbackDefinitions(doc, count = 2) {
  const result = [];
  const terms = doc.keyTerms || [];
  for (const term of terms) {
    if (result.length >= count) break;
    const definition =
      term.gloss ||
      `مصطلح محوري بالملف، ومعناه يتبين من سياق الحديث عن «${doc.title}».`;
    result.push({ term: term.term, definition });
  }
  if (!result.length) {
    result.push({
      term: 'الفكرة المحورية',
      definition: `المحاضرة تدور حول «${doc.title}»، وتغطي أفكارها الأساسية وتطبيقاتها.`
    });
  }
  return result;
}

function buildFallbackQuestions(doc, count = 2) {
  const result = [];
  const terms = doc.keyTerms || [];
  for (const term of terms) {
    if (result.length >= count) break;
    result.push({
      question: `شمعنى «${term.term}» بسياق المحاضرة؟`,
      answer:
        term.gloss ||
        `مصطلح محوري بمحاضرة «${doc.title}»، ومعناه يتبين من السياق والأمثلة اللي بها.`
    });
  }
  if (!result.length) {
    result.push({
      question: `شهي الفكرة العامة اللي تعالجها محاضرة «${doc.title}»؟`,
      answer: `المحاضرة «${doc.title}» تغطي أفكارها الأساسية وتفاصيلها، كما جاية بالنص الأصلي.`
    });
  }
  return result;
}

function buildSummary(doc) {
  const bullets = [];
  const seen = new Set();
  const add = (value) => {
    const text = truncate(normalizeWhitespace(value), 220);
    if (!text || seen.has(text)) return;
    seen.add(text);
    bullets.push(text);
  };
  for (const term of (doc.keyTerms || []).slice(0, 4)) {
    add(term.gloss ? `«${term.term}»: ${term.gloss}` : `مفهوم «${term.term}» من محاور المحاضرة.`);
  }
  for (const section of doc.sections || []) {
    for (const bullet of sectionBullets(section).slice(0, 2)) add(bullet);
    if (bullets.length >= 6) break;
  }
  if (!bullets.length) {
    add(`محاضرة «${doc.title}» فيها أفكار أساسية تحتاج قراءة النص الكامل.`);
  }
  return makeSlide('summary', {
    kicker: 'خلاصة',
    title: 'خلاصة المحاضرة',
    bullets: bullets.slice(0, 6),
    narration: bilingualNarration(
      doc,
      `خلاصة المحاضرة: ${bullets.slice(0, 4).join('؛ ')}.`,
      ''
    )
  });
}

function buildOutro(doc) {
  return makeSlide('outro', {
    kicker: 'ختام',
    title: 'شكراً لتابعتم',
    subtitle: doc.title,
    narration: bilingualNarration(
      doc,
      `وصلنا لآخر محاضرة «${doc.title}». شكراً لتابعتم، ونشوفكم بالمرة الجاية.`,
      ''
    )
  });
}

function trimSlides(slides, maxSlides) {
  if (slides.length <= maxSlides) return slides;
  const result = [...slides];
  const protectedTypes = new Set(['cover', 'outro', 'summary']);
  const priority = ['questions', 'definition', 'bullets', 'section'];

  while (result.length > maxSlides) {
    let removed = false;
    for (const type of priority) {
      const indices = result
        .map((slide, index) => ({ slide, index }))
        .filter(({ slide }) => slide.type === type)
        .map(({ index }) => index);
      const minimum = type === 'section' ? 1 : 1;
      if (indices.length > minimum) {
        result.splice(indices[indices.length - 1], 1);
        removed = true;
        break;
      }
    }
    if (!removed) break;
  }

  // إذا بقيت الزيادة، احذف أقساماً إضافية مع إبقاء الأنواع الأساسية.
  while (result.length > maxSlides) {
    const index = result.map((slide, i) => ({ slide, i })).reverse().find(({ slide }) => !protectedTypes.has(slide.type))?.i;
    if (index === undefined) break;
    result.splice(index, 1);
  }

  return result;
}

/**
 * @param {object} doc
 * @param {{maxSlides?: number}} [options]
 * @returns {Array<object>}
 */
export function buildSlides(doc, options = {}) {
  if (!doc || !Array.isArray(doc.sections)) {
    const error = new Error('NO_DOCUMENT');
    error.code = 'GENERIC';
    throw error;
  }
  const maxSlides = clamp(options.maxSlides || LIMITS.maxSlides, 7, 60);
  const slides = [buildCover(doc)];

  const sections = doc.sections.slice(0, 6);
  sections.forEach((section, index) => {
    slides.push(...buildSectionSlides(doc, section, index));
  });

  const hasDefinition = slides.some((slide) => slide.type === 'definition');
  if (!hasDefinition) {
    for (const definition of buildFallbackDefinitions(doc, 2)) {
      slides.push(
        makeSlide('definition', {
          kicker: 'تعريف',
          title: definition.term,
          term: definition.term,
          definition: definition.definition,
          narration: `تعريف ${definition.term}: ${truncate(definition.definition, 230)}`
        })
      );
    }
  }

  const hasQuestions = slides.some((slide) => slide.type === 'questions');
  if (!hasQuestions) {
    for (const question of buildFallbackQuestions(doc, 2)) {
      slides.push(
        makeSlide('questions', {
          kicker: 'سؤال مراجعة',
          title: 'سؤال',
          question: question.question,
          answer: question.answer,
          narration: `سؤال: ${truncate(question.question, 160)}. الجواب: ${truncate(
            question.answer,
            190
          )}`
        })
      );
    }
  }

  slides.push(buildSummary(doc));
  slides.push(buildOutro(doc));

  const trimmed = trimSlides(slides, maxSlides);

  // ضمان وجود الأنواع السبعة حتى في المستندات القصيرة جداً.
  const present = new Set(trimmed.map((slide) => slide.type));
  if (!present.has('section')) {
    trimmed.splice(1, 0, makeSlide('section', {
      kicker: 'القسم الأول',
      title: doc.sections[0]?.heading || 'المحتوى',
      subtitle: 'نظرة سريعة على أفكار المحاضرة.',
      narration: 'نبدأ بنظرة سريعة على أفكار المحاضرة.'
    }));
  }
  if (!present.has('bullets')) {
    trimmed.splice(Math.min(2, trimmed.length - 2), 0, makeSlide('bullets', {
      kicker: 'أهم النقاط',
      title: 'أهم النقاط',
      bullets: ['اقرأ النص الكامل للاطلاع على التفاصيل.'],
      narration: 'أهم النقاط: اقرأ النص الكامل لو تبي التفاصيل.'
    }));
  }
  if (!present.has('definition')) {
    const definition = buildFallbackDefinitions(doc, 1)[0];
    trimmed.splice(Math.min(3, trimmed.length - 2), 0, makeSlide('definition', {
      kicker: 'تعريف',
      title: definition.term,
      term: definition.term,
      definition: definition.definition,
      narration: `تعريف ${definition.term}: ${truncate(definition.definition, 230)}`
    }));
  }
  if (!present.has('questions')) {
    const question = buildFallbackQuestions(doc, 1)[0];
    trimmed.splice(Math.min(4, trimmed.length - 2), 0, makeSlide('questions', {
      kicker: 'سؤال مراجعة',
      title: 'سؤال',
      question: question.question,
      answer: question.answer,
      narration: `سؤال: ${truncate(question.question, 160)}. الجواب من النص: ${truncate(question.answer, 190)}`
    }));
  }

  return trimmed.slice(0, Math.max(maxSlides, 7));
}

export function getSlideNarration(slide) {
  if (!slide) return '';
  if (slide.narration) return slide.narration;
  switch (slide.type) {
    case 'cover':
      return `أهلاً بيكم بمحاضرة «${slide.title}».`;
    case 'section':
      return `نروح لـ ${slide.title}.`;
    case 'bullets':
      return `${slide.title}: ${(slide.bullets || []).join('؛ ')}`;
    case 'definition':
      return `تعريف ${slide.term}: ${slide.definition}`;
    case 'questions':
      return `سؤال: ${slide.question}. الجواب من النص: ${slide.answer}`;
    case 'summary':
      return `خلاصة المحاضرة: ${(slide.bullets || []).join('؛ ')}`;
    case 'outro':
      return 'شكراً لتابعتم.';
    default:
      return slide.title || '';
  }
}

export function totalDuration(slides) {
  return (slides || []).reduce((sum, slide) => sum + (Number(slide.duration) || MIN_SECONDS), 0);
}

export function applyDurations(slides, durations) {
  (slides || []).forEach((slide, index) => {
    const value = Number(durations?.[index]);
    if (Number.isFinite(value) && value > 0) {
      slide.duration = clamp(value, MIN_SECONDS, MAX_SECONDS);
    }
  });
  return slides;
}

export function describeSlides(slides) {
  return (slides || []).map((slide, index) => ({
    index,
    type: slide.type,
    title: slide.title,
    duration: slide.duration,
    narration: getSlideNarration(slide)
  }));
}
