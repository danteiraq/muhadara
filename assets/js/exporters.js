/**
 * exporters.js — تصدير المحاضرة إلى Markdown وHTML مستقل وPDF (طباعة) وJSON.
 * كل النصوص تُهرَّب قبل إدراجها في HTML؛ لا يُستخدم innerHTML مع نص غير موثوق.
 */

import { APP, ENGINE_LABELS, MODE_MAP } from './config.js';
import {
  dateStamp,
  downloadBlob,
  downloadText,
  escapeHtml,
  formatDate,
  sanitizeFileName,
  truncate
} from './utils.js';

function modeLabel(doc) {
  return MODE_MAP[doc.mode]?.short || 'محاضرة';
}

function engineLabel(doc) {
  return ENGINE_LABELS[doc.engine] || ENGINE_LABELS.local;
}

function baseName(doc) {
  return `محاضرة-${sanitizeFileName(doc.title || 'بدون عنوان')}-${dateStamp()}`;
}

function collectQuestions(doc) {
  const questions = [];
  for (const section of doc.sections || []) {
    for (const question of section.questions || []) {
      questions.push({
        ...question,
        section: section.heading || ''
      });
    }
  }
  return questions;
}

export function buildMarkdown(doc) {
  if (!doc) return '';
  const lines = [];
  lines.push(`# ${doc.title}`, '');
  if (doc.subtitle) lines.push(`> ${doc.subtitle}`, '');
  lines.push(
    `- **الوضع:** ${modeLabel(doc)}`,
    `- **المحرك:** ${engineLabel(doc)}`,
    `- **الصفحات:** ${doc.source?.pages || 0}`,
    `- **تاريخ الإنشاء:** ${formatDate(doc.createdAt)}`,
    ''
  );
  if (doc.bilingual) {
    lines.push(
      `## المادة / Subject`,
      `- **العربية:** ${doc.subject?.ar || 'موضوع عام'}`,
      `- **English:** ${doc.subject?.en || 'General Studies'}`,
      ''
    );
    if (doc.titleEn) lines.push(`> **EN title:** ${doc.titleEn}`, '');
  }
  if (doc.notice) lines.push(`> **تنبيه:** ${doc.notice}`, '');

  const questions = collectQuestions(doc);
  const questionIndex = new Map(questions.map((question, index) => [question, index + 1]));

  for (const section of doc.sections || []) {
    lines.push(`## ${section.heading || 'قسم'}`, '');
    for (const paragraph of section.paragraphs || []) {
      lines.push(paragraph, '');
    }
    for (const bullet of section.bullets || []) {
      lines.push(`- ${bullet}`);
    }
    if ((section.bullets || []).length) lines.push('');
    if (doc.bilingual) {
      if (section.headingEn) lines.push(`### ${section.headingEn}`, '');
      for (const paragraph of section.paragraphsEn || []) {
        lines.push(`**EN:** ${paragraph}`, '');
      }
      for (const bullet of section.bulletsEn || []) {
        lines.push(`- **EN:** ${bullet}`);
      }
      if ((section.bulletsEn || []).length) lines.push('');
    }
    for (const definition of section.definitions || []) {
      lines.push(`**${definition.term}:** ${definition.definition}`, '');
      if (doc.bilingual && definition.termEn) {
        lines.push(`**EN:** ${definition.termEn}`, '');
      }
    }
    for (const question of section.questions || []) {
      const number = questionIndex.get(question) || questions.length;
      lines.push(`${number}. ${question.question}`);
    }
    if ((section.questions || []).length) lines.push('');
  }

  if (questions.length) {
    lines.push('## الإجابات النموذجية', '');
    questions.forEach((question, index) => {
      lines.push(`**${index + 1}.** ${question.answer}`, '');
    });
  }

  if ((doc.keyTerms || []).length) {
    lines.push('## المصطلحات الأساسية', '');
    for (const term of doc.keyTerms) {
      lines.push(`- **${term.term}**${term.gloss ? ` — ${term.gloss}` : ''}`);
    }
    lines.push('');
  }

  lines.push('---', `أُعدّت بواسطة ${APP.name} — ${APP.tagline}`);
  return lines.join('\n');
}

export function buildPlainText(doc) {
  return buildMarkdown(doc)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/^>\s?/gm, '')
    .replace(/^---$/gm, '');
}

const EXPORT_CSS = `
:root { color-scheme: light; --ink:#0F172A; --muted:#475569; --line:#CBD5E1; --cyan:#0E7490; --violet:#6D28D9; --bg:#F8FAFC; --card:#FFFFFF; }
* { box-sizing: border-box; }
html, body { margin:0; padding:0; background:var(--bg); color:var(--ink); }
body { font-family: "Tajawal", "Segoe UI", Tahoma, Arial, sans-serif; line-height:1.9; font-size:17px; }
.doc { max-width: 900px; margin: 0 auto; padding: 48px 28px 72px; }
.brand { margin:0 0 6px; color:var(--cyan); font-weight:700; letter-spacing:.4px; font-size:14px; }
h1 { font-family: "Cairo", "Segoe UI", Tahoma, sans-serif; font-size: clamp(28px, 5vw, 44px); line-height:1.35; margin: 0 0 10px; }
h2 { font-family: "Cairo", "Segoe UI", Tahoma, sans-serif; font-size: 26px; line-height:1.5; margin: 42px 0 14px; padding-bottom: 8px; border-bottom: 2px solid var(--line); }
h3 { font-size: 20px; margin: 24px 0 8px; }
p { margin: 0 0 14px; }
.subtitle { color:var(--muted); font-size:18px; margin-bottom:18px; }
.en, .en-head { direction:ltr; text-align:left; unicode-bidi:isolate; font-family:"Segoe UI", Arial, sans-serif; }
.en { color:#0E7490; }
.en-head { color:#6D28D9; font-size:20px; margin:18px 0 8px; }
.subject-card { border:1px solid var(--line); border-radius:14px; padding:12px 16px; background:var(--card); margin:12px 0; }
.subject-card strong { color:var(--cyan); }
.meta { display:flex; flex-wrap:wrap; gap:8px; margin: 18px 0 10px; }
.chip { border:1px solid var(--line); background:var(--card); border-radius:999px; padding:4px 12px; font-size:13px; color:var(--muted); }
.notice { border:1px solid #F59E0B; background:#FFFBEB; color:#78350F; border-radius:14px; padding:14px 18px; margin:18px 0; }
.notice strong { color:#92400E; }
ul, ol { padding-inline-start: 26px; margin: 0 0 18px; }
li { margin-bottom: 8px; }
.definition { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px 18px; margin:12px 0; }
.definition strong { color:var(--violet); display:block; margin-bottom:4px; }
.definition p { margin:0; color:var(--muted); }
.questions { counter-reset: q; list-style:none; padding:0; }
.questions li { counter-increment:q; position:relative; padding:10px 44px 10px 12px; border:1px solid var(--line); border-radius:12px; background:var(--card); margin-bottom:10px; }
.questions li::before { content: counter(q); position:absolute; inset-inline-start:14px; top:10px; width:26px; height:26px; border-radius:50%; background:var(--cyan); color:#fff; display:grid; place-items:center; font-size:13px; font-weight:700; }
.answers { margin-top: 48px; padding-top: 12px; border-top: 3px double var(--line); }
.answers li { margin-bottom: 14px; }
.term-list { display:grid; gap:8px; padding:0; list-style:none; }
.term-list li { border:1px solid var(--line); border-radius:10px; padding:8px 12px; background:var(--card); }
footer { margin-top:48px; padding-top:18px; border-top:1px solid var(--line); color:var(--muted); font-size:13px; text-align:center; }
@media print {
  @page { size: A4; margin: 16mm 14mm; }
  body { background:#fff; color:#000; font-size:12pt; line-height:1.7; }
  .doc { max-width:none; padding:0; }
  .chip, .definition, .questions li, .term-list li { background:#fff; }
  h2, h3 { break-after: avoid; }
  .definition, .questions li, .notice { break-inside: avoid; }
  a { color: inherit; text-decoration: none; }
  footer { margin-top: 24px; }
}
`;

export function buildStandaloneHtml(doc) {
  if (!doc) return '';
  const h = escapeHtml;
  const questions = collectQuestions(doc);
  const questionNumbers = new Map(questions.map((question, index) => [question, index + 1]));
  const chips = [
    modeLabel(doc),
    engineLabel(doc),
    `${doc.source?.pages || 0} صفحة`,
    formatDate(doc.createdAt, false)
  ];
  if (doc.subject) chips.unshift(`${doc.subject.ar} / ${doc.subject.en}`);

  const sectionHtml = (doc.sections || [])
    .map((section) => {
      const paragraphs = (section.paragraphs || [])
        .map((paragraph) => `<p>${h(paragraph)}</p>`)
        .join('\n');
      const bullets = (section.bullets || []).length
        ? `<ul>${section.bullets.map((bullet) => `<li>${h(bullet)}</li>`).join('')}</ul>`
        : '';
      const bilingualHtml = doc.bilingual
        ? `${section.headingEn ? `<h3 class="en-head">${h(section.headingEn)}</h3>` : ''}
${(section.paragraphsEn || []).map((paragraph) => `<p class="en">${h(paragraph)}</p>`).join('\n')}
${(section.bulletsEn || []).length ? `<ul class="en">${section.bulletsEn.map((bullet) => `<li>${h(bullet)}</li>`).join('')}</ul>` : ''}`
        : '';
      const definitions = (section.definitions || []).length
        ? section.definitions
            .map(
              (definition) =>
                `<div class="definition"><strong>${h(definition.term)}</strong><p>${h(
                  definition.definition
                )}</p>${doc.bilingual && definition.termEn ? `<p class="en">${h(definition.termEn)}</p>` : ''}</div>`
            )
            .join('\n')
        : '';
      const questionsHtml = (section.questions || []).length
        ? `<h3>أسئلة</h3><ol class="questions">${section.questions
            .map((question) => `<li>${h(question.question)}</li>`)
            .join('')}</ol>`
        : '';
      return `<section><h2>${h(section.heading || 'قسم')}</h2>${paragraphs}${bullets}${bilingualHtml}${definitions}${questionsHtml}</section>`;
    })
    .join('\n');

  const answersHtml = questions.length
    ? `<section class="answers"><h2>الإجابات النموذجية</h2><ol>${questions
        .map((question) => `<li>${h(question.answer)}</li>`)
        .join('')}</ol></section>`
    : '';

  const termsHtml = (doc.keyTerms || []).length
    ? `<section><h2>المصطلحات الأساسية</h2><ul class="term-list">${doc.keyTerms
        .map(
          (term) => `<li><strong>${h(term.term)}</strong>${term.gloss ? ` — ${h(term.gloss)}` : ''}</li>`
        )
        .join('')}</ul></section>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${h(APP.name)} ${h(APP.version)}">
<title>${h(doc.title)} — ${h(APP.name)}</title>
<style>${EXPORT_CSS}</style>
</head>
<body>
<main class="doc">
<header>
<p class="brand">${h(APP.name)} · ${h(APP.tagline)}</p>
<h1>${h(doc.title)}</h1>
${doc.subtitle ? `<p class="subtitle">${h(doc.subtitle)}</p>` : ''}
${doc.bilingual ? `<div class="subject-card"><strong>${h(doc.subject?.ar || 'موضوع عام')} / ${h(doc.subject?.en || 'General Studies')}</strong>${doc.titleEn ? `<p class="en">${h(doc.titleEn)}</p>` : ''}</div>` : ''}
<div class="meta">${chips.map((chip) => `<span class="chip">${h(chip)}</span>`).join('')}</div>
</header>
${doc.notice ? `<div class="notice" role="note"><strong>تنبيه:</strong> ${h(doc.notice)}</div>` : ''}
${sectionHtml}
${termsHtml}
${answersHtml}
<footer>أُعدّت بواسطة ${h(APP.name)} — ${h(APP.tagline)} · ${h(formatDate(doc.createdAt))}</footer>
</main>
</body>
</html>`;
}

export function buildJson(doc) {
  return JSON.stringify(
    {
      app: APP.name,
      version: APP.version,
      exportedAt: new Date().toISOString(),
      document: doc
    },
    null,
    2
  );
}

export function exportMarkdown(doc) {
  const content = buildMarkdown(doc);
  downloadText(content, `${baseName(doc)}.md`, 'text/markdown;charset=utf-8');
  return content;
}

export function exportHtml(doc) {
  const content = buildStandaloneHtml(doc);
  downloadText(content, `${baseName(doc)}.html`, 'text/html;charset=utf-8');
  return content;
}

export function exportJson(doc) {
  const content = buildJson(doc);
  downloadText(content, `${baseName(doc)}.json`, 'application/json;charset=utf-8');
  return content;
}

export function printDocument(doc) {
  const html = buildStandaloneHtml(doc);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open('', '_blank');
  if (!win) {
    URL.revokeObjectURL(url);
    const error = new Error('POPUP_BLOCKED');
    error.code = 'GENERIC';
    throw error;
  }
  let printed = false;
  const doPrint = () => {
    if (printed) return;
    printed = true;
    try {
      win.focus();
      win.print();
    } catch {
      /* المتصفح قد يمنع الطباعة التلقائية */
    }
  };
  try {
    win.document.title = `${doc.title} — ${APP.name}`;
    win.location.href = url;
    win.addEventListener('load', () => setTimeout(doPrint, 450), { once: true });
    setTimeout(doPrint, 1600);
  } catch {
    URL.revokeObjectURL(url);
    throw Object.assign(new Error('PRINT_FAILED'), { code: 'GENERIC' });
  }
  setTimeout(() => URL.revokeObjectURL(url), 90000);
  return true;
}

export function copyMarkdown(doc) {
  return buildMarkdown(doc);
}

export function fileBaseName(doc) {
  return baseName(doc);
}

export function summaryLine(doc) {
  return truncate(
    `${modeLabel(doc)} · ${engineLabel(doc)} · ${doc.source?.pages || 0} صفحة`,
    120
  );
}
