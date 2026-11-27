/**
 * app.js — المتحكم الرئيسي لتطبيق «مُحاضرة».
 * يربط رفع الملف، الاستخراج، التوليد، الشرائح، التعليق الصوتي، التسجيل،
 * التصدير، والسجل المحلي، مع تقدم حقيقي وإلغاء فعلي لكل مرحلة.
 */

import {
  AI_CACHE_VARIANT,
  AI_LANGUAGES,
  APP,
  ENGINE_LABELS,
  ERROR_MESSAGES,
  LIMITS,
  MODE_MAP,
  MODES,
  NARRATION_PROVIDERS,
  SLIDE_TYPE_LABELS,
  STAGES,
  TRANSLATION_ENGINES,
  TRANSLATION_FONTS,
  TRANSLATION_POSITIONS,
  TRANSLATION_TARGETS,
  TRANSLATION_UNITS
} from './config.js';
import {
  analyzeText,
  backendErrorMessage,
  BackendError,
  explainText,
  getApiBase,
  getHealth,
  isBackendConfigured,
  serviceStatus,
  setApiBase
} from './backend.js';
import { buildAiDocument } from './ai-document.js';
import { translatePdf } from './translation.js';
import {
  cleanExtractedText,
  detectScannedPages,
  PdfExtractor,
  validatePageRange,
  validatePdfFile
} from './pdf-extract.js';
import { detectTitle, generateLocalDocument } from './summarize.js';
import {
  documentCacheKey,
  extractionCacheKey,
  loadCachedDocument,
  loadCachedExtraction,
  saveCachedDocument,
  saveCachedExtraction
} from './cache.js';
import { buildSlides, getSlideNarration } from './slides.js';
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
  clearCache,
  clearLectures,
  clamp,
  codedError,
  copyText,
  countCache,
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
  isAbortError,
  listLectures,
  openDB,
  prefersReducedMotion,
  sanitizeFileName,
  saveLecture,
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
  'bg-video',
  'setup-panel',
  'theme-toggle',
  'open-history',
  'open-history-2',
  'open-help',
  'update-app',
  'professor-btn',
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
  'engine-hint',
  'use-ai',
  'ai-language-select',
  'backend-panel',
  'backend-status',
  'backend-status-mini',
  'api-base-input',
  'save-api-base',
  'test-backend',
  'backend-hint',
  'translation-panel',
  'translation-target',
  'translation-unit',
  'translation-engine',
  'translation-position',
  'translation-font',
  'translation-color',
  'translation-weight',
  'translation-size',
  'translation-align',
  'translation-smart',
  'translation-consent',
  'translation-hint',
  'translate-btn',
  'tab-translation',
  'panel-translation',
  'translation-summary',
  'download-translated',
  'translation-notices',
  'translation-notices-text',
  'narration-select',
  'narration-hint',
  'external-consent-panel',
  'external-consent',
  'start-btn',
  'reset-btn',
  'status-engine',
  'tts-status',
  'record-status-mini',
  'db-status',
  'cache-status',
  'clear-cache',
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
  'download-voice',
  'record-bar',
  'record-progress-fill',
  'record-time',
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
  history: [],
  waitingWorker: null,
  reloading: false,
  confirmResolve: null,
  health: null,
  translatedPdf: null,
  translatedPdfUrl: null,
  translatedFileName: ''
};

/* ------------------------------------------------------------------ */
/* التنبيهات والتوست                                                   */
/* ------------------------------------------------------------------ */

function showAlert(message, type = 'info', { timeout = 0, action = null } = {}) {
  if (!dom.alertRegion) return null;
  const alert = el('div', { class: `alert alert-${type}` }, [
    icon(type === 'success' ? 'check' : 'alert'),
    el('p', { class: 'alert-text', text: String(message || ERROR_MESSAGES.GENERIC) }),
    action
      ? el('button', {
          type: 'button',
          class: 'btn btn-sm btn-ghost',
          on: {
            click: () => {
              alert.remove();
              action.onClick();
            }
          }
        }, [String(action.label || 'إعادة المحاولة')])
      : null,
    el('button', {
      type: 'button',
      class: 'icon-btn',
      attrs: { 'aria-label': 'إخفاء التنبيه' },
      on: {
        click: () => alert.remove()
      }
    }, [icon('close')])
  ].filter(Boolean));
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
  if (themeColor) themeColor.setAttribute('content', state.theme === 'light' ? '#F8F3FB' : '#060511');
  if (dom.themeToggle) {
    dom.themeToggle.setAttribute('aria-pressed', String(state.theme === 'light'));
    dom.themeToggle.setAttribute('aria-label', state.theme === 'light' ? 'تفعيل المظهر الداكن' : 'تفعيل المظهر النهاري');
  }
  if (!fromInit) settings.theme = state.theme;
  if (state.renderer) {
    state.renderer.setTheme(state.theme);
    state.renderer.drawAt(state.previewTime);
  }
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

function renderModeTabs() {
  const modeIcons = {
    summary: 'doc',
    questions: 'help',
    explain: 'sparkles',
    professor: 'sparkles',
    bilingual: 'sparkles',
    translate: 'code',
    translatePdf: 'translate'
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
  syncOptions();
  updateStartState();
}

function renderSelects() {
  clear(dom.narrationSelect);
  for (const provider of NARRATION_PROVIDERS) {
    dom.narrationSelect.append(el('option', { value: provider.id, text: provider.label }));
  }
  dom.narrationSelect.value = NARRATION_PROVIDERS.some((item) => item.id === settings.narration)
    ? settings.narration
    : 'auto';

  clear(dom.aiLanguageSelect);
  for (const language of AI_LANGUAGES) {
    dom.aiLanguageSelect.append(el('option', { value: language.id, text: language.label }));
  }
  dom.aiLanguageSelect.value = AI_LANGUAGES.some((item) => item.id === settings.aiLanguage)
    ? settings.aiLanguage
    : 'iraqi';

  fillTranslationSelect('translationTarget', TRANSLATION_TARGETS, 'ar');
  fillTranslationSelect('translationUnit', TRANSLATION_UNITS, 'line');
  fillTranslationSelect('translationEngine', TRANSLATION_ENGINES, 'gemini');
  fillTranslationSelect('translationPosition', TRANSLATION_POSITIONS, 'below');
  fillTranslationSelect('translationFont', TRANSLATION_FONTS, TRANSLATION_FONTS[0].id);
}

function fillTranslationSelect(key, items, fallback) {
  const select = dom[key];
  if (!select) return;
  clear(select);
  for (const item of items) select.append(el('option', { value: item.id, text: item.label }));
  select.value = items.some((item) => item.id === fallback) ? fallback : items[0]?.id || '';
}

function externalVoiceSelected() {
  return dom.narrationSelect.value === 'server';
}

function externalVoiceReady() {
  return (
    !externalVoiceSelected() ||
    (Boolean(dom.externalConsent?.checked) && isBackendConfigured())
  );
}

function aiEnabled() {
  return Boolean(dom.useAi?.checked) && state.mode !== 'translatePdf';
}

function translationOptions() {
  return {
    target: dom.translationTarget?.value || 'ar',
    unit: dom.translationUnit?.value || 'line',
    engine: dom.translationEngine?.value || 'gemini',
    position: dom.translationPosition?.value || 'below',
    font: dom.translationFont?.value || TRANSLATION_FONTS[0].id,
    color: dom.translationColor?.value || '#111827',
    weight: dom.translationWeight?.value || 'normal',
    size: Number(dom.translationSize?.value) || 11,
    align: dom.translationAlign?.value || 'right',
    smart: dom.translationSmart?.checked !== false
  };
}

function setStatusNode(node, text, kind = '') {
  if (!node) return;
  setText(node, text);
  node.classList.remove('is-ok', 'is-warn', 'is-bad');
  if (kind) node.classList.add(`is-${kind}`);
}

/** فحص الخادم دون كشف أي مفتاح؛ الخادم يُبلغ عن حالة التفعيل فقط. */
async function refreshBackendHealth(force = false) {
  const base = getApiBase();
  if (!base) {
    state.health = { ok: false, error: { code: 'BACKEND_NOT_CONFIGURED' } };
    setStatusNode(dom.backendStatus, 'غير مربوط', 'warn');
    setStatusNode(dom.backendStatusMini, 'محلي فقط');
    setText(
      dom.backendHint,
      'الواجهة تعمل محلياً بدونه. الخادم وحده يحمل المفاتيح، ولا تُحفظ المفاتيح في المتصفح أو GitHub.'
    );
    syncOptions();
    return state.health;
  }

  setStatusNode(dom.backendStatus, 'جارٍ الفحص…');
  const health = await getHealth({ force });
  state.health = health;
  if (!health.ok) {
    const message = backendErrorMessage(health.error || {}, ERROR_MESSAGES.BACKEND_UNREACHABLE);
    setStatusNode(dom.backendStatus, 'غير متاح', 'bad');
    setStatusNode(dom.backendStatusMini, 'غير متاح', 'bad');
    setText(dom.backendHint, message);
  } else {
    const parts = [
      serviceStatus(health, 'gemini') ? 'Gemini جاهز' : 'Gemini غير مفعّل',
      serviceStatus(health, 'tts') ? 'الصوت مهيأ' : 'الصوت غير مفعّل'
    ];
    if (serviceStatus(health, 'google')) parts.push('Google جاهز');
    setStatusNode(dom.backendStatus, parts.join(' · '), 'ok');
    setStatusNode(dom.backendStatusMini, serviceStatus(health, 'gemini') ? 'Gemini متاح' : 'بدون Gemini');
    setText(
      dom.backendHint,
      `رابط الخادم: ${base}. النص يُرسل فقط بعد تفعيل الخيار المناسب والموافقة. لا تُرفع ملفات PDF.`
    );
  }
  syncOptions();
  return health;
}

function syncOptions() {
  const translationMode = state.mode === 'translatePdf';
  const ai = aiEnabled();
  const geminiReady = serviceStatus(state.health, 'gemini');
  const baseReady = isBackendConfigured();

  // وضع ترجمة PDF مستقل: لا يستخدم محرك الشرح ولا الصوت العراقي.
  dom.translationPanel.hidden = !translationMode;
  if (dom.useAi) {
    dom.useAi.disabled = translationMode;
    if (translationMode) dom.useAi.checked = false;
  }
  dom.aiLanguageSelect.disabled = !ai;
  if (dom.translateBtn) {
    dom.translateBtn.disabled =
      !translationMode ||
      !state.file ||
      !state.fileInfo ||
      state.busy ||
      !Boolean(dom.translationConsent?.checked);
  }

  if (ai) {
    if (!baseReady) {
      setStatusNode(dom.statusEngine, 'Gemini بلا خادم', 'warn');
      setText(
        dom.engineHint,
        'فعّلت Gemini لكن ما في رابط خادم. أدخل الرابط في لوحة «ربط الخادم» أو ألغِ الخيار؛ المعالجة المحلية تبقى متاحة.'
      );
    } else if (!geminiReady) {
      setStatusNode(dom.statusEngine, 'Gemini غير مفعّل', 'warn');
      setText(
        dom.engineHint,
        'الخادم مربوط لكن GEMINI_API_KEY غير مضبوط. لن تُعرض نتائج وهمية؛ ألغِ الخيار لاستخدام المحرك المحلي.'
      );
    } else {
      setStatusNode(dom.statusEngine, 'Gemini عبر الخادم', 'ok');
      setText(
        dom.engineHint,
        'Gemini عبر الخادم: يُرسل النص المستخرج إلى Google بعد تفعيلك، ويُقسَّم إن طال ثم تُجمع النتائج بترتيبها. المستوى المجاني محدود وقد تتغير شروطه، وقد تُستخدم المدخلات لتحسين منتجات Google؛ ما في ترقية تلقائية لخطة مدفوعة.'
      );
    }
  } else {
    setStatusNode(dom.statusEngine, 'محلي بالكامل', 'ok');
    setText(
      dom.engineHint,
      translationMode
        ? 'ترجمة PDF: تُقرأ مواضع النص محلياً، ويُرسل النص فقط إلى محرك الترجمة بعد موافقتك، ثم يُعاد بناء الملف على جهازك.'
        : 'استخراجي محلي (TF-IDF): يقرأ النص وينظّمه بالعربي العراقي داخل المتصفح. حتى النص الإنجليزي يشرحه بالعربي، بلا سحابة وبلا نماذج مُنزَّلة. النتائج تُخزَّن محلياً حتى ما تُعاد المعالجة.'
    );
  }

  const narration = NARRATION_PROVIDERS.find((item) => item.id === dom.narrationSelect.value) ||
    NARRATION_PROVIDERS[0];
  let narrationHint = narration.description;
  if (narration.id === 'auto' && state.ttsInfo) {
    narrationHint += state.ttsInfo.browser.available
      ? ' بنستخدم صوت عربي بمحرك المتصفح إن وُجد، وإلا يبقى العرض صامتاً.'
      : ' speechSynthesis غير متاح؛ العرض يبقى صامتاً وتقدر تنزّل نص الشرح.';
  }
  if (externalVoiceSelected()) {
    narrationHint +=
      ' تنبيه: نص الشرح راح يُرسل إلى الخادم ثم إلى Hugging Face، والخدمة تحتاج إنترنت. ما في إرسال تلقائي؛ لازم تفعّل الموافقة أدناه.';
    if (!baseReady) narrationHint += ' كمان لازم تربط رابط الخادم في اللوحة أدناه.';
  }
  setText(dom.narrationHint, narrationHint);
  dom.externalConsentPanel.hidden = !externalVoiceSelected();

  if (externalVoiceSelected()) {
    const approved = Boolean(dom.externalConsent?.checked) && baseReady;
    setStatusNode(
      dom.ttsStatus,
      !baseReady ? 'الخادم غير مربوط' : approved ? 'عراقي بموافقة' : 'عراقي بلا موافقة',
      !baseReady || !approved ? 'warn' : 'ok'
    );
  }

  updateVideoPanel();
}

function applyTtsInfo(info) {
  state.ttsInfo = info;
  if (info.browser.available) {
    setText(dom.ttsStatus, info.browser.arabic ? 'صوت عربي جاهز' : 'صوت المتصفح (نطق تقريبي)');
    dom.ttsStatus.classList.toggle('is-warn', !info.browser.arabic);
    dom.ttsStatus.classList.toggle('is-ok', Boolean(info.browser.arabic));
    dom.ttsStatus.classList.remove('is-bad');
  } else {
    setText(dom.ttsStatus, 'نطق غير متاح');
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
  const ready = Boolean(state.file && state.fileInfo && !state.busy && externalVoiceReady());
  const translationMode = state.mode === 'translatePdf';
  dom.startBtn.disabled = !ready || state.recording;
  dom.professorBtn.disabled = !ready || state.recording || translationMode;
  if (dom.startBtn) {
    dom.startBtn.lastChild.textContent = translationMode ? 'ابدأ الترجمة' : 'ابدأ المعالجة';
  }
  if (dom.translateBtn) {
    dom.translateBtn.disabled =
      !translationMode ||
      !state.file ||
      !state.fileInfo ||
      state.busy ||
      !Boolean(dom.translationConsent?.checked);
  }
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
  if (state.translatedPdfUrl) URL.revokeObjectURL(state.translatedPdfUrl);
  state.translatedPdfUrl = null;
  state.translatedPdf = null;
  state.translatedFileName = '';
  if (dom.downloadTranslated) dom.downloadTranslated.disabled = true;
  if (dom.translationSummary) setText(dom.translationSummary, 'لم تتم الترجمة بعد.');
  if (dom.translationNotices) dom.translationNotices.hidden = true;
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

function errorMessage(error, fallback = ERROR_MESSAGES.GENERIC) {
  if (error instanceof BackendError || error?.code?.startsWith('BACKEND_') || error?.code === 'NOT_CONFIGURED') {
    return backendErrorMessage(error, fallback);
  }
  return friendlyError(error);
}

function retryAction() {
  return state.mode === 'translatePdf'
    ? { label: 'إعادة المحاولة', onClick: () => runTranslationPipeline() }
    : { label: 'إعادة المحاولة', onClick: () => runPipeline() };
}

function handlePipelineError(error) {
  const aborted = isAbortError(error) || error?.name === 'AbortError' || error?.code === 'CANCELLED';
  if (aborted) {
    showAlert(ERROR_MESSAGES.CANCELLED, 'warn');
    hideProgress(true);
    return;
  }
  const message = errorMessage(error);
  if (state.currentStage) markStage(state.currentStage, 'error', message);

  showAlert(message, 'error', {
    action:
      error?.retryable || error?.status === 429 || (error?.status >= 500 && error?.code !== 'NOT_CONFIGURED')
        ? retryAction()
        : null
  });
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

  if (dom.narrationSelect.value === 'none') {
    dom.narrationSelect.value = 'auto';
    settings.narration = 'auto';
  }
  syncOptions();
  setMode('professor');

  state.autoVideo = true;
  await runPipeline();
  state.autoVideo = false;

  if (!state.doc) return;
  activateTab('video');
  try {
    await ensurePlan();
    toast(
      'الشرح المحلي جاهز. اضغط «تشغيل المعاينة» لسماع النطق المباشر، أو سجّل فيديو WebM صامتاً.',
      'ok',
      9000
    );
  } catch (error) {
    if (!isAbortError(error)) showAlert(errorMessage(error), 'error');
  }
}

async function runPipeline() {
  if (state.busy || state.recording) return;
  if (!state.file || !state.fileInfo) {
    showAlert('اختر ملف PDF صالحاً قبل بدء المعالجة.', 'warn');
    return;
  }
  if (state.mode === 'translatePdf') {
    await runTranslationPipeline();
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

    const extractionKey = await extractionCacheKey(state.file, range);
    const cached = await loadCachedExtraction(extractionKey);
    let cleaned;
    let scan;

    if (cached) {
      cleaned = cached.cleaned;
      scan = cached.scan || detectScannedPages(cleaned.pages);
      markStage('extract', 'done', 'من الكاش المحلي');
      setProgress(0.48, 'تمت إعادة استخدام النص المستخرج من الكاش المحلي.');
    } else {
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
      cleaned = cleanExtractedText(result.pages);
      scan = detectScannedPages(cleaned.pages);
      markStage('extract', 'done', `${arNum(cleaned.stats.pages)} صفحة`);
      await saveCachedExtraction(extractionKey, {
        cleaned,
        scan,
        acceptedScanned: state.allowScanned
      }).catch(() => {});
    }

    if (scan.scanned && !state.allowScanned && !cached?.acceptedScanned) {
      state.pending = { cleaned, range, extractionKey };
      hideProgress(true);
      endBusy();
      showScannedWarning(scan);
      return;
    }

    await continueWithText(cleaned, range, controller.signal, { extractionKey });
  } catch (error) {
    handlePipelineError(error);
  } finally {
    endBusy();
  }
}

async function resumePending() {
  if (!state.pending || state.busy) return;
  const { cleaned, range, extractionKey } = state.pending;
  state.pending = null;
  state.allowScanned = true;
  dom.scannedWarning.hidden = true;

  if (extractionKey) {
    await saveCachedExtraction(extractionKey, {
      cleaned,
      scan: detectScannedPages(cleaned.pages),
      acceptedScanned: true
    }).catch(() => {});
  }

  const controller = new AbortController();
  state.abortController = controller;
  beginBusy('جارٍ متابعة الصفحات التي تحتوي نصاً…');
  markStage('read', 'done');
  markStage('extract', 'done', 'تم تجاوز الصفحات الفارغة');
  try {
    await continueWithText(cleaned, range, controller.signal, { extractionKey });
  } catch (error) {
    handlePipelineError(error);
  } finally {
    endBusy();
  }
}

async function continueWithText(cleaned, range, signal, { extractionKey = '' } = {}) {
  let text = cleaned.text || '';
  if (text.length > LIMITS.maxTextChars) {
    text = text.slice(0, LIMITS.maxTextChars);
    cleaned.notice = `تمت معالجة أول ${arNum(LIMITS.maxTextChars)} حرفاً من النص المستخرج.`;
  }
  if (text.length < 80) {
    throw cleaned.stats.pages === 0 || !text ? 'PDF_NO_TEXT' : 'TEXT_TOO_SHORT';
  }

  const useAi = aiEnabled();
  const aiLanguage = dom.aiLanguageSelect.value || 'iraqi';
  if (useAi && !isBackendConfigured()) throw codedError('BACKEND_NOT_CONFIGURED');
  const cacheVariant = useAi ? `${AI_CACHE_VARIANT}:${aiLanguage}` : 'local';
  const docKey = await documentCacheKey(text, state.mode, cacheVariant);
  const cachedResult = await loadCachedDocument(docKey);
  let fromCache = Boolean(cachedResult);
  let doc;
  let slides;

  markStage(
    'summarize',
    'active',
    fromCache ? 'من الكاش المحلي' : useAi ? 'Gemini عبر الخادم' : ENGINE_LABELS.local
  );
  setProgress(
    0.52,
    fromCache
      ? 'جارٍ استرجاع النتيجة المخزّنة…'
      : useAi
        ? 'جارٍ إرسال النص إلى Gemini عبر الخادم…'
        : 'جارٍ تنظيم النص محلياً…'
  );

  if (cachedResult) {
    const clone = (value) => JSON.parse(JSON.stringify(value));
    doc = clone(cachedResult.doc);
    slides = cachedResult.slides ? clone(cachedResult.slides) : null;
    doc.engine = useAi ? 'aiCache' : 'cache';
    if (useAi && doc.ai) doc.ai.fromCache = true;
  } else if (useAi) {
    const title = detectTitle(state.file?.name || '', text);
    const analysis = await analyzeText({ text, signal });
    if (signal.aborted) throw abortError();
    const result = await explainText({ text, mode: state.mode, language: aiLanguage, signal });
    doc = buildAiDocument(result, {
      title,
      text,
      range,
      mode: state.mode,
      language: aiLanguage,
      analysis,
      fileName: state.file?.name || ''
    });
    slides = null;
  } else {
    const title = detectTitle(state.file?.name || '', text);
    doc = generateLocalDocument({
      text,
      mode: state.mode,
      title,
      source: { pages: range.count, chars: text.length, fileName: state.file?.name || '' },
      fileName: state.file?.name || ''
    });
    slides = null;
  }

  if (signal.aborted) throw abortError();

  if (cleaned.notice) doc.notice = [cleaned.notice, doc.notice].filter(Boolean).join(' ');
  doc.source = {
    ...doc.source,
    pages: range.count,
    chars: text.length,
    fileName: state.file?.name || doc.source?.fileName || ''
  };
  doc.dedupeKey = docKey;
  doc.extractionKey = extractionKey;

  markStage(
    'summarize',
    'done',
    fromCache
      ? 'من الكاش المحلي'
      : useAi
        ? `Gemini (${doc.ai?.model || 'الخادم'})`
        : ENGINE_LABELS.local
  );
  setProgress(0.82, fromCache ? 'جارٍ تحميل الشرائح المخزّنة…' : 'جارٍ بناء الشرائح…');

  markStage('slides', 'active');
  if (!slides) slides = buildSlides(doc);
  if (!slides.length) throw 'GENERIC';
  if (!fromCache) {
    await saveCachedDocument(docKey, doc, slides).catch(() => {});
  }
  state.doc = doc;
  state.slides = slides;
  state.ttsPlan = null;
  state.ttsPlanKey = '';
  state.previewPlayback = null;
  state.renderer.setSlides(slides, { meta: { title: doc.title, mode: doc.mode } });
  markStage('slides', 'done', fromCache ? `${arNum(slides.length)} شريحة من الكاش` : `${arNum(slides.length)} شريحة`);
  markStage('record', 'done', 'اختياري');

  renderResult();
  setProgress(1, fromCache ? 'اكتمل الاسترجاع من الكاش المحلي.' : 'اكتملت المعالجة.');

  try {
    await saveLecture(doc);
    await refreshHistory();
    await refreshCacheStatus();
  } catch (error) {
    setText(dom.dbStatus, friendlyError(error));
    dom.dbStatus.classList.add('is-warn');
  }

  hideProgress();
  toast(
    fromCache
      ? useAi
        ? 'استرجعت نتيجة Gemini من الكاش المحلي؛ ما أُرسل نص جديد للخادم.'
        : 'استرجعت النتيجة والشرائح من الكاش المحلي دون إعادة المعالجة.'
      : useAi
        ? 'اكتمل شرح Gemini. راجع النتيجة، واعلم أن النص أُرسل إلى Google عبر الخادم.'
        : 'اكتملت المعالجة محلياً. يمكنك مراجعة النتيجة أو إنشاء الفيديو.',
    'ok',
    6500
  );
}

/** وضع مستقل لترجمة PDF مع الحفاظ على مواضع النص قدر الإمكان. */
async function runTranslationPipeline() {
  if (state.busy || state.recording) return;
  if (!state.file || !state.fileInfo) {
    showAlert('اختر ملف PDF صالحاً قبل بدء الترجمة.', 'warn');
    return;
  }
  if (!dom.translationConsent.checked) {
    showAlert(ERROR_MESSAGES.TRANSLATE_CONSENT, 'warn');
    return;
  }
  if (!isBackendConfigured()) {
    showAlert(ERROR_MESSAGES.BACKEND_NOT_CONFIGURED, 'warn');
    return;
  }
  const options = translationOptions();
  if (options.engine === 'google' && state.health && !serviceStatus(state.health, 'google')) {
    showAlert('محرك Google Translate غير مفعّل على الخادم. اختر محرك Gemini أو راجع إعدادات الخادم.', 'warn');
    return;
  }
  const range = updatePageHint();
  if (!range) {
    showAlert(ERROR_MESSAGES.RANGE_INVALID, 'error');
    return;
  }

  const controller = new AbortController();
  state.abortController = controller;
  beginBusy('جارٍ تجهيز ترجمة الملف…');

  try {
    markStage('read', 'active');
    await validatePdfFile(state.file);
    if (controller.signal.aborted) throw abortError();
    markStage('read', 'done');

    markStage('extract', 'active');
    const result = await translatePdf({
      file: state.file,
      from: range.from,
      to: range.to,
      options,
      extractor: state.extractor,
      signal: controller.signal,
      onProgress: ({ phase, page, total, done, message, ratio }) => {
        if (phase === 'read') {
          setProgress(0.04 + clamp(ratio || (total ? page / total : 0), 0, 1) * 0.3, message);
          setStageDetail('extract', total ? `${arNum(page)} / ${arNum(total)}` : '');
        } else if (phase === 'translate') {
          markStage('extract', 'done');
          markStage('summarize', 'active', `ترجمة عبر ${options.engine}`);
          setStageDetail('summarize', `${arNum(done || 0)} مقطع`);
          setProgress(0.34 + clamp(ratio, 0, 1) * 0.56, message);
        } else {
          setProgress(0.94, message);
        }
        setText(dom.progressSubtitle, message);
      }
    });

    if (controller.signal.aborted) throw abortError();
    if (!result.drawn) throw codedError('TRANSLATE_NO_TEXT');

    if (state.translatedPdfUrl) URL.revokeObjectURL(state.translatedPdfUrl);
    const blob = new Blob([result.bytes], { type: 'application/pdf' });
    state.translatedPdfUrl = URL.createObjectURL(blob);
    const baseName = sanitizeFileName(state.file.name || 'محاضرة').replace(/\.pdf$/i, '') || 'محاضرة';
    state.translatedFileName = `${baseName}-مترجم.pdf`;

    // لا نعرض نتائج تحليل قديمة كأنها نتائج الترجمة.
    state.doc = null;
    state.slides = [];
    state.ttsPlan = null;
    state.ttsPlanKey = '';
    state.previewPlayback = null;
    clear(dom.docView);
    clear(dom.slideTimeline);
    state.renderer.setSlides([], { meta: { title: '', mode: '' } });
    resetVideoPreview();

    setText(
      dom.translationSummary,
      `تمت ترجمة ${arNum(result.drawn)} موضعاً في ${arNum(range.count)} صفحة. المحرك: ${
        options.engine === 'google' ? 'Google Translate' : 'Gemini'
      } · الوحدة: ${TRANSLATION_UNITS.find((item) => item.id === options.unit)?.label || options.unit} · الموضع: ${
        TRANSLATION_POSITIONS.find((item) => item.id === options.position)?.label || options.position
      }`
    );
    const notices = [...result.notices];
    if (options.position === 'replace') {
      notices.push('اخترت «بدل النص الأصلي»؛ تأكد من مراجعة الصفحات لأن النص الأصلي قد يُغطى في المواضع المزدحمة.');
    }
    dom.translationNotices.hidden = !notices.length;
    setText(dom.translationNoticesText, notices.join(' '));
    dom.downloadTranslated.disabled = false;

    markStage('extract', 'done');
    markStage('summarize', 'done', 'اكتملت الترجمة');
    markStage('slides', 'done', 'تم تركيب PDF');
    markStage('record', 'done', 'لا ينطبق');
    dom.results.hidden = false;
    activeTabOverride('translation');
    setProgress(1, 'اكتملت الترجمة؛ يمكنك تنزيل الملف.');
    toast('تم تجهيز ملف PDF المترجم على جهازك.', 'ok', 6500);
  } catch (error) {
    handlePipelineError(error);
  } finally {
    endBusy();
  }
}

/** activateTab لكن مع إبقاء تبويب الترجمة ظاهراً حتى بلا شرائح. */
function activeTabOverride(name) {
  const tab = dom.tabTranslation;
  if (tab) tab.hidden = false;
  activateTab(name);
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
      el('h2', { text: doc.engine === 'gemini' || doc.engine === 'aiCache' ? 'الأجوبة والتفسير' : 'الأجوبة من النص' }),
      el('ol', {}, questions.map((question) =>
        el('li', {}, [
          el('span', { text: question.answer }),
          question.explanation
            ? el('small', { class: 'doc-answer-explanation', text: `لماذا: ${question.explanation}` })
            : null
        ].filter(Boolean))
      ))
    ]);
    dom.docView.append(answers);
  }

  if ((doc.keyTerms || []).length) {
    dom.docView.append(el('h2', { text: 'المصطلحات الأساسية' }));
    dom.docView.append(
      el('div', { class: 'doc-terms' }, doc.keyTerms.map((term) =>
        el('div', { class: 'doc-term' }, [
          el('strong', { text: term.term }),
          el('span', { text: term.gloss || 'مصطلح وارد بالملف، ومعناه يتبين من السياق' })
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
  if (doc.subject && doc.engine !== 'gemini' && doc.engine !== 'aiCache') {
    chips.unshift(chip('sparkles', `${doc.subject.ar} / ${doc.subject.en}`));
  }
  if (doc.engine === 'gemini' || doc.engine === 'aiCache') {
    if (doc.analysis?.topic) chips.unshift(chip('sparkles', `الموضوع: ${doc.analysis.topic}`));
    if (doc.analysis?.materialType) chips.push(chip('doc', doc.analysis.materialType));
    if (doc.ai?.model) chips.push(chip('code', doc.ai.model));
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
  if (narrationPref === 'none') return;

  if (narrationPref === 'server') {
    try {
      if (state.ttsPlan?.narration === 'server') {
        if (!state.previewPlayback) {
          state.previewPlayback = state.tts.createPlayback(state.ttsPlan);
        }
        state.previewPlayback.playSlide(index);
      }
    } catch {
      /* المعاينة تبقى مرئية حتى لو تعذّر تشغيل الصوت */
    }
    return;
  }

  if (narrationPref !== 'browser') return;

  try {
    if (state.ttsPlan?.narration === 'browser') {
      if (!state.previewPlayback) {
        state.previewPlayback = state.tts.createPlayback(state.ttsPlan);
      }
      state.previewPlayback.playSlide(index);
      return;
    }
    state.tts.speak(getSlideNarration(slide), state.ttsInfo?.browser?.voice || null);
  } catch {
    /* المعاينة تبقى مرئية حتى لو رفض المتصفح التشغيل */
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
  if (preference === 'server' && !externalVoiceReady()) {
    throw codedError('EXTERNAL_CONSENT');
  }
  const key = `${preference}:${state.doc.id}:${state.slides.map((slide) => slide.id).join('|')}`;
  if (state.ttsPlan && state.ttsPlanKey === key) return state.ttsPlan;

  state.preparingPlan = true;
  updateVideoPanel();
  setText(dom.recordStatus, 'جارٍ تجهيز الشرح العربي…');

  try {
    const plan = await state.tts.prepare(state.slides, {
      narration: preference,
      consent: externalVoiceReady(),
      onProgress: ({ message }) => setText(dom.recordStatus, message)
    });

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
      plan.narration === 'server'
        ? 'صوت عراقي عبر الخادم (بموافقتك)'
        : plan.narration === 'browser'
          ? 'صوت المتصفح (نطق مباشر)'
          : 'بدون نطق';
    setText(dom.recordStatus, `الشرح جاهز: ${used}. ملف WebM راح يكون صامتاً.`);
    return plan;
  } finally {
    state.preparingPlan = false;
    updateVideoPanel();
  }
}

function updateVideoPanel() {
  const support = getRecordingSupport();
  if (!support.supported) {
    setText(dom.recordSupport, ERROR_MESSAGES.REC_UNSUPPORTED);
    dom.recordSupport.classList.add('is-error-text');
    setText(dom.recordStatusMini, 'غير مدعوم');
    dom.recordStatusMini.classList.remove('is-ok');
    dom.recordStatusMini.classList.add('is-bad');
  } else {
    const codec = support.mimeType.includes('vp9') ? 'VP9' : support.mimeType.includes('vp8') ? 'VP8' : 'WebM';
    setText(dom.recordSupport, `MediaRecorder جاهز: فيديو ${codec} داخل WebM، بلا مسار صوتي.`);
    setText(dom.recordStatusMini, 'WebM صامت');
    dom.recordStatusMini.classList.remove('is-bad');
    dom.recordStatusMini.classList.add('is-ok');
  }

  const narration = state.tts.resolveNarration(dom.narrationSelect.value);
  setText(
    dom.recordAudioNote,
    narration === 'server'
      ? externalVoiceReady()
        ? 'الصوت العراقي يُسمع أثناء العرض فقط؛ نص الشرح أُرسل إلى الخادم ثم Hugging Face بعد موافقتك، وملف WebM يبقى صامتاً. تقدر تنزّل ملفات الصوت بشكل منفصل.'
        : 'اربط الخادم وفعّل الموافقة على إرسال النص قبل استخدام الصوت العراقي.'
      : narration === 'none'
        ? 'ما راح يُنطق الشرح تلقائي؛ تقدر تنزّل نص الشرح.'
        : 'الشرح يُنطق مباشرة بصوت المتصفح أثناء العرض؛ ملف WebM الناتج صامت بلا صوت مُدمج.'
  );
  setText(
    dom.recordCaptureNote,
    'لا يُطلب التقاط صوت التبويب أو الميكروفون. التسجيل صورة فقط، بصيغة WebM صامتة دائماً.'
  );
  const voiceFiles = state.tts?.getAudioFiles?.() || [];
  if (dom.downloadVoice) {
    dom.downloadVoice.hidden = state.ttsPlan?.narration !== 'server' || !voiceFiles.length;
    dom.downloadVoice.disabled = !voiceFiles.length;
  }

  dom.recordStart.disabled =
    !support.supported ||
    !state.slides.length ||
    state.busy ||
    state.recording ||
    state.preparingPlan ||
    !externalVoiceReady();
  dom.recordStop.disabled = !state.recording;
  if (!state.recording && !state.preparingPlan) {
    setText(dom.recordStart, 'بدء التسجيل');
    setIcon(dom.recordStart, 'video');
  }
}

function setRecordingControls(active) {
  dom.recordStart.disabled = active || !getRecordingSupport().supported || !state.slides.length;
  dom.recordStop.disabled = !active;
  $$('.mode-tab', dom.modeTabs).forEach((button) => {
    button.disabled = active;
  });
  dom.narrationSelect.disabled = active;
  dom.startBtn.disabled = active || !state.file || !state.fileInfo || state.busy || !externalVoiceReady();
  dom.professorBtn.disabled =
    active || !state.file || !state.fileInfo || state.busy || !externalVoiceReady();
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
    `اكتمل التسجيل الصامت: ${formatBytes(result.blob.size)}. الملف: ${result.fileName}`
  );

  toast('اكتمل التسجيل. يمكنك تشغيل الفيديو أو تنزيله.', 'ok', 6500);
}

async function startRecording() {
  if (state.recording || state.busy || !state.slides.length) return;
  clearAlerts();
  let plan;
  try {
    plan = await ensurePlan();
  } catch (error) {
    if (!isAbortError(error) && error?.code !== 'CANCELLED') {
      showAlert(errorMessage(error), 'error', {
        action: error?.retryable ? { label: 'إعادة المحاولة', onClick: () => startRecording() } : null
      });
    }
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

async function refreshCacheStatus() {
  try {
    const count = await countCache();
    setText(dom.cacheStatus, `${arNum(count)} نتيجة محفوظة`);
    dom.cacheStatus.classList.remove('is-warn', 'is-bad');
    dom.cacheStatus.classList.add('is-ok');
  } catch {
    setText(dom.cacheStatus, 'غير متاح');
    dom.cacheStatus.classList.remove('is-ok');
    dom.cacheStatus.classList.add('is-warn');
  }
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
  if (state.translatedPdfUrl) URL.revokeObjectURL(state.translatedPdfUrl);
  state.translatedPdfUrl = null;
  state.translatedPdf = null;
  state.translatedFileName = '';
  if (dom.downloadTranslated) dom.downloadTranslated.disabled = true;
  if (dom.translationSummary) setText(dom.translationSummary, 'لم تتم الترجمة بعد.');
  if (dom.translationNotices) dom.translationNotices.hidden = true;
  clearAlerts();
  dom.results.hidden = true;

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

  dom.narrationSelect.addEventListener('change', () => {
    settings.narration = dom.narrationSelect.value;
    state.ttsPlan = null;
    state.ttsPlanKey = '';
    state.previewPlayback = null;
    syncOptions();
    updateStartState();
  });

  dom.externalConsent.addEventListener('change', () => {
    state.ttsPlan = null;
    state.ttsPlanKey = '';
    state.previewPlayback = null;
    syncOptions();
    updateStartState();
  });

  dom.useAi.addEventListener('change', () => {
    syncOptions();
    updateStartState();
    if (dom.useAi.checked && !isBackendConfigured()) {
      toast(ERROR_MESSAGES.BACKEND_NOT_CONFIGURED, 'warn', 6000);
    }
  });

  dom.aiLanguageSelect.addEventListener('change', () => {
    settings.aiLanguage = dom.aiLanguageSelect.value;
    state.ttsPlan = null;
    state.ttsPlanKey = '';
    state.previewPlayback = null;
    syncOptions();
  });

  dom.translationConsent.addEventListener('change', () => {
    syncOptions();
    updateStartState();
  });

  dom.saveApiBase.addEventListener('click', async () => {
    try {
      const value = setApiBase(dom.apiBaseInput.value);
      dom.apiBaseInput.value = value;
      toast(value ? 'تم حفظ رابط الخادم على هذا الجهاز.' : 'تمت إزالة رابط الخادم.', 'ok');
      await refreshBackendHealth(true);
    } catch (error) {
      showAlert(errorMessage(error), 'error');
    }
  });

  dom.testBackend.addEventListener('click', async () => {
    setText(dom.backendStatus, 'جارٍ الفحص…');
    const health = await refreshBackendHealth(true);
    if (health.ok) toast('الخادم متصل. راجع حالة الخدمات في اللوحة.', 'ok');
    else showAlert(errorMessage(health.error || {}), 'warn');
  });

  dom.translateBtn.addEventListener('click', runTranslationPipeline);

  dom.downloadTranslated.addEventListener('click', () => {
    if (!state.translatedPdfUrl || !state.translatedFileName) return;
    const anchor = document.createElement('a');
    anchor.href = state.translatedPdfUrl;
    anchor.download = state.translatedFileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    toast(`تم تنزيل ${state.translatedFileName}`, 'ok');
  });

  dom.downloadVoice.addEventListener('click', () => {
    const files = state.tts?.getAudioFiles?.() || [];
    if (!files.length) return;
    files.forEach((file, index) => {
      setTimeout(() => downloadBlob(file.blob, file.fileName), index * 120);
    });
    toast(`جارٍ تنزيل ${arNum(files.length)} مقطعاً صوتياً بترتيب الشرائح.`, 'ok', 6000);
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
      'نص الشرح العربي موزّعاً على أزمنة ظهور الشرائح:',
      ''
    ];
    timeline.forEach((entry, index) => {
      const slide = state.slides[entry.index] || {};
      lines.push(
        `## ${arNum(index + 1)}. ${SLIDE_TYPE_LABELS[entry.type] || entry.type} — ${formatClock(entry.start)}`
      );
      lines.push(entry.title || slide.title || '');
      lines.push(`الشرح: ${getSlideNarration(slide)}`);
      lines.push('');
    });
    const fileName = `${sanitizeFileName(state.doc.title || 'محاضرة')}-نص-الشرح.txt`;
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

  dom.clearCache.addEventListener('click', async () => {
    const ok = await confirmDialog('سيُفرَّغ كاش النتائج المحفوظة على هذا الجهاز. سجل المحاضرات سيبقى كما هو. هل تريد المتابعة؟', {
      okLabel: 'تفريغ الكاش',
      title: 'تفريغ الكاش'
    });
    if (!ok) return;
    try {
      await clearCache();
      await refreshCacheStatus();
      toast('تم تفريغ كاش النتائج. ستُعاد المعالجة عند تشغيل نفس الملف.', 'ok');
    } catch (error) {
      showAlert(friendlyError(error), 'error');
    }
  });

  dom.updateApp.addEventListener('click', updateApp);

  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  motionQuery?.addEventListener?.('change', (event) => {
    state.reducedMotion = event.matches;
    state.renderer.setReducedMotion(state.reducedMotion);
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
  dom.apiBaseInput.value = getApiBase();
  updateSourceLink();
  resetStages();
  updateStartState();

  state.renderer = new SlideRenderer(dom.slideCanvas, {
    theme: state.theme,
    reducedMotion: state.reducedMotion
  });
  state.extractor = new PdfExtractor(getMeta('pdf-worker', 'assets/js/pdf-worker.js'));
  setupInterface3D();
  setupBackgroundVideo();


  const build = getBuildInfo();
  setText(dom.buildBadge, `الإصدار ${build.version} · البناء ${build.hash}`);
  setText(dom.footerVersion, `الإصدار ${build.version}`);
  setText(dom.helpVersion, build.version);

  bindEvents();
  updateStartState();
  syncOptions();
  refreshBackendHealth().catch(() => {});

  try {
    const database = await openDB();
    if (database) setDbStatus('متاح (IndexedDB)', 'ok');
  } catch (error) {
    setDbStatus(friendlyError(error), 'warn');
  }
  await refreshCacheStatus();

  try {
    applyTtsInfo(await state.tts.detect());
  } catch {
    applyTtsInfo({ browser: { available: false, arabic: false, voice: null } });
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
