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

/** يضيف جملة إنجليزية قصيرة بعد التعليق العربي في الوضع ثنائي اللغة. */
function bilingualNarration(doc, arabicText, englishText, limit = 520) {
  const arabic = narration(arabicText, Math.min(360, limit));
  if (!doc.bilingual || !englishText) return arabic;
  const remaining = Math.max(60, limit - arabic.length - 16);
  const english = narration(englishText, remaining);
  return english ? `${arabic} In English: ${english}` : arabic;
}

function englishSummary(doc) {
  const items = (doc.sections || []).flatMap((section) => section.bulletsEn || section.paragraphsEn || []);
  return items.slice(0, 4).join(' ');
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
    summary: 'نقدّم لكم ملخصاً منظماً لأهم أفكارها.',
    questions: 'نستعرض معاً أسئلة مراجعة تغطي أهم أفكارها.',
    explain: 'نقدّم شرحاً مفصلاً يغطي أفكارها خطوة بخطوة.',
    professor: 'نقدّم شرحاً أكاديمياً بأسلوب الأستاذ الجامعي، مع أمثلة وأسئلة تحقق وخلاصة.',
    bilingual: 'نشرح المادة بالعربية والإنجليزية جنباً إلى جنب، مع تحديد موضوع المحاضرة.',
    translate: 'نقدّم نسخة عربية منظمة لمحتواها.'
  };
  return makeSlide('cover', {
    kicker: doc.subject ? `${modeLabel} • ${doc.subject.ar}` : modeLabel,
    title: doc.title,
    subtitle: doc.subtitle,
    english: doc.bilingual && doc.titleEn ? [doc.titleEn] : [],
    meta: {
      pages: doc.source?.pages || 0,
      engine: ENGINE_LABELS[doc.engine] || ENGINE_LABELS.local,
      date: doc.createdAt
    },
    narration: bilingualNarration(
      doc,
      `مرحباً بكم في محاضرة «${doc.title}». ${introByMode[doc.mode] || ''}`,
      doc.titleEn ? `Welcome to this lecture on ${doc.titleEn}.` : ''
    )
  });
}

function buildSectionSlides(doc, section, index) {
  const heading = section.heading || `القسم ${index + 1}`;
  const bullets = sectionBullets(section);
  const slides = [];

  const summaryLine =
    truncate(bullets[0] || (section.paragraphs || [])[0] || '', 150) ||
    'نستعرض في هذا القسم الأفكار الأساسية والتفاصيل المهمة.';
  const spokenParagraphs = (section.paragraphs || [])
    .map((paragraph) => String(paragraph || '').trim())
    .filter((paragraph) => paragraph.length > 20);
  const sectionNarration =
    doc.mode === 'professor' && spokenParagraphs.length
      ? `${heading}. ${spokenParagraphs.join(' ')}`
      : `ننتقل إلى ${heading}. ${summaryLine}`;
  slides.push(
    makeSlide('section', {
      kicker: `القسم ${index + 1}`,
      title: heading,
      subtitle: summaryLine,
      english: doc.bilingual
        ? [section.headingEn || '', ...(section.paragraphsEn || []).slice(0, 1)].filter(Boolean)
        : [],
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
          english: doc.bilingual ? (englishGroups[groupIndex] || []).slice(0, group.length) : [],
          narration: bilingualNarration(
            doc,
            `${groupIndex === 0 ? 'أهم النقاط في' : 'وتكملة النقاط في'} ${heading}: ${group
              .slice(0, 3)
              .join('؛ ')}.`,
            (englishGroups[groupIndex] || []).slice(0, 3).join(' ')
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
        english: doc.bilingual && definition.termEn ? [definition.termEn] : [],
        narration: bilingualNarration(
          doc,
          `تعريف ${definition.term}: ${truncate(definition.definition, 230)}`,
          definition.termEn || ''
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
        narration: `سؤال: ${truncate(question.question, 160)}. الإجابة: ${truncate(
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
      `مصطلح محوري ورد في المحاضرة، ويُفهم من سياق الحديث عن «${doc.title}».`;
    result.push({ term: term.term, definition });
  }
  if (!result.length) {
    result.push({
      term: 'الفكرة المحورية',
      definition: `تدور المحاضرة حول «${doc.title}»، وتتناول أفكارها الأساسية وتطبيقاتها.`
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
      question: `ما المقصود بـ «${term.term}» في سياق المحاضرة؟`,
      answer:
        term.gloss ||
        `مصطلح محوري في محاضرة «${doc.title}»، ويُفهم من خلال السياق والأمثلة الواردة فيها.`
    });
  }
  if (!result.length) {
    result.push({
      question: `ما الفكرة العامة التي تعالجها محاضرة «${doc.title}»؟`,
      answer: `تتناول المحاضرة «${doc.title}» أفكارها الأساسية وتفاصيلها، كما وردت في النص الأصلي.`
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
    add(`محاضرة «${doc.title}» تتناول أفكاراً أساسية تحتاج إلى قراءة النص الكامل.`);
  }
  return makeSlide('summary', {
    kicker: 'خلاصة',
    title: 'خلاصة المحاضرة',
    bullets: bullets.slice(0, 6),
    narration: bilingualNarration(
      doc,
      `خلاصة المحاضرة: ${bullets.slice(0, 4).join('؛ ')}.`,
      englishSummary(doc)
    )
  });
}

function buildOutro(doc) {
  return makeSlide('outro', {
    kicker: 'ختام',
    title: 'شكراً لمتابعتكم',
    subtitle: doc.title,
    narration: bilingualNarration(
      doc,
      `بهذا نكون قد وصلنا إلى ختام محاضرة «${doc.title}». شكراً لمتابعتكم، وإلى اللقاء.`,
      doc.titleEn ? `Thank you for watching this lecture on ${doc.titleEn}.` : ''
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
          narration: `سؤال: ${truncate(question.question, 160)}. الإجابة: ${truncate(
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
      subtitle: 'نظرة عامة على أفكار المحاضرة.',
      narration: 'نبدأ بنظرة عامة على أفكار المحاضرة.'
    }));
  }
  if (!present.has('bullets')) {
    trimmed.splice(Math.min(2, trimmed.length - 2), 0, makeSlide('bullets', {
      kicker: 'أهم النقاط',
      title: 'أهم النقاط',
      bullets: ['اقرأ النص الكامل للاطلاع على التفاصيل.'],
      narration: 'أهم النقاط: اقرأ النص الكامل للاطلاع على التفاصيل.'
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
      narration: `سؤال: ${truncate(question.question, 160)}. الإجابة: ${truncate(question.answer, 190)}`
    }));
  }

  return trimmed.slice(0, Math.max(maxSlides, 7));
}

export function getSlideNarration(slide) {
  if (!slide) return '';
  if (slide.narration) return slide.narration;
  switch (slide.type) {
    case 'cover':
      return `مرحباً بكم في محاضرة «${slide.title}».`;
    case 'section':
      return `ننتقل إلى ${slide.title}.`;
    case 'bullets':
      return `${slide.title}: ${(slide.bullets || []).join('؛ ')}`;
    case 'definition':
      return `تعريف ${slide.term}: ${slide.definition}`;
    case 'questions':
      return `سؤال: ${slide.question}. الإجابة: ${slide.answer}`;
    case 'summary':
      return `خلاصة المحاضرة: ${(slide.bullets || []).join('؛ ')}`;
    case 'outro':
      return 'شكراً لمتابعتكم.';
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
