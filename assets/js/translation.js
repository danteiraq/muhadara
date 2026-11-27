/**
 * translation.js — وضع ترجمة PDF المستقل.
 * تُقرأ مواضع النص محلياً، ويُرسل النص فقط إلى الخادم للترجمة بعد موافقة صريحة،
 * ثم يُعاد بناء ملف PDF بالترجمة موضوعة فوق/تحت/بجانب النص الأصلي أو بدله.
 *
 *ملف PDF الأصلي لا يُرفع إلى أي جهة. الخط العربي يُرسم عبر canvas في المتصفح،
 * ثم يُدمج كصورة داخل PDF لأن خطوط pdf-lib القياسية لا تدعم الحروف العربية.
 */

import { PDFDocument, rgb } from 'pdf-lib';
import { API } from './config.js';
import { translateSegments } from './backend.js';
import { codedError } from './utils.js';

const MAX_SEGMENTS = 400;
const MAX_TRANSLATED_CHARS = 600;

function hexToRgb(hex) {
  const value = String(hex || '#111827').replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = parseInt(full, 16);
  if (!Number.isFinite(number)) return rgb(0.07, 0.08, 0.12);
  return rgb(((number >> 16) & 255) / 255, ((number >> 8) & 255) / 255, (number & 255) / 255);
}

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function makeGroup(page, items, { x, y, width, height, fontSize, text }) {
  return {
    page,
    items,
    x,
    y,
    width: Math.max(1, width),
    height: Math.max(6, height),
    fontSize: Math.max(6, fontSize),
    text: clean(text)
  };
}

function groupLines(page, items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  let current = null;
  for (const item of sorted) {
    const tolerance = Math.max(2.5, item.fontSize * 0.45);
    if (!current || Math.abs(current.y - item.y) > tolerance) {
      current = { y: item.y, items: [] };
      lines.push(current);
    }
    current.items.push(item);
  }
  const groups = [];
  for (const line of lines) {
    const left = Math.min(...line.items.map((item) => item.x));
    const right = Math.max(...line.items.map((item) => item.x + item.width));
    const fontSize = Math.max(...line.items.map((item) => item.fontSize));
    const height = Math.max(...line.items.map((item) => item.height), fontSize * 1.2);
    const text = line.items.map((item) => item.text).join('');
    const group = makeGroup(page, line.items, { x: left, y: line.y, width: right - left, height, fontSize, text });
    if (group.text) groups.push(group);
  }
  return groups;
}

function splitWords(group) {
  const out = [];
  for (const item of group.items) {
    const ratio = item.width / Math.max(1, item.text.length);
    const parts = item.text.split(/(\s+)/);
    let cursor = item.x;
    for (const part of parts) {
      if (!part) continue;
      const width = part.length * ratio;
      if (!part.trim()) {
        cursor += width;
        continue;
      }
      out.push(
        makeGroup(group.page, [item], {
          x: cursor,
          y: item.y,
          width,
          height: item.height,
          fontSize: item.fontSize,
          text: part
        })
      );
      cursor += width;
    }
  }
  return out;
}

function groupParagraphs(lines) {
  const groups = [];
  let current = null;
  for (const line of lines) {
    const close = current && current.y - line.y < Math.max(current.fontSize, line.fontSize) * 2.1;
    if (!close) {
      if (current) groups.push(current);
      current = { ...line, items: [...line.items] };
      continue;
    }
    const left = Math.min(current.x, line.x);
    const right = Math.max(current.x + current.width, line.x + line.width);
    current = {
      ...current,
      items: [...current.items, ...line.items],
      x: left,
      width: right - left,
      height: Math.max(current.height, line.height),
      fontSize: Math.max(current.fontSize, line.fontSize),
      text: `${current.text} ${line.text}`
    };
  }
  if (current) groups.push(current);
  return groups.map((group) => makeGroup(group.page, group.items, group));
}

/** يحوّل عناصر pdf.js إلى مقاطع حسب وحدة الترجمة المختارة. */
export function buildSegments(pages, unit = 'line') {
  const segments = [];
  for (const pageData of pages || []) {
    const items = (pageData.items || []).map((item) => ({ ...item, page: pageData.page }));
    if (!items.length) continue;
    const lines = groupLines(pageData.page, items);
    if (unit === 'paragraph') {
      segments.push(...groupParagraphs(lines));
    } else if (unit === 'word') {
      for (const line of lines) segments.push(...splitWords(line));
    } else {
      segments.push(...lines);
    }
  }
  return segments;
}

async function translateAll(segments, options, { signal, onProgress } = {}) {
  const usable = segments.slice(0, MAX_SEGMENTS);
  const translations = [];
  for (let index = 0; index < usable.length; index += API.translateBatch) {
    if (signal?.aborted) throw codedError('CANCELLED');
    const batch = usable.slice(index, index + API.translateBatch);
    onProgress?.({
      done: index,
      total: usable.length,
      ratio: usable.length ? index / usable.length : 0,
      message: `جارٍ ترجمة المقطع ${index + 1} من ${usable.length}…`
    });
    const result = await translateSegments({
      segments: batch.map((segment) => segment.text.slice(0, MAX_TRANSLATED_CHARS)),
      target: options.target,
      source: options.source || 'auto',
      engine: options.engine,
      signal
    });
    translations.push(...result.translations);
  }
  onProgress?.({
    done: usable.length,
    total: usable.length,
    ratio: 1,
    message: 'اكتملت الترجمة؛ جارٍ تركيب ملف PDF…'
  });
  return {
    translations,
    truncated: segments.length > usable.length,
    translatedCount: usable.length
  };
}

function canvasToBytes(canvas) {
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = String(dataUrl).split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/** رسم الترجمة على canvas ثم إدراجها في الصفحة كصورة شفافة. */
function drawTranslation(text, options, box) {
  const value = clean(text);
  if (!value || !box) return false;
  const scale = 3;
  const padding = 4;
  const direction = /^(ar|ku|fa|ur)$/i.test(options.target) ? 'rtl' : 'ltr';
  const maxLines = 2;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const family = options.font || 'Tahoma, Arial, sans-serif';
  const weight = options.weight === 'bold' ? '700' : '400';
  let size = Math.max(6, Number(options.size) || 11);
  let lines = [];
  let measuredWidth = 0;

  const layout = () => {
    ctx.font = `${weight} ${size * scale}px ${family}`;
    ctx.direction = direction;
    ctx.textAlign = direction === 'rtl' ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    lines = wrapLines(ctx, value, box.width * scale - padding * 2 * scale);
    measuredWidth = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
  };
  layout();

  if (options.smart !== false) {
    const limit = box.width * scale - padding * 2 * scale;
    if (measuredWidth > limit || lines.length > maxLines) {
      const factor = Math.max(0.45, limit / measuredWidth);
      size = Math.max(6, size * factor);
      layout();
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
      }
    }
  } else {
    lines = lines.slice(0, maxLines);
  }

  const lineHeight = size * scale * 1.32;
  const textHeight = lineHeight * lines.length;
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil((textHeight + padding * 2 * scale) / scale) * scale;
  ctx.font = `${weight} ${size * scale}px ${family}`;
  ctx.direction = direction;
  ctx.textAlign = direction === 'rtl' ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = options.color || '#111827';
  const startX = direction === 'rtl' ? canvas.width - padding * scale : padding * scale;
  lines.forEach((line, index) => {
    ctx.fillText(line, startX, padding * scale + lineHeight * (index + 1) - size * scale * 0.22);
  });

  const bytes = canvasToBytes(canvas);
  return { bytes, ratio: canvas.width / canvas.height };
}

function targetBox(segment, options, pageWidth, pageHeight) {
  const gap = Math.max(1.5, segment.fontSize * 0.16);
  let height = Math.max(segment.height * 1.25, segment.fontSize * 1.7);
  let x = segment.x;
  let y = segment.y - segment.height * 0.2;
  let width = segment.width;
  const margin = 12;

  if (options.position === 'above') {
    y = segment.y + segment.height * 0.35;
  } else if (options.position === 'below') {
    y = segment.y - segment.height - gap - height;
  } else if (options.position === 'beside') {
    x = segment.x + segment.width + gap;
    width = Math.min(segment.width, pageWidth - x - margin);
    if (width < 40) {
      x = segment.x;
      y = segment.y - segment.height - gap;
      width = segment.width;
    }
  } else {
    y = segment.y - segment.height * 0.35;
    height = Math.max(height, segment.height * 1.5);
  }

  if (y < margin) y = margin;
  if (y + height > pageHeight - margin) y = Math.max(margin, pageHeight - margin - height);
  if (x < margin) x = margin;
  if (x + width > pageWidth - margin) width = Math.max(20, pageWidth - margin - x);
  if (width < 20 || height < 6) return null;
  return { x, y, width, height };
}

/** يركّب الترجمة داخل نسخة من ملف PDF الأصلي. */
export async function buildTranslatedPdf(fileBytes, pages, translations, segments, options) {
  const pdf = await PDFDocument.load(fileBytes);
  const segmentsByPage = new Map();
  segments.forEach((segment, index) => {
    if (!segmentsByPage.has(segment.page)) segmentsByPage.set(segment.page, []);
    segmentsByPage.get(segment.page).push({ segment, index });
  });

  let spacingAdjustments = 0;
  let drawn = 0;

  for (const pageData of pages || []) {
    const page = pdf.getPage(pageData.page - 1);
    if (!page) continue;
    const { width: pageWidth, height: pageHeight } = page.getSize();
    const entries = segmentsByPage.get(pageData.page) || [];
    const sorted = [...entries].sort((a, b) => b.segment.y - a.segment.y);

    for (let position = 0; position < sorted.length; position += 1) {
      const { segment, index } = sorted[position];
      const text = translations[index];
      if (!text) continue;
      const next = sorted[position + 1]?.segment;
      const box = targetBox(segment, options, pageWidth, pageHeight);
      if (!box) continue;

      // إذا كانت المسافة بين السطرين أضيق من ارتفاع الترجمة، نضغط المساحة
      // المتاحة ونضع خلفية بيضاء، ثم نُخبر المستخدم بعدد هذه المواضع.
      if (options.position === 'below' && next) {
        const gap = Math.max(2, segment.fontSize * 0.16);
        const available = segment.y - segment.height - gap - (next.y + next.height + gap);
        if (available < box.height) {
          box.height = Math.max(10, available);
          box.y = segment.y - segment.height - gap - box.height;
          spacingAdjustments += 1;
        }
      }

      if (options.position === 'replace') {
        page.drawRectangle({
          x: Math.max(0, segment.x - 1),
          y: Math.max(0, segment.y - segment.height * 0.5),
          width: segment.width + 2,
          height: segment.height * 1.8,
          color: rgb(1, 1, 1)
        });
      } else {
        page.drawRectangle({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          color: rgb(1, 1, 1),
          opacity: 0.96
        });
      }

      const drawnText = drawTranslation(text, options, box);
      if (drawnText) {
        const image = await pdf.embedPng(drawnText.bytes);
        const imgWidth = Math.min(box.width, box.height * drawnText.ratio);
        const imgHeight = imgWidth / drawnText.ratio;
        let x = box.x;
        if (options.align === 'center') x = box.x + (box.width - imgWidth) / 2;
        else if (options.align === 'left') x = box.x;
        else x = box.x + Math.max(0, box.width - imgWidth);
        const y = box.y + Math.max(0, (box.height - imgHeight) / 2);
        page.drawImage(image, { x, y, width: imgWidth, height: imgHeight });
        drawn += 1;
      }
    }
  }

  const bytes = await pdf.save({ useObjectStreams: false });
  return { bytes, drawn, spacingAdjustments };
}

/** المسار الكامل: قراءة المواضع → ترجمة النص → تركيب PDF. */
export async function translatePdf({ file, from, to, options, extractor, signal, onProgress }) {
  const layoutResult = await extractor.layout(file, {
    from,
    to,
    signal,
    onProgress: ({ page, total }) =>
      onProgress?.({
        phase: 'read',
        page,
        total,
        message: `جارٍ قراءة صفحة ${page} من ${total} لتحديد مواضع النص…`
      })
  });

  const segments = buildSegments(layoutResult.pages, options.unit);
  if (!segments.length) throw codedError('TRANSLATE_NO_TEXT');

  const { translations, truncated, translatedCount } = await translateAll(segments, options, {
    signal,
    onProgress: ({ done, total, message }) => onProgress?.({ phase: 'translate', done, total, message })
  });

  const fileBytes = await file.arrayBuffer();
  const result = await buildTranslatedPdf(fileBytes, layoutResult.pages, translations, segments, options);
  onProgress?.({ phase: 'done', message: 'تم تجهيز ملف PDF المترجم.' });

  const notices = [];
  if (truncated) notices.push(`تُرجمت أول ${translatedCount} مقطعاً فقط لتجنّب تجاوز حد الخدمة.`);
  if (result.spacingAdjustments) {
    notices.push(
      `عالجنا المسافة الضيقة، وقلّلنا ارتفاع مساحة الترجمة وأضفنا خلفية بيضاء، في ${result.spacingAdjustments} من المواضع لتجنّب التداخل مع النص الأصلي.`
    );
  }
  return { ...result, notices };
}
