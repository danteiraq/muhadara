/**
 * app.js — المتحكم الرئيسي لتطبيق «مُحاضرة».
 * يربط رفع الملف، الاستخراج، التوليد، الشرائح، التعليق الصوتي، التسجيل،
 * التصدير، والسجل المحلي، مع تقدم حقيقي وإلغاء فعلي لكل مرحلة.
 */

import {
  APP,
  CAPTURE_SOURCES,
  ENGINE_LABELS,
  ERROR_MESSAGES,
  LIMITS,
  MODE_MAP,
  MODES,
  NARRATION_PROVIDERS,
  OLLAMA,
  SLIDE_TYPE_LABELS,
  STAGES
} from './config.js';
import {
  cleanExtractedText,
  detectScannedPages,
  PdfExtractor,
  validatePageRange,
  validatePdfFile
} from './pdf-extract.js';
import { detectTitle, generateLocalDocument } from './summarize.js';
import {
  generateCloudDocument,
  generateOllamaDocument,
  probeCloud,
  probeOllama
} from './ai.js';
import { buildSlides, getSlideNarration } from './slides.js';
import { startBackground3D } from './background3d.js';
import { createCompanion3D } from './companion3d.js';
import { SlideRenderer } from './renderer.js';
import { TTSManager } from './tts.js';
import { getRecordingSupport, VideoRecorder } from './recorder.js';
import {
  buildMarkdown,
  copyMarkdown,
  exportHtml,
  exportJson,
  exportMarkdown,
  printDocument
} from './exporters.js';
import {
  $,
  $$,
  abortError,
  clear,
  clearLectures,
  clamp,
  copyText,
  deleteLecture,
  downloadBlob,
  downloadText,
  el,
  formatBytes,
  formatDate,
  formatDuration,
  formatPercent,
  friendlyError,
  getBuildInfo,
  getMeta,
  loadSetting,
  isAbortError,
  listLectures,
  openDB,
  prefersReducedMotion,
  sanitizeFileName,
  saveLecture,
  saveSetting,
  settings
} from './utils.js';

/* ------------------------------------------------------------------ */
/* أدوات صغيرة                                                         */
/* ------------------------------------------------------------------ */

const SVG_NS = 'http://www.w3.org/2000/svg';
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function arNum(value) {
  return String(value ?? '').replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

function formatClock(seconds) {
  return arNum(formatDuration(seconds));
}

function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function setIcon(button, name) {
  const use = button?.querySelector('use');
  if (use) use.setAttribute('href', `#i-${name}`);
}

function setText(node, value) {
  if (node) node.textContent = String(value ?? '');
}

let animeLastMood = 'جاهزة للشرح!';
let animeLaughTimer = 0;

function setAnimeMood(message) {
  animeLastMood = String(message ?? '');
  setText(dom.animeBubbleText, animeLastMood);
}

function laughAnime(message = 'هاهاها!') {
  if (!dom.animeTutor) return;
  setText(dom.animeBubbleText, message);
  dom.animeTutor.classList.remove('is-laughing');
  // إعادة تشغيل الحركة حتى عند الضغط المتكرر.
  void dom.animeTutor.getBoundingClientRect();
  dom.animeTutor.classList.add('is-laughing');
  state.companion3d?.celebrate?.();
  clearTimeout(animeLaughTimer);
  animeLaughTimer = setTimeout(() => {
    dom.animeTutor.classList.remove('is-laughing');
    setText(dom.animeBubbleText, animeLastMood);
  }, state.reducedMotion ? 900 : 1700);
}

function chip(iconName, text) {
  return el('span', { class: 'chip' }, [icon(iconName), String(text)]);
}

function notify(message) {
  setText(document.getElementById('sr-status'), message);
}

/** رابط المستودع: يُحقن في البناء، أو يُستنتج من رابط GitHub Pages. */
function updateSourceLink() {
  if (!dom.sourceLink) return;
  const configured = getMeta('repo-url', '').trim();
  const owner = location.hostname.match(/^([^.]+)\.github\.io$/i)?.[1] || '';
  const repo = location.pathname.split('/').filter(Boolean)[0] || '';
  const derived = owner && repo
    ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
    : '';
  const known = configured || derived;
  dom.sourceLink.href = known || APP.repo;
  dom.sourceLink.textContent = known ? 'الكود المصدري' : 'GitHub';
}

/* ------------------------------------------------------------------ */
/* عناصر الواجهة                                                       */
/* ------------------------------------------------------------------ */

const ELEMENT_IDS = [
  'bg-3d',
  'bg-video',
  'anime-tutor',
  'anime-bubble-text',
  'anime-3d-canvas',
  'companion-toggle',
  'setup-panel',
  'theme-toggle',
  'open-history',
  'open-history-2',
  'open-help',
  'update-app',
  'probe-cloud',
  'professor-btn',
  'ollama-settings',
  'ollama-url',
  'ollama-model',
  'ollama-models',
  'ollama-hint',
  'probe-ollama',
  'ai-consent-text',
  'dropzone',
  'file-input',
  'browse-btn',
  'file-card',
  'file-name',
  'file-meta',
  'file-remove',
  'page-range-panel',
  'page-from',
  'page-to',
  'page-hint',
  'scanned-warning',
  'scanned-text',
  'scanned-continue',
  'scanned-change',
  'mode-tabs',
  'engine-group',
  'engine-hint',
  'narration-select',
  'narration-hint',
  'capture-select',
  'capture-hint',
  'cloud-consent-wrap',
  'cloud-consent',
  'start-btn',
  'reset-btn',
  'status-engine',
  'tts-status',
  'record-status-mini',
  'db-status',
  'build-badge',
  'progress-panel',
  'progress-subtitle',
  'progress-bar',
  'progress-fill',
  'progress-percent',
  'cancel-btn',
  'stage-list',
  'alert-region',
  'results',
  'result-engine',
  'result-title',
  'result-subtitle',
  'result-chips',
  'result-notice',
  'result-notice-text',
  'new-lecture-btn',
  'doc-view',
  'slide-stage',
  'slide-canvas',
  'slide-prev',
  'slide-play',
  'slide-next',
  'slide-counter',
  'slide-time',
  'slide-zoom-out',
  'slide-zoom-in',
  'slide-zoom-reset',
  'slide-fullscreen',
  'slide-narration',
  'slide-timeline',
  'slide-total',
  'record-preview',
  'video-placeholder',
  'record-start',
  'record-stop',
  'record-download',
  'download-narration',
  'record-bar',
  'record-progress-fill',
  'record-time',
  'record-level',
  'record-status',
  'record-support',
  'record-audio-note',
  'record-capture-note',
  'export-md',
  'export-html',
  'export-print',
  'export-json',
  'copy-md',
  'export-note',
  'history-teaser',
  'history-teaser-text',
  'history-teaser-btn',
  'history-dialog',
  'history-list',
  'history-empty',
  'history-clear',
  'history-close',
  'help-dialog',
  'help-close',
  'footer-help',
  'footer-privacy',
  'help-version',
  'confirm-dialog',
  'confirm-message',
  'confirm-ok',
  'confirm-cancel',
  'toast-region',
  'sr-status',
  'footer-version',
  'source-link'
];

const dom = {};
for (const id of ELEMENT_IDS) {
  const key = id.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase());
  dom[key] = document.getElementById(id);
}

/* ------------------------------------------------------------------ */
/* الحالة                                                              */
/* ------------------------------------------------------------------ */

const state = {
  theme: settings.theme === 'light' ? 'light' : 'dark',
  reducedMotion: prefersReducedMotion(),
  mode: MODE_MAP[settings.mode] ? settings.mode : 'summary',
  engine: ['cloud', 'ollama', 'local'].includes(settings.engine)
    ? settings.engine
    : location.protocol === 'https:'
      ? 'cloud'
      : 'local',
  file: null,
  fileInfo: null,
  extraction: null,
  pending: null,
  allowScanned: false,
  doc: null,
  slides: [],
  busy: false,
  abortController: null,
  currentStage: '',
  progress: 0,
  progressTimer: null,
  renderer: null,
  extractor: null,
  tts: null,
  ttsInfo: null,
  ttsPlan: null,
  ttsPlanKey: '',
  previewing: false,
  previewTime: 0,
  previewStart: 0,
  previewRaf: 0,
  previewPlayback: null,
  slideIndex: 0,
  zoom: 1,
  recording: false,
  preparingPlan: false,
  recorder: null,
  recordAbort: null,
  videoBlob: null,
  videoUrl: null,
  videoFileName: '',
  autoVideo: false,
  background3d: null,
  companion3d: null,
  companionHidden: false,
  companionClicks: 0,
  perchTimer: 0,
  lastPerch: 0,
  history: [],
  waitingWorker: null,
  reloading: false,
  confirmResolve: null
};

/* ------------------------------------------------------------------ */
/* التنبيهات والتوست                                                   */
/* ------------------------------------------------------------------ */

function showAlert(message, type = 'info', { timeout = 0 } = {}) {
  if (!dom.alertRegion) return null;
  const alert = el('div', { class: `alert alert-${type}` }, [
    icon(type === 'success' ? 'check' : 'alert'),
    el('p', { class: 'alert-text', text: String(message || ERROR_MESSAGES.GENERIC) }),
    el('button', {
      type: 'button',
      class: 'icon-btn',
      attrs: { 'aria-label': 'إخفاء التنبيه' },
      on: {
        click: () => alert.remove()
      }
    }, [icon('close')])
  ]);
  dom.alertRegion.append(alert);
  while (dom.alertRegion.children.length > 3) dom.alertRegion.firstElementChild.remove();
  if (timeout > 0) {
    setTimeout(() => alert.remove(), timeout);
  }
  notify(message);
  return alert;
}

function clearAlerts() {
  clear(dom.alertRegion);
}

function toast(message, type = 'info', duration = 4600) {
  if (!dom.toastRegion) return;
  const node = el('div', { class: `toast is-${type}` }, [
    icon(type === 'error' ? 'alert' : type === 'ok' ? 'check' : 'sparkles'),
    el('span', { text: String(message || '') })
  ]);
  setIcon(node.querySelector('svg'), type === 'error' ? 'alert' : type === 'ok' ? 'check' : 'sparkles');
  dom.toastRegion.append(node);
  notify(message);
  setTimeout(() => {
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 240);
  }, duration);
}

/* ------------------------------------------------------------------ */
/* المظهر والإعدادات                                                   */
/* ------------------------------------------------------------------ */

function applyTheme(theme, { fromInit = false } = {}) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = state.theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute('content', state.theme === 'light' ? '#F1F5F9' : '#0B1026');
  if (dom.themeToggle) {
    dom.themeToggle.setAttribute('aria-pressed', String(state.theme === 'light'));
    dom.themeToggle.setAttribute('aria-label', state.theme === 'light' ? 'تفعيل المظهر الداكن' : 'تفعيل المظهر النهاري');
  }
  if (!fromInit) settings.theme = state.theme;
  if (state.renderer) {
    state.renderer.setTheme(state.theme);
    state.renderer.drawAt(state.previewTime);
  }
  state.background3d?.refresh?.();
}

function clearTilt(node) {
  if (!node) return;
  node.style.removeProperty('--tilt-x');
  node.style.removeProperty('--tilt-y');
}

/** الخلفية الفيديو تعمل بصمت، وتتوقف لمن يفضّل تقليل الحركة أو عند إخفاء التبويب. */
function setupBackgroundVideo() {
  const video = dom.bgVideo;
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  if (state.reducedMotion) {
    video.pause();
    return;
  }
  video.play?.().catch(() => {
    /* بعض المتصفحات يؤخر التشغيل حتى أول تفاعل؛ الخلفية المتدرجة تبقى بديلاً. */
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause();
    else video.play?.().catch(() => {});
  });
}

function setupInterface3D() {
  state.background3d = startBackground3D(dom.bg3d, { reducedMotion: state.reducedMotion });
  if (state.reducedMotion) return;

  const selector = '.panel, .hero-card, .video-frame, .history-item, .mode-tab';
  let active = null;
  let frame = 0;
  let bounds = null;

  document.addEventListener(
    'pointermove',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(selector) : null;
      if (!target) {
        clearTilt(active);
        active = null;
        bounds = null;
        return;
      }
      if (target !== active) {
        clearTilt(active);
        active = target;
        bounds = target.getBoundingClientRect();
      } else if (!bounds) {
        bounds = target.getBoundingClientRect();
      }
      const x = (event.clientX - bounds.left) / Math.max(1, bounds.width);
      const y = (event.clientY - bounds.top) / Math.max(1, bounds.height);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        active?.style.setProperty('--tilt-y', `${((x - 0.5) * 6).toFixed(2)}deg`);
        active?.style.setProperty('--tilt-x', `${((0.5 - y) * 5).toFixed(2)}deg`);
      });
    },
    { passive: true }
  );

  document.addEventListener('pointerleave', () => {
    clearTilt(active);
    active = null;
    bounds = null;
  });
}

const ANIME_POS_KEY = 'muhadara.animePos';

function setupAnimeCompanion() {
  const node = dom.animeTutor;
  if (!node) return;

  let drag = null;
  let dragged = false;
  let suppressClick = false;
  let frame = 0;
  let lookX = 0;
  let lookY = 0;

  function resetLook() {
    node.style.setProperty('--look-x', '0');
    node.style.setProperty('--look-y', '0');
    node.style.setProperty('--follow-x', '0px');
    node.style.setProperty('--follow-y', '0px');
  }

  function clampPosition(x, y, width, height) {
    return {
      x: Math.max(4, Math.min(window.innerWidth - width - 4, x)),
      y: Math.max(4, Math.min(window.innerHeight - height - 4, y))
    };
  }

  function restorePosition() {
    const pos = loadSetting(ANIME_POS_KEY, null);
    const rect = node.getBoundingClientRect();
    const width = rect.width || 120;
    const height = rect.height || 150;
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      node.style.left = '';
      node.style.top = '';
      node.style.bottom = '';
      return;
    }
    const next = clampPosition(pos.x, pos.y, width, height);
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
    node.style.bottom = 'auto';
  }

  function applyVisibility() {
    node.hidden = state.companionHidden;
    dom.companionToggle?.setAttribute('aria-pressed', String(state.companionHidden));
    dom.companionToggle?.setAttribute(
      'aria-label',
      state.companionHidden ? 'إظهار المساعدة' : 'إخفاء المساعدة'
    );
    state.companion3d?.setVisible?.(!state.companionHidden);
    if (!state.companionHidden) state.companion3d?.renderOnce?.();
  }

  function perchOn(target) {
    if (state.reducedMotion || state.companionHidden || drag || !target) return;
    const now = performance.now();
    if (now - state.lastPerch < 7000) return;
    state.lastPerch = now;
    const area = target.getBoundingClientRect();
    const size = node.getBoundingClientRect();
    if (!area.width || !area.height) return;
    const next = clampPosition(
      area.right - size.width * 0.35,
      area.top - size.height * 0.78,
      size.width,
      size.height
    );
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
    node.style.bottom = 'auto';
    node.classList.add('is-perched');
    state.companion3d?.sit?.(2.4);
    clearTimeout(state.perchTimer);
    state.perchTimer = setTimeout(() => {
      node.classList.remove('is-perched');
      restorePosition();
    }, 2600);
  }

  state.companionHidden = Boolean(loadSetting('muhadara.companionHidden', false));
  restorePosition();
  applyVisibility();

  window.addEventListener('resize', () => {
    if (node.style.top) restorePosition();
  });

  dom.companionToggle?.addEventListener('click', () => {
    state.companionHidden = !state.companionHidden;
    saveSetting('muhadara.companionHidden', state.companionHidden);
    applyVisibility();
    if (state.companionHidden) {
      clearTimeout(state.perchTimer);
      node.classList.remove('is-perched');
    }
  });

  node.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = node.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    };
    dragged = false;
    node.classList.add('is-dragging');
    resetLook();
    try {
      node.setPointerCapture?.(event.pointerId);
    } catch {
      /* بعض المتصفحات أو الأحداث الاصطناعية لا تدعم التقاط المؤشر */
    }
  });

  node.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!dragged && Math.hypot(dx, dy) > 6) dragged = true;
    if (!dragged) return;
    const next = clampPosition(drag.left + dx, drag.top + dy, drag.width, drag.height);
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
    node.style.bottom = 'auto';
  });

  function endDrag(event) {
    if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
    try {
      node.releasePointerCapture?.(drag.id);
    } catch {
      /* تجاهل إن لم يكن المؤشر مأسوراً */
    }
    node.classList.remove('is-dragging');
    if (dragged) {
      const rect = node.getBoundingClientRect();
      saveSetting(ANIME_POS_KEY, { x: rect.left, y: rect.top });
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
    drag = null;
  }

  node.addEventListener('pointerup', endDrag);
  node.addEventListener('pointercancel', endDrag);

  node.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    state.companionClicks += 1;
    const lines =
      state.companionClicks === 1
        ? ['أهلاً بك! أنا رفيقتك في المحاضرة ✨']
        : ['هاهاها!', 'ضحكت!', 'أحسنت!', 'هيا نكمل الشرح!', 'أنا معاك!'];
    laughAnime(lines[Math.floor(Math.random() * lines.length)]);
  });

  node.addEventListener('dblclick', () => {
    node.style.left = '';
    node.style.top = '';
    node.style.bottom = '';
    saveSetting(ANIME_POS_KEY, null);
    resetLook();
    toast('أُعيدت المساعدة إلى مكانها الافتراضي.', 'ok', 2600);
  });

  document.addEventListener(
    'pointermove',
    (event) => {
      if (state.reducedMotion || drag || state.companionHidden) return;
      lookX = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      lookY = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        node.style.setProperty('--look-x', lookX.toFixed(2));
        node.style.setProperty('--look-y', lookY.toFixed(2));
        // انزياح خفيف نحو المؤشر كأنها تمشي معك، دون حجب المحتوى.
        node.style.setProperty('--follow-x', `${Math.max(-18, Math.min(18, lookX * 14)).toFixed(1)}px`);
        node.style.setProperty('--follow-y', `${Math.max(-10, Math.min(10, lookY * 8)).toFixed(1)}px`);
        const rect = node.getBoundingClientRect();
        state.companion3d?.lookAt?.(
          (event.clientX - (rect.left + rect.width / 2)) / Math.max(220, window.innerWidth / 2),
          (event.clientY - (rect.top + rect.height / 2)) / Math.max(180, window.innerHeight / 2)
        );
      });
    },
    { passive: true }
  );

  document.addEventListener('pointerover', (event) => {
    if (state.reducedMotion || state.companionHidden || drag || event.pointerType === 'touch') return;
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest('button, [role="button"], .mode-tab, .slide-item, .dropzone');
    if (!target || target === node || target === dom.companionToggle) return;
    const area = target.getBoundingClientRect();
    state.companion3d?.lookAt?.(
      (event.clientX - (area.left + area.width / 2)) / Math.max(160, area.width),
      (event.clientY - (area.top + area.height / 2)) / Math.max(120, area.height)
    );
    perchOn(target);
  });

  document.addEventListener('click', (event) => {
    if (state.companionHidden || !(event.target instanceof Element)) return;
    const target = event.target.closest('button, [role="button"], .mode-tab, .slide-item');
    if (!target || target === node || target === dom.companionToggle || target.disabled) return;
    state.companion3d?.celebrate?.();
  });

  document.addEventListener('pointerleave', () => {
    if (!drag) resetLook();
  });

  // تحميل النموذج ثلاثي الأبعاد إن وُجد، وإلا تبقى الرفيقة SVG كما هي.
  (async () => {
    const url = getMeta('companion-model', '');
    if (!url || !dom.anime3dCanvas) return;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return;
      const modelData = await response.arrayBuffer();
      const api = await createCompanion3D({
        canvas: dom.anime3dCanvas,
        modelData,
        reducedMotion: state.reducedMotion
      });
      if (!api) return;
      state.companion3d = api;
      dom.anime3dCanvas.hidden = false;
      dom.animeTutor.classList.add('has-3d');
      api.renderOnce();
    } catch {
      /* لا يوجد نموذج أو فشل العرض — يُستخدم البديل */
    }
  })();

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        state.companion3d?.setPaused?.(!entry.isIntersecting || state.companionHidden);
      },
      { threshold: 0.02 }
    );
    observer.observe(node);
  }
}

function renderModeTabs() {
  const modeIcons = {
    summary: 'doc',
    questions: 'help',
    explain: 'sparkles',
    professor: 'sparkles',
    bilingual: 'sparkles',
    translate: 'code'
  };
  clear(dom.modeTabs);
  for (const mode of MODES) {
    const button = el('button', {
      type: 'button',
      class: 'mode-tab',
      role: 'radio',
      attrs: {
        'aria-checked': String(mode.id === state.mode),
        'data-mode': mode.id
      },
      on: { click: () => setMode(mode.id) }
    }, [
      el('span', { class: 'mode-name' }, [icon(modeIcons[mode.id] || 'doc'), mode.label]),
      el('span', { class: 'mode-desc', text: mode.description }),
      el('span', { class: 'mode-check', 'aria-hidden': 'true' }, [icon('check')])
    ]);
    dom.modeTabs.append(button);
  }
  dom.modeTabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const buttons = $$('.mode-tab', dom.modeTabs);
    const current = buttons.findIndex((button) => button.dataset.mode === state.mode);
    const forward = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
    const next = (current + (forward ? 1 : -1) + buttons.length) % buttons.length;
    setMode(buttons[next].dataset.mode);
    buttons[next].focus();
  });
}

function setMode(id) {
  if (!MODE_MAP[id] || state.busy || state.recording) return;
  state.mode = id;
  settings.mode = id;
  $$('.mode-tab', dom.modeTabs).forEach((button) => {
    button.setAttribute('aria-checked', String(button.dataset.mode === id));
  });
}

function renderSelects() {
  clear(dom.narrationSelect);
  for (const provider of NARRATION_PROVIDERS) {
    dom.narrationSelect.append(el('option', { value: provider.id, text: provider.label }));
  }
  dom.narrationSelect.value = NARRATION_PROVIDERS.some((item) => item.id === settings.narration)
    ? settings.narration
    : 'auto';

  clear(dom.captureSelect);
  for (const source of CAPTURE_SOURCES) {
    dom.captureSelect.append(el('option', { value: source.id, text: source.label }));
  }
  dom.captureSelect.value = CAPTURE_SOURCES.some((item) => item.id === settings.capture)
    ? settings.capture
    : 'auto';
}

function setEngine(engine) {
  if (state.busy || state.recording) return;
  state.engine = ['cloud', 'ollama'].includes(engine) ? engine : 'local';
  settings.engine = state.engine;
  $$('.seg-btn', dom.engineGroup).forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.engine === state.engine));
  });
  dom.cloudConsent.checked = Boolean(settings.cloudConsent);
  dom.ollamaUrl.value = settings.ollamaBase || OLLAMA.defaultBase;
  dom.ollamaModel.value = settings.ollamaModel || OLLAMA.defaultModel;
  syncOptions();
}

function syncOptions() {
  setText(
    dom.statusEngine,
    state.engine === 'cloud'
      ? 'سحابي (اختياري)'
      : state.engine === 'ollama'
        ? 'Ollama (خارجي)'
        : 'محلي'
  );
  dom.statusEngine.classList.toggle('is-ok', state.engine !== 'cloud');
  dom.statusEngine.classList.toggle('is-warn', state.engine === 'cloud');

  setText(
    dom.engineHint,
    state.engine === 'cloud'
      ? 'Pollinations: نتائج أغنى، ويُرسل النص المستخرج فقط بعد موافقتك.'
      : state.engine === 'ollama'
        ? 'Ollama: نموذج لغوي تختاره أنت، ويُرسل النص المستخرج إلى الرابط الذي تحدده.'
        : 'TF-IDF محلي: سريع، بلا إنترنت، واستخراجي وليس ترجمة.'
  );
  const needsConsent = state.engine === 'cloud' || state.engine === 'ollama';
  dom.cloudConsentWrap.hidden = !needsConsent;
  dom.ollamaSettings.hidden = state.engine !== 'ollama';
  setText(
    dom.aiConsentText,
    state.engine === 'ollama'
      ? 'أوافق على إرسال النص المستخرج فقط إلى رابط Ollama الذي حدّدته؛ قد يكون خارج جهازك. لا يُرسل ملف PDF.'
      : 'أوافق على إرسال النص المستخرج فقط إلى text.pollinations.ai. لا يُرسل ملف PDF ولا اسمه.'
  );

  const narration = NARRATION_PROVIDERS.find((item) => item.id === dom.narrationSelect.value) ||
    NARRATION_PROVIDERS[0];
  let narrationHint = narration.description;
  if (narration.id === 'auto' && state.ttsInfo) {
    narrationHint += state.ttsInfo.browser.available
      ? ' سيُستخدم صوت المتصفح إن وُجد.'
      : ' سيُستخدم التعليق السحابي إن توفر.';
  }
  setText(dom.narrationHint, narrationHint);

  const capture = CAPTURE_SOURCES.find((item) => item.id === dom.captureSelect.value) || CAPTURE_SOURCES[0];
  let captureHint = capture.description;
  if (state.ttsInfo && capture.id === 'tab' && !state.ttsInfo.tab.available) {
    captureHint += ' غير متاح في هذا المتصفح؛ سيُستخدم الميكروفون أو التسجيل الصامت.';
  }
  setText(dom.captureHint, captureHint);
  updateVideoPanel();
}

function applyTtsInfo(info) {
  state.ttsInfo = info;
  if (info.browser.available) {
    setText(dom.ttsStatus, info.browser.arabic ? 'صوت المتصفح جاهز' : 'صوت المتصفح (نطق تقريبي)');
    dom.ttsStatus.classList.toggle('is-warn', !info.browser.arabic);
    dom.ttsStatus.classList.toggle('is-ok', Boolean(info.browser.arabic));
    dom.ttsStatus.classList.remove('is-bad');
  } else if (info.cloud.available) {
    setText(dom.ttsStatus, 'سحابي متاح');
    dom.ttsStatus.classList.remove('is-warn', 'is-bad');
    dom.ttsStatus.classList.add('is-ok');
  } else {
    setText(dom.ttsStatus, 'بدون تعليق');
    dom.ttsStatus.classList.remove('is-ok', 'is-warn');
    dom.ttsStatus.classList.add('is-bad');
  }
  syncOptions();
}

/* ------------------------------------------------------------------ */
/* مربع الحوار Confirm                                                 */
/* ------------------------------------------------------------------ */

function confirmDialog(message, { okLabel = 'متابعة', cancelLabel = 'إلغاء', title = 'تأكيد' } = {}) {
  setText(dom.confirmMessage, message);
  setText(dom.confirmOk, okLabel);
  setText(dom.confirmCancel, cancelLabel);
  setText(document.getElementById('confirm-title'), title);
  if (!dom.confirmDialog.open) dom.confirmDialog.showModal();
  return new Promise((resolve) => {
    state.confirmResolve = resolve;
  });
}

function resolveConfirm(value) {
  const resolve = state.confirmResolve;
  state.confirmResolve = null;
  if (dom.confirmDialog.open) dom.confirmDialog.close();
  if (resolve) resolve(value);
}

/* ------------------------------------------------------------------ */
/* الملف ونطاق الصفحات                                                 */
/* ------------------------------------------------------------------ */

function updateStartState() {
  const ready = Boolean(state.file && state.fileInfo && !state.busy);
  dom.startBtn.disabled = !ready || state.recording;
  dom.professorBtn.disabled = !ready || state.recording;
  dom.setupPanel.setAttribute('aria-busy', String(state.busy));
  dom.cancelBtn.hidden = !state.busy;
}

async function acceptFile(file) {
  if (!file || state.busy || state.recording) return;
  clearAlerts();
  dom.scannedWarning.hidden = true;
  state.pending = null;
  state.allowScanned = false;
  state.fileInfo = null;
  updateStartState();

  try {
    await validatePdfFile(file);
  } catch (error) {
    showAlert(friendlyError(error), 'error');
    return;
  }

  state.file = file;
  setText(dom.fileName, file.name);
  setText(dom.fileMeta, `${formatBytes(file.size)} · جارٍ قراءة عدد الصفحات…`);
  dom.fileCard.hidden = false;
  dom.dropzone.hidden = true;
  updateStartState();

  try {
    const info = await state.extractor.inspect(file);
    const numPages = Math.max(1, Number(info.numPages) || 1);
    state.fileInfo = { numPages, meta: info.meta || {} };
    dom.pageFrom.min = '1';
    dom.pageFrom.max = String(numPages);
    dom.pageTo.min = '1';
    dom.pageTo.max = String(numPages);
    dom.pageFrom.value = '1';
    dom.pageTo.value = String(numPages);
    setText(dom.fileMeta, `${formatBytes(file.size)} · ${arNum(numPages)} صفحة`);
    dom.pageRangePanel.hidden = false;
    updatePageHint();
    updateStartState();
    notify(`تم تحميل ${file.name}: ${arNum(numPages)} صفحة.`);
    toast('تم قراءة الملف محلياً. اختر نطاق الصفحات ثم ابدأ المعالجة.', 'ok', 4200);
  } catch (error) {
    setText(dom.fileMeta, `${formatBytes(file.size)} · تعذّرت القراءة`);
    showAlert(friendlyError(error), 'error');
    updateStartState();
  }
}

function updatePageHint() {
  if (!state.fileInfo) {
    setText(dom.pageHint, '');
    return null;
  }
  try {
    const range = validatePageRange(dom.pageFrom.value, dom.pageTo.value, state.fileInfo.numPages);
    dom.pageHint.classList.remove('is-error');
    setText(
      dom.pageHint,
      `سيُعالج ${arNum(range.count)} من ${arNum(state.fileInfo.numPages)} صفحة. يمكن تضييق النطاق لتسريع المعالجة.`
    );
    return range;
  } catch (error) {
    dom.pageHint.classList.add('is-error');
    setText(dom.pageHint, friendlyError(error));
    return null;
  }
}

function showScannedWarning(scan) {
  const readable = Math.max(0, scan.total - scan.empty);
  const message = readable
    ? `تم العثور على نص في ${arNum(readable)} من ${arNum(scan.total)} صفحة داخل النطاق. بقية الصفحات قد تكون صوراً ممسوحة ضوئياً تحتاج إلى OCR، والتطبيق لا ينفّذ OCR. يمكنك المتابعة بالنص المتاح.`
    : 'لم يُعثر على نص قابل للاستخراج في النطاق المحدد. قد يكون الملف ممسوحاً ضوئياً بصور فقط، ويحتاج إلى OCR خارجي.';
  setText(dom.scannedText, message);
  dom.scannedWarning.hidden = false;
  dom.scannedContinue.focus();
  notify(message);
}

function removeFile() {
  stopPreview();
  state.file = null;
  state.fileInfo = null;
  state.pending = null;
  state.allowScanned = false;
  dom.fileInput.value = '';
  dom.dropzone.hidden = false;
  dom.fileCard.hidden = true;
  dom.pageRangePanel.hidden = true;
  dom.scannedWarning.hidden = true;
  setText(dom.pageHint, '');
  updateStartState();
}

/* ------------------------------------------------------------------ */
/* شريط التقدم والمراحل                                                */
/* ------------------------------------------------------------------ */

function resetStages() {
  clear(dom.stageList);
  STAGES.forEach((stage, index) => {
    const item = el('li', { class: 'stage-item', dataset: { stage: stage.id } }, [
      el('span', { class: 'stage-dot', 'aria-hidden': 'true' }, [arNum(index + 1)]),
      el('span', { class: 'stage-label', text: stage.label }),
      el('span', { class: 'stage-detail', text: stage.detail })
    ]);
    dom.stageList.append(item);
  });
}

function markStage(id, status, detail = '') {
  state.currentStage = id || state.currentStage;
  const item = dom.stageList.querySelector(`[data-stage="${id}"]`);
  if (!item) return;
  item.classList.remove('is-active', 'is-done', 'is-error');
  if (status) item.classList.add(`is-${status}`);
  if (status === 'active') item.setAttribute('aria-current', 'step');
  else item.removeAttribute('aria-current');

  const dot = item.querySelector('.stage-dot');
  clear(dot);
  const index = STAGES.findIndex((stage) => stage.id === id);
  if (status === 'done') dot.append(icon('check'));
  else if (status === 'error') dot.append(icon('alert'));
  else dot.append(document.createTextNode(arNum(index + 1)));

  if (detail) setText(item.querySelector('.stage-detail'), detail);
}

function setStageDetail(id, detail) {
  const item = dom.stageList.querySelector(`[data-stage="${id}"]`);
  if (item) setText(item.querySelector('.stage-detail'), detail);
}

function setProgress(ratio, message = '') {
  const value = clamp(ratio, 0, 1);
  state.progress = value;
  dom.progressFill.style.width = `${Math.round(value * 100)}%`;
  dom.progressBar.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  setText(dom.progressPercent, formatPercent(value));
  if (message) setText(dom.progressSubtitle, message);
}

function beginBusy(message = 'جارٍ معالجة المحاضرة…') {
  state.busy = true;
  state.currentStage = '';
  clearAlerts();
  clearTimeout(state.progressTimer);
  resetStages();
  setProgress(0, message);
  setAnimeMood('أبدأ العمل…');
  dom.progressPanel.hidden = false;
  updateStartState();
  updateVideoPanel();
  dom.progressPanel.scrollIntoView({ block: 'nearest', behavior: state.reducedMotion ? 'auto' : 'smooth' });
}

function endBusy() {
  state.busy = false;
  state.abortController = null;
  updateStartState();
  updateVideoPanel();
}

function hideProgress(immediate = false) {
  clearTimeout(state.progressTimer);
  if (immediate) {
    dom.progressPanel.hidden = true;
    return;
  }
  state.progressTimer = setTimeout(() => {
    dom.progressPanel.hidden = true;
  }, 1000);
}

function handlePipelineError(error) {
  const aborted = isAbortError(error) || error?.name === 'AbortError';
  if (aborted) {
    showAlert(ERROR_MESSAGES.CANCELLED, 'warn');
    hideProgress(true);
    return;
  }
  const message = friendlyError(error);
  if (state.currentStage) markStage(state.currentStage, 'error', message);
  setAnimeMood('حصل خطأ…');
  showAlert(message, 'error');
  hideProgress();
}

function cancelAll() {
  if (state.abortController) {
    state.abortController.abort();
    state.extractor.terminate();
  }
  if (state.recording && state.recorder) state.recorder.cancel();
  if (state.previewing) stopPreview();
  state.busy = false;
  state.abortController = null;
  hideProgress(true);
  updateStartState();
  setAnimeMood('تم الإلغاء');
  showAlert(ERROR_MESSAGES.CANCELLED, 'warn');
}

/* ------------------------------------------------------------------ */
/* المسار الكامل للمعالجة                                              */
/* ------------------------------------------------------------------ */

async function runProfessorPipeline() {
  if (state.busy || state.recording) return;
  if (!state.file || !state.fileInfo) {
    showAlert('اختر ملف PDF صالحاً قبل بدء شرح الأستاذ.', 'warn');
    return;
  }

  if (!['cloud', 'ollama'].includes(state.engine)) setEngine('cloud');
  if (dom.narrationSelect.value === 'none') {
    dom.narrationSelect.value = 'auto';
    settings.narration = 'auto';
  }
  if (dom.captureSelect.value === 'none') {
    dom.captureSelect.value = 'auto';
    settings.capture = 'auto';
  }
  syncOptions();

  if (!dom.cloudConsent.checked) {
    showAlert(ERROR_MESSAGES.CLOUD_CONSENT, 'warn');
    dom.cloudConsent.focus();
    return;
  }

  setMode('professor');
  setAnimeMood('أكتب شرح الأستاذ…');
  const previousId = state.doc?.id || '';
  state.autoVideo = true;
  await runPipeline();
  state.autoVideo = false;

  if (!state.doc || state.doc.id === previousId) return;
  if (state.doc.engine === 'local') {
    showAlert('تعذّر توليد شرح الأستاذ بالذكاء الاصطناعي؛ سيُعرض الشرح المحلي المنظّم.', 'warn', {
      timeout: 7000
    });
  }
  activateTab('video');
  try {
    await ensurePlan();
    toast('شرح الأستاذ جاهز. اضغط «بدء التسجيل» واختر «صوت التبويب» ليظهر الصوت في الفيديو.', 'ok', 9000);
  } catch (error) {
    if (!isAbortError(error)) showAlert(friendlyError(error), 'error');
  }
}

async function runPipeline() {
  if (state.busy || state.recording) return;
  if (!state.file || !state.fileInfo) {
    showAlert('اختر ملف PDF صالحاً قبل بدء المعالجة.', 'warn');
    return;
  }
  if (['cloud', 'ollama'].includes(state.engine) && !dom.cloudConsent.checked) {
    showAlert(ERROR_MESSAGES.CLOUD_CONSENT, 'warn');
    dom.cloudConsent.focus();
    return;
  }

  const range = updatePageHint();
  if (!range) {
    showAlert(ERROR_MESSAGES.RANGE_INVALID, 'error');
    return;
  }
  if (range.count > LIMITS.maxPages) {
    showAlert(`الحد الأقصى ${arNum(LIMITS.maxPages)} صفحة في المرة الواحدة.`, 'warn');
    return;
  }

  const controller = new AbortController();
  state.abortController = controller;
  beginBusy('جارٍ التحقق من الملف…');

  try {
    markStage('read', 'active');
    await validatePdfFile(state.file);
    if (controller.signal.aborted) throw abortError();
    markStage('read', 'done');

    markStage('extract', 'active');
    setProgress(0.14, 'جارٍ استخراج النص من الصفحات…');
    const result = await state.extractor.extract(state.file, {
      from: range.from,
      to: range.to,
      signal: controller.signal,
      onProgress: ({ page, total, ratio }) => {
        setProgress(0.14 + clamp(ratio, 0, 1) * 0.34, `جارٍ قراءة الصفحة ${arNum(page)} من ${arNum(total)}…`);
        setStageDetail('extract', `${arNum(page)} / ${arNum(total)}`);
      }
    });
    const cleaned = cleanExtractedText(result.pages);
    const scan = detectScannedPages(cleaned.pages);
    markStage('extract', 'done', `${arNum(cleaned.stats.pages)} صفحة`);

    if (scan.scanned && !state.allowScanned) {
      state.pending = { cleaned, range };
      hideProgress(true);
      endBusy();
      showScannedWarning(scan);
      return;
    }

    await continueWithText(cleaned, range, controller.signal);
  } catch (error) {
    handlePipelineError(error);
  } finally {
    endBusy();
  }
}

async function resumePending() {
  if (!state.pending || state.busy) return;
  const { cleaned, range } = state.pending;
  state.pending = null;
  state.allowScanned = true;
  dom.scannedWarning.hidden = true;

  const controller = new AbortController();
  state.abortController = controller;
  beginBusy('جارٍ متابعة الصفحات التي تحتوي نصاً…');
  markStage('read', 'done');
  markStage('extract', 'done', 'تم تجاوز الصفحات الفارغة');
  try {
    await continueWithText(cleaned, range, controller.signal);
  } catch (error) {
    handlePipelineError(error);
  } finally {
    endBusy();
  }
}

async function continueWithText(cleaned, range, signal) {
  let text = cleaned.text || '';
  if (text.length > LIMITS.maxTextChars) {
    text = text.slice(0, LIMITS.maxTextChars);
    cleaned.notice = `تمت معالجة أول ${arNum(LIMITS.maxTextChars)} حرفاً من النص المستخرج.`;
  }
  if (text.length < 80) {
    throw cleaned.stats.pages === 0 || !text ? 'PDF_NO_TEXT' : 'TEXT_TOO_SHORT';
  }

  markStage('summarize', 'active', ENGINE_LABELS[state.engine] || ENGINE_LABELS.local);
  setProgress(0.52, 'جارٍ توليد المحتوى…');
  setAnimeMood('أجهّز الشرح…');

  const title = detectTitle(state.file?.name || '', text);
  const source = { pages: range.count, chars: text.length, fileName: state.file?.name || '' };
  const onAiStatus = (message) => {
    setProgress(0.58, message);
    setStageDetail('summarize', message);
  };
  let doc;

  if (state.engine === 'cloud' || state.engine === 'ollama') {
    try {
      const options = {
        text,
        mode: state.mode,
        title,
        source,
        fileName: state.file?.name || '',
        signal,
        onStatus: onAiStatus
      };
      const result =
        state.engine === 'cloud'
          ? await generateCloudDocument(options)
          : await generateOllamaDocument({
              ...options,
              baseUrl: dom.ollamaUrl.value.trim() || settings.ollamaBase || OLLAMA.defaultBase,
              model: dom.ollamaModel.value.trim() || settings.ollamaModel || OLLAMA.defaultModel
            });
      doc = result.doc;
    } catch (error) {
      if (isAbortError(error) || signal.aborted) throw abortError();
      const message = friendlyError(error);
      const fallbackMessage = message.includes('تم الرجوع')
        ? message
        : `${message} تم الرجوع إلى المحرك المحلي.`;
      doc = generateLocalDocument({
        text,
        mode: state.mode,
        title,
        source,
        fileName: state.file?.name || ''
      });
      doc.notice = [fallbackMessage, doc.notice].filter(Boolean).join(' ');
      doc.fallbackFrom = state.engine;
      showAlert(fallbackMessage, 'warn', { timeout: 7000 });
    }
  } else {
    doc = generateLocalDocument({
      text,
      mode: state.mode,
      title,
      source,
      fileName: state.file?.name || ''
    });
  }

  if (cleaned.notice) doc.notice = [cleaned.notice, doc.notice].filter(Boolean).join(' ');
  doc.source = {
    ...doc.source,
    pages: range.count,
    chars: text.length,
    fileName: state.file?.name || doc.source?.fileName || ''
  };

  if (signal.aborted) throw abortError();
  markStage('summarize', 'done', ENGINE_LABELS[doc.engine] || ENGINE_LABELS.local);
  setProgress(0.82, 'جارٍ بناء الشرائح…');

  markStage('slides', 'active');
  const slides = buildSlides(doc);
  if (!slides.length) throw 'GENERIC';
  state.doc = doc;
  state.slides = slides;
  state.ttsPlan = null;
  state.ttsPlanKey = '';
  state.previewPlayback = null;
  state.renderer.setSlides(slides, { meta: { title: doc.title, mode: doc.mode } });
  markStage('slides', 'done', `${arNum(slides.length)} شريحة`);
  markStage('record', 'done', 'اختياري');

  renderResult();
  setProgress(1, 'اكتملت المعالجة.');

  try {
    await saveLecture(doc);
    await refreshHistory();
  } catch (error) {
    setText(dom.dbStatus, friendlyError(error));
    dom.dbStatus.classList.add('is-warn');
  }

  hideProgress();
  toast('اكتملت المعالجة. يمكنك مراجعة النتيجة أو إنشاء الفيديو.', 'ok', 6000);
}

/* ------------------------------------------------------------------ */
/* عرض النتيجة                                                         */
/* ------------------------------------------------------------------ */

function collectQuestions(doc) {
  const questions = [];
  for (const section of doc?.sections || []) {
    for (const question of section.questions || []) {
      questions.push(question);
    }
  }
  return questions;
}

function renderDoc(doc) {
  clear(dom.docView);
  if (!doc) return;

  if (doc.bilingual) {
    const subject = doc.subject?.ar || 'موضوع عام';
    const subjectEn = doc.subject?.en || 'General Studies';
    dom.docView.append(
      el('div', { class: 'doc-bilingual-head' }, [
        el('strong', { text: `المادة: ${subject} — ${subjectEn}` }),
        el('p', { lang: 'en', dir: 'ltr', class: 'doc-en', text: doc.titleEn || subjectEn })
      ])
    );
  }

  for (const section of doc.sections || []) {
    if (section.heading) {
      dom.docView.append(el('h2', { text: section.heading }));
    }
    for (const paragraph of section.paragraphs || []) {
      dom.docView.append(el('p', { text: paragraph }));
    }
    if ((section.bullets || []).length) {
      dom.docView.append(
        el('ul', {}, (section.bullets || []).map((bullet) => el('li', { text: bullet })))
      );
    }
    if (doc.bilingual && section.headingEn) {
      dom.docView.append(
        el('h3', { lang: 'en', dir: 'ltr', class: 'doc-en-head', text: section.headingEn })
      );
    }
    if (doc.bilingual) {
      for (const paragraph of section.paragraphsEn || []) {
        dom.docView.append(el('p', { lang: 'en', dir: 'ltr', class: 'doc-en', text: paragraph }));
      }
      if ((section.bulletsEn || []).length) {
        dom.docView.append(
          el('ul', { class: 'doc-en-list', lang: 'en', dir: 'ltr' },
            (section.bulletsEn || []).map((bullet) => el('li', { text: bullet })))
        );
      }
    }
    for (const definition of section.definitions || []) {
      dom.docView.append(
        el('div', { class: 'doc-definition' }, [
          el('strong', { text: definition.term }),
          el('p', { text: definition.definition }),
          doc.bilingual && definition.termEn
            ? el('span', { lang: 'en', dir: 'ltr', class: 'doc-en', text: definition.termEn })
            : null
        ].filter(Boolean))
      );
    }
    if ((section.questions || []).length) {
      dom.docView.append(
        el('ol', { class: 'doc-questions' }, (section.questions || []).map((question) =>
          el('li', { text: question.question })
        ))
      );
    }
  }

  const questions = collectQuestions(doc);
  if (questions.length) {
    const answers = el('section', { class: 'doc-answers' }, [
      el('h2', { text: 'الإجابات النموذجية' }),
      el('ol', {}, questions.map((question) => el('li', { text: question.answer })))
    ]);
    dom.docView.append(answers);
  }

  if ((doc.keyTerms || []).length) {
    dom.docView.append(el('h2', { text: 'المصطلحات الأساسية' }));
    dom.docView.append(
      el('div', { class: 'doc-terms' }, doc.keyTerms.map((term) =>
        el('div', { class: 'doc-term' }, [
          el('strong', { text: term.term }),
          el('span', { text: term.gloss || 'مصطلح وارد في المحاضرة' })
        ])
      ))
    );
  }

  if (!dom.docView.childElementCount) {
    dom.docView.append(el('p', { class: 'doc-empty', text: 'لا يوجد محتوى لعرضه.' }));
  }
}

function resetVideoPreview() {
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.videoUrl = null;
  state.videoBlob = null;
  state.videoFileName = '';
  dom.recordPreview.pause?.();
  dom.recordPreview.removeAttribute('src');
  try {
    dom.recordPreview.load();
  } catch {
    /* ignore */
  }
  dom.recordPreview.hidden = true;
  dom.videoPlaceholder.hidden = false;
  dom.recordDownload.disabled = true;
  dom.downloadNarration.disabled = true;
  dom.recordProgressFill.style.width = '0%';
  dom.recordBar.setAttribute('aria-valuenow', '0');
  setText(dom.recordTime, '٠٠:٠٠ / ٠٠:٠٠');
  setText(dom.recordStatus, '');
}

function renderResult() {
  const doc = state.doc;
  if (!doc) return;

  dom.results.hidden = false;
  setText(dom.resultTitle, doc.title);
  setText(
    dom.resultSubtitle,
    doc.bilingual && doc.titleEn && doc.titleEn !== doc.subject?.en
      ? `${doc.subtitle || ''} · ${doc.titleEn}`
      : doc.subtitle || ''
  );
  setText(dom.resultEngine, ENGINE_LABELS[doc.engine] || ENGINE_LABELS.local);
  clear(dom.resultChips);
  const chips = [
    chip('doc', MODE_MAP[doc.mode]?.short || 'محاضرة'),
    chip('file', `${arNum(doc.source?.pages || 0)} صفحة`),
    chip('sparkles', `${arNum(doc.source?.words || 0)} كلمة`),
    chip('history', formatDate(doc.createdAt, false))
  ];
  if (doc.subject) {
    chips.unshift(chip('sparkles', `${doc.subject.ar} / ${doc.subject.en}`));
  }
  dom.resultChips.append(...chips);

  const hasNotice = Boolean(doc.notice);
  dom.resultNotice.hidden = !hasNotice;
  if (hasNotice) setText(dom.resultNoticeText, doc.notice);

  renderDoc(doc);
  renderSlideList();
  resetVideoPreview();
  dom.downloadNarration.disabled = !state.slides.length;
  state.slideIndex = 0;
  state.previewTime = 0;
  state.previewing = false;
  state.zoom = 1;
  dom.slideCanvas.style.transform = '';
  updateSlideUI();
  updateVideoPanel();
  activateTab('content');
  laughAnime('أنجزت الشرح!');
  dom.results.scrollIntoView({ block: 'start', behavior: state.reducedMotion ? 'auto' : 'smooth' });
}

function renderSlideList() {
  clear(dom.slideTimeline);
  setText(dom.slideTotal, arNum(state.slides.length));
  state.slides.forEach((slide, index) => {
    const button = el('button', {
      type: 'button',
      class: 'slide-item',
      dataset: { index: String(index) },
      on: { click: () => seekToSlide(index) }
    }, [
      el('span', { class: 'slide-num', text: arNum(index + 1) }),
      el('span', { class: 'slide-item-text' }, [
        el('span', { class: 'slide-item-title', text: slide.title || 'شريحة' }),
        el('span', { class: 'slide-item-type', text: SLIDE_TYPE_LABELS[slide.type] || slide.type })
      ]),
      el('span', { class: 'slide-item-dur', text: formatClock(slide.duration) })
    ]);
    dom.slideTimeline.append(el('li', {}, [button]));
  });
  updateSlideUI();
}

function updateSlideUI() {
  if (!state.renderer) return;
  const total = state.slides.length;
  if (!total) {
    setText(dom.slideCounter, '٠ / ٠');
    setText(dom.slideTime, '٠٠:٠٠ / ٠٠:٠٠');
    setText(dom.slideNarration, '');
    return;
  }
  const index = clamp(state.slideIndex, 0, total - 1);
  setText(dom.slideCounter, `${arNum(index + 1)} / ${arNum(total)}`);
  setText(dom.slideTime, `${formatClock(state.previewTime)} / ${formatClock(state.renderer.duration)}`);
  setText(dom.slideNarration, getSlideNarration(state.slides[index]));
  $$('.slide-item', dom.slideTimeline).forEach((button) => {
    const active = Number(button.dataset.index) === index;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function setPlayButton(playing) {
  setIcon(dom.slidePlay, playing ? 'pause' : 'play');
  dom.slidePlay.setAttribute('aria-label', playing ? 'إيقاف المعاينة' : 'تشغيل المعاينة');
  dom.slidePlay.setAttribute('aria-pressed', String(playing));
}

function speakSlide(index) {
  const slide = state.slides[index];
  if (!slide || !state.doc) return;
  const narrationPref = state.tts.resolveNarration(dom.narrationSelect.value);
  if (state.ttsPlan && state.ttsPlan.narration === 'browser') {
    state.tts.speak(getSlideNarration(slide), state.ttsPlan.voice);
    return;
  }
  if (state.ttsPlan && state.ttsPlan.narration === 'cloud') {
    try {
      if (!state.previewPlayback) {
        state.previewPlayback = state.tts.createPlayback(state.ttsPlan);
      }
      state.previewPlayback.playSlide(index);
    } catch {
      /* المعاينة تبقى مرئية */
    }
    return;
  }
  if (narrationPref === 'browser' && dom.narrationSelect.value !== 'cloud') {
    state.tts.speak(getSlideNarration(slide), state.ttsInfo?.browser?.voice || null);
  }
}

function previewTick() {
  if (!state.previewing) return;
  const elapsed = (performance.now() - state.previewStart) / 1000;
  state.previewTime = Math.min(elapsed, state.renderer.duration);
  state.renderer.drawAt(state.previewTime);
  const index = state.renderer.getSlideIndexAt(state.previewTime);
  if (index !== state.slideIndex) {
    state.slideIndex = index;
    updateSlideUI();
    speakSlide(index);
  } else {
    setText(dom.slideTime, `${formatClock(state.previewTime)} / ${formatClock(state.renderer.duration)}`);
  }
  if (state.previewTime >= state.renderer.duration - 0.01) {
    stopPreview();
    state.previewTime = state.renderer.duration;
    state.renderer.drawAt(state.previewTime);
    updateSlideUI();
    return;
  }
  state.previewRaf = requestAnimationFrame(previewTick);
}

function startPreview() {
  if (!state.slides.length || state.recording) return;
  if (state.previewing) {
    stopPreview();
    return;
  }
  if (state.previewTime >= state.renderer.duration - 0.05) state.previewTime = 0;
  state.previewing = true;
  state.previewStart = performance.now() - state.previewTime * 1000;
  state.slideIndex = state.renderer.getSlideIndexAt(state.previewTime);
  setPlayButton(true);
  speakSlide(state.slideIndex);
  state.previewRaf = requestAnimationFrame(previewTick);
}

function stopPreview() {
  if (!state.previewing) return;
  state.previewing = false;
  if (state.previewRaf) cancelAnimationFrame(state.previewRaf);
  state.previewRaf = 0;
  state.tts.stop();
  if (state.previewPlayback) {
    state.previewPlayback.stop();
    state.previewPlayback.dispose();
    state.previewPlayback = null;
  }
  setPlayButton(false);
}

function seekToSlide(index) {
  if (!state.slides.length) return;
  const wasPlaying = state.previewing;
  if (wasPlaying) stopPreview();
  state.slideIndex = clamp(index, 0, state.slides.length - 1);
  state.previewTime = state.renderer.getStartTime(state.slideIndex);
  state.renderer.drawAt(state.previewTime);
  updateSlideUI();
  if (wasPlaying) startPreview();
}

function applyZoom(nextZoom) {
  state.zoom = clamp(nextZoom, 1, 2.5);
  dom.slideCanvas.style.transform = state.zoom === 1 ? '' : `scale(${state.zoom})`;
  dom.slideStage.scrollTo({
    left: (dom.slideStage.scrollWidth - dom.slideStage.clientWidth) / 2,
    top: (dom.slideStage.scrollHeight - dom.slideStage.clientHeight) / 2,
    behavior: state.reducedMotion ? 'auto' : 'smooth'
  });
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (dom.slideStage.requestFullscreen) await dom.slideStage.requestFullscreen();
    else toast('ملء الشاشة غير مدعوم في هذا المتصفح.', 'warn');
  } catch {
    toast('تعذّر تفعيل ملء الشاشة. جرّب مرة أخرى بعد إغلاق النوافذ المنبثقة.', 'warn');
  }
}

/* ------------------------------------------------------------------ */
/* التبويبات                                                           */
/* ------------------------------------------------------------------ */

function activateTab(name) {
  const tabs = $$('.result-tab');
  const panels = $$('.result-panel');
  if (!tabs.length || !panels.length) return;
  state.activeTab = name;
  tabs.forEach((tab) => {
    const active = tab.dataset.panel === name;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  panels.forEach((panel) => {
    panel.hidden = panel.id !== `panel-${name}`;
  });
  if (name !== 'slides') stopPreview();
  if (name === 'slides') {
    requestAnimationFrame(() => {
      state.renderer.drawAt(state.previewTime);
      updateSlideUI();
    });
  }
  if (name === 'video') updateVideoPanel();
}

/* ------------------------------------------------------------------ */
/* التعليق الصوتي والتسجيل                                             */
/* ------------------------------------------------------------------ */

async function ensurePlan() {
  if (!state.slides.length || !state.doc) throw 'GENERIC';
  const preference = state.tts.resolveNarration(dom.narrationSelect.value);
  const key = `${preference}:${state.doc.id}:${state.slides.map((slide) => slide.id).join('|')}`;
  if (state.ttsPlan && state.ttsPlanKey === key) return state.ttsPlan;

  if (preference === 'cloud') {
    if (!settings.ttsConsent) {
      const ok = await confirmDialog(
        'سيُرسل نص التعليق فقط (وليس ملف PDF) إلى خدمة Sound of Text لتحويله إلى كلام عربي. يتطلب ذلك اتصالاً بالإنترنت. هل توافق؟',
        { okLabel: 'أوافق', title: 'التعليق السحابي' }
      );
      if (!ok) throw 'TTS_CONSENT';
      settings.ttsConsent = true;
    }
  }

  state.preparingPlan = true;
  updateVideoPanel();
  setText(
    dom.recordStatus,
    preference === 'cloud' ? 'جارٍ تجهيز التعليق السحابي…' : 'جارٍ تجهيز التعليق…'
  );

  try {
    let plan;
    try {
      plan = await state.tts.prepare(state.slides, {
        narration: preference,
        onProgress: ({ message }) => setText(dom.recordStatus, message)
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      if (preference === 'cloud' && state.ttsInfo?.browser?.available) {
        showAlert('تعذّر تجهيز التعليق السحابي. سيُستخدم صوت المتصفح بدلاً منه.', 'warn', {
          timeout: 7000
        });
        plan = await state.tts.prepare(state.slides, { narration: 'browser' });
      } else {
        throw error;
      }
    }

    if (plan.notes?.length) {
      toast(plan.notes[0], 'warn', 6000);
    }
    const currentIndex = state.slideIndex;
    state.slides.forEach((slide, index) => {
      if (plan.slides[index]) slide.duration = plan.slides[index].duration;
    });
    state.renderer.setSlides(state.slides, {
      meta: { title: state.doc.title, mode: state.doc.mode }
    });
    state.slideIndex = clamp(currentIndex, 0, state.slides.length - 1);
    state.previewTime = state.renderer.getStartTime(state.slideIndex);
    state.renderer.drawAt(state.previewTime);
    state.ttsPlan = plan;
    state.ttsPlanKey = key;
    state.previewPlayback = null;
    renderSlideList();
    updateSlideUI();

    const used =
      plan.narration === 'browser'
        ? 'صوت المتصفح'
        : plan.narration === 'cloud'
          ? 'خدمة سحابية'
          : 'بدون تعليق';
    setText(dom.recordStatus, `التعليق جاهز: ${used}.`);
    return plan;
  } finally {
    state.preparingPlan = false;
    updateVideoPanel();
  }
}

function updateVideoPanel() {
  const support = getRecordingSupport(true);
  if (!support.supported) {
    setText(dom.recordSupport, ERROR_MESSAGES.REC_UNSUPPORTED);
    dom.recordSupport.classList.add('is-error-text');
    setText(dom.recordStatusMini, 'غير مدعوم');
    dom.recordStatusMini.classList.remove('is-ok');
    dom.recordStatusMini.classList.add('is-bad');
  } else {
    const codec = support.mimeType.includes('vp9') ? 'VP9' : support.mimeType.includes('vp8') ? 'VP8' : 'WebM';
    setText(dom.recordSupport, `MediaRecorder جاهز بصيغة ${codec} + Opus داخل WebM.`);
    setText(dom.recordStatusMini, 'WebM مدعوم');
    dom.recordStatusMini.classList.remove('is-bad');
    dom.recordStatusMini.classList.add('is-ok');
  }

  const narration = state.tts.resolveNarration(dom.narrationSelect.value);
  if (narration === 'browser') {
    setText(
      dom.recordAudioNote,
      'التعليق بصوت المتصفح. لتسجيله داخل الفيديو اختر «صوت التبويب» أو «الميكروفون».'
    );
  } else if (narration === 'cloud') {
    setText(
      dom.recordAudioNote,
      'التعليق من الخدمة السحابية. لتسجيله داخل الفيديو اختر «صوت التبويب» أو «الميكروفون».'
    );
  } else {
    setText(dom.recordAudioNote, 'لن يُشغَّل تعليق تلقائي؛ يمكنك التحدث عبر الميكروفون إن أردت.');
  }

  const capture = state.tts.resolveCapture(dom.captureSelect.value);
  if (capture === 'tab') {
    setText(
      dom.recordCaptureNote,
      'سيُطلب منك اختيار هذا التبويب وتفعيل «مشاركة صوت التبويب» أثناء بدء التسجيل.'
    );
  } else if (capture === 'mic') {
    setText(dom.recordCaptureNote, 'سيُطلب إذن الميكروفون عند بدء التسجيل.');
  } else {
    setText(dom.recordCaptureNote, 'التسجيل سيكون صامتاً (صورة فقط).');
  }

  dom.recordStart.disabled =
    !support.supported || !state.slides.length || state.busy || state.recording || state.preparingPlan;
  dom.recordStop.disabled = !state.recording;
  if (!state.recording && !state.preparingPlan) {
    setText(dom.recordStart, 'بدء التسجيل');
    setIcon(dom.recordStart, 'video');
  }
}

function setRecordingControls(active) {
  dom.recordStart.disabled = active || !getRecordingSupport(true).supported || !state.slides.length;
  dom.recordStop.disabled = !active;
  $$('.mode-tab', dom.modeTabs).forEach((button) => {
    button.disabled = active;
  });
  $$('.seg-btn', dom.engineGroup).forEach((button) => {
    button.disabled = active;
  });
  dom.narrationSelect.disabled = active;
  dom.captureSelect.disabled = active;
  dom.startBtn.disabled = active || !state.file || !state.fileInfo || state.busy;
  dom.professorBtn.disabled = active || !state.file || !state.fileInfo || state.busy;
}

function handleRecordingResult(result) {
  if (!result?.blob || result.blob.size === 0) {
    showAlert('لم يُنتج التسجيل ملفاً صالحاً. أعد المحاولة واترك التسجيل يعمل بضع ثوانٍ.', 'error');
    toast('تعذّر حفظ الفيديو؛ لم يُسجَّل أي محتوى.', 'error');
    return;
  }
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.videoBlob = result.blob;
  state.videoFileName = result.fileName;
  state.videoUrl = URL.createObjectURL(result.blob);
  dom.recordPreview.src = state.videoUrl;
  dom.recordPreview.hidden = false;
  dom.videoPlaceholder.hidden = true;
  dom.recordDownload.disabled = false;
  dom.recordProgressFill.style.width = '100%';
  dom.recordBar.setAttribute('aria-valuenow', '100');
  setText(dom.recordTime, `${formatClock(result.duration)} / ${formatClock(state.renderer?.duration || result.duration)}`);
  setText(
    dom.recordStatus,
    `اكتمل التسجيل: ${formatBytes(result.blob.size)}، ${result.hasAudio ? 'مع صوت' : 'بدون صوت'}. الملف: ${result.fileName}`
  );
  laughAnime('هاها، الفيديو جاهز!');
  toast('اكتمل التسجيل. يمكنك تشغيل الفيديو أو تنزيله.', 'ok', 6500);
}

async function startRecording() {
  if (state.recording || state.busy || !state.slides.length) return;
  clearAlerts();
  let plan;
  try {
    plan = await ensurePlan();
  } catch (error) {
    if (!isAbortError(error)) showAlert(friendlyError(error), 'error');
    return;
  }

  const captureKind = state.tts.resolveCapture(dom.captureSelect.value);
  if (plan.narration !== 'none' && captureKind === 'none') {
    const ok = await confirmDialog(
      'مصدر الصوت المختار «بدون صوت»، لذا لن يُسمع التعليق في الفيديو. يمكنك المتابعة بفيديو صامت، أو إلغاء واختيار صوت التبويب أو الميكروفون.',
      { okLabel: 'متابعة صامت', title: 'تنبيه الصوت' }
    );
    if (!ok) return;
  }

  let capture;
  try {
    capture = await state.tts.acquireCapture(captureKind, {
      onStatus: (message) => setText(dom.recordStatus, message)
    });
  } catch (error) {
    showAlert(friendlyError(error), 'error');
    return;
  }

  stopPreview();
  state.slideIndex = 0;
  state.previewTime = 0;
  state.renderer.drawAt(0);
  updateSlideUI();

  const playback = state.tts.createPlayback(plan);
  const controller = new AbortController();
  state.recordAbort = controller;
  state.recording = true;
  setRecordingControls(true);
  setText(dom.recordStatus, 'جارٍ تجهيز التسجيل…');
  setAnimeMood('أصوّر الشرح…');
  dom.recordProgressFill.style.width = '0%';
  dom.recordBar.setAttribute('aria-valuenow', '0');

  const recorder = new VideoRecorder({
    canvas: dom.slideCanvas,
    onProgress: ({ elapsed, total, ratio }) => {
      dom.recordProgressFill.style.width = `${Math.round(clamp(ratio, 0, 1) * 100)}%`;
      dom.recordBar.setAttribute('aria-valuenow', String(Math.round(clamp(ratio, 0, 1) * 100)));
      setText(dom.recordTime, `${formatClock(elapsed)} / ${formatClock(total)}`);
    },
    onStatus: (message) => setText(dom.recordStatus, message),
    onLevel: (rms) => {
      dom.recordLevel.style.width = `${Math.round(clamp(rms * 600, 0, 100))}%`;
    },
    onWarning: (code) => toast(friendlyError(code), 'warn', 7000),
    onSlide: (index) => {
      state.slideIndex = index;
      state.previewTime = state.renderer.getStartTime(index);
      updateSlideUI();
    }
  });
  state.recorder = recorder;

  try {
    const finished = recorder.start({
      plan,
      capture,
      renderer: state.renderer,
      playback,
      title: state.doc.title,
      signal: controller.signal
    });
    const result = await finished;
    handleRecordingResult(result);
  } catch (error) {
    if (!isAbortError(error) && error?.code !== 'REC_CANCELLED') {
      showAlert(friendlyError(error), 'error');
    } else {
      setText(dom.recordStatus, ERROR_MESSAGES.CANCELLED);
    }
  } finally {
    state.recording = false;
    state.recorder = null;
    state.recordAbort = null;
    capture?.stop?.();
    dom.recordLevel.style.width = '0%';
    setRecordingControls(false);
    updateVideoPanel();
  }
}

function stopRecording() {
  if (state.recorder && state.recording) {
    state.recorder.stop();
    setText(dom.recordStatus, 'جارٍ إنهاء التسجيل…');
  }
}

/* ------------------------------------------------------------------ */
/* السجل المحلي                                                        */
/* ------------------------------------------------------------------ */

function setDbStatus(text, kind = '') {
  setText(dom.dbStatus, text);
  dom.dbStatus.classList.remove('is-ok', 'is-warn', 'is-bad');
  if (kind) dom.dbStatus.classList.add(`is-${kind}`);
}

async function refreshHistory() {
  try {
    const records = await listLectures();
    state.history = records;
    renderHistoryList(records);
    const available = records.length > 0;
    dom.historyTeaser.hidden = !available;
    if (available) {
      setText(
        dom.historyTeaserText,
        `لديك ${arNum(records.length)} محاضرة محفوظة على هذا الجهاز. يمكنك فتحها أو حذفها من السجل.`
      );
    }
  } catch (error) {
    setDbStatus(friendlyError(error), 'warn');
  }
}

function renderHistoryList(records) {
  clear(dom.historyList);
  dom.historyEmpty.hidden = records.length > 0;
  records.forEach((record) => {
    const open = el('button', {
      type: 'button',
      class: 'history-open',
      on: { click: () => openLecture(record) }
    }, [
      el('span', { class: 'history-title', text: record.title || 'محاضرة' }),
      el('span', {
        class: 'history-meta',
        text: `${MODE_MAP[record.mode]?.label || 'محاضرة'} · ${arNum(record.pages || 0)} صفحة · ${formatDate(record.createdAt)}`
      })
    ]);
    const remove = el('button', {
      type: 'button',
      class: 'icon-btn danger',
      attrs: { 'aria-label': `حذف ${record.title || 'المحاضرة'}` },
      on: { click: () => removeLecture(record) }
    }, [icon('trash')]);
    dom.historyList.append(el('li', { class: 'history-item' }, [open, remove]));
  });
}

async function openLecture(record) {
  const doc = record?.doc;
  if (!doc) return;
  stopPreview();
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.videoUrl = null;
  state.doc = doc;
  state.slides = buildSlides(doc);
  state.ttsPlan = null;
  state.ttsPlanKey = '';
  state.previewPlayback = null;
  state.slideIndex = 0;
  state.previewTime = 0;
  state.renderer.setSlides(state.slides, { meta: { title: doc.title, mode: doc.mode } });
  renderResult();
  if (dom.historyDialog.open) dom.historyDialog.close();
  toast('تم فتح المحاضرة من السجل المحلي.', 'ok', 4200);
}

async function removeLecture(record) {
  const ok = await confirmDialog(`سيُحذف «${record.title || 'المحاضرة'}» من السجل المحلي. هل تريد المتابعة؟`, {
    okLabel: 'حذف',
    title: 'حذف المحاضرة'
  });
  if (!ok) return;
  try {
    await deleteLecture(record.id);
    await refreshHistory();
    toast('تم حذف المحاضرة من السجل.', 'ok');
  } catch (error) {
    showAlert(friendlyError(error), 'error');
  }
}

async function clearAllHistory() {
  if (!state.history.length) {
    toast('السجل فارغ بالفعل.', 'info');
    return;
  }
  const ok = await confirmDialog('سيُحذف كل المحاضرات المحفوظة على هذا الجهاز. لا يمكن التراجع عن ذلك. هل تريد المتابعة؟', {
    okLabel: 'مسح الكل',
    title: 'مسح السجل'
  });
  if (!ok) return;
  try {
    await clearLectures();
    await refreshHistory();
    toast('تم مسح السجل المحلي.', 'ok');
  } catch (error) {
    showAlert(friendlyError(error), 'error');
  }
}

function openHistory() {
  refreshHistory();
  if (!dom.historyDialog.open) dom.historyDialog.showModal();
}

function openHelp(anchor = '') {
  if (!dom.helpDialog.open) dom.helpDialog.showModal();
  if (anchor) {
    requestAnimationFrame(() => {
      const target = document.getElementById(anchor);
      target?.scrollIntoView({ block: 'start', behavior: state.reducedMotion ? 'auto' : 'smooth' });
    });
  }
}

/* ------------------------------------------------------------------ */
/* Service Worker والتحديث                                             */
/* ------------------------------------------------------------------ */

async function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  try {
    const registration = await navigator.serviceWorker.register('sw.js', { scope: './' });
    if (registration.waiting) {
      state.waitingWorker = registration.waiting;
      dom.updateApp.hidden = false;
    }
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          state.waitingWorker = installing;
          dom.updateApp.hidden = false;
          toast('تتوفر نسخة جديدة من التطبيق. اضغط «تحديث» لتفعيلها.', 'info', 8000);
        }
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (state.reloading || !hadController) return;
      state.reloading = true;
      location.reload();
    });
  } catch {
    /* التطبيق يعمل أيضاً دون Service Worker */
  }
}

function updateApp() {
  if (state.waitingWorker) {
    state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    setText(dom.updateApp, 'جارٍ التحديث…');
  } else if (navigator.serviceWorker?.getRegistration) {
    navigator.serviceWorker.getRegistration().then((registration) => registration?.update());
    toast('جارٍ البحث عن تحديثات…', 'info');
  } else {
    location.reload();
  }
}

/* ------------------------------------------------------------------ */
/* إعادة الضبط                                                         */
/* ------------------------------------------------------------------ */

function resetAll({ keepFile = false } = {}) {
  stopPreview();
  if (state.recording && state.recorder) state.recorder.cancel();
  state.doc = null;
  state.slides = [];
  state.ttsPlan = null;
  state.ttsPlanKey = '';
  state.previewTime = 0;
  state.slideIndex = 0;
  state.zoom = 1;
  state.autoVideo = false;
  state.pending = null;
  state.allowScanned = false;
  dom.slideCanvas.style.transform = '';
  state.renderer.setSlides([], { meta: { title: '', mode: '' } });
  clearAlerts();
  dom.results.hidden = true;
  setAnimeMood('هيا نبدأ!');
  hideProgress(true);
  if (!keepFile) removeFile();
  setRecordingControls(false);
  window.scrollTo({ top: 0, behavior: state.reducedMotion ? 'auto' : 'smooth' });
}

/* ------------------------------------------------------------------ */
/* ربط الأحداث                                                         */
/* ------------------------------------------------------------------ */

function bindEvents() {
  dom.themeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  dom.engineGroup.addEventListener('click', (event) => {
    const button = event.target.closest('.seg-btn');
    if (button) setEngine(button.dataset.engine);
  });

  dom.cloudConsent.addEventListener('change', () => {
    settings.cloudConsent = dom.cloudConsent.checked;
  });

  dom.ollamaUrl.addEventListener('change', () => {
    settings.ollamaBase = dom.ollamaUrl.value.trim();
  });
  dom.ollamaModel.addEventListener('change', () => {
    settings.ollamaModel = dom.ollamaModel.value.trim();
  });
  dom.probeOllama.addEventListener('click', async () => {
    const original = dom.probeOllama.textContent;
    const baseUrl = dom.ollamaUrl.value.trim();
    const model = dom.ollamaModel.value.trim();
    settings.ollamaBase = baseUrl;
    settings.ollamaModel = model;
    dom.probeOllama.disabled = true;
    dom.probeOllama.textContent = 'جارٍ الفحص…';
    try {
      const result = await probeOllama({ baseUrl });
      clear(dom.ollamaModels);
      for (const name of result.models) dom.ollamaModels.append(el('option', { value: name }));
      if (result.model && (!model || !result.models.includes(model))) {
        dom.ollamaModel.value = result.model;
        settings.ollamaModel = result.model;
      }
      const names = result.models.slice(0, 5).join('، ');
      setText(
        dom.ollamaHint,
        result.models.length
          ? `النماذج المتاحة: ${names}${result.models.length > 5 ? '…' : ''}`
          : 'الاتصال ناجح، لكن لا توجد نماذج محمّلة. نزّل نموذجاً مثل ollama pull llama3.2.'
      );
      toast('تم الاتصال بـ Ollama بنجاح.', 'ok');
    } catch (error) {
      setText(dom.ollamaHint, friendlyError(error));
      showAlert(friendlyError(error), 'warn', { timeout: 8000 });
    } finally {
      dom.probeOllama.disabled = false;
      dom.probeOllama.textContent = original;
    }
  });

  dom.narrationSelect.addEventListener('change', () => {
    settings.narration = dom.narrationSelect.value;
    state.ttsPlan = null;
    state.ttsPlanKey = '';
    state.previewPlayback = null;
    syncOptions();
  });

  dom.captureSelect.addEventListener('change', () => {
    settings.capture = dom.captureSelect.value;
    syncOptions();
  });

  const pick = () => dom.fileInput.click();
  dom.dropzone.addEventListener('click', (event) => {
    if (event.target.closest('#browse-btn')) return;
    pick();
  });
  dom.browseBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    pick();
  });
  dom.dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pick();
    }
  });
  dom.fileInput.addEventListener('change', () => {
    if (dom.fileInput.files?.[0]) acceptFile(dom.fileInput.files[0]);
  });

  for (const type of ['dragenter', 'dragover']) {
    dom.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dom.dropzone.classList.add('is-dragover');
    });
  }
  for (const type of ['dragleave', 'drop']) {
    dom.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dom.dropzone.classList.remove('is-dragover');
    });
  }
  dom.dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) acceptFile(file);
  });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => {
    if (!dom.dropzone.contains(event.target)) event.preventDefault();
  });

  dom.fileRemove.addEventListener('click', removeFile);
  dom.pageFrom.addEventListener('input', () => state.fileInfo && updatePageHint());
  dom.pageTo.addEventListener('input', () => state.fileInfo && updatePageHint());

  dom.scannedContinue.addEventListener('click', resumePending);
  dom.scannedChange.addEventListener('click', removeFile);

  dom.startBtn.addEventListener('click', runPipeline);
  dom.professorBtn.addEventListener('click', runProfessorPipeline);
  dom.cancelBtn.addEventListener('click', cancelAll);
  dom.resetBtn.addEventListener('click', () => {
    if (state.doc) {
      confirmDialog('سيُغلق هذا المحاضرة الحالية ويعود إلى اختيار ملف جديد. هل تريد المتابعة؟', {
        okLabel: 'إعادة الضبط'
      }).then((ok) => {
        if (ok) resetAll();
      });
    } else {
      resetAll();
    }
  });
  dom.newLectureBtn.addEventListener('click', resetAll);

  dom.slidePlay.addEventListener('click', startPreview);
  dom.slidePrev.addEventListener('click', () => seekToSlide(state.slideIndex - 1));
  dom.slideNext.addEventListener('click', () => seekToSlide(state.slideIndex + 1));
  dom.slideZoomIn.addEventListener('click', () => applyZoom(state.zoom + 0.25));
  dom.slideZoomOut.addEventListener('click', () => applyZoom(state.zoom - 0.25));
  dom.slideZoomReset.addEventListener('click', () => applyZoom(1));
  dom.slideFullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    dom.slideFullscreen.setAttribute('aria-label', active ? 'إنهاء ملء الشاشة' : 'ملء الشاشة');
  });

  const slideArea = document.getElementById('panel-slides');
  slideArea.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.code === 'Space') {
      event.preventDefault();
      startPreview();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekToSlide(state.slideIndex + 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekToSlide(state.slideIndex - 1);
    }
  });

  $$('.result-tab').forEach((tab) => {
    tab.addEventListener('click', () => activateTab(tab.dataset.panel));
    tab.addEventListener('keydown', (event) => {
      const tabs = $$('.result-tab');
      const index = tabs.indexOf(tab);
      let next = index;
      if (event.key === 'ArrowLeft') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowRight') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      activateTab(tabs[next].dataset.panel);
      tabs[next].focus();
    });
  });

  dom.recordStart.addEventListener('click', startRecording);
  dom.recordStop.addEventListener('click', stopRecording);
  dom.recordDownload.addEventListener('click', () => {
    if (!state.videoBlob) return;
    downloadBlob(state.videoBlob, state.videoFileName);
    toast(`تم تنزيل ${state.videoFileName}`, 'ok');
  });
  dom.downloadNarration.addEventListener('click', () => {
    if (!state.slides.length || !state.doc) return;
    const timeline = state.renderer?.getTimeline() || [];
    const lines = [
      `# ${state.doc.title}`,
      '',
      `الوضع: ${MODE_MAP[state.doc.mode]?.label || 'محاضرة'}`,
      `المحرك: ${ENGINE_LABELS[state.doc.engine] || ENGINE_LABELS.local}`,
      `عدد الشرائح: ${arNum(state.slides.length)}`,
      '',
      'نص التعليق موزّعاً على أزمنة ظهور الشرائح:',
      ''
    ];
    timeline.forEach((entry, index) => {
      const slide = state.slides[entry.index] || {};
      lines.push(
        `## ${arNum(index + 1)}. ${SLIDE_TYPE_LABELS[entry.type] || entry.type} — ${formatClock(entry.start)}`
      );
      lines.push(entry.title || slide.title || '');
      lines.push(`التعليق: ${getSlideNarration(slide)}`);
      lines.push('');
    });
    const fileName = `${sanitizeFileName(state.doc.title || 'محاضرة')}-نص-التعليق.txt`;
    downloadText(lines.join('\n'), fileName, 'text/plain;charset=utf-8');
    toast(`تم تنزيل ${fileName}`, 'ok');
  });

  dom.exportMd.addEventListener('click', () => {
    try {
      exportMarkdown(state.doc);
      toast('تم تنزيل ملف Markdown.', 'ok');
    } catch (error) {
      showAlert(friendlyError(error), 'error');
    }
  });
  dom.exportHtml.addEventListener('click', () => {
    try {
      exportHtml(state.doc);
      toast('تم تنزيل صفحة HTML مستقلة.', 'ok');
    } catch (error) {
      showAlert(friendlyError(error), 'error');
    }
  });
  dom.exportJson.addEventListener('click', () => {
    try {
      exportJson(state.doc);
      toast('تم تنزيل ملف JSON.', 'ok');
    } catch (error) {
      showAlert(friendlyError(error), 'error');
    }
  });
  dom.exportPrint.addEventListener('click', () => {
    try {
      printDocument(state.doc);
      toast('فتحت نافذة الطباعة. اختر «حفظ بصيغة PDF».', 'info', 6500);
    } catch (error) {
      showAlert(friendlyError(error), 'error');
    }
  });
  dom.copyMd.addEventListener('click', async () => {
    try {
      await copyText(copyMarkdown(state.doc));
      toast('تم نسخ الملخص إلى الحافظة.', 'ok');
    } catch {
      showAlert(ERROR_MESSAGES.CLIPBOARD_FAILED, 'error');
    }
  });

  dom.openHistory.addEventListener('click', openHistory);
  dom.openHistory2.addEventListener('click', openHistory);
  dom.historyTeaserBtn.addEventListener('click', openHistory);
  dom.historyClose.addEventListener('click', () => dom.historyDialog.close());
  dom.historyClear.addEventListener('click', clearAllHistory);
  dom.openHelp.addEventListener('click', () => openHelp());
  dom.footerHelp.addEventListener('click', () => openHelp());
  dom.footerPrivacy.addEventListener('click', () => openHelp('help-privacy'));
  dom.helpClose.addEventListener('click', () => dom.helpDialog.close());

  dom.confirmOk.addEventListener('click', () => resolveConfirm(true));
  dom.confirmCancel.addEventListener('click', () => resolveConfirm(false));
  dom.confirmDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    resolveConfirm(false);
  });
  dom.confirmDialog.addEventListener('close', () => {
    if (state.confirmResolve) resolveConfirm(false);
  });

  dom.probeCloud.addEventListener('click', async () => {
    const original = dom.probeCloud.textContent;
    dom.probeCloud.disabled = true;
    dom.probeCloud.textContent = 'جارٍ الفحص…';
    try {
      const result = await probeCloud();
      toast(
        result.ok ? `المحرك السحابي متاح (${result.status}).` : 'المحرك السحابي غير متاح حالياً.',
        result.ok ? 'ok' : 'warn'
      );
    } finally {
      dom.probeCloud.disabled = false;
      dom.probeCloud.textContent = original;
    }
  });

  dom.updateApp.addEventListener('click', updateApp);

  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  motionQuery?.addEventListener?.('change', (event) => {
    state.reducedMotion = event.matches;
    state.renderer.setReducedMotion(state.reducedMotion);
    state.background3d?.setReducedMotion?.(state.reducedMotion);
    state.companion3d?.setReducedMotion?.(state.reducedMotion);
    if (state.reducedMotion) {
      dom.animeTutor?.style.setProperty('--look-x', '0');
      dom.animeTutor?.style.setProperty('--look-y', '0');
      dom.animeTutor?.style.setProperty('--follow-x', '0px');
      dom.animeTutor?.style.setProperty('--follow-y', '0px');
    }
  });

  window.addEventListener('online', () => {
    toast('تم استعادة الاتصال بالإنترنت.', 'ok');
    syncOptions();
  });
  window.addEventListener('offline', () => {
    toast('لا يوجد اتصال بالإنترنت. سيعمل المحرك المحلي.', 'warn');
    syncOptions();
  });

  window.addEventListener('beforeunload', (event) => {
    if (state.busy || state.recording) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}

/* ------------------------------------------------------------------ */
/* التهيئة                                                             */
/* ------------------------------------------------------------------ */

async function init() {
  applyTheme(state.theme, { fromInit: true });
  state.tts = new TTSManager();
  renderModeTabs();
  renderSelects();
  updateSourceLink();
  setEngine(state.engine);
  resetStages();
  updateStartState();

  state.renderer = new SlideRenderer(dom.slideCanvas, {
    theme: state.theme,
    reducedMotion: state.reducedMotion
  });
  state.extractor = new PdfExtractor(getMeta('pdf-worker', 'assets/js/pdf-worker.js'));
  setupInterface3D();
  setupBackgroundVideo();
  setupAnimeCompanion();

  const build = getBuildInfo();
  setText(dom.buildBadge, `الإصدار ${build.version} · البناء ${build.hash}`);
  setText(dom.footerVersion, `الإصدار ${build.version}`);
  setText(dom.helpVersion, build.version);

  bindEvents();
  updateStartState();
  syncOptions();

  try {
    const database = await openDB();
    if (database) setDbStatus('متاح (IndexedDB)', 'ok');
  } catch (error) {
    setDbStatus(friendlyError(error), 'warn');
  }

  try {
    applyTtsInfo(await state.tts.detect());
  } catch {
    applyTtsInfo({
      browser: { available: false, arabic: false, voice: null },
      cloud: { available: true },
      tab: { available: false },
      mic: { available: false },
      silent: { available: true }
    });
  }

  try {
    await state.renderer.init();
    state.renderer.drawAt(state.previewTime);
  } catch {
    /* الخطوط الاحتياطية تعمل */
  }

  await refreshHistory();
  setupServiceWorker();

  if (typeof window.speechSynthesis !== 'undefined') {
    const refreshVoices = () => {
      state.tts.detect().then(applyTtsInfo).catch(() => {});
    };
    try {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices, { once: true });
    } catch {
      /* ignore */
    }
    setTimeout(refreshVoices, 1200);
  }
}

init().catch((error) => {
  showAlert(friendlyError(error), 'error');
});
