/**
 * tts.js — تعليق صوتي بمصدرين:
 *  1) المتصفح (افتراضي، بلا شبكة، عبر speechSynthesis).
 *  2) الصوت العراقي عبر الخادم المنفصل، الذي يتصل بـ Hugging Face باستخدام @gradio/client.
 *
 * الواجهة لا تتصل بـ Hugging Face مباشرة، ولا تلتقط صوت التبويب، ولا تُدمج أي أصوات
 * داخل ملف WebM. الخيار الخارجي لا يُستخدم إلا بعد موافقة صريحة.
 */

import { LIMITS, TTS, VOICE_SERVICE } from './config.js';
import { synthesize } from './backend.js';
import { getSlideNarration } from './slides.js';
import { codedError } from './utils.js';

function isAbort(error) {
  return error?.name === 'AbortError' || error?.code === 'CANCELLED';
}

function splitNarration(text, maxChars) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!?؟؛])\s+/u);
  const chunks = [];
  let current = '';
  for (const sentence of sentences) {
    if ((current + ' ' + sentence).trim().length > maxChars && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = `${current} ${sentence}`.trim();
    }
    if (current.length > maxChars) {
      const words = current.split(' ');
      let piece = '';
      for (const word of words) {
        if ((piece + ' ' + word).trim().length > maxChars && piece) {
          chunks.push(piece.trim());
          piece = word;
        } else {
          piece = `${piece} ${word}`.trim();
        }
      }
      current = piece;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks.slice(0, 8);
}

export class TTSManager {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.voices = [];
    this.voiceListener = null;
    this.activeUtterance = null;
    this.objectUrls = [];
    this.audioFiles = [];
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
    if (preference === 'server' || preference === 'external') return 'server';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) return 'browser';
    return 'none';
  }

  /**
   * تجهيز خطة النطق. المسار المحلي بلا شبكة، والمسار الخارجي يبدأ من الخادم بعد موافقة.
   */
  async prepare(slides, { narration = 'browser', consent = false, signal, onProgress } = {}) {
    if (!Array.isArray(slides) || !slides.length) throw codedError('GENERIC');
    if (signal?.aborted) throw codedError('CANCELLED');
    const source = slides.slice(0, LIMITS.maxSlides);
    const prepared = source.map((slide) => ({
      ...slide,
      narration: getSlideNarration(slide),
      duration: Number(slide.duration) || LIMITS.minSlideSeconds
    }));
    const totalDuration = prepared.reduce((sum, slide) => sum + slide.duration, 0);

    if (narration === 'none') {
      onProgress?.({ done: source.length, total: source.length, ratio: 1, message: 'العرض صامت.' });
      return {
        narration: 'none',
        slides: prepared,
        totalDuration,
        notes: ['العرض صامت؛ تقدر تنزّل نص الشرح.']
      };
    }

    if (narration === 'server') {
      if (!consent) throw codedError('EXTERNAL_CONSENT');
      const groups = [];
      this.audioFiles = [];
      const totalChunks = prepared.reduce(
        (sum, slide) => sum + splitNarration(slide.narration, VOICE_SERVICE.chunkChars).length,
        0
      );
      let done = 0;
      for (let slideIndex = 0; slideIndex < prepared.length; slideIndex += 1) {
        if (signal?.aborted) throw codedError('CANCELLED');
        const chunks = splitNarration(prepared[slideIndex].narration, VOICE_SERVICE.chunkChars);
        const urls = [];
        for (const chunk of chunks) {
          onProgress?.({
            done,
            total: totalChunks,
            ratio: totalChunks ? done / totalChunks : 0,
            message: `جارٍ توليد الصوت العراقي ${arabicNumber(done + 1)} من ${arabicNumber(totalChunks)} عبر الخادم…`
          });
          const audio = await synthesize({ text: chunk, signal });
          const url = URL.createObjectURL(audio.blob);
          this.objectUrls.push(url);
          urls.push(url);
          this.audioFiles.push({
            url,
            blob: audio.blob,
            extension: audio.extension || 'wav',
            fileName: `muhadara-voice-${arabicNumber(this.audioFiles.length + 1)}.${audio.extension || 'wav'}`,
            slide: slideIndex
          });
          done += 1;
        }
        groups.push(urls);
      }
      onProgress?.({ done, total: totalChunks, ratio: 1, message: 'الصوت العراقي جاهز.' });
      return {
        narration: 'server',
        slides: prepared,
        audioGroups: groups,
        totalDuration,
        notes: [
          'نص الشرح أُرسل إلى الخادم ثم إلى Hugging Face بعد موافقتك، والصوت يُسمع أثناء العرض فقط؛ ملف WebM يبقى صامتاً.'
        ]
      };
    }

    onProgress?.({
      done: source.length,
      total: source.length,
      ratio: 1,
      message: 'التعليق جاهز للنطق المباشر.'
    });

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw codedError('TTS_UNSUPPORTED');
    }
    const voice = this.pickArabicVoice();
    return {
      narration: 'browser',
      voice: voice ? { name: voice.name, lang: voice.lang } : null,
      slides: prepared,
      totalDuration,
      notes: voice
        ? ['يُسمع الشرح العربي أثناء العرض فقط؛ ملف WebM الناتج صامت بلا صوت مُدمج.']
        : ['لا يوجد صوت عربي مثبت؛ النطق قد يكون تقريبياً، وملف WebM صامت.']
    };
  }

  /** ملفات الصوت المولّدة عبر الخادم، بترتيب المقاطع، للتنزيل اليدوي. */
  getAudioFiles() {
    return [...this.audioFiles];
  }

  createPlayback(plan) {
    if (!plan) throw codedError('TTS_FAILED');

    if (plan.narration === 'server') {
      let current = null;
      let disposed = false;
      const stop = () => {
        if (!current) return;
        try {
          current.pause();
          current.onended = null;
          current.currentTime = 0;
        } catch {
          /* ignore */
        }
        current = null;
      };
      const playSequence = (urls, index = 0) => {
        if (disposed || !urls || index >= urls.length) return;
        try {
          const audio = new Audio();
          audio.src = urls[index];
          audio.preload = 'auto';
          audio.onended = () => playSequence(urls, index + 1);
          current = audio;
          audio.play().catch(() => {
            /* قد يمنع المتصفح التشغيل التلقائي */
          });
        } catch {
          /* ignore */
        }
      };
      return {
        kind: 'server',
        playSlide(index) {
          stop();
          playSequence(plan.audioGroups?.[index] || []);
        },
        stop,
        dispose() {
          disposed = true;
          stop();
        }
      };
    }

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
    for (const url of this.objectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
    this.objectUrls = [];
    this.audioFiles = [];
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

function arabicNumber(value) {
  return String(value).replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}
