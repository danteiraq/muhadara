/**
 * tts.js — إدارة التعليق الصوتي والتقاط الصوت.
 *
 * سلسلة التعليق: صوت المتصفح (speechSynthesis) → خدمة سحابية (Sound of Text)
 * → بدون تعليق. وسلسلة الالتقاط للتسجيل: صوت التبويب → الميكروفون → صامت.
 * كل خيار يُفحص قبل عرضه، ويُعرض الخيار المستخدم فعلياً للمستخدم.
 */

import { LIMITS, TTS } from './config.js';
import { estimateSlideDuration, getSlideNarration } from './slides.js';
import {
  abortError,
  clamp,
  codedError,
  isAbortError,
  sleep,
  truncate
} from './utils.js';

function isDesktopChromium() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const chromium = /Chrome\//.test(ua) || /Edg\//.test(ua) || /Chromium\//.test(ua);
  return chromium && !mobile;
}

function splitChunks(text, maxChars) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return [];
  if (value.length <= maxChars) return [value];
  const chunks = [];
  let rest = value;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.55) cut = maxChars;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

async function getAudioDuration(url, signal) {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    let settled = false;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('error', onError);
      audio.src = '';
      audio.load();
    };
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const onLoaded = () => {
      const duration = Number(audio.duration);
      cleanup();
      if (Number.isFinite(duration) && duration > 0.1) resolve(duration);
      else reject(codedError('TTS_FAILED'));
    };
    const onError = () => {
      cleanup();
      reject(codedError('TTS_FAILED'));
    };
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', onLoaded, { once: true });
    audio.addEventListener('error', onError, { once: true });
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    audio.src = url;
    audio.load();
    setTimeout(() => {
      if (!settled) {
        cleanup();
        reject(codedError('TTS_TIMEOUT'));
      }
    }, 9000);
  });
}

export class TTSManager {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.voices = [];
    this.voiceListener = null;
    this.activeAudio = null;
    this.activeUtterance = null;
    this.captureStream = null;
    this._cloudCache = new Map();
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
    const preferredNames = /(?:Naayf|Hoda|Salma|Zariyah|Maged|Tarik|Arabic|العربية)/i;
    return (
      arabic.find((voice) => preferredNames.test(voice.name || '')) ||
      arabic.find((voice) => voice.localService) ||
      arabic[0] ||
      null
    );
  }

  pickEnglishVoice() {
    const english = this.voices.filter((voice) => /^en(?:[-_]|$)/i.test(voice.lang || ''));
    return (
      english.find((voice) => voice.localService) ||
      english.find((voice) => /(?:Google|Microsoft|Natural|Zira|Daniel|Samantha)/i.test(voice.name || '')) ||
      english[0] ||
      null
    );
  }

  async detect() {
    const speechAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;
    const voice = this.pickArabicVoice();
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
    const tabAvailable = Boolean(media?.getDisplayMedia) && isDesktopChromium();
    const micAvailable = Boolean(media?.getUserMedia);
    return {
      browser: {
        available: speechAvailable,
        arabic: Boolean(voice),
        voice: voice ? { name: voice.name, lang: voice.lang } : null,
        reason: speechAvailable
          ? voice
            ? `صوت عربي: ${voice.name}`
            : 'لا يوجد صوت عربي مثبت؛ قد يكون النطق غير دقيق.'
          : 'speechSynthesis غير مدعوم في هذا المتصفح.'
      },
      cloud: {
        available: online,
        reason: online ? 'خدمة تحويل النص إلى كلام عبر الإنترنت.' : 'يتطلب اتصالاً بالإنترنت.'
      },
      tab: {
        available: tabAvailable,
        reason: tabAvailable
          ? 'مشاركة صوت التبويب عبر getDisplayMedia (Chrome/Edge على الحاسوب).'
          : 'غير متاح في هذا المتصفح أو على الأجهزة المحمولة.'
      },
      mic: {
        available: micAvailable,
        reason: micAvailable ? 'التقاط الصوت من الميكروفون.' : 'getUserMedia غير مدعوم.'
      },
      silent: { available: true, reason: 'تسجيل صورة فقط بدون مسار صوتي.' },
      online
    };
  }

  resolveNarration(preference) {
    if (preference && preference !== 'auto') return preference;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) return 'browser';
    if (typeof navigator === 'undefined' || navigator.onLine !== false) return 'cloud';
    return 'none';
  }

  resolveCapture(preference) {
    if (preference && preference !== 'auto') return preference;
    if (isDesktopChromium() && navigator.mediaDevices?.getDisplayMedia) return 'tab';
    if (navigator.mediaDevices?.getUserMedia) return 'mic';
    return 'none';
  }

  /* ------------------------------------------------------------------ */
  /* تجهيز خطة التعليق                                                   */
  /* ------------------------------------------------------------------ */

  async prepare(slides, { narration = 'browser', signal, onProgress } = {}) {
    if (!Array.isArray(slides) || !slides.length) throw codedError('GENERIC');
    const source = slides.slice(0, LIMITS.maxSlides);
    const prepared = source.map((slide) => ({
      ...slide,
      narration: getSlideNarration(slide),
      audioChunks: [],
      duration: Number(slide.duration) || estimateSlideDuration(getSlideNarration(slide))
    }));

    if (narration === 'none') {
      return {
        narration: 'none',
        slides: prepared,
        totalDuration: prepared.reduce((sum, slide) => sum + slide.duration, 0),
        notes: ['تسجيل بدون تعليق صوتي.']
      };
    }

    if (narration === 'browser') {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        throw codedError('TTS_UNSUPPORTED');
      }
      const voice = this.pickArabicVoice();
      const notes = voice ? [] : ['لا يوجد صوت عربي مثبت؛ قد يكون نطق التعليق غير دقيق.'];
      return {
        narration: 'browser',
        voice: voice ? { name: voice.name, lang: voice.lang } : null,
        slides: prepared,
        totalDuration: prepared.reduce((sum, slide) => sum + slide.duration, 0),
        notes
      };
    }

    if (narration === 'cloud') {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw codedError('TTS_FAILED');
      }
      const total = prepared.length;
      let done = 0;
      let success = 0;
      const notes = [];
      const queue = prepared.map((slide, index) => ({ slide, index }));
      let cursor = 0;

      const worker = async () => {
        while (cursor < queue.length) {
          if (signal?.aborted) throw abortError();
          const item = queue[cursor++];
          const chunks = splitChunks(item.slide.narration, TTS.chunkChars).slice(
            0,
            TTS.maxChunksPerSlide
          );
          const audioChunks = [];
          for (const chunk of chunks) {
            if (signal?.aborted) throw abortError();
            try {
              const url = await this.createCloudAudio(chunk, signal);
              let duration = estimateSlideDuration(chunk, { min: 2.2, max: 18 });
              try {
                duration = await getAudioDuration(url, signal);
              } catch {
                /* نستخدم التقدير إذا تعذّرت قراءة المدة */
              }
              audioChunks.push({ url, duration, text: chunk });
            } catch (error) {
              if (isAbortError(error)) throw error;
              notes.push('تعذّر توليد صوت لبعض الشرائح؛ استُخدم تقدير زمني لها.');
            }
          }
          item.slide.audioChunks = audioChunks;
          if (audioChunks.length) {
            const audioDuration = audioChunks.reduce((sum, chunk) => sum + chunk.duration, 0);
            item.slide.duration = clamp(
              Math.max(item.slide.duration, audioDuration + 0.8),
              LIMITS.minSlideSeconds,
              Math.max(LIMITS.maxSlideSeconds, 32)
            );
            success += 1;
          }
          done += 1;
          onProgress?.({
            done,
            total,
            ratio: total ? done / total : 1,
            message: `تجهيز التعليق الصوتي ${done} من ${total}…`
          });
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(TTS.prepareConcurrency, queue.length) }, () => worker())
      );

      if (!success) throw codedError('TTS_FAILED');
      return {
        narration: 'cloud',
        slides: prepared,
        totalDuration: prepared.reduce((sum, slide) => sum + slide.duration, 0),
        notes: [...new Set(notes)]
      };
    }

    throw codedError('TTS_UNSUPPORTED');
  }

  async createCloudAudio(text, signal) {
    const clean = truncate(text, TTS.chunkChars, '').trim();
    if (!clean) throw codedError('TTS_FAILED');
    if (this._cloudCache.has(clean)) return this._cloudCache.get(clean);

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(), TTS.prepareTimeoutMs);

    try {
      const response = await fetch(TTS.soundOfTextEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine: 'Google',
          data: { text: clean, voice: TTS.voice }
        }),
        signal: controller.signal,
        cache: 'no-store'
      });
      if (!response.ok) throw codedError(response.status === 429 ? 'TTS_FAILED' : 'TTS_FAILED');
      const payload = await response.json();
      if (!payload?.success || !payload?.id) throw codedError('TTS_FAILED');

      let location = '';
      for (let attempt = 0; attempt < TTS.maxPolls; attempt += 1) {
        if (signal?.aborted || controller.signal.aborted) throw abortError();
        await sleep(TTS.pollIntervalMs, signal);
        const statusResponse = await fetch(
          `${TTS.soundOfTextEndpoint}/${encodeURIComponent(payload.id)}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!statusResponse.ok) continue;
        const status = await statusResponse.json();
        if (status?.location) {
          location = String(status.location);
          break;
        }
        if (status?.status === 'Error') throw codedError('TTS_FAILED');
      }
      if (!location) throw codedError('TTS_TIMEOUT');
      this._cloudCache.set(clean, location);
      return location;
    } catch (error) {
      if (signal?.aborted) throw abortError();
      if (isAbortError(error)) throw abortError();
      if (error?.name === 'AbortError') throw codedError('TTS_TIMEOUT');
      if (error?.code) throw error;
      throw codedError('TTS_FAILED');
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  /* ------------------------------------------------------------------ */
  /* التشغيل والمعاينة                                                   */
  /* ------------------------------------------------------------------ */

  createPlayback(plan, { onSlideEnd } = {}) {
    if (!plan) throw codedError('TTS_FAILED');
    if (plan.narration === 'browser') {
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

    if (plan.narration === 'cloud') {
      const manager = this;
      const audio = new Audio();
      audio.preload = 'auto';
      manager.activeAudio = audio;
      let token = 0;
      let chunkIndex = 0;
      let currentSlide = null;

      const playNextChunk = () => {
        if (!currentSlide) return;
        const chunk = currentSlide.audioChunks?.[chunkIndex];
        if (!chunk) {
          onSlideEnd?.(currentSlide);
          return;
        }
        audio.src = chunk.url;
        audio.play().catch(() => {
          chunkIndex += 1;
          playNextChunk();
        });
      };

      audio.addEventListener('ended', () => {
        chunkIndex += 1;
        playNextChunk();
      });

      return {
        kind: 'cloud',
        playSlide(index) {
          const slide = plan.slides[index];
          if (!slide) return;
          token += 1;
          currentSlide = slide;
          chunkIndex = 0;
          if (!slide.audioChunks?.length) {
            onSlideEnd?.(slide);
            return;
          }
          playNextChunk();
        },
        stop() {
          token += 1;
          currentSlide = null;
          try {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
          } catch {
            /* ignore */
          }
        },
        dispose() {
          this.stop();
          manager.activeAudio = null;
        }
      };
    }

    return {
      kind: 'none',
      playSlide() {},
      stop() {},
      dispose() {}
    };
  }

  speak(text, voiceInfo) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const parts = String(text || '')
        .split(/\s+In English:\s+/i)
        .map((part) => part.trim())
        .filter(Boolean);
      const arabicVoice =
        (voiceInfo &&
          this.voices.find(
            (candidate) =>
              candidate.name === voiceInfo.name && candidate.lang === voiceInfo.lang
          )) ||
        this.pickArabicVoice();
      const englishVoice = this.pickEnglishVoice();
      const speakPart = (part, voice, fallbackLang) => {
        const utterance = new SpeechSynthesisUtterance(part);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang || fallbackLang;
        } else {
          utterance.lang = fallbackLang;
        }
        utterance.rate = 0.95;
        utterance.pitch = 1;
        utterance.volume = 1;
        this.activeUtterance = utterance;
        window.speechSynthesis.speak(utterance);
      };
      parts.forEach((part, index) => {
        speakPart(part, index === 0 ? arabicVoice : englishVoice, index === 0 ? 'ar-SA' : 'en-US');
      });
    } catch {
      /* المتصفح قد يرفض التشغيل دون تفاعل */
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
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.removeAttribute('src');
        this.activeAudio.load();
      } catch {
        /* ignore */
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* التقاط الصوت للتسجيل                                                */
  /* ------------------------------------------------------------------ */

  async acquireCapture(kind, { onStatus } = {}) {
    if (kind === 'none') {
      return { kind: 'none', stream: null, stop: () => {} };
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      throw codedError('REC_NO_AUDIO');
    }

    if (kind === 'tab') {
      if (!navigator.mediaDevices.getDisplayMedia) throw codedError('REC_NO_AUDIO');
      onStatus?.('اختر «هذا التبويب» وفعّل «مشاركة صوت التبويب» في نافذة المشاركة…');
      let displayStream;
      try {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 1 },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          },
          preferCurrentTab: true,
          selfBrowserSurface: 'include',
          systemAudio: 'include'
        });
      } catch (error) {
        if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
          throw codedError('REC_PERMISSION');
        }
        throw codedError('REC_NO_AUDIO');
      }
      const audioTracks = displayStream.getAudioTracks();
      displayStream.getVideoTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      });
      if (!audioTracks.length) {
        displayStream.getTracks().forEach((track) => track.stop());
        throw codedError('REC_NO_AUDIO');
      }
      this.captureStream = new MediaStream(audioTracks);
      return {
        kind: 'tab',
        stream: this.captureStream,
        stop: () => this.stopCapture()
      };
    }

    if (kind === 'mic') {
      if (!navigator.mediaDevices.getUserMedia) throw codedError('REC_NO_AUDIO');
      onStatus?.('جارٍ طلب صلاحية الميكروفون…');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
        this.captureStream = stream;
        return {
          kind: 'mic',
          stream,
          stop: () => this.stopCapture()
        };
      } catch (error) {
        if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
          throw codedError('REC_PERMISSION');
        }
        throw codedError('REC_NO_AUDIO');
      }
    }

    throw codedError('REC_NO_AUDIO');
  }

  stopCapture() {
    if (this.captureStream) {
      this.captureStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      });
      this.captureStream = null;
    }
  }

  dispose() {
    this.stop();
    this.stopCapture();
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
