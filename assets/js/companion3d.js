/**
 * companion3d.js — عرض رفيقة أنمي ثلاثية الأبعاد من ملف GLB/VRM داخل canvas صغير.
 * لا يغيّر شكل النموذج؛ يضيف إضاءة زرقاء/سماوية وحركات بسيطة وإيماءات.
 * يعمل مع VRM عبر @pixiv/three-vrm، ومع GLB العادي عبر three.js.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const BLINK_DURATION = 0.18;
const HEAD_EASING = 0.09;

function findMorph(meshes, patterns) {
  for (const mesh of meshes) {
    const dictionary = mesh.morphTargetDictionary || {};
    for (const [name, index] of Object.entries(dictionary)) {
      if (patterns.some((pattern) => pattern.test(name))) return { mesh, index };
    }
  }
  return null;
}

/**
 * ينشئ عارضاً ثلاثي الأبعاد. يعيد null إذا تعذّر تحميل النموذج.
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {string} [options.modelUrl]
 * @param {ArrayBuffer} [options.modelData]
 * @param {boolean} [options.reducedMotion]
 */
export async function createCompanion3D({ canvas, modelUrl, modelData, reducedMotion = false } = {}) {
  if (!(canvas instanceof HTMLCanvasElement) || (!modelUrl && !modelData)) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power'
    });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  camera.position.set(0, 1.02, 4.1);
  camera.lookAt(0, 0.92, 0);

  scene.add(new THREE.HemisphereLight(0x67e8f9, 0x1e1b4b, 1.5));
  const key = new THREE.DirectionalLight(0x22d3ee, 1.55);
  key.position.set(-2.4, 3.2, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa78bfa, 1.25);
  rim.position.set(2.6, 1.4, -2.5);
  scene.add(rim);
  const fill = new THREE.PointLight(0xffffff, 0.55, 12);
  fill.position.set(0.6, 0.4, 2.4);
  scene.add(fill);

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  let gltf;
  try {
    gltf = modelData
      ? await loader.parseAsync(modelData, '')
      : await loader.loadAsync(modelUrl);
  } catch {
    renderer.dispose();
    return null;
  }

  const vrm = gltf.userData?.vrm || null;
  const model = vrm ? vrm.scene : gltf.scene;
  try {
    VRMUtils.removeUnnecessaryVertices(model);
    VRMUtils.combineMeshes(model);
    if (vrm?.meta?.metaVersion === '0') VRMUtils.rotateVRM0(vrm);
  } catch {
    /* النماذج غير VRM قد لا تدعم بعض أدوات التحسين */
  }

  const root = new THREE.Group();
  root.add(model);
  scene.add(root);

  try {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z) || 1;
    model.scale.setScalar(1.65 / maxDimension);
    const scaled = new THREE.Box3().setFromObject(model);
    const center = scaled.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -scaled.min.y, -center.z);
  } catch {
    /* يبقى النموذج بمقاسه الأصلي إن تعذّر قياسه */
  }

  const meshes = [];
  model.traverse((child) => {
    if (child.isMesh) meshes.push(child);
  });

  const headBone = vrm?.humanoid?.getNormalizedBoneNode?.('head') || null;
  const legBones = vrm
    ? ['leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg']
        .map((name) => vrm.humanoid?.getNormalizedBoneNode?.(name))
        .filter(Boolean)
    : [];
  const armBones = vrm
    ? ['leftUpperArm', 'rightUpperArm']
        .map((name) => vrm.humanoid?.getNormalizedBoneNode?.(name))
        .filter(Boolean)
    : [];
  const blinkMorph = !vrm ? findMorph(meshes, [/blink/i, /eye_close/i, /eyes?_?clo/i]) : null;
  const joyMorph = !vrm ? findMorph(meshes, [/joy/i, /smile/i, /happy/i]) : null;

  const state = {
    reduced: Boolean(reducedMotion),
    paused: false,
    visible: true,
    frame: 0,
    last: 0,
    time: 0,
    lookX: 0,
    lookY: 0,
    targetX: 0,
    targetY: 0,
    nextBlink: 2.4,
    blinkStart: -1,
    joyUntil: -1,
    sitUntil: -1,
    seated: false
  };

  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth || 140));
    const height = Math.max(1, Math.floor(canvas.clientHeight || 180));
    if (canvas.width === Math.floor(width * renderer.getPixelRatio()) && canvas.height === Math.floor(height * renderer.getPixelRatio())) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function setExpression(name, value) {
    if (vrm?.expressionManager) {
      try {
        vrm.expressionManager.setValue(name, value);
      } catch {
        /* بعض النماذج لا يعرّف التعبير المطلوب */
      }
      return;
    }
    const target = name === 'blink' ? blinkMorph : joyMorph;
    if (target) target.mesh.morphTargetInfluences[target.index] = value;
  }

  function drawFrame(now) {
    if (state.paused || !state.visible) return;
    const delta = state.last ? Math.min(0.05, (now - state.last) / 1000) : 0.016;
    state.last = now;
    if (!state.reduced) state.time += delta;
    resize();

    state.lookX += (state.targetX - state.lookX) * HEAD_EASING;
    state.lookY += (state.targetY - state.lookY) * HEAD_EASING;

    if (!state.reduced) {
      const breathe = Math.sin(state.time * 1.7) * 0.018;
      root.rotation.z = Math.sin(state.time * 0.65) * 0.018;
      root.rotation.y = state.lookX * 0.1;

      if (headBone) {
        const wander = Math.sin(state.time * 0.42) * 0.06;
        headBone.rotation.y = state.lookX * 0.24 + wander;
        headBone.rotation.x = state.lookY * 0.12;
      }

      if (state.time >= state.nextBlink) {
        state.blinkStart = state.time;
        state.nextBlink = state.time + 2.8 + Math.random() * 3.4;
      }
      const blink =
        state.blinkStart >= 0 && state.time - state.blinkStart < BLINK_DURATION
          ? Math.sin(((state.time - state.blinkStart) / BLINK_DURATION) * Math.PI)
          : 0;
      setExpression('blink', blink);

      const celebrating = state.time < state.joyUntil;
      setExpression('joy', celebrating ? 0.85 : 0);
      for (let i = 0; i < armBones.length; i += 1) {
        const wave = celebrating
          ? -1.15 + Math.sin(state.time * 8 + i * Math.PI) * 0.22
          : 0;
        armBones[i].rotation.z = (i === 0 ? 1 : -1) * wave;
      }

      state.seated = state.time < state.sitUntil;
      for (const bone of legBones) {
        bone.rotation.x = state.seated ? -0.42 + Math.sin(state.time * 2.4) * 0.08 : 0;
      }
      root.position.y = breathe + (state.seated ? -0.06 : 0);
    } else {
      root.position.y = 0;
      root.rotation.set(0, 0, 0);
      if (headBone) headBone.rotation.set(0, 0, 0);
      setExpression('blink', 0);
      setExpression('joy', 0);
      for (const bone of armBones) bone.rotation.z = 0;
      for (const bone of legBones) bone.rotation.x = 0;
    }

    vrm?.update?.(delta);
    renderer.render(scene, camera);
    state.frame = requestAnimationFrame(drawFrame);
  }

  function start() {
    if (state.frame || state.paused || !state.visible) return;
    state.last = 0;
    state.frame = requestAnimationFrame(drawFrame);
  }

  function stop() {
    if (!state.frame) return;
    cancelAnimationFrame(state.frame);
    state.frame = 0;
  }

  resize();
  start();

  return {
    isVRM: Boolean(vrm),
    lookAt(nx, ny) {
      state.targetX = Math.max(-1, Math.min(1, Number(nx) || 0));
      state.targetY = Math.max(-1, Math.min(1, Number(ny) || 0));
      if (state.reduced) start();
    },
    celebrate() {
      if (state.reduced) return;
      state.joyUntil = state.time + 1.4;
      start();
    },
    sit(duration = 2.6) {
      if (state.reduced) return;
      state.sitUntil = state.time + duration;
      start();
    },
    setVisible(value) {
      state.visible = Boolean(value);
      if (state.visible) start();
      else stop();
    },
    setPaused(value) {
      state.paused = Boolean(value);
      if (state.paused) stop();
      else start();
    },
    setReducedMotion(value) {
      state.reduced = Boolean(value);
      start();
    },
    renderOnce() {
      if (!state.frame) {
        state.last = 0;
        resize();
        vrm?.update?.(0);
        renderer.render(scene, camera);
      }
    },
    dispose() {
      stop();
      renderer.dispose();
    }
  };
}
