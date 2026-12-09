import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildRoom } from './room.js';

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x241a14);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(0, 30, 44);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 3;
  controls.maxDistance = 130;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.zoomSpeed = 0.9;
  controls.target.set(0, 0, 0);

  // ---- 环境反射 ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  // ---- 客厅 ----
  const room = buildRoom(scene, renderer, dpr);

  // ---- 后期：只留一点点柔光，让窗户和灯罩发亮 ----
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.12, 0.75, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let quality = 'high';
  let pointScale = 600;

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    pointScale = (h * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    room.resize(w, h, dpr, pointScale);
  }
  window.addEventListener('resize', resize);
  resize();

  function setQuality(q) {
    quality = q;
    const high = q === 'high';
    dpr = high ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    room.setQuality(high);
    resize();
  }

  function setNight(on) {
    room.setNight(on);
    bloom.strength = on ? 0.26 : 0.12;
  }
  setNight(false);

  function render(time) {
    room.update(time, camera, controls.target);
    room.renderMirror(camera);
    composer.render();
  }

  return {
    renderer, scene, camera, controls, composer, bloom,
    render, resize, setQuality, setNight,
    get night() { return room.night; },
    get quality() { return quality; },
    get pointScale() { return pointScale; },
  };
}
