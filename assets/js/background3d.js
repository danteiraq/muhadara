/**
 * background3d.js — خلفية ثلاثية الأبعاد خفيفة تفاعلية بلا مكتبات خارجية.
 * ترسم شبكة منظور وكرة سلكية دوّارة على Canvas ثابت خلف واجهة التطبيق.
 * تحترم تقليل الحركة وتتوقف عند إخفاء الصفحة.
 */

const TAU = Math.PI * 2;

function themeColors(isLight) {
  return isLight
    ? { line: '14, 116, 144', accent: '109, 40, 217', alpha: 0.14 }
    : { line: '34, 211, 238', accent: '167, 139, 250', alpha: 0.22 };
}

function project(x, y, z, cx, cy, radius, perspective = 3.4) {
  const scale = perspective / (perspective - z);
  return { x: cx + x * radius * scale, y: cy + y * radius * scale, scale };
}

function rotate(x, y, z, ax, ay) {
  const cosY = Math.cos(ay);
  const sinY = Math.sin(ay);
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;
  const cosX = Math.cos(ax);
  const sinX = Math.sin(ax);
  const y1 = y * cosX - z1 * sinX;
  const z2 = y * sinX + z1 * cosX;
  return { x: x1, y: y1, z: z2 };
}

function spherePoint(index, total) {
  const y = 1 - (index / (total - 1)) * 2;
  const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  return { x: Math.cos(angle) * radiusAtY, y, z: Math.sin(angle) * radiusAtY };
}

/** يبدأ الخلفية ويعيد دالة إيقاف. */
export function startBackground3D(canvas, { reducedMotion = false } = {}) {
  if (!(canvas instanceof HTMLCanvasElement)) return () => {};
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return () => {};

  const state = {
    width: 0,
    height: 0,
    dpr: 1,
    pointerX: 0,
    pointerY: 0,
    raf: 0,
    lastFrame: 0,
    running: false,
    static: Boolean(reducedMotion)
  };

  const points = Array.from({ length: 74 }, (_, index) => spherePoint(index, 74));

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (width === state.width && height === state.height && dpr === state.dpr) return;
    state.width = width;
    state.height = height;
    state.dpr = dpr;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now() / 1000);
  }

  function drawGrid(colors, pointerX) {
    const { width: w, height: h } = state;
    const horizon = h * 0.58;
    const vanishingX = w * (0.5 + pointerX * 0.06);
    ctx.save();
    ctx.lineWidth = 1;
    for (let i = -12; i <= 12; i += 1) {
      const bottomX = vanishingX + i * (w / 10);
      const topX = vanishingX + i * (w / 48);
      ctx.strokeStyle = `rgba(${colors.line}, ${colors.alpha * 0.5})`;
      ctx.beginPath();
      ctx.moveTo(bottomX, h + 8);
      ctx.lineTo(topX, horizon);
      ctx.stroke();
    }
    for (let row = 1; row <= 9; row += 1) {
      const ratio = row / 9;
      const y = horizon + Math.pow(ratio, 2.1) * (h - horizon);
      ctx.strokeStyle = `rgba(${colors.line}, ${colors.alpha * (0.18 + ratio * 0.45)})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGlobe(time, colors, pointerX, pointerY) {
    const { width: w, height: h } = state;
    const compact = w < 760;
    const radius = Math.min(w, h) * (compact ? 0.3 : 0.23);
    const cx = w * (compact ? 0.78 : 0.82) - pointerX * radius * 0.25;
    const cy = h * (compact ? 0.32 : 0.4) - pointerY * radius * 0.22;
    const ax = time * 0.11 + pointerY * 0.35;
    const ay = time * 0.16 + pointerX * 0.45;

    const projected = points.map((point) => {
      const spun = rotate(point.x, point.y, point.z, ax, ay);
      return {
        ...project(spun.x, spun.y, spun.z, cx, cy, radius),
        z: spun.z
      };
    });

    ctx.save();
    ctx.lineWidth = 1.25;
    for (let i = 0; i < projected.length - 1; i += 1) {
      const a = projected[i];
      const b = projected[i + 1];
      if (a.z < -0.55 || b.z < -0.55) continue;
      const depth = (a.z + b.z + 2) / 4;
      ctx.strokeStyle = `rgba(${i % 5 === 0 ? colors.accent : colors.line}, ${
        colors.alpha * (0.2 + depth * 0.75)
      })`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (const point of projected) {
      if (point.z < 0.25) continue;
      ctx.fillStyle = `rgba(${colors.accent}, ${colors.alpha * point.z})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 1.1 + point.z * 1.3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(time) {
    const colors = themeColors(document.documentElement.dataset.theme === 'light');
    ctx.clearRect(0, 0, state.width, state.height);
    drawGrid(colors, state.static ? 0 : state.pointerX);
    drawGlobe(time, colors, state.static ? 0 : state.pointerX, state.static ? 0 : state.pointerY);
  }

  function frame(now) {
    if (!state.running) return;
    if (now - state.lastFrame >= 32) {
      state.lastFrame = now;
      draw(now / 1000);
    }
    state.raf = requestAnimationFrame(frame);
  }

  function onPointerMove(event) {
    if (state.static) return;
    state.pointerX = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    state.pointerY = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  }

  function onVisibility() {
    if (state.static) return;
    if (document.hidden) {
      state.running = false;
      cancelAnimationFrame(state.raf);
    } else if (!state.running) {
      state.running = true;
      state.raf = requestAnimationFrame(frame);
    }
  }

  function setReducedMotion(value) {
    state.static = Boolean(value);
    if (state.static) {
      state.running = false;
      cancelAnimationFrame(state.raf);
      draw(0);
    } else {
      onVisibility();
    }
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  if (!state.static) {
    state.running = true;
    state.raf = requestAnimationFrame(frame);
  }

  function stop() {
    state.running = false;
    cancelAnimationFrame(state.raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('visibilitychange', onVisibility);
  }

  stop.setReducedMotion = setReducedMotion;
  stop.refresh = () => draw(state.static ? 0 : performance.now() / 1000);
  return stop;
}
