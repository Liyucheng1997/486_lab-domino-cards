import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// 客厅尺寸（1 单位 ≈ 5 厘米，骨牌高 1 单位）
export const ROOM = { hx: 104, hz: 96, h: 58 };
const { hx: HX, hz: HZ, h: H } = ROOM;

// 窗户在左墙上
const WIN = { z0: -47, z1: 17, y0: 15, y1: 49 };

const SUN_DAY = new THREE.Vector3(-30, 26, -10).normalize();
const SUN_NIGHT = new THREE.Vector3(8, 40, 12).normalize();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(canvas, repeat = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// ------------------------------------------------------------ 贴图

/** 实木地板：一块块长木板，带木纹和拼缝，四方连续 */
function woodFloorTexture() {
  const S = 2048, cols = 20, pw = S / cols;
  const [c, g] = makeCanvas(S, S);
  const rnd = seeded(20240611);

  const plank = (x, y, w, len, r) => {
    g.save();
    g.beginPath(); g.rect(x, y, w, len); g.clip();
    const hue = 26 + r() * 6, sat = 40 + r() * 10, lig = 45 + r() * 10;
    g.fillStyle = `hsl(${hue} ${sat}% ${lig}%)`;
    g.fillRect(x, y, w, len);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = `hsla(${hue} ${sat}% ${lig + (r() - 0.5) * 14}% / 0.35)`;
      g.fillRect(x + r() * w, y, 6 + r() * 26, len);
    }
    for (let i = 0; i < 26; i++) {
      const gx = x + r() * w, amp = 1 + r() * 3, f = 0.004 + r() * 0.01, ph = r() * 6.28;
      g.strokeStyle = r() < 0.75 ? `rgba(92,56,26,${0.05 + r() * 0.12})` : `rgba(255,236,200,${0.05 + r() * 0.08})`;
      g.lineWidth = 0.6 + r() * 1.6;
      g.beginPath();
      for (let yy = y; yy <= y + len + 24; yy += 24) {
        const px = gx + Math.sin(yy * f + ph) * amp;
        if (yy === y) g.moveTo(px, yy); else g.lineTo(px, yy);
      }
      g.stroke();
    }
    if (r() < 0.2) {   // 木节
      const kx = x + w * (0.25 + r() * 0.5), ky = y + len * (0.2 + r() * 0.6);
      for (let k = 5; k > 0; k--) {
        g.strokeStyle = `rgba(70,40,18,${0.1 + (5 - k) * 0.05})`;
        g.lineWidth = 1.4;
        g.beginPath(); g.ellipse(kx, ky, k * 2.6, k * 5.5, 0, 0, 6.3); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(58,32,12,0.6)';
    g.lineWidth = 2.4;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, len - 1);
    g.strokeStyle = 'rgba(255,240,214,0.16)';
    g.lineWidth = 1;
    g.strokeRect(x + 2.5, y + 2.5, w - 5, len - 5);
    g.restore();
  };

  for (let col = 0; col < cols; col++) {
    const n = rnd() < 0.5 ? 2 : 3;
    const cuts = [0];
    for (let i = 1; i < n; i++) cuts.push((i / n + (rnd() - 0.5) * 0.18) * S);
    cuts.push(S);
    const off = rnd() * S;
    for (let i = 0; i < n; i++) {
      const y = (off + cuts[i]) % S, len = cuts[i + 1] - cuts[i];
      const s0 = 1 + Math.floor(rnd() * 1e6);
      plank(col * pw, y, pw, len, seeded(s0));
      if (y + len > S) plank(col * pw, y - S, pw, len, seeded(s0));   // 跨过贴图边缘的那块再画一遍
    }
  }
  return toTexture(c, true);
}

function rugTexture() {
  const [c, g] = makeCanvas(1024, 384);
  const rnd = seeded(99);
  g.fillStyle = '#eadfca'; g.fillRect(0, 0, 1024, 384);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,90,60,0.07)' : 'rgba(255,255,255,0.09)';
    g.fillRect(rnd() * 1024, rnd() * 384, 2 + rnd() * 5, 1.5);
  }
  const band = (inset, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(inset, inset, 1024 - inset * 2, 384 - inset * 2); };
  band(18, 10, '#c7785a'); band(36, 4, '#d9a441'); band(48, 2, '#7f9a80');
  g.fillStyle = '#c7785a';
  for (let x = 110; x < 930; x += 62) {
    for (const y of [96, 288]) {
      g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 14, y); g.lineTo(x, y + 14); g.lineTo(x - 14, y); g.closePath(); g.fill();
    }
  }
  g.fillStyle = '#7f9a80';
  for (let x = 141; x < 900; x += 62) { g.beginPath(); g.arc(x, 192, 6, 0, 6.3); g.fill(); }
  return toTexture(c);
}

/** 墙面：底色 + 手绘的明暗（墙角、踢脚处偏暗），不吃实时灯光，画面更柔 */
function wallTexture(base, extra) {
  const [c, g] = makeCanvas(1024, 512);
  g.fillStyle = base; g.fillRect(0, 0, 1024, 512);
  let gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, 'rgba(70,42,20,0.22)');
  gr.addColorStop(0.3, 'rgba(70,42,20,0)');
  gr.addColorStop(0.72, 'rgba(70,42,20,0)');
  gr.addColorStop(1, 'rgba(70,42,20,0.2)');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  gr = g.createLinearGradient(0, 0, 1024, 0);
  gr.addColorStop(0, 'rgba(70,42,20,0.2)');
  gr.addColorStop(0.1, 'rgba(70,42,20,0)');
  gr.addColorStop(0.9, 'rgba(70,42,20,0)');
  gr.addColorStop(1, 'rgba(70,42,20,0.2)');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  if (extra) extra(g);
  return toTexture(c);
}

function glowTexture() {
  const [c, g] = makeCanvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return toTexture(c);
}

function blobTexture() {
  const [c, g] = makeCanvas(128, 128);
  g.filter = 'blur(12px)';
  g.fillStyle = '#000';
  g.beginPath(); g.roundRect(24, 24, 80, 80, 14); g.fill();
  return toTexture(c);
}

function windowViewTexture(night) {
  const [c, g] = makeCanvas(512, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  if (night) {
    gr.addColorStop(0, '#0b1230'); gr.addColorStop(0.7, '#1b2550'); gr.addColorStop(1, '#2a2f55');
  } else {
    gr.addColorStop(0, '#fff8e6'); gr.addColorStop(0.55, '#ffeec9'); gr.addColorStop(1, '#e4ecc0');
  }
  g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  const rnd = seeded(night ? 5 : 3);
  if (night) {
    for (let i = 0; i < 46; i++) {     // 远处的万家灯火
      g.fillStyle = `rgba(255,${190 + rnd() * 50},${110 + rnd() * 60},${0.35 + rnd() * 0.5})`;
      g.fillRect(rnd() * 512, 150 + rnd() * 100, 3 + rnd() * 3, 3 + rnd() * 4);
    }
    g.fillStyle = 'rgba(255,248,225,0.95)';
    g.beginPath(); g.arc(400, 56, 16, 0, 6.3); g.fill();
  } else {
    g.filter = 'blur(10px)';
    for (let i = 0; i < 16; i++) {     // 窗外虚掉的树影
      g.fillStyle = `rgba(${150 + rnd() * 40},${185 + rnd() * 30},${110 + rnd() * 30},0.55)`;
      g.beginPath(); g.arc(rnd() * 512, 200 + rnd() * 70, 30 + rnd() * 40, 0, 6.3); g.fill();
    }
  }
  return toTexture(c);
}

/** 阳光透过窗格落在地板上的光斑 */
function sunPatchTexture() {
  const [c, g] = makeCanvas(512, 256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  g.filter = 'blur(5px)';
  g.fillStyle = '#fff';
  const cols = 4, rows = 2, m = 26, gap = 14;
  const cw = (512 - m * 2 - gap * (cols - 1)) / cols, rh = (256 - m * 2 - gap * (rows - 1)) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) g.fillRect(m + i * (cw + gap), m + j * (rh + gap), cw, rh);
  return toTexture(c);
}

function artTexture(kind) {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#f4ecdc'; g.fillRect(0, 0, 256, 256);
  if (kind === 0) {            // 落日与山丘
    g.fillStyle = '#d9825c'; g.beginPath(); g.arc(150, 100, 46, 0, 6.3); g.fill();
    g.fillStyle = '#8fa587'; g.beginPath(); g.moveTo(0, 256); g.quadraticCurveTo(70, 110, 170, 190); g.lineTo(256, 256); g.fill();
    g.fillStyle = '#d9a441'; g.beginPath(); g.moveTo(40, 256); g.quadraticCurveTo(180, 140, 256, 200); g.lineTo(256, 256); g.fill();
  } else if (kind === 1) {     // 彩虹拱
    const cols = ['#c7785a', '#d9a441', '#e7c9a0', '#8fa587'];
    cols.forEach((col, i) => {
      g.strokeStyle = col; g.lineWidth = 17;
      g.beginPath(); g.arc(128, 190, 96 - i * 23, Math.PI, 0); g.stroke();
    });
  } else {                     // 叶子
    g.strokeStyle = '#6f8f6a'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(128, 236); g.quadraticCurveTo(120, 130, 136, 30); g.stroke();
    g.fillStyle = '#8fa587';
    for (let i = 0; i < 6; i++) {
      const y = 200 - i * 30, s = i % 2 ? 1 : -1;
      g.beginPath(); g.ellipse(128 + s * 34, y - 8, 34, 13, s * -0.5, 0, 6.3); g.fill();
    }
  }
  return toTexture(c);
}

// ------------------------------------------------------------ 房间

export function buildRoom(scene, renderer, dpr) {
  const group = new THREE.Group();
  scene.add(group);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const std = (color, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (geo, mat, x, y, z, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const rbox = (w, h, d, r, mat, x, y, z, parent) => add(new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z, parent);
  const cyl = (rt, rb, h, mat, x, y, z, parent, seg = 24) => add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent);

  // ---- 灯光 ----
  const hemi = new THREE.HemisphereLight(0xfff3e0, 0xc9a27a, 0.55);
  const sun = new THREE.DirectionalLight(0xffe3bd, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 240;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  const fill = new THREE.DirectionalLight(0xfff0dc, 0.3);
  fill.position.set(22, 20, 40);
  const lampLight = new THREE.PointLight(0xffb872, 700, 0, 2);
  lampLight.position.set(-40, 29, -86);
  const ceilLight = new THREE.PointLight(0xffdcb4, 0, 0, 2);
  ceilLight.position.set(0, 50, -6);
  scene.add(hemi, sun, sun.target, fill, lampLight, ceilLight);

  // ---- 地板（带柔和倒影）----
  const mirror = new Reflector(new THREE.PlaneGeometry(1, 1), {
    clipBias: 0.003,
    textureWidth: Math.max(2, Math.floor(window.innerWidth * dpr * 0.5)),
    textureHeight: Math.max(2, Math.floor(window.innerHeight * dpr * 0.5)),
    multisample: 0,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.updateMatrixWorld(true);
  const mirrorRT = mirror.getRenderTarget();
  mirrorRT.texture.generateMipmaps = true;
  mirrorRT.texture.minFilter = THREE.LinearMipmapLinearFilter;

  const wood = woodFloorTexture();
  wood.repeat.set((HX * 2) / 48, (HZ * 2) / 48);
  wood.anisotropy = maxAniso;
  const floorMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5, metalness: 0 });
  const floorU = {
    tReflect: { value: mirrorRT.texture },
    uTexMat: { value: mirror.material.uniforms.textureMatrix.value },
    uReflect: { value: 1 },
    uHalf: { value: new THREE.Vector2(HX, HZ) },
  };
  floorMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, floorU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform mat4 uTexMat;
        varying vec4 vReflUv;
        varying vec2 vFloor;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vReflUv = uTexMat * vec4(position, 1.0);
        vFloor = position.xy;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tReflect;
        uniform float uReflect;
        uniform vec2 uHalf;
        varying vec4 vReflUv;
        varying vec2 vFloor;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // 靠近墙根的地方暗一点
        vec2 edge = uHalf - abs(vFloor);
        diffuseColor.rgb *= mix(0.66, 1.0, smoothstep(0.0, 16.0, min(edge.x, edge.y)));`)
      .replace('#include <opaque_fragment>', `
        {
          vec2 ruv = vReflUv.xy / vReflUv.w;
          vec2 o = vec2(0.005, 0.008);
          vec3 r = texture2D(tReflect, ruv, 1.6).rgb * 0.36;
          r += texture2D(tReflect, ruv + vec2(o.x, 0.0), 2.4).rgb * 0.16;
          r += texture2D(tReflect, ruv - vec2(o.x, 0.0), 2.4).rgb * 0.16;
          r += texture2D(tReflect, ruv + vec2(0.0, o.y), 2.4).rgb * 0.16;
          r += texture2D(tReflect, ruv - vec2(0.0, o.y), 2.4).rgb * 0.16;
          float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
          outgoingLight += r * uReflect * mix(0.03, 0.27, fres);
        }
        #include <opaque_fragment>`);
  };
  const floor = add(new THREE.PlaneGeometry(HX * 2, HZ * 2), floorMat, 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  // ---- 墙和天花板（朝内的单面，镜头拉到墙外时自动看穿）----
  const CREAM = '#efe3cf', SAGE = '#bcc5a9';
  const wallMats = [];
  const wallMat = (tex) => {
    const m = new THREE.MeshBasicMaterial({ map: tex });
    wallMats.push(m);
    return m;
  };
  const _v = new THREE.Vector3();
  const plane = (w, h, mat, x, y, z, rotY, uvFn) => {
    const m = add(new THREE.PlaneGeometry(w, h), mat, x, y, z);
    m.rotation.y = rotY;
    if (uvFn) {
      m.updateMatrixWorld(true);
      const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        const [u, v] = uvFn(_v);
        uv.setXY(i, u, v);
      }
    }
    return m;
  };

  const backMat = wallMat(wallTexture(SAGE));
  plane(HX * 2, H, backMat, 0, H / 2, -HZ, 0);
  plane(HX * 2, H, wallMat(wallTexture(CREAM)), 0, H / 2, HZ, Math.PI);
  plane(HZ * 2, H, wallMat(wallTexture(CREAM, (g) => {
    const gr = g.createLinearGradient(0, 512, 0, 250);
    gr.addColorStop(0, 'rgba(255,226,180,0.32)'); gr.addColorStop(1, 'rgba(255,226,180,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  })), HX, H / 2, 0, -Math.PI / 2);

  // 左墙：围着窗洞拼四块
  const leftUV = (v) => [(HZ - v.z) / (HZ * 2), v.y / H];
  const leftMat = wallMat(wallTexture('#e6d8c2', (g) => {
    const cx = ((HZ - (WIN.z0 + WIN.z1) / 2) / (HZ * 2)) * 1024, cy = (1 - (WIN.y0 + WIN.y1) / 2 / H) * 512;
    const gr = g.createRadialGradient(cx, cy, 80, cx, cy, 420);
    gr.addColorStop(0, 'rgba(255,238,205,0.5)'); gr.addColorStop(1, 'rgba(255,238,205,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  }));
  const leftPiece = (z0, z1, y0, y1) => plane(z1 - z0, y1 - y0, leftMat, -HX, (y0 + y1) / 2, (z0 + z1) / 2, Math.PI / 2, leftUV);
  leftPiece(-HZ, HZ, 0, WIN.y0);
  leftPiece(-HZ, HZ, WIN.y1, H);
  leftPiece(-HZ, WIN.z0, WIN.y0, WIN.y1);
  leftPiece(WIN.z1, HZ, WIN.y0, WIN.y1);

  const ceilMat = wallMat(wallTexture('#f4ecdf'));
  const ceiling = add(new THREE.PlaneGeometry(HX * 2, HZ * 2), ceilMat, 0, H, 0);
  ceiling.rotation.x = Math.PI / 2;

  // 踢脚线
  const trim = std('#f7f0e3', 0.6);
  box(HX * 2, 2.4, 0.5, trim, 0, 1.2, -HZ + 0.25);
  box(HX * 2, 2.4, 0.5, trim, 0, 1.2, HZ - 0.25);
  box(0.5, 2.4, HZ * 2, trim, -HX + 0.25, 1.2, 0);
  box(0.5, 2.4, HZ * 2, trim, HX - 0.25, 1.2, 0);

  // ---- 窗户 ----
  const wz = (WIN.z0 + WIN.z1) / 2, wy = (WIN.y0 + WIN.y1) / 2, ww = WIN.z1 - WIN.z0, wh = WIN.y1 - WIN.y0;
  const viewDay = windowViewTexture(false), viewNight = windowViewTexture(true);
  const viewMat = new THREE.MeshBasicMaterial({ map: viewDay });
  const view = add(new THREE.PlaneGeometry(ww + 30, wh + 24), viewMat, -HX - 5, wy, wz);
  view.rotation.y = Math.PI / 2;
  const frameMat = std('#fbf6ec', 0.5);
  box(2.4, 1.4, ww + 2.8, frameMat, -HX, WIN.y1 + 0.7, wz);
  box(2.4, 1.4, ww + 2.8, frameMat, -HX, WIN.y0 - 0.7, wz);
  box(2.4, wh, 1.4, frameMat, -HX, wy, WIN.z0 - 0.7);
  box(2.4, wh, 1.4, frameMat, -HX, wy, WIN.z1 + 0.7);
  for (let i = 1; i < 4; i++) box(1.2, wh, 0.8, frameMat, -HX, wy, WIN.z0 + (ww * i) / 4);
  box(1.2, 0.8, ww, frameMat, -HX, wy, wz);
  box(5, 0.9, ww + 6, frameMat, -HX + 2, WIN.y0 - 1.6, wz);      // 窗台

  // 窗帘
  const curtainMat = new THREE.MeshStandardMaterial({ color: '#f3e8d5', roughness: 0.95, side: THREE.DoubleSide, emissive: '#7a6038', emissiveIntensity: 0.45 });
  for (const zc of [WIN.z0 - 7, WIN.z1 + 7]) {
    const geo = new THREE.PlaneGeometry(15, 49, 40, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.6) * 0.9);
    geo.computeVertexNormals();
    const m = add(geo, curtainMat, -HX + 3.2, 28.5, zc);
    m.rotation.y = Math.PI / 2;
  }
  const brass = std('#c9a05a', 0.35, 0.8);
  const rod = cyl(0.4, 0.4, ww + 36, brass, -HX + 3.2, 53.4, wz, group, 12);
  rod.rotation.x = Math.PI / 2;

  // 阳光光斑：把窗格沿光线方向投到地板上，叠加方式是“提亮”而不是盖一层颜色
  const patchMat = new THREE.MeshBasicMaterial({
    map: sunPatchTexture(), color: new THREE.Color(0.9, 0.7, 0.44),
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
  });
  {
    const d = SUN_DAY.clone().negate();
    const proj = (y, z) => { const t = y / -d.y; return [-HX + d.x * t, 0.03, z + d.z * t]; };
    const m = 3;
    const pts = [proj(WIN.y0 - m, WIN.z1 + m), proj(WIN.y0 - m, WIN.z0 - m), proj(WIN.y1 + m, WIN.z0 - m), proj(WIN.y1 + m, WIN.z1 + m)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    var patch = new THREE.Mesh(geo, patchMat);
    patchMat.side = THREE.DoubleSide;
    patch.renderOrder = 3;
    group.add(patch);
  }

  // ---- 小工具：接触阴影 / 光晕 ----
  const blobTex = blobTexture(), glowTex = glowTexture();
  const blob = (x, z, w, d, opacity = 0.42, rot = 0) => {
    const m = add(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x2a1608, transparent: true, opacity, depthWrite: false }), x, 0.02, z);
    m.rotation.set(-Math.PI / 2, 0, rot);
    m.renderOrder = 2;
    return m;
  };
  const glow = (w, h, color, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.renderOrder = 4;
    group.add(m);
    return m;
  };

  // ---- 地毯 ----
  const rug = add(new THREE.PlaneGeometry(70, 24), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1, transparent: true, depthWrite: false }), -8, 0.015, -80);
  rug.rotation.x = -Math.PI / 2;
  rug.renderOrder = 1;
  rug.receiveShadow = true;

  // ---- 沙发 / 单人椅 ----
  const woodDark = std('#6b4a30', 0.55);
  const woodMid = std('#b07d4f', 0.5);
  function sofa(width, color, pillows) {
    const g = new THREE.Group();
    const fabric = std(color, 0.95);
    const n = Math.max(1, Math.round(width / 22));
    rbox(width, 5.5, 19, 1.2, fabric, 0, 4.9, 0, g);
    rbox(width, 15, 4, 1.4, fabric, 0, 10.5, -7.6, g);
    for (const s of [-1, 1]) rbox(4.6, 11.5, 19.4, 1.6, fabric, s * (width / 2 + 2), 7.6, 0, g);
    const cw = width / n;
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + cw * (i + 0.5);
      rbox(cw - 0.5, 3.6, 14.6, 1.5, fabric, x, 9.2, 1.6, g);
      const b = rbox(cw - 0.7, 9.5, 4.4, 1.9, fabric, x, 15.6, -4.6, g);
      b.rotation.x = -0.14;
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.7, 0.5, 2.2, woodDark, sx * (width / 2 + 1), 1.1, sz * 7.6, g, 10);
    pillows.forEach(([x, col, rot]) => {
      const p = rbox(7.4, 7.4, 2.6, 1.2, std(col, 0.9), x, 14.4, -1.2, g);
      p.rotation.set(-0.3, rot, 0.12 * Math.sign(rot || 1));
    });
    group.add(g);
    return g;
  }
  const mainSofa = sofa(46, '#d2bfa2', [[-18, '#d9a441', 0.25], [-11, '#c9674a', -0.1], [17, '#8fa587', -0.3]]);
  mainSofa.position.set(-8, 0, -HZ + 10.4);
  blob(-8, -HZ + 11, 64, 30);
  // 沙发扶手上搭着一条毯子
  rbox(5.4, 8.4, 11, 0.7, std('#e9d9bd', 1), -8 + 25, 9.6, -HZ + 13);

  // 窝在沙发上的橘猫
  {
    const cat = new THREE.Group();
    const fur = std('#e39a52', 0.9), furLight = std('#f6dfc0', 0.9);
    const body = add(new THREE.SphereGeometry(1, 20, 14), fur, 0, 0, 0, cat); body.scale.set(4.4, 2.3, 3.2);
    const hip = add(new THREE.SphereGeometry(1, 16, 12), fur, -1.8, 0.3, 0.2, cat); hip.scale.set(2.8, 2.4, 2.9);
    add(new THREE.SphereGeometry(1.6, 18, 14), fur, 3.3, 0.9, 1.3, cat);
    const muzzle = add(new THREE.SphereGeometry(0.7, 12, 10), furLight, 4.3, 0.5, 2.1, cat); muzzle.scale.set(1, 0.8, 1);
    for (const s of [-1, 1]) {
      const ear = add(new THREE.ConeGeometry(0.55, 1, 4), fur, 3.3 + s * 0.2, 2.5, 1.3 + s * 0.9, cat);
      ear.rotation.y = 0.6;
    }
    const tail = add(new THREE.TorusGeometry(3.1, 0.45, 8, 20, Math.PI * 1.15), fur, 0.2, -1.2, 0.4, cat);
    tail.rotation.set(Math.PI / 2, 0, 0.9);
    cat.position.set(2, 13.2, -HZ + 12);
    cat.rotation.y = 0.25;
    group.add(cat);
  }

  const chair = sofa(17, '#bd7650', [[0, '#f0e2c8', 0.15]]);
  chair.position.set(-80, 0, 70);
  chair.rotation.y = 2.25;
  blob(-80, 70, 36, 36, 0.4, 0.68);

  // ---- 落地灯 ----
  cyl(3.2, 3.4, 0.6, brass, -40, 0.3, -86);
  cyl(0.32, 0.32, 29, brass, -40, 15, -86, group, 10);
  const shadeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.8), side: THREE.DoubleSide });
  const shade = add(new THREE.CylinderGeometry(3.6, 5.6, 7.5, 28, 1, true), shadeMat, -40, 31.5, -86);
  blob(-40, -86, 10, 10, 0.4);
  const lampGlow = glow(74, 74, 0xffb066, 0.3);
  lampGlow.position.set(-40, 31, -HZ + 0.15);
  const lampPool = glow(60, 60, 0xffa858, 0.1);
  lampPool.rotation.x = -Math.PI / 2;
  lampPool.position.set(-40, 0.04, -84);

  // ---- 边几 ----
  cyl(5.4, 5.4, 0.7, woodMid, 24, 10.4, -86);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const leg = cyl(0.35, 0.3, 10.4, woodDark, 24 + Math.cos(a) * 3.6, 5.2, -86 + Math.sin(a) * 3.6, group, 8);
    leg.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
  }
  blob(24, -86, 15, 15, 0.3);
  const ceramic = std('#f4eee2', 0.35);
  cyl(1.1, 0.9, 1.6, ceramic, 26, 11.55, -84.6, group, 16);                 // 茶杯
  cyl(1.0, 1.0, 0.08, std('#7a4a28', 0.4), 26, 12.2, -84.6, group, 16);     // 茶
  box(4.6, 0.7, 3.4, std('#c9674a', 0.8), 22.4, 11.1, -86.8).rotation.y = 0.3;
  box(4.2, 0.6, 3.1, std('#5f7f8a', 0.8), 22.5, 11.75, -86.7).rotation.y = -0.15;

  // ---- 挂画 ----
  [[-24, 36, 13, 17, 0], [-8, 37, 18, 13, 1], [8, 36, 13, 17, 2]].forEach(([x, y, w, h, kind]) => {
    box(w + 1.6, h + 1.6, 0.8, woodMid, x, y, -HZ + 0.4);
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artTexture(kind), roughness: 0.9 }), x, y, -HZ + 0.86);
  });

  // ---- 书架 ----
  {
    const bx = 64, bw = 32, bh = 46, bd = 9, z = -HZ + bd / 2 + 0.3;
    box(bw, bh, 0.8, woodMid, bx, bh / 2, z - bd / 2 + 0.4);
    for (const s of [-1, 1]) box(1, bh, bd, woodMid, bx + s * (bw / 2 - 0.5), bh / 2, z);
    const shelves = [0.5, 11.5, 22.5, 33.5, 45.5];
    shelves.forEach((y) => box(bw, 1, bd, woodMid, bx, y, z));
    const rnd = seeded(77);
    const cols = ['#c9674a', '#d9a441', '#8fa587', '#5f7f8a', '#e7d3b0', '#a8574a', '#6d5a7a', '#f1e8d8', '#3f5a52', '#e0a070'];
    const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std('#ffffff', 0.85), 120);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    let n = 0;
    for (let s = 0; s < 4; s++) {
      let x = bx - bw / 2 + 1.6;
      const xEnd = bx + bw / 2 - 1.6 - (s % 2 ? 9 : 0);
      while (x < xEnd - 1.6) {
        const w = 0.9 + rnd() * 1.1, h = 6.2 + rnd() * 3, d = 5.4 + rnd() * 1.6;
        const lean = rnd() < 0.12 ? 0.22 : 0;
        e.set(0, 0, -lean);
        m4.compose(new THREE.Vector3(x + w / 2 + lean * 1.4, shelves[s] + 0.5 + h / 2, z + 0.6), q.setFromEuler(e), new THREE.Vector3(w, h, d));
        books.setMatrixAt(n, m4);
        books.setColorAt(n, col.set(cols[Math.floor(rnd() * cols.length)]));
        n++;
        x += w + 0.12 + lean * 2.4;
      }
    }
    books.count = n;
    group.add(books);
    cyl(1.8, 1.4, 3.2, std('#c77b58', 0.7), bx + 11, shelves[1] + 2.1, z + 0.6, group, 16);
    const succ = add(new THREE.SphereGeometry(2.1, 12, 8), std('#7d9a6c', 0.7), bx + 11, shelves[1] + 4.6, z + 0.6); succ.scale.y = 0.7;
    cyl(2.3, 1.7, 5.4, ceramic, bx + 10.5, shelves[3] + 3.2, z + 0.6, group, 18);
    blob(bx, z + 1, bw + 8, bd + 10, 0.42);
  }

  // ---- 盆栽 ----
  function plant(x, z, s, seed, leafColor) {
    const rnd = seeded(seed);
    const g = new THREE.Group();
    cyl(5 * s, 3.8 * s, 8 * s, std('#c77b58', 0.75), 0, 4 * s, 0, g);
    cyl(4.6 * s, 4.6 * s, 0.4, std('#3d2c20', 1), 0, 7.9 * s, 0, g);
    cyl(0.5 * s, 0.8 * s, 24 * s, std('#6e5238', 0.8), 0, 19 * s, 0, g, 8);
    const leafMat = std(leafColor, 0.55);
    const leafGeo = new THREE.SphereGeometry(1, 12, 8);
    for (let i = 0; i < 17; i++) {
      const pivot = new THREE.Group();
      pivot.position.y = (11 + i * 1.35) * s;
      pivot.rotation.y = i * 2.4 + rnd() * 0.5;
      const len = (3.6 + rnd() * 1.6) * s;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.scale.set(len * 0.55, 0.16 * s, len);
      leaf.position.z = len + 0.6 * s;
      leaf.position.y = 0.6 * s;
      const tilt = new THREE.Group();
      tilt.rotation.x = -0.5 + (i / 17) * 0.75 + rnd() * 0.2;
      tilt.add(leaf);
      pivot.add(tilt);
      g.add(pivot);
    }
    g.position.set(x, 0, z);
    group.add(g);
    blob(x, z, 16 * s, 16 * s, 0.4);
  }
  plant(91, -83, 1, 11, '#5f8a5a');
  plant(-91, -84, 0.82, 23, '#6f9a62');
  plant(-92, 36, 0.7, 31, '#5a8560');

  // ---- 电视柜 ----
  rbox(10, 7, 64, 0.5, woodMid, HX - 6, 6.5, -8);
  for (const sz of [-28, 28]) for (const sx of [-3, 3]) cyl(0.5, 0.4, 3, woodDark, HX - 6 + sx, 1.5, -8 + sz, group, 8);
  box(1.2, 27, 48, std('#0e0f13', 0.16, 0.3), HX - 1.2, 31, -8);
  box(4.5, 9, 4.5, std('#3a332e', 0.8), HX - 6, 14.5, -34);
  cyl(1.6, 2.2, 7, std('#c9674a', 0.5), HX - 6, 13.5, 18, group, 18);
  blob(HX - 6, -8, 20, 72, 0.4);

  // ---- 被推到一边的茶几：茶具和骨牌盒 ----
  {
    const tx = 80, tz = 48;
    cyl(13, 13, 0.9, woodMid, tx, 8.4, tz, group, 40);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.78;
      cyl(0.6, 0.45, 8, woodDark, tx + Math.cos(a) * 9, 4, tz + Math.sin(a) * 9, group, 8);
    }
    blob(tx, tz, 34, 34, 0.4);
    cyl(6, 6, 0.3, std('#e9dcc4', 0.6), tx - 3, 9, tz - 2, group, 32);
    const pot = add(new THREE.SphereGeometry(2.2, 18, 14), ceramic, tx - 4.5, 10.8, tz - 3); pot.scale.y = 0.85;
    cyl(0.7, 0.9, 0.5, ceramic, tx - 4.5, 12.7, tz - 3, group, 12);
    const spout = cyl(0.25, 0.4, 2.4, ceramic, tx - 2.3, 11.2, tz - 3, group, 8); spout.rotation.z = -0.9;
    cyl(1, 0.8, 1.4, ceramic, tx - 0.6, 9.85, tz + 0.5, group, 14);
    cyl(1, 0.8, 1.4, ceramic, tx - 3.4, 9.85, tz + 1.6, group, 14);
    // 骨牌盒
    const bx = tx + 4.5, bz = tz + 3;
    const boxMat = std('#9c6b40', 0.55);
    const g = new THREE.Group();
    box(8, 0.4, 5.4, boxMat, 0, 0.2, 0, g);
    box(8, 2.2, 0.4, boxMat, 0, 1.1, 2.5, g); box(8, 2.2, 0.4, boxMat, 0, 1.1, -2.5, g);
    box(0.4, 2.2, 5.4, boxMat, 3.8, 1.1, 0, g); box(0.4, 2.2, 5.4, boxMat, -3.8, 1.1, 0, g);
    const tiles = ['#e8443a', '#f08a2c', '#f6c83a', '#58b860', '#3aa6d8', '#9a5fc8'];
    tiles.forEach((col, i) => rbox(1, 0.5, 0.3, 0.06, std(col, 0.3), -3 + i * 1.2, 0.95, (i % 2) * 0.6 - 0.3, g).scale.setScalar(2));
    g.position.set(bx, 8.85, bz);
    g.rotation.y = -0.4;
    group.add(g);
  }

  // ---- 玩具角 ----
  {
    const x = -58, z = 82;
    cyl(6.5, 5.4, 7, std('#c9a26b', 0.95), x, 3.5, z, group, 28);
    add(new THREE.SphereGeometry(2.6, 18, 14), std('#d9584a', 0.5), x + 1, 8, z - 0.5);
    add(new THREE.SphereGeometry(2, 18, 14), std('#f6c83a', 0.5), x - 2.4, 7.6, z + 1.5);
    blob(x, z, 19, 19, 0.38);
    const cubes = [['#3aa6d8', 0, 0, 0], ['#58b860', 3.3, 0, 0.6], ['#f08a2c', 1.5, 3, 0.3], ['#9a5fc8', -4.5, 0, 2.5]];
    cubes.forEach(([col, dx, dy, dz], i) => {
      const c = rbox(3, 3, 3, 0.35, std(col, 0.45), x + 12 + dx, 1.5 + dy, z - 5 + dz);
      c.rotation.y = i * 0.5;
    });
    blob(x + 12.5, z - 4, 14, 9, 0.3);
  }

  // ---- 门 ----
  {
    const dx = 46, z = HZ - 0.5;
    const doorMat = std('#e8dbc4', 0.6);
    box(21, 45, 0.9, doorMat, dx, 22.5, z);
    box(24, 1.6, 1.3, trim, dx, 45.8, z); box(1.6, 46, 1.3, trim, dx - 11.3, 23, z); box(1.6, 46, 1.3, trim, dx + 11.3, 23, z);
    for (const [y, h] of [[33, 18], [12, 16]]) box(15, h, 0.3, std('#dfd0b6', 0.6), dx, y, z - 0.5);
    add(new THREE.SphereGeometry(0.7, 12, 10), brass, dx - 8, 22, z - 1.2);
  }

  // ---- 吸顶灯 ----
  const ceilLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.02, 0.9) });
  cyl(8, 8.6, 1, ceilLampMat, 0, H - 0.5, -6, group, 40);
  const ceilGlow = glow(110, 110, 0xffc890, 0);
  ceilGlow.rotation.x = Math.PI / 2;
  ceilGlow.position.set(0, H - 0.1, -6);

  // ---- 阳光里的浮尘 ----
  const dustU = { uTime: { value: 0 }, uScale: { value: 600 }, uAlpha: { value: 1 } };
  {
    const N = 420;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -98 + Math.random() * 84;
      pos[i * 3 + 1] = Math.random() * 40;
      pos[i * 3 + 2] = -50 + Math.random() * 100;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    var dust = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uScale;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.12 + aSeed * 0.25), 40.0) + 0.3;
          p.x += sin(uTime * 0.21 + aSeed * 40.0) * 1.4;
          p.z += cos(uTime * 0.17 + aSeed * 31.0) * 1.4;
          vA = smoothstep(0.3, 4.0, p.y) * (1.0 - smoothstep(32.0, 40.0, p.y));
          vA *= 0.45 + 0.55 * sin(uTime * (0.6 + aSeed * 1.4) + aSeed * 60.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (0.07 + aSeed * 0.09) * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vA;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * a * max(vA, 0.0) * 0.5 * uAlpha, 1.0);
        }`,
    }));
    dust.frustumCulled = false;
    group.add(dust);
  }

  // ------------------------------------------------------------ 白天 / 夜晚

  const sunDir = SUN_DAY.clone();
  let night = false;
  let reflectOn = true;

  function setNight(on) {
    night = on;
    sunDir.copy(on ? SUN_NIGHT : SUN_DAY);
    sun.color.set(on ? 0xffdbb0 : 0xffe3bd);
    sun.intensity = on ? 0.8 : 1.5;
    hemi.color.set(on ? 0x8f9bd0 : 0xfff3e0);
    hemi.groundColor.set(on ? 0x6a4a34 : 0xc9a27a);
    hemi.intensity = on ? 0.26 : 0.55;
    fill.intensity = on ? 0.1 : 0.3;
    lampLight.intensity = on ? 1500 : 700;
    ceilLight.intensity = on ? 2900 : 0;
    scene.environmentIntensity = on ? 0.18 : 0.38;
    scene.background.set(on ? 0x120d0b : 0x241a14);
    for (const m of wallMats) m.color.setRGB(on ? 0.42 : 0.86, on ? 0.34 : 0.83, on ? 0.28 : 0.78);
    backMat.color.multiplyScalar(on ? 1.05 : 1);
    viewMat.map = on ? viewNight : viewDay;
    viewMat.color.setScalar(on ? 0.9 : 1.7);
    curtainMat.emissiveIntensity = on ? 0.06 : 0.45;
    patch.visible = !on;
    dust.visible = !on;
    lampGlow.material.opacity = on ? 0.8 : 0.3;
    lampPool.material.opacity = on ? 0.3 : 0.1;
    ceilGlow.material.opacity = on ? 0.5 : 0;
    ceilLampMat.color.setRGB(on ? 2.2 : 1.1, on ? 1.8 : 1.02, on ? 1.3 : 0.9);
  }

  let shadowSize = 0;
  function update(time, camera, target) {
    dustU.uTime.value = time;
    // 阴影范围跟着视角中心走，镜头拉远时范围也放大
    const dist = camera.position.distanceTo(target);
    const S = dist < 34 ? 26 : dist < 62 ? 42 : 68;
    if (S !== shadowSize) {
      shadowSize = S;
      const cam = sun.shadow.camera;
      cam.left = -S; cam.right = S; cam.top = S; cam.bottom = -S;
      cam.updateProjectionMatrix();
    }
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(sunDir, 100);
  }

  function renderMirror(camera) {
    if (!reflectOn) return;
    camera.updateMatrixWorld();
    floor.visible = false;
    mirror.onBeforeRender(renderer, scene, camera);
    floor.visible = true;
  }

  function setQuality(high) {
    reflectOn = high;
    floorU.uReflect.value = high ? 1 : 0;
    sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }

  function resize(w, h, ratio, pointScale) {
    mirrorRT.setSize(Math.max(2, Math.floor(w * ratio * 0.5)), Math.max(2, Math.floor(h * ratio * 0.5)));
    dustU.uScale.value = pointScale;
  }

  return { update, renderMirror, setNight, setQuality, resize, get night() { return night; } };
}
