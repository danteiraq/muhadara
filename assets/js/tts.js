/**
 * tts.js — تعليق محلي بحت عبر Web Speech API.
 *
 * لا يوجد أي اتصال بالشبكة، ولا خدمة تحويل نص إلى كلام خارجية، ولا التقاط
 * لصوت التبويب أو الميكروفون. التعليق يُنطق مباشرة أثناء العرض فقط، وتبقى
 * ملفات WebM صامتة؛ هذا موصوف صراحةً في الواجهة حتى لا يُدعى وجود صوت مُدمج.
 */

import { LIMITS, TTS } from './config.js';
import { getSlideNarration } from './slides.js';
import { codedError } from './utils.js';

export class TTSManager {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.voices = [];
    this.voiceListener = null;
    this.activeUtterance = null;
    this._initVoices();
  }

  _initVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => {
      try {
        this.voices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.voices = [];
      }
    };
    refresh();
    this.voiceListener = refresh;
    try {
      window.speechSynthesis.addEventListener('voiceschanged', refresh);
    } catch {
      /* بعض المتصفحات لا تدعم الحدث */
    }
  }

  pickArabicVoice() {
    if (!this.voices.length && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        this.voices = window.speechSynthesis.getVoices() || [];
      } catch {
        this.voices = [];
      }
    }
    const arabic = this.voices.filter((voice) => /^ar(?:[-_]|$)/i.test(voice.lang || ''));
    const iraqi = arabic.filter((voice) => /^ar[-_]?iq$/i.test(voice.lang || ''));
    const preferred = /(?:Arabic|العربية|Naayf|Hoda|Salma|Zariyah|Maged|Tarik)/i;
    return (
      iraqi.find((voice) => voice.localService) ||
      iraqi[0] ||
      arabic.find((voice) => preferred.test(voice.name || '')) ||
      arabic.find((voice) => voice.localService) ||
      arabic[0] ||
      null
    );
  }

  async detect() {
    const available = typeof window !== 'undefined' && 'speechSynthesis' in window;
    const voice = this.pickArabicVoice();
    return {
      browser: {
        available,
        arabic: Boolean(voice),
        voice: voice ? { name: voice.name, lang: voice.lang } : null,
        reason: available
          ? voice
            ? `صوت عربي محلي: ${voice.name}${/^ar[-_]?iq$/i.test(voice.lang || '') ? ' (عراقي)' : ''}`
            : 'لا يوجد صوت عربي مثبت؛ قد يكون النطق تقريبياً.'
          : 'speechSynthesis غير مدعوم في هذا المتصفح.'
      }
    };
  }

  resolveNarration(preference) {
    if (preference === 'none') return 'none';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) return 'browser';
    return 'none';
  }

  /**
   * تجهيز خطة النطق: النصوص جاهزة من البداية، ولا توجد أية طلبات شبكية.
   */
  async prepare(slides, { narration = 'browser', signal, onProgress } = {}) {
    if (!Array.isArray(slides) || !slides.length) throw codedError('GENERIC');
    if (signal?.aborted) throw codedError('CANCELLED');
    const source = slides.slice(0, LIMITS.maxSlides);
    const prepared = source.map((slide) => ({
      ...slide,
      narration: getSlideNarration(slide),
      duration: Number(slide.duration) || LIMITS.minSlideSeconds
    }));

    onProgress?.({ done: source.length, total: source.length, ratio: 1, message: 'التعليق جاهز للنطق المباشر.' });

    if (narration === 'none') {
      return {
        narration: 'none',
        slides: prepared,
        totalDuration: prepared.reduce((sum, slide) => sum + slide.duration, 0),
        notes: ['العرض صامت؛ تقدر تنزّل نص الشرح.']
      };
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw codedError('TTS_UNSUPPORTED');
    }
    const voice = this.pickArabicVoice();
    return {
      narration: 'browser',
      voice: voice ? { name: voice.name, lang: voice.lang } : null,
      slides: prepared,
      totalDuration: prepared.reduce((sum, slide) => sum + slide.duration, 0),
      notes: voice
        ? ['يُسمع الشرح العربي أثناء العرض فقط؛ ملف WebM الناتج صامت بلا صوت مُدمج.']
        : ['لا يوجد صوت عربي مثبت؛ النطق قد يكون تقريبياً، وملف WebM صامت.']
    };
  }

  createPlayback(plan) {
    if (!plan) throw codedError('TTS_FAILED');
    if (plan.narration !== 'browser') {
      return { kind: 'none', playSlide() {}, stop() {}, dispose() {} };
    }
    const manager = this;
    return {
      kind: 'browser',
      playSlide(index) {
        const slide = plan.slides[index];
        if (!slide) return;
        manager.speak(slide.narration, plan.voice);
      },
      stop() {
        manager.stop();
      },
      dispose() {
        manager.stop();
      }
    };
  }

  speak(text, voiceInfo) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const spoken = String(text || '').trim();
    if (!spoken) return;
    try {
      window.speechSynthesis.cancel();
      const arabicVoice =
        (voiceInfo &&
          this.voices.find(
            (candidate) => candidate.name === voiceInfo.name && candidate.lang === voiceInfo.lang
          )) ||
        this.pickArabicVoice();
      const utterance = new SpeechSynthesisUtterance(spoken);
      if (arabicVoice) {
        utterance.voice = arabicVoice;
        utterance.lang = arabicVoice.lang || TTS.lang;
      } else {
        utterance.lang = TTS.lang;
      }
      utterance.rate = TTS.rate;
      utterance.pitch = 1;
      utterance.volume = 1;
      this.activeUtterance = utterance;
      window.speechSynthesis.speak(utterance);
    } catch {
      /* قد يرفض المتصفح التشغيل قبل أول تفاعل */
    }
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    this.activeUtterance = null;
  }

  dispose() {
    this.stop();
    if (this.voiceListener && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', this.voiceListener);
      } catch {
        /* ignore */
      }
    }
    this.voiceListener = null;
  }
}
