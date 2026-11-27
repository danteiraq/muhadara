/**
 * recorder.js — تسجيل Canvas + صوت عبر MediaRecorder في WebM.
 * يتحقق من دعم الصيغة قبل البدء، ويراقب مستوى الصوت، ويوفر إيقافاً وتنزيلاً.
 */

import { LIMITS, SLIDE, VIDEO_MIME_CANDIDATES } from './config.js';
import { abortError, clamp, codedError, dateStamp, sanitizeFileName } from './utils.js';

export function getRecordingSupport(hasAudio = true) {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { supported: false, mimeType: '', candidates: [], reason: 'NO_MEDIARECORDER' };
  }
  const candidates = VIDEO_MIME_CANDIDATES.filter((type) => {
    try {
      return MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  });
  let mimeType = candidates[0] || '';
  if (hasAudio) {
    mimeType =
      candidates.find((type) => type.includes('opus')) ||
      candidates.find((type) => type === 'video/webm') ||
      mimeType;
  } else {
    mimeType = candidates.find((type) => !type.includes('opus')) || mimeType;
  }
  return {
    supported: candidates.length > 0,
    mimeType,
    candidates,
    reason: candidates.length ? '' : 'NO_WEBM'
  };
}

function buildFileName(title) {
  const clean = sanitizeFileName(title || 'محاضرة', 'محاضرة');
  return `محاضرة-${clean}-${dateStamp()}.webm`;
}

export class VideoRecorder {
  constructor({ canvas, onProgress, onStatus, onLevel, onWarning, onSlide } = {}) {
    this.canvas = canvas;
    this.onProgress = onProgress || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onLevel = onLevel || (() => {});
    this.onWarning = onWarning || (() => {});
    this.onSlide = onSlide || (() => {});
    this.recorder = null;
    this.stream = null;
    this.canvasStream = null;
    this.audioContext = null;
    this.analyser = null;
    this.levelTimer = null;
    this.rafId = null;
    this.chunks = [];
    this.active = false;
    this.finishing = false;
    this.cancelled = false;
    this.stopRequested = false;
    this.startedAt = 0;
    this.totalDuration = 0;
    this.currentIndex = -1;
    this.playback = null;
    this.lastSilentWarning = 0;
    this.visibilityHandler = null;
    this.resolveStart = null;
    this.rejectStart = null;
  }

  async start({
    plan,
    capture = null,
    renderer,
    playback = null,
    title = 'محاضرة',
    signal
  }) {
    if (this.active) throw codedError('REC_FAILED');
    if (!this.canvas || !renderer) throw codedError('REC_FAILED');
    if (!plan?.slides?.length) throw codedError('REC_FAILED');

    const audioTracks = capture?.stream?.getAudioTracks?.() || [];
    const support = getRecordingSupport(audioTracks.length > 0);
    if (!support.supported) throw codedError('REC_UNSUPPORTED');

    this.active = false;
    this.finishing = false;
    this.cancelled = false;
    this.stopRequested = false;
    this.chunks = [];
    this.playback = playback;
    this.renderer = renderer;
    this.plan = plan;
    this.totalDuration = Number(plan.totalDuration) || 0;
    this.currentIndex = -1;

    this.canvasStream = this.canvas.captureStream(SLIDE.fps);
    const videoTracks = this.canvasStream.getVideoTracks();
    if (!videoTracks.length) {
      this.active = false;
      throw codedError('REC_FAILED');
    }
    this.stream = new MediaStream([...videoTracks, ...audioTracks]);

    try {
      this.recorder = new MediaRecorder(this.stream, {
        mimeType: support.mimeType,
        videoBitsPerSecond: SLIDE.videoBitsPerSecond,
        audioBitsPerSecond: SLIDE.audioBitsPerSecond
      });
    } catch {
      this.cleanupTracks();
      this.active = false;
      throw codedError('REC_UNSUPPORTED');
    }

    const stopped = new Promise((resolve, reject) => {
      this.resolveStart = resolve;
      this.rejectStart = reject;
    });

    this.recorder.addEventListener('dataavailable', (event) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    });
    this.recorder.addEventListener('error', () => {
      this.fail(codedError('REC_FAILED'));
    });
    this.recorder.addEventListener('stop', () => {
      const blob = new Blob(this.chunks, { type: support.mimeType });
      const duration = clamp(
        (performance.now() - this.startedAt) / 1000,
        0,
        Math.max(this.totalDuration + 2, 1)
      );
      const result = {
        blob,
        mimeType: support.mimeType,
        duration,
        fileName: buildFileName(title),
        hasAudio: audioTracks.length > 0
      };
      this.cleanup();
      if (this.cancelled) {
        this.rejectStart?.(codedError('REC_CANCELLED'));
      } else {
        this.resolveStart?.(result);
      }
    });

    if (audioTracks.length) {
      this.setupLevelMonitor(capture.stream);
    }

    renderer.drawAt(0);
    this.recorder.start(1000);
    this.startedAt = performance.now();
    this.active = true;

    if (signal) {
      if (signal.aborted) {
        this.cancel();
      } else {
        signal.addEventListener('abort', () => this.cancel(), { once: true });
      }
    }

    this.visibilityHandler = () => {
      if (document.visibilityState === 'hidden' && this.active) {
        this.onWarning('REC_VISIBILITY');
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);

    this.onStatus('جارٍ التسجيل… أبقِ هذا التبويب مرئياً حتى لا تتوقف الحركة.');
    this.playback?.playSlide?.(0);
    this.currentIndex = 0;
    this.tick();

    return stopped;
  }

  setupLevelMonitor(stream) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.audioContext = new AudioContextClass();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 1024;
      source.connect(this.analyser);
      this.audioContext.resume?.().catch(() => {});
      const buffer = new Float32Array(this.analyser.fftSize);
      let silentSince = 0;
      this.levelTimer = setInterval(() => {
        if (!this.analyser) return;
        this.analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (const sample of buffer) sum += sample * sample;
        const rms = Math.sqrt(sum / buffer.length);
        this.onLevel(rms);
        const now = performance.now();
        if (rms < 0.0025) {
          if (!silentSince) silentSince = now;
          if (now - silentSince > 4200 && now - this.lastSilentWarning > 9000) {
            this.lastSilentWarning = now;
            this.onWarning('REC_SILENT');
          }
        } else {
          silentSince = 0;
        }
      }, 120);
    } catch {
      /* المراقبة اختيارية */
    }
  }

  tick() {
    if (!this.active) return;
    const elapsed = (performance.now() - this.startedAt) / 1000;
    const renderer = this.renderer;
    const plan = this.plan;
    if (!renderer || !plan) {
      this.fail(codedError('REC_FAILED'));
      return;
    }
    renderer.drawAt(elapsed);

    const index = renderer.getSlideIndexAt(elapsed);
    if (index !== this.currentIndex) {
      this.currentIndex = index;
      this.playback?.playSlide?.(index);
      this.onSlide?.(index);
      this.onStatus(`الشريحة ${index + 1} من ${plan.slides.length}`);
    }

    const total = this.totalDuration || 1;
    this.onProgress({
      elapsed,
      total,
      ratio: clamp(elapsed / total, 0, 1)
    });

    if (this.stopRequested || elapsed >= total + 0.8) {
      this.finish();
      return;
    }
    this.rafId = requestAnimationFrame(() => this.tick());
  }

  attachRenderer(renderer, plan) {
    this.renderer = renderer;
    this.plan = plan;
  }

  finish() {
    if (!this.active || this.finishing) return;
    this.finishing = true;
    this.stopRequested = false;
    try {
      this.playback?.stop?.();
    } catch {
      /* ignore */
    }
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.stop();
      } else {
        this.cleanup();
        this.rejectStart?.(codedError('REC_FAILED'));
      }
    } catch {
      this.cleanup();
      this.rejectStart?.(codedError('REC_FAILED'));
    }
  }

  stop() {
    if (!this.active) return;
    this.stopRequested = true;
    if (this.recorder?.state === 'recording') {
      // يُترك الإنهاء لحلقة الرسم لتُغلق آخر إطار، ثم finish().
      this.onStatus('جارٍ إنهاء التسجيل…');
    }
  }

  cancel() {
    if (!this.active) return;
    this.cancelled = true;
    this.active = false;
    this.stopRequested = false;
    this.chunks = [];
    try {
      this.playback?.stop?.();
    } catch {
      /* ignore */
    }
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.stop();
      }
    } catch {
      /* ignore */
    }
    this.cleanup();
    this.rejectStart?.(abortError());
  }

  fail(error) {
    if (!this.active) return;
    this.active = false;
    try {
      this.playback?.stop?.();
    } catch {
      /* ignore */
    }
    try {
      if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {
      /* ignore */
    }
    this.cleanup();
    this.rejectStart?.(error);
  }

  cleanup() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    try {
      this.audioContext?.close();
    } catch {
      /* ignore */
    }
    this.audioContext = null;
    this.analyser = null;
    this.cleanupTracks();
    this.recorder = null;
    this.playback = null;
    this.renderer = null;
    this.plan = null;
  }

  cleanupTracks() {
    for (const stream of [this.canvasStream, this.stream]) {
      try {
        stream?.getTracks?.().forEach((track) => track.stop());
      } catch {
        /* ignore */
      }
    }
    this.canvasStream = null;
    this.stream = null;
  }
}
