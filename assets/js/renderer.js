/**
 * renderer.js — محرك رسم الشرائح على Canvas بدقة 1920×1080.
 * الرسم حتمي: الناتج عند الزمن t نفسه يكون نفسه في كل مرة، وهو ما يضمن
 * تزامن الصوت والصورة أثناء التسجيل.
 */

import { FONT_STACK, SLIDE } from './config.js';
import { clamp, formatDate, hashString, mulberry32, truncate } from './utils.js';

const W = SLIDE.width;
const H = SLIDE.height;
const M = SLIDE.marginX;
const RIGHT = W - M;
const LEFT = M;
const TOP = SLIDE.contentTop;
const BOTTOM = SLIDE.contentBottom;
const CONTENT_WIDTH = RIGHT - LEFT;
const TRANSITION = SLIDE.transitionSeconds;

const PALETTES = {
  dark: {
    base: '#0B1026',
    base2: '#1E1B4B',
    text: '#F8FAFC',
    soft: '#DDE4FF',
    muted: '#A9B4D0',
    cyan: '#22D3EE',
    violet: '#A78BFA',
    cyanDeep: '#0891B2',
    violetDeep: '#7C3AED',
    card: 'rgba(24, 25, 66, 0.62)',
    cardStrong: 'rgba(15, 20, 52, 0.82)',
    border: 'rgba(167, 139, 250, 0.30)',
    borderCyan: 'rgba(34, 211, 238, 0.38)',
    track: 'rgba(226, 232, 240, 0.14)',
    glow: 'rgba(34, 211, 238, 0.20)',
    shadow: 'rgba(2, 6, 23, 0.55)'
  },
  light: {
    base: '#F1F5F9',
    base2: '#E0E7FF',
    text: '#0F172A',
    soft: '#1E293B',
    muted: '#475569',
    cyan: '#0E7490',
    violet: '#6D28D9',
    cyanDeep: '#155E75',
    violetDeep: '#5B21B6',
    card: 'rgba(255, 255, 255, 0.78)',
    cardStrong: 'rgba(255, 255, 255, 0.92)',
    border: 'rgba(109, 40, 217, 0.20)',
    borderCyan: 'rgba(14, 116, 144, 0.28)',
    track: 'rgba(15, 23, 42, 0.12)',
    glow: 'rgba(14, 116, 144, 0.14)',
    shadow: 'rgba(15, 23, 42, 0.12)'
  }
};

function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, width, height, radius, fillStyle) {
  roundRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, width, height, radius, strokeStyle, lineWidth = 2) {
  roundRectPath(ctx, x, y, width, height, radius);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function rotateDepth(x, y, z, ax, ay) {
  const cosY = Math.cos(ay);
  const sinY = Math.sin(ay);
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;
  const cosX = Math.cos(ax);
  const sinX = Math.sin(ax);
  return {
    x: x1,
    y: y * cosX - z1 * sinX,
    z: y * sinX + z1 * cosX
  };
}

function projectDepth(x, y, z, cx, cy, scale, perspective = 3.6) {
  const factor = perspective / Math.max(0.5, perspective - z);
  return { x: cx + x * scale * factor, y: cy + y * scale * factor, z, factor };
}

function splitParagraphs(text) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function wrapText(ctx, text, maxWidth) {
  const paragraphs = splitParagraphs(text);
  const output = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/u).filter(Boolean);
    if (!words.length) continue;
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) output.push(line);
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }
      // كلمة طويلة جداً: نقسمها حرفاً حرفاً.
      let chunk = '';
      for (const char of word) {
        if (ctx.measureText(chunk + char).width > maxWidth && chunk) {
          output.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      line = chunk;
    }
    if (line) output.push(line);
  }
  return output.length ? output : [''];
}

function ellipsizeLine(ctx, line, maxWidth) {
  let value = String(line || '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  const ellipsis = '…';
  while (value.length > 1 && ctx.measureText(value + ellipsis).width > maxWidth) {
    value = value.slice(0, -1);
  }
  return `${value.trim()}${ellipsis}`;
}

function fontString(weight, size, family) {
  return `${weight} ${size}px ${family}`;
}

/**
 * يختار أكبر حجم خط يتناسب مع المساحة، ثم يقصّ الأسطر الزائدة عند الحاجة.
 */
export function fitText(
  ctx,
  text,
  {
    maxWidth,
    maxHeight,
    maxFont = 64,
    minFont = 22,
    weight = 700,
    family = FONT_STACK.heading,
    lineHeight = 1.38,
    maxLines = 0,
    step = 2
  }
) {
  const value = String(text || '').trim();
  if (!value) {
    return { fontSize: maxFont, lines: [], lineHeight: maxFont * lineHeight, height: 0 };
  }
  let fallback = null;
  for (let size = maxFont; size >= minFont; size -= step) {
    ctx.font = fontString(weight, size, family);
    const lines = wrapText(ctx, value, maxWidth);
    const lh = size * lineHeight;
    const limit = maxLines || Math.max(1, Math.floor(maxHeight / lh));
    if (lines.length <= limit && lines.length * lh <= maxHeight + 0.5) {
      return { fontSize: size, lines, lineHeight: lh, height: lines.length * lh };
    }
    fallback = { fontSize: size, lines, lineHeight: lh, height: lines.length * lh };
  }
  const size = minFont;
  ctx.font = fontString(weight, size, family);
  let lines = wrapText(ctx, value, maxWidth);
  const lh = size * lineHeight;
  const limit = maxLines || Math.max(1, Math.floor(maxHeight / lh));
  if (lines.length > limit) {
    lines = lines.slice(0, limit);
    if (lines.length) lines[lines.length - 1] = ellipsizeLine(ctx, lines[lines.length - 1], maxWidth);
  }
  return { fontSize: size, lines, lineHeight: lh, height: lines.length * lh };
}

function fitBullets(
  ctx,
  bullets,
  { maxWidth, maxHeight, maxFont = 42, minFont = 18, maxBullets = 6, english = [] }
) {
  const items = (bullets || []).slice(0, maxBullets).map((bullet) => String(bullet || '').trim()).filter(Boolean);
  if (!items.length) {
    return { fontSize: maxFont, items: [], totalHeight: 0, gap: 18, padding: 26 };
  }
  let best = null;
  for (let size = maxFont; size >= minFont; size -= 2) {
    const gap = size > 34 ? 18 : 12;
    const padding = size > 34 ? 24 : 16;
    const textWidth = maxWidth - padding * 2 - 56;
    const enSize = Math.max(14, Math.round(size * 0.62));
    const measured = items.map((item, index) => {
      ctx.font = fontString(500, size, FONT_STACK.body);
      const lines = wrapText(ctx, item, textWidth);
      const lineHeight = size * 1.46;
      const englishText = String(english[index] || '').trim();
      ctx.font = fontString(500, enSize, FONT_STACK.body);
      const englishLines = englishText ? wrapText(ctx, englishText, textWidth) : [];
      const englishLineHeight = enSize * 1.3;
      const extra = englishLines.length ? englishLines.length * englishLineHeight + 6 : 0;
      return {
        lines,
        lineHeight,
        englishLines,
        englishFontSize: enSize,
        englishLineHeight,
        height: lines.length * lineHeight + extra
      };
    });
    const totalHeight =
      measured.reduce((sum, item) => sum + item.height + padding * 2, 0) + gap * (measured.length - 1);
    best = { fontSize: size, items: measured, totalHeight, gap, padding };
    if (totalHeight <= maxHeight) return best;
  }

  // حتى عند أصغر حجم قد لا تتسع كل الأسطر؛ نقصّها مع علامة حذف
  // بدلاً من تجاوز حدود الشريحة.
  if (best && best.totalHeight > maxHeight) {
    const count = best.items.length;
    const perItem = (maxHeight - best.gap * (count - 1)) / count;
    const allowedLines = Math.max(
      1,
      Math.floor((perItem - best.padding * 2) / (best.fontSize * 1.46))
    );
    const textWidth = maxWidth - best.padding * 2 - 56;
    ctx.font = fontString(500, best.fontSize, FONT_STACK.body);
    best.items = best.items.map((item) => {
      const lines = item.lines.slice(0, allowedLines);
      if (item.lines.length > allowedLines && lines.length) {
        lines[lines.length - 1] = ellipsizeLine(ctx, lines[lines.length - 1], textWidth);
      }
      const englishLines = item.englishLines.slice(0, 2);
      const extra = englishLines.length
        ? englishLines.length * item.englishLineHeight + 6
        : 0;
      return {
        ...item,
        lines,
        englishLines,
        height: lines.length * item.lineHeight + extra
      };
    });
    best.totalHeight =
      best.items.reduce((sum, item) => sum + item.height + best.padding * 2, 0) +
      best.gap * (best.items.length - 1);
  }
  return best;
}

function fitTitle(ctx, slide, maxWidth = CONTENT_WIDTH, maxHeight = 180, maxFont = 62) {
  return fitText(ctx, slide.title, {
    maxWidth,
    maxHeight,
    maxFont,
    minFont: 28,
    weight: 700,
    family: FONT_STACK.heading,
    lineHeight: 1.3,
    maxLines: 3
  });
}

export class SlideRenderer {
  constructor(canvas, { theme = 'dark', reducedMotion = false } = {}) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('CANVAS_REQUIRED');
    }
    this.canvas = canvas;
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.theme = theme === 'light' ? 'light' : 'dark';
    this.reducedMotion = Boolean(reducedMotion);
    this.slides = [];
    this.layouts = [];
    this.starts = [];
    this.duration = 0;
    this.meta = { title: '', mode: '' };
    this.fontsReady = false;
    this._random = mulberry32(hashString('muhadara-aurora'));
    this.particles = Array.from({ length: 34 }, (_, index) => ({
      x: this._random(),
      y: this._random(),
      size: 1 + this._random() * 3.2,
      speed: 0.2 + this._random() * 0.7,
      phase: this._random() * Math.PI * 2,
      hue: index % 3
    }));
    this.drawPlaceholder();
  }

  async init() {
    await this.loadFonts();
    return this;
  }

  async loadFonts() {
    if (this.fontsReady) return true;
    if (typeof document === 'undefined' || !document.fonts) {
      this.fontsReady = true;
      return false;
    }
    const loads = [
      '700 96px Cairo',
      '800 96px Cairo',
      '600 48px Cairo',
      '700 48px Cairo',
      '500 40px Tajawal',
      '700 40px Tajawal',
      '400 40px Tajawal'
    ];
    try {
      await Promise.race([
        Promise.allSettled(loads.map((font) => document.fonts.load(font, 'أبجد هوز حطي كلمن'))),
        new Promise((resolve) => setTimeout(resolve, 4500))
      ]);
      await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]);
    } catch {
      /* الخطوط الاحتياطية تعمل */
    }
    this.fontsReady = true;
    return true;
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
  }

  setReducedMotion(value) {
    this.reducedMotion = Boolean(value);
  }

  setMeta(meta = {}) {
    this.meta = { ...this.meta, ...meta };
  }

  setSlides(slides, { meta } = {}) {
    this.slides = Array.isArray(slides) ? slides : [];
    if (meta) this.setMeta(meta);
    this.starts = [];
    let cursor = 0;
    for (const slide of this.slides) {
      this.starts.push(cursor);
      cursor += Math.max(0.1, Number(slide.duration) || 3.2);
    }
    this.duration = cursor;
    this.layouts = this.slides.map((slide) => this.layoutSlide(slide));
    this.drawAt(0);
  }

  get slideCount() {
    return this.slides.length;
  }

  getTimeline() {
    return this.slides.map((slide, index) => ({
      index,
      start: this.starts[index],
      end: this.starts[index] + (Number(slide.duration) || 0),
      duration: Number(slide.duration) || 0,
      type: slide.type,
      title: slide.title
    }));
  }

  getStartTime(index) {
    return this.starts[clamp(index, 0, Math.max(0, this.starts.length - 1))] || 0;
  }

  getSlideIndexAt(time) {
    if (!this.slides.length) return 0;
    const value = clamp(time, 0, this.duration);
    let low = 0;
    let high = this.slides.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high + 1) / 2);
      if (this.starts[mid] <= value) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  get palette() {
    return PALETTES[this.theme] || PALETTES.dark;
  }

  drawPlaceholder() {
    const ctx = this.ctx;
    const palette = this.palette;
    ctx.save();
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = palette.muted;
    ctx.font = fontString(600, 46, FONT_STACK.heading);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText('ستظهر الشرائح بعد معالجة المحاضرة', W / 2, H / 2);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* التخطيط                                                             */
  /* ------------------------------------------------------------------ */

  layoutSlide(slide) {
    const ctx = this.ctx;
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textBaseline = 'top';
    try {
      switch (slide.type) {
        case 'cover':
          return this.layoutCover(slide);
        case 'section':
          return this.layoutSection(slide);
        case 'definition':
          return this.layoutDefinition(slide);
        case 'questions':
          return this.layoutQuestions(slide);
        case 'summary':
          return this.layoutBullets(slide, true);
        case 'outro':
          return this.layoutOutro(slide);
        case 'bullets':
        default:
          return this.layoutBullets(slide, false);
      }
    } finally {
      ctx.restore();
    }
  }

  layoutCover(slide) {
    const ctx = this.ctx;
    const title = fitText(ctx, slide.title, {
      maxWidth: 1500,
      maxHeight: 320,
      maxFont: 108,
      minFont: 46,
      weight: 800,
      family: FONT_STACK.heading,
      lineHeight: 1.24,
      maxLines: 4
    });
    const subtitle = fitText(ctx, slide.subtitle || '', {
      maxWidth: 1200,
      maxHeight: 130,
      maxFont: 42,
      minFont: 22,
      weight: 500,
      family: FONT_STACK.body,
      lineHeight: 1.55,
      maxLines: 3
    });
    const kicker = fitText(ctx, slide.kicker || 'محاضرة', {
      maxWidth: 520,
      maxHeight: 56,
      maxFont: 30,
      minFont: 22,
      weight: 700,
      family: FONT_STACK.body,
      lineHeight: 1.2,
      maxLines: 1
    });
    return { type: 'cover', title, subtitle, kicker, meta: slide.meta || {}, english: slide.english || [] };
  }

  layoutSection(slide) {
    const ctx = this.ctx;
    const title = fitText(ctx, slide.title, {
      maxWidth: 1300,
      maxHeight: 300,
      maxFont: 92,
      minFont: 40,
      weight: 800,
      family: FONT_STACK.heading,
      lineHeight: 1.24,
      maxLines: 3
    });
    const subtitle = fitText(ctx, slide.subtitle || '', {
      maxWidth: 1250,
      maxHeight: 220,
      maxFont: 42,
      minFont: 22,
      weight: 500,
      family: FONT_STACK.body,
      lineHeight: 1.55,
      maxLines: 4
    });
    return { type: 'section', title, subtitle, kicker: slide.kicker || '', english: slide.english || [] };
  }

  layoutBullets(slide, isSummary) {
    const ctx = this.ctx;
    const title = fitTitle(ctx, slide, CONTENT_WIDTH, 150, isSummary ? 62 : 58);
    const titleBottom = TOP + title.height + (title.height ? 40 : 0);
    const available = BOTTOM - titleBottom;
    const bullets = fitBullets(ctx, slide.bullets || [], {
      maxWidth: CONTENT_WIDTH,
      maxHeight: available,
      maxFont: isSummary ? 44 : 42,
      minFont: 20,
      maxBullets: 6,
      english: slide.english || []
    });
    return {
      type: isSummary ? 'summary' : 'bullets',
      title,
      bullets,
      kicker: slide.kicker || '',
      isSummary
    };
  }

  layoutDefinition(slide) {
    const ctx = this.ctx;
    const term = fitText(ctx, slide.term || slide.title, {
      maxWidth: 1450,
      maxHeight: 190,
      maxFont: 78,
      minFont: 34,
      weight: 800,
      family: FONT_STACK.heading,
      lineHeight: 1.28,
      maxLines: 2
    });
    const definition = fitText(ctx, slide.definition || '', {
      maxWidth: 1450,
      maxHeight: 300,
      maxFont: 44,
      minFont: 20,
      weight: 500,
      family: FONT_STACK.body,
      lineHeight: 1.6,
      maxLines: 6
    });
    return {
      type: 'definition',
      term,
      definition,
      kicker: slide.kicker || 'تعريف',
      english: slide.english || []
    };
  }

  layoutQuestions(slide) {
    const ctx = this.ctx;
    const question = fitText(ctx, slide.question || slide.title, {
      maxWidth: 1420,
      maxHeight: 220,
      maxFont: 52,
      minFont: 24,
      weight: 700,
      family: FONT_STACK.heading,
      lineHeight: 1.4,
      maxLines: 4
    });
    const answer = fitText(ctx, slide.answer || '', {
      maxWidth: 1420,
      maxHeight: 250,
      maxFont: 38,
      minFont: 20,
      weight: 500,
      family: FONT_STACK.body,
      lineHeight: 1.6,
      maxLines: 6
    });
    return { type: 'questions', question, answer, kicker: slide.kicker || 'سؤال مراجعة' };
  }

  layoutOutro(slide) {
    const ctx = this.ctx;
    const title = fitText(ctx, slide.title || 'شكراً لمتابعتكم', {
      maxWidth: 1300,
      maxHeight: 240,
      maxFont: 104,
      minFont: 44,
      weight: 800,
      family: FONT_STACK.heading,
      lineHeight: 1.24,
      maxLines: 2
    });
    const subtitle = fitText(ctx, slide.subtitle || '', {
      maxWidth: 1100,
      maxHeight: 140,
      maxFont: 40,
      minFont: 22,
      weight: 500,
      family: FONT_STACK.body,
      lineHeight: 1.55,
      maxLines: 3
    });
    return { type: 'outro', title, subtitle, kicker: slide.kicker || 'ختام' };
  }

  /* ------------------------------------------------------------------ */
  /* الرسم                                                               */
  /* ------------------------------------------------------------------ */

  drawAt(time) {
    const ctx = this.ctx;
    const palette = this.palette;
    const value = clamp(Number(time) || 0, 0, this.duration || 0);
    if (!this.slides.length) {
      this.drawPlaceholder();
      return;
    }

    const index = this.getSlideIndexAt(value);
    const local = value - this.starts[index];
    const transition = this.reducedMotion ? 0 : TRANSITION;
    const progress = transition > 0 ? clamp(local / transition, 0, 1) : 1;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    this.drawAurora(ctx, value, palette);

    if (index > 0 && progress < 1) {
      const previous = this.slides[index - 1];
      const previousLayout = this.layouts[index - 1];
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.translate(0, -progress * 26);
      this.drawSlideContent(ctx, previous, previousLayout, 1, index - 1);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = progress;
      ctx.translate(0, (1 - progress) * 26);
      this.drawSlideContent(ctx, this.slides[index], this.layouts[index], 1, index);
      ctx.restore();
    } else {
      this.drawSlideContent(ctx, this.slides[index], this.layouts[index], 1, index);
    }

    this.drawChrome(ctx, value, index, palette);
    ctx.restore();
  }

  drawAurora(ctx, time, palette) {
    const t = this.reducedMotion ? 0 : time;
    ctx.save();
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, W, H);

    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, palette.base);
    gradient.addColorStop(1, palette.base2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    const blobs = [
      { x: 0.18, y: 0.22, r: 0.55, color: palette.violetDeep, speed: 0.09, phase: 0.2 },
      { x: 0.78, y: 0.18, r: 0.48, color: palette.cyanDeep, speed: 0.11, phase: 1.7 },
      { x: 0.62, y: 0.82, r: 0.58, color: palette.violet, speed: 0.07, phase: 3.2 },
      { x: 0.12, y: 0.86, r: 0.42, color: palette.cyan, speed: 0.12, phase: 4.6 }
    ];

    ctx.globalCompositeOperation = this.theme === 'dark' ? 'lighter' : 'source-over';
    for (const blob of blobs) {
      const cx = (blob.x + Math.sin(t * blob.speed + blob.phase) * 0.045) * W;
      const cy = (blob.y + Math.cos(t * blob.speed * 0.8 + blob.phase) * 0.05) * H;
      const radius = blob.r * W;
      const radial = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      const alpha = this.theme === 'dark' ? 0.38 : 0.22;
      radial.addColorStop(0, this.withAlpha(blob.color, alpha));
      radial.addColorStop(0.55, this.withAlpha(blob.color, alpha * 0.35));
      radial.addColorStop(1, this.withAlpha(blob.color, 0));
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';

    // منظور ثلاثي الأبعاد خفيف خلف المحتوى.
    this.drawDepthScene(ctx, t, palette);

    // جزيئات بطيئة.
    ctx.save();
    for (const particle of this.particles) {
      const x = ((particle.x * W + t * particle.speed * 14) % (W + 80)) - 40;
      const y = ((particle.y * H + Math.sin(t * 0.18 + particle.phase) * 18 + H) % H);
      const color =
        particle.hue === 0 ? palette.cyan : particle.hue === 1 ? palette.violet : palette.soft;
      ctx.globalAlpha = this.theme === 'dark' ? 0.24 : 0.16;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // توهج علوي وهامش داكن.
    const topGlow = ctx.createRadialGradient(W * 0.82, -H * 0.1, 0, W * 0.82, -H * 0.1, W * 0.75);
    topGlow.addColorStop(0, this.withAlpha(palette.cyan, this.theme === 'dark' ? 0.18 : 0.1));
    topGlow.addColorStop(1, this.withAlpha(palette.cyan, 0));
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, W, H);

    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.72);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, this.theme === 'dark' ? 'rgba(2, 6, 23, 0.42)' : 'rgba(15, 23, 42, 0.06)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
  }

  drawDepthScene(ctx, time, palette) {
    ctx.save();
    const horizon = H * 0.6;
    const centerX = W * 0.5;
    const gridAlpha = this.theme === 'dark' ? 0.07 : 0.055;

    ctx.lineWidth = 1.2;
    ctx.strokeStyle = this.withAlpha(palette.violet, gridAlpha);
    for (let index = -12; index <= 12; index += 1) {
      ctx.beginPath();
      ctx.moveTo(centerX + index * (W / 9), H + 10);
      ctx.lineTo(centerX + index * (W / 42), horizon);
      ctx.stroke();
    }
    for (let row = 1; row <= 8; row += 1) {
      const ratio = row / 8;
      const y = horizon + Math.pow(ratio, 2.15) * (H - horizon);
      ctx.strokeStyle = this.withAlpha(
        row % 2 ? palette.violet : palette.cyan,
        gridAlpha * (0.5 + ratio * 0.7)
      );
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // مجسم سلكي دوّار يمنح الشرائح عمقاً حقيقياً دون إزعاج النص.
    const ax = 0.42 + Math.sin(time * 0.045) * 0.08;
    const ay = time * 0.075;
    const cx = W * 0.82;
    const cy = H * 0.32;
    const scale = 250;
    const cube = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
    ].map(([x, y, z]) => {
      const spun = rotateDepth(x, y, z, ax, ay);
      return projectDepth(spun.x, spun.y, spun.z, cx, cy, scale);
    });
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    ctx.lineWidth = 2;
    for (const [a, b] of edges) {
      const depth = (cube[a].z + cube[b].z + 2) / 4;
      ctx.strokeStyle = this.withAlpha(palette.cyan, 0.08 + depth * 0.16);
      ctx.beginPath();
      ctx.moveTo(cube[a].x, cube[a].y);
      ctx.lineTo(cube[b].x, cube[b].y);
      ctx.stroke();
    }
    for (const point of cube) {
      if (point.z < 0) continue;
      ctx.fillStyle = this.withAlpha(palette.violet, 0.14 + point.z * 0.16);
      ctx.beginPath();
      ctx.arc(point.x, point.y, 2 + point.z * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  withAlpha(hex, alpha) {
    const value = String(hex || '#000000').replace('#', '');
    const full =
      value.length === 3
        ? value
            .split('')
            .map((char) => char + char)
            .join('')
        : value;
    const r = Number.parseInt(full.slice(0, 2), 16) || 0;
    const g = Number.parseInt(full.slice(2, 4), 16) || 0;
    const b = Number.parseInt(full.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  drawSlideContent(ctx, slide, layout, alpha = 1, index = 0) {
    const palette = this.palette;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.direction = 'rtl';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'right';

    switch (layout.type) {
      case 'cover':
        this.drawCover(ctx, slide, layout, palette, index);
        break;
      case 'section':
        this.drawSection(ctx, slide, layout, palette, index);
        break;
      case 'definition':
        this.drawDefinition(ctx, slide, layout, palette, index);
        break;
      case 'questions':
        this.drawQuestions(ctx, slide, layout, palette, index);
        break;
      case 'outro':
        this.drawOutro(ctx, slide, layout, palette, index);
        break;
      case 'summary':
      case 'bullets':
      default:
        this.drawBullets(ctx, slide, layout, palette, index);
        break;
    }
    ctx.restore();
  }

  drawTopBar(ctx, kicker, palette, index = 0) {
    // الشعار أعلى اليمين.
    this.drawLogo(ctx, RIGHT - 58, 50, 58);
    if (kicker) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = fontString(700, 26, FONT_STACK.body);
      ctx.fillStyle = palette.cyan;
      ctx.fillText(truncate(kicker, 54), RIGHT - 78, 79);
      ctx.restore();
    }

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = fontString(600, 24, FONT_STACK.body);
    ctx.fillStyle = palette.muted;
    const count = this.slides.length || 1;
    ctx.fillText(
      `${String(clamp(index, 0, count - 1) + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`,
      LEFT,
      79
    );
    ctx.restore();

    const line = ctx.createLinearGradient(LEFT, 0, RIGHT, 0);
    line.addColorStop(0, this.withAlpha(palette.violet, 0));
    line.addColorStop(0.35, this.withAlpha(palette.violet, 0.45));
    line.addColorStop(0.7, this.withAlpha(palette.cyan, 0.5));
    line.addColorStop(1, this.withAlpha(palette.cyan, 0));
    ctx.fillStyle = line;
    ctx.fillRect(LEFT, 148, CONTENT_WIDTH, 2);
  }

  drawLogo(ctx, x, y, size) {
    const palette = this.palette;
    ctx.save();
    const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
    gradient.addColorStop(0, palette.cyan);
    gradient.addColorStop(1, palette.violet);
    fillRoundRect(ctx, x, y, size, size, size * 0.28, gradient);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = this.theme === 'dark' ? '#0B1026' : '#F8FAFC';
    const pad = size * 0.22;
    roundRectPath(ctx, x + pad, y + pad * 1.15, size * 0.24, size * 0.48, size * 0.06);
    ctx.fill();
    roundRectPath(ctx, x + size * 0.53, y + pad * 1.15, size * 0.25, size * 0.48, size * 0.06);
    ctx.fill();
    ctx.fillStyle = this.theme === 'dark' ? '#22D3EE' : '#0E7490';
    ctx.beginPath();
    ctx.moveTo(x + size * 0.4, y + size * 0.68);
    ctx.lineTo(x + size * 0.6, y + size * 0.68);
    ctx.lineTo(x + size * 0.5, y + size * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawCover(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker.lines[0] || 'محاضرة', palette, index);

    // حلقة زخرفية.
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = this.withAlpha(palette.violet, 0.28);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W * 0.2, H * 0.64, 250, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W * 0.2, H * 0.64, 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const pillText = layout.kicker.lines[0] || 'محاضرة';
    ctx.font = fontString(700, layout.kicker.fontSize, FONT_STACK.body);
    const pillWidth = Math.min(620, ctx.measureText(pillText).width + 70);
    const pillX = W / 2 - pillWidth / 2;
    fillRoundRect(ctx, pillX, 226, pillWidth, 58, 29, this.withAlpha(palette.cyan, 0.12));
    strokeRoundRect(ctx, pillX, 226, pillWidth, 58, 29, this.withAlpha(palette.cyan, 0.42), 1.5);
    ctx.fillStyle = palette.cyan;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, W / 2, 256);

    const titleTop = 330;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, layout.title.fontSize, FONT_STACK.heading);
    ctx.fillStyle = palette.text;
    layout.title.lines.forEach((line, index) => {
      ctx.fillText(line, W / 2, titleTop + index * layout.title.lineHeight);
    });

    const subtitleTop = titleTop + layout.title.height + 34;
    ctx.font = fontString(500, layout.subtitle.fontSize, FONT_STACK.body);
    ctx.fillStyle = palette.soft;
    layout.subtitle.lines.forEach((line, index) => {
      ctx.fillText(line, W / 2, subtitleTop + index * layout.subtitle.lineHeight);
    });

    let englishHeight = 0;
    if (layout.english?.length) {
      const enFont = Math.max(24, Math.min(38, layout.subtitle.fontSize * 0.78));
      const enLine = enFont * 1.34;
      ctx.font = fontString(500, enFont, FONT_STACK.mono);
      ctx.fillStyle = palette.muted;
      const enTop = subtitleTop + layout.subtitle.height + 18;
      layout.english.slice(0, 2).forEach((line, index) => {
        ctx.fillText(line, W / 2, enTop + index * enLine);
      });
      englishHeight = Math.min(2, layout.english.length) * enLine + 10;
    }

    const chips = [];
    if (layout.meta?.pages) chips.push(`${layout.meta.pages} صفحة`);
    if (layout.meta?.engine) chips.push(layout.meta.engine);
    if (layout.meta?.date) chips.push(formatDate(layout.meta.date, false));
    if (chips.length) {
      const chipFont = 24;
      ctx.font = fontString(600, chipFont, FONT_STACK.body);
      const widths = chips.map((chip) => ctx.measureText(chip).width + 44);
      const total = widths.reduce((sum, width) => sum + width, 0) + (chips.length - 1) * 16;
      let x = W / 2 - total / 2;
      const y = Math.min(880, subtitleTop + layout.subtitle.height + englishHeight + 46);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      chips.forEach((chip, index) => {
        fillRoundRect(ctx, x, y, widths[index], 46, 23, this.withAlpha(palette.violet, 0.13));
        strokeRoundRect(ctx, x, y, widths[index], 46, 23, this.withAlpha(palette.violet, 0.3), 1);
        ctx.fillStyle = palette.soft;
        ctx.fillText(chip, x + widths[index] / 2, y + 23);
        x += widths[index] + 16;
      });
    }

    // خط سفلي متدرج.
    const line = ctx.createLinearGradient(W * 0.3, 0, W * 0.7, 0);
    line.addColorStop(0, this.withAlpha(palette.cyan, 0));
    line.addColorStop(0.5, palette.cyan);
    line.addColorStop(1, this.withAlpha(palette.violet, 0));
    ctx.fillStyle = line;
    ctx.fillRect(W * 0.3, 946, W * 0.4, 3);
  }

  drawSection(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker, palette, index);

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, 230, FONT_STACK.heading);
    ctx.fillStyle = this.withAlpha(palette.violet, this.theme === 'dark' ? 0.12 : 0.16);
    const number = String(index + 1).padStart(2, '0');
    ctx.fillText(number, LEFT + 10, TOP + 40);
    ctx.restore();

    const titleX = RIGHT - 20;
    const titleTop = TOP + 96;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, layout.title.fontSize, FONT_STACK.heading);
    ctx.fillStyle = palette.text;
    layout.title.lines.forEach((line, index) => {
      ctx.fillText(line, titleX, titleTop + index * layout.title.lineHeight);
    });

    fillRoundRect(ctx, RIGHT - 4, titleTop + 8, 6, Math.max(60, layout.title.height - 16), 3, palette.cyan);

    const subtitleTop = titleTop + layout.title.height + 44;
    ctx.font = fontString(500, layout.subtitle.fontSize, FONT_STACK.body);
    ctx.fillStyle = palette.soft;
    layout.subtitle.lines.forEach((line, index) => {
      ctx.fillText(line, titleX, subtitleTop + index * layout.subtitle.lineHeight);
    });
    if (layout.english?.length) {
      const enFont = Math.max(22, Math.min(34, layout.subtitle.fontSize * 0.72));
      const enLine = enFont * 1.35;
      ctx.font = fontString(500, enFont, FONT_STACK.mono);
      ctx.fillStyle = palette.muted;
      const enTop = subtitleTop + layout.subtitle.height + 18;
      layout.english.slice(0, 2).forEach((line, index) => {
        ctx.fillText(line, titleX, enTop + index * enLine);
      });
    }
    ctx.restore();

    // بطاقة صغيرة سفلية، تُرسم فقط إذا توفّرت مساحة كافية.
    const boxY = BOTTOM - 86;
    if (boxY > subtitleTop + layout.subtitle.height + 24) {
      fillRoundRect(ctx, LEFT, boxY, CONTENT_WIDTH, 86, 24, this.withAlpha(palette.violet, 0.1));
      strokeRoundRect(ctx, LEFT, boxY, CONTENT_WIDTH, 86, 24, this.withAlpha(palette.violet, 0.24), 1);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = fontString(500, 28, FONT_STACK.body);
      ctx.fillStyle = palette.muted;
      ctx.fillText('فكرة محورية في هذه المحاضرة', RIGHT - 32, boxY + 43);
    }
  }

  drawBullets(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker, palette, index);
    const titleTop = TOP;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(700, layout.title.fontSize, FONT_STACK.heading);
    ctx.fillStyle = palette.text;
    layout.title.lines.forEach((line, index) => {
      ctx.fillText(line, RIGHT, titleTop + index * layout.title.lineHeight);
    });
    ctx.fillStyle = layout.isSummary ? palette.violet : palette.cyan;
    fillRoundRect(ctx, RIGHT - 2, titleTop + 8, 6, Math.max(48, layout.title.height - 10), 3, ctx.fillStyle);
    ctx.restore();

    const startY = titleTop + layout.title.height + 42;
    let y = startY;
    const { items, fontSize, padding, gap } = layout.bullets;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    items.forEach((item) => {
      const cardHeight = item.height + padding * 2;
      fillRoundRect(ctx, LEFT, y, CONTENT_WIDTH, cardHeight, 22, palette.card);
      strokeRoundRect(ctx, LEFT, y, CONTENT_WIDTH, cardHeight, 22, palette.border, 1.2);
      ctx.fillStyle = layout.isSummary ? palette.violet : palette.cyan;
      ctx.beginPath();
      ctx.arc(RIGHT - padding - 12, y + padding + fontSize * 0.62, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = fontString(500, fontSize, FONT_STACK.body);
      ctx.fillStyle = palette.soft;
      item.lines.forEach((line, lineIndex) => {
        ctx.fillText(line, RIGHT - padding - 38, y + padding + lineIndex * item.lineHeight);
      });
      if (item.englishLines?.length) {
        const englishTop = y + padding + item.lines.length * item.lineHeight + 6;
        ctx.font = fontString(500, item.englishFontSize, FONT_STACK.mono);
        ctx.fillStyle = palette.muted;
        item.englishLines.forEach((line, lineIndex) => {
          ctx.fillText(line, RIGHT - padding - 38, englishTop + lineIndex * item.englishLineHeight);
        });
      }
      y += cardHeight + gap;
    });
    ctx.restore();
  }

  drawDefinition(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker, palette, index);

    const termTop = TOP + 30;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, layout.term.fontSize, FONT_STACK.heading);
    const measuredTermWidth = layout.term.lines.length
      ? Math.max(...layout.term.lines.map((line) => ctx.measureText(line).width))
      : 300;
    const termWidth = Math.min(1500, Math.max(340, measuredTermWidth + 90));
    const termHeight = Math.max(110, layout.term.height + 52);
    const termX = RIGHT - termWidth;
    const termGradient = ctx.createLinearGradient(termX, termTop, RIGHT, termTop + termHeight);
    termGradient.addColorStop(0, this.withAlpha(palette.cyan, 0.18));
    termGradient.addColorStop(1, this.withAlpha(palette.violet, 0.2));
    fillRoundRect(ctx, termX, termTop, termWidth, termHeight, 28, termGradient);
    strokeRoundRect(ctx, termX, termTop, termWidth, termHeight, 28, palette.borderCyan, 1.5);
    ctx.fillStyle = palette.text;
    layout.term.lines.forEach((line, index) => {
      ctx.fillText(line, RIGHT - 45, termTop + 26 + index * layout.term.lineHeight);
    });
    ctx.restore();

    const defTop = termTop + termHeight + 46;
    const englishLineCount = Math.min(2, layout.english?.length || 0);
    const defHeight = Math.min(
      BOTTOM - defTop,
      Math.max(190, layout.definition.height + 76 + (englishLineCount ? englishLineCount * 42 : 0))
    );
    fillRoundRect(ctx, LEFT, defTop, CONTENT_WIDTH, defHeight, 28, palette.cardStrong);
    strokeRoundRect(ctx, LEFT, defTop, CONTENT_WIDTH, defHeight, 28, palette.border, 1.2);

    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(700, 24, FONT_STACK.body);
    ctx.fillStyle = palette.violet;
    ctx.fillText('التعريف', RIGHT - 40, defTop + 26);
    ctx.font = fontString(500, layout.definition.fontSize, FONT_STACK.body);
    ctx.fillStyle = palette.soft;
    layout.definition.lines.forEach((line, index) => {
      ctx.fillText(line, RIGHT - 40, defTop + 68 + index * layout.definition.lineHeight);
    });
    if (englishLineCount) {
      const enFont = Math.max(24, Math.min(36, layout.definition.fontSize * 0.7));
      ctx.font = fontString(600, enFont, FONT_STACK.mono);
      ctx.fillStyle = palette.muted;
      const enTop = defTop + defHeight - 26 - englishLineCount * (enFont * 1.35);
      layout.english.slice(0, englishLineCount).forEach((line, index) => {
        ctx.fillText(line, RIGHT - 40, enTop + index * enFont * 1.35);
      });
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, 150, FONT_STACK.heading);
    ctx.fillStyle = this.withAlpha(palette.violet, 0.12);
    ctx.fillText('”', LEFT + 36, defTop - 58);
    ctx.restore();
  }

  drawQuestions(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker, palette, index);

    const questionTop = TOP + 24;
    const questionHeight = Math.min(360, Math.max(150, layout.question.height + 92));
    fillRoundRect(ctx, LEFT, questionTop, CONTENT_WIDTH, questionHeight, 28, palette.cardStrong);
    strokeRoundRect(ctx, LEFT, questionTop, CONTENT_WIDTH, questionHeight, 28, palette.borderCyan, 1.4);

    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(700, 24, FONT_STACK.body);
    ctx.fillStyle = palette.cyan;
    ctx.fillText('السؤال', RIGHT - 42, questionTop + 26);
    ctx.font = fontString(700, layout.question.fontSize, FONT_STACK.heading);
    ctx.fillStyle = palette.text;
    layout.question.lines.forEach((line, index) => {
      ctx.fillText(line, RIGHT - 42, questionTop + 66 + index * layout.question.lineHeight);
    });
    ctx.restore();

    const answerTop = questionTop + questionHeight + 30;
    const answerHeight = Math.min(BOTTOM - answerTop, Math.max(160, layout.answer.height + 92));
    fillRoundRect(ctx, LEFT, answerTop, CONTENT_WIDTH, answerHeight, 28, palette.card);
    strokeRoundRect(ctx, LEFT, answerTop, CONTENT_WIDTH, answerHeight, 28, palette.border, 1.2);

    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = fontString(700, 24, FONT_STACK.body);
    ctx.fillStyle = palette.violet;
    ctx.fillText('الإجابة', RIGHT - 42, answerTop + 26);
    ctx.font = fontString(500, layout.answer.fontSize, FONT_STACK.body);
    ctx.fillStyle = palette.soft;
    layout.answer.lines.forEach((line, index) => {
      ctx.fillText(line, RIGHT - 42, answerTop + 66 + index * layout.answer.lineHeight);
    });
    ctx.restore();
  }

  drawOutro(ctx, slide, layout, palette, index = 0) {
    this.drawTopBar(ctx, layout.kicker, palette, index);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = fontString(800, layout.title.fontSize, FONT_STACK.heading);
    ctx.fillStyle = palette.text;
    const titleTop = H / 2 - layout.title.height / 2 - 30;
    layout.title.lines.forEach((line, index) => {
      ctx.fillText(line, W / 2, titleTop + index * layout.title.lineHeight);
    });

    ctx.font = fontString(500, layout.subtitle.fontSize, FONT_STACK.body);
    ctx.fillStyle = palette.soft;
    const subtitleTop = titleTop + layout.title.height + 30;
    layout.subtitle.lines.forEach((line, index) => {
      ctx.fillText(line, W / 2, subtitleTop + index * layout.subtitle.lineHeight);
    });

    const line = ctx.createLinearGradient(W * 0.35, 0, W * 0.65, 0);
    line.addColorStop(0, this.withAlpha(palette.cyan, 0));
    line.addColorStop(0.5, palette.cyan);
    line.addColorStop(1, this.withAlpha(palette.violet, 0));
    ctx.fillStyle = line;
    ctx.fillRect(W * 0.35, subtitleTop + layout.subtitle.height + 40, W * 0.3, 3);

    ctx.font = fontString(600, 24, FONT_STACK.body);
    ctx.fillStyle = palette.muted;
    ctx.fillText('أُعدّت بواسطة مُحاضرة', W / 2, subtitleTop + layout.subtitle.height + 76);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = this.withAlpha(palette.violet, 0.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 330, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawChrome(ctx, time, index, palette) {
    const ratio = this.duration > 0 ? clamp(time / this.duration, 0, 1) : 0;
    ctx.save();
    fillRoundRect(ctx, LEFT, SLIDE.footerY + 2, CONTENT_WIDTH, 6, 3, palette.track);
    const progressWidth = Math.max(0, CONTENT_WIDTH * ratio);
    if (progressWidth > 1) {
      const gradient = ctx.createLinearGradient(RIGHT - progressWidth, 0, RIGHT, 0);
      gradient.addColorStop(0, palette.violet);
      gradient.addColorStop(1, palette.cyan);
      fillRoundRect(ctx, RIGHT - progressWidth, SLIDE.footerY + 2, progressWidth, 6, 3, gradient);
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.font = fontString(500, 22, FONT_STACK.body);
    ctx.fillStyle = palette.muted;
    const title = truncate(this.meta.title || this.slides[index]?.title || 'محاضرة', 62);
    ctx.fillText(title, RIGHT, SLIDE.footerY + 44);

    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.font = fontString(600, 20, FONT_STACK.body);
    ctx.fillText(`${String(index + 1).padStart(2, '0')} / ${String(this.slides.length).padStart(2, '0')}`, LEFT, SLIDE.footerY + 44);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* واجهات مساعدة                                                       */
  /* ------------------------------------------------------------------ */

  getSlideSnapshot(index) {
    const slide = this.slides[clamp(index, 0, this.slides.length - 1)];
    if (!slide) return null;
    return {
      index,
      type: slide.type,
      title: slide.title,
      kicker: slide.kicker,
      bullets: slide.bullets || [],
      term: slide.term,
      definition: slide.definition,
      question: slide.question,
      answer: slide.answer,
      duration: slide.duration
    };
  }

  dispose() {
    this.slides = [];
    this.layouts = [];
    this.starts = [];
    this.duration = 0;
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.restore();
  }
}

export { PALETTES, W as SLIDE_WIDTH, H as SLIDE_HEIGHT };
