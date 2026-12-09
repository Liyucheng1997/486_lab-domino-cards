import * as THREE from 'three';
import { createStage } from './stage.js';
import { createPhysics } from './physics.js';
import { DominoSet } from './dominoes.js';
import { Sparks } from './sparks.js';
import { Sound } from './audio.js';
import { PRESETS } from './patterns.js';
import { PALETTES, TYPES, colorsFor, sampleTheme, setCustomColor } from './themes.js';
import { DOMINO, SPACING, PLAY_RADIUS, MAX_DOMINOES } from './config.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const canvas = $('stage');
const stage = createStage(canvas);
const { scene, camera, controls } = stage;
const physics = await createPhysics();
const dominoes = new DominoSet(scene, physics);
const sparks = new Sparks(scene);
const sound = new Sound();

const game = {
  tool: 'draw',
  palette: 'rainbow',
  type: 'classic',
  timeScale: 1,
  follow: true,
  state: 'idle',          // idle | running | done
  simTime: 0,
  startTime: 0,
  lastFallTime: 0,
  fallen: 0,
  preset: null,
  presetStarters: [],
  overview: null,         // 图案的全景机位
  finale: null,           // 壁画的特写机位
  finaleShown: false,
  strokes: [],            // 撤销栈：每一笔（或一个图案）是一组骨牌
  seqCursor: 0,
  lastInput: -10,
};

let clock = 0;
let intro = true;      // 开场镜头：先看一眼整个客厅，再推到骨牌上

// ------------------------------------------------------------ 摆放 / 清除

const _base = new THREE.Color();
const _lit = new THREE.Color();

function addDomino(x, z, yaw, seq, meta, spawnDelay = 0) {
  colorsFor(PALETTES[game.palette], meta, _base, _lit);
  return dominoes.add({ x, z, yaw, seq, meta, base: _base, lit: _lit, spawnDelay, plain: meta.kind === 'px' });
}

function clearAll() {
  dominoes.clear();
  game.strokes.length = 0;
  game.presetStarters = [];
  game.preset = null;
  game.overview = null;
  game.finale = null;
  game.seqCursor = 0;
  resetRun();
  document.querySelectorAll('.preset').forEach((b) => b.classList.remove('on'));
}

function resetRun() {
  game.state = 'idle';
  game.fallen = 0;
  follow.active = false;
  follow.locked = false;
  follow.spread = 0;
  game.finaleShown = false;
  fireworks.length = 0;
  hideFinish();
}

function resetAll() {
  dominoes.reset();
  resetRun();
}

function loadPreset(id) {
  clearAll();
  const layout = PRESETS[id]({ text: $('muralText').value });
  const stroke = [];
  const n = layout.items.length;
  layout.items.forEach((it, i) => {
    const d = addDomino(it.x, it.z, it.yaw, it.seq, it.meta, (i / n) * 1.3);
    if (d) stroke.push(d);
  });
  game.strokes.push(stroke);
  game.presetStarters = layout.starters.map((s) => ({ d: stroke[s.index], sign: s.sign })).filter((s) => s.d);
  game.preset = id;
  game.overview = roomView(layout.view);
  game.finale = layout.finale;
  game.seqCursor = n;
  document.querySelectorAll('.preset').forEach((b) => b.classList.toggle('on', b.dataset.preset === id));
  flyTo(game.overview, intro ? 3.4 : 1.4);
  intro = false;
}

// 图案自带的机位是近乎俯视的；压低一点、退后一点，把客厅也拍进画面
function roomView(view) {
  const [px, py, pz] = view.pos, [tx, ty, tz] = view.target;
  return { pos: [tx + (px - tx) * 1.22, ty + (py - ty) * 0.8, tz + (pz - tz) * 1.22], target: view.target };
}

function undo() {
  const stroke = game.strokes.pop();
  if (!stroke) return;
  for (const d of stroke) dominoes.remove(d);
  if (game.strokes.length === 0) { game.presetStarters = []; game.preset = null; }
  game.fallen = dominoes.list.reduce((s, d) => s + (d.fallen ? 1 : 0), 0);
}

function recolorAll() {
  const theme = PALETTES[game.palette];
  for (const d of dominoes.list) {
    colorsFor(theme, d.meta, _base, _lit);
    dominoes.setColors(d, _base, _lit);
  }
}

function applyType() {
  const t = TYPES[game.type];
  // 夜里环境暗，骨牌表面映出来的环境光也跟着压低
  dominoes.setType({ ...t, env: t.env * (stage.night ? 0.5 : 1) }, scene.environment);
}

function hideFinish() {
  $('finish').classList.remove('show');
  $('hint').style.opacity = 1;
}

// ------------------------------------------------------------ 开始 / 结束

function getStarters() {
  if (game.presetStarters.length) return game.presetStarters.filter((s) => !s.d.dead && !s.d.fallen);
  for (const stroke of game.strokes) {
    for (const d of stroke) {
      if (!d.dead) return d.fallen ? [] : [{ d, sign: 1 }];
    }
  }
  return [];
}

function start() {
  sound.unlock();
  const st = getStarters();
  if (!st.length) {
    toast(dominoes.count === 0 ? '先画一条线，或者选一个图案' : '已经倒过了，按 R 复位再来');
    return;
  }
  for (const s of st) dominoes.push(s.d, s.sign);
}

const fireworks = [];   // { at, x, y, z, color }

function finish() {
  game.state = 'done';
  const total = dominoes.count;
  const pct = total ? game.fallen / total : 0;
  const perfect = pct >= 0.985;
  $('finTitle').textContent = perfect ? '完美连锁' : '连锁中断';
  $('finCount').textContent = game.fallen;
  $('finPct').textContent = Math.floor(pct * 100) + '%';
  $('finTime').textContent = (game.lastFallTime - game.startTime).toFixed(1) + 's';
  $('finClose').textContent = perfect ? '继续编辑' : '点骨牌接着推';
  $('finish').classList.add('show');
  $('hint').style.opacity = 0;
  if (game.follow && game.overview && clock - game.lastInput > 2.5) flyTo(game.overview, 3);
  if (perfect) {
    sound.fanfare();
    for (let i = 0; i < 10; i++) {
      fireworks.push({
        at: clock + i * 0.18,
        x: controls.target.x + (Math.random() - 0.5) * 34,
        y: 9 + Math.random() * 9,
        z: controls.target.z + (Math.random() - 0.5) * 24,
        color: sampleTheme(PALETTES.rainbow, Math.random(), new THREE.Color()),
      });
    }
  }
}

dominoes.onFall = (d) => {
  if (game.state !== 'running') {
    game.state = 'running';
    game.startTime = game.simTime;
    hideFinish();
  }
  game.fallen++;
  game.lastFallTime = game.simTime;
  sound.fall(d.seq);

  if (d.meta.kind === 'px' && game.finale && !game.finaleShown) {
    game.finaleShown = true;
    if (game.follow) { follow.locked = true; flyTo(game.finale, 2.2); }
  }

  follow.sum.x += d.px; follow.sum.z += d.pz; follow.n++;
  if (follow.active) {
    const dist = Math.hypot(d.px - follow.pos.x, d.pz - follow.pos.z);
    if (dist > follow.maxD) follow.maxD = dist;
  }
};

// ------------------------------------------------------------ 镜头

const follow = { pos: new THREE.Vector3(), sum: new THREE.Vector3(), n: 0, maxD: 0, spread: 0, active: false, locked: false };
const fly = { on: false, t: 0, dur: 1.4, p0: new THREE.Vector3(), p1: new THREE.Vector3(), t0: new THREE.Vector3(), t1: new THREE.Vector3() };
const _v = new THREE.Vector3();

function flyTo(view, dur = 1.4) {
  fly.on = true; fly.t = 0; fly.dur = dur;
  fly.p0.copy(camera.position); fly.t0.copy(controls.target);
  fly.p1.fromArray(view.pos); fly.t1.fromArray(view.target);
}

function updateCamera(dt) {
  if (fly.on) {
    fly.t = Math.min(1, fly.t + dt / fly.dur);
    const k = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
    camera.position.lerpVectors(fly.p0, fly.p1, k);
    controls.target.lerpVectors(fly.t0, fly.t1, k);
    if (fly.t >= 1) fly.on = false;
  }

  // 波前位置 = 最近倒下的骨牌的平均位置
  if (follow.n) {
    _v.set(follow.sum.x / follow.n, 0, follow.sum.z / follow.n);
    if (!follow.active) { follow.pos.copy(_v); follow.active = true; }
    else follow.pos.lerp(_v, 1 - Math.exp(-dt * 7));
    follow.spread += (follow.maxD - follow.spread) * (1 - Math.exp(-dt * (follow.maxD > follow.spread ? 5 : 0.8)));
    follow.sum.set(0, 0, 0); follow.n = 0; follow.maxD = 0;
  }

  if (game.follow && game.state === 'running' && follow.active && !follow.locked && !fly.on) {
    _v.copy(follow.pos).sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 2.4));
    _v.y = 0;
    controls.target.add(_v);
    camera.position.add(_v);
    // 多路同时倒时自动拉远，单路时贴近追拍；玩家刚动过镜头就不抢
    if (clock - game.lastInput > 2.5) {
      const want = clamp(15 + follow.spread * 2.0, 15, 78);
      _v.copy(camera.position).sub(controls.target);
      const len = _v.length();
      _v.setLength(len + (want - len) * (1 - Math.exp(-dt * 1.1)));
      camera.position.copy(controls.target).add(_v);
    }
  }
  controls.update();
}

// ------------------------------------------------------------ 起点标记

const markers = [];
{
  const ringGeo = new THREE.RingGeometry(0.5, 0.6, 48).rotateX(-Math.PI / 2);
  const coneGeo = new THREE.ConeGeometry(0.16, 0.36, 4).rotateX(Math.PI);
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf2632a, transparent: true, opacity: 1,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, mat);
    const cone = new THREE.Mesh(coneGeo, mat);
    const g = new THREE.Group();
    g.add(ring, cone);
    g.visible = false;
    scene.add(g);
    markers.push({ g, ring, cone, mat });
  }
}

function updateMarkers() {
  const st = game.state === 'idle' ? getStarters() : [];
  const phase = (clock * 0.9) % 1;
  markers.forEach((m, i) => {
    const s = st[i];
    m.g.visible = !!s;
    if (!s) return;
    m.g.position.set(s.d.px, 0.03, s.d.pz);
    m.ring.scale.setScalar(1 + phase * 1.2);
    m.mat.opacity = 1 - phase * 0.75;
    m.cone.position.y = 1.5 + Math.sin(clock * 4) * 0.12;
    m.cone.rotation.y = clock * 2;
  });
}

// ------------------------------------------------------------ 指针交互

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function setRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}

function groundPoint(e) {
  setRay(e);
  const { origin, direction } = raycaster.ray;
  if (direction.y > -1e-4) return null;
  const t = -origin.y / direction.y;
  const x = origin.x + direction.x * t, z = origin.z + direction.z * t;
  if (Math.hypot(x, z) > PLAY_RADIUS) return null;
  return { x, z };
}

// 两块站立骨牌的底面（带朝向的矩形）是否相交：分离轴检测
function footprintsOverlap(ax, az, ayaw, bx, bz, byaw) {
  const hw = DOMINO.w / 2 + 0.015, ht = DOMINO.t / 2 + 0.015;
  const dx = bx - ax, dz = bz - az;
  const an = [Math.sin(ayaw), Math.cos(ayaw)], aw = [an[1], -an[0]];
  const bn = [Math.sin(byaw), Math.cos(byaw)], bw = [bn[1], -bn[0]];
  for (const u of [an, aw, bn, bw]) {
    const ra = hw * Math.abs(aw[0] * u[0] + aw[1] * u[1]) + ht * Math.abs(an[0] * u[0] + an[1] * u[1]);
    const rb = hw * Math.abs(bw[0] * u[0] + bw[1] * u[1]) + ht * Math.abs(bn[0] * u[0] + bn[1] * u[1]);
    if (Math.abs(dx * u[0] + dz * u[1]) > ra + rb) return false;
  }
  return true;
}

function isFree(x, z, yaw) {
  for (const d of dominoes.list) {
    const dx = d.px - x, dz = d.pz - z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0.6) continue;
    if (d.fallen) { if (d2 < 0.3) return false; }
    else if (footprintsOverlap(x, z, yaw, d.px, d.pz, d.yaw)) return false;
  }
  return true;
}

function hasStanding(x, z, except) {
  for (const d of dominoes.list) {
    if (d !== except && !d.fallen && (d.px - x) ** 2 + (d.pz - z) ** 2 < 0.12) return true;
  }
  return false;
}

const draw = { active: false, x: 0, z: 0, dir: null, first: false, snap: null, stroke: null };
const MAX_TURN = 0.36;   // 每块骨牌最多转这么多弧度，保证连锁不断

function place(x, z, yaw) {
  if (dominoes.count >= MAX_DOMINOES || !isFree(x, z, yaw)) return;
  const seq = game.seqCursor++;
  const d = addDomino(x, z, yaw, seq, { kind: 'chain', u: seq / 250 });
  if (d) {
    draw.stroke.push(d);
    sound.place(seq);
  }
}

function strokeBegin(p) {
  draw.active = true;
  draw.x = p.x; draw.z = p.z;
  draw.dir = null;
  draw.first = false;
  draw.snap = null;
  draw.stroke = [];
  // 从已有骨牌旁边起笔：接着它的位置和朝向往下画，拐弯才顺、连锁不断
  let best = 0.5;
  for (const d of dominoes.list) {
    if (d.fallen) continue;
    const d2 = (d.px - p.x) ** 2 + (d.pz - p.z) ** 2;
    if (d2 < best) { best = d2; draw.snap = d; }
  }
  if (draw.snap) {
    draw.x = draw.snap.px; draw.z = draw.snap.pz;
    draw.first = true;
  }
}

function strokeMove(p) {
  for (let guard = 0; guard < 60; guard++) {
    const dx = p.x - draw.x, dz = p.z - draw.z;
    const dist = Math.hypot(dx, dz);
    if (dist < SPACING) break;
    let ang = Math.atan2(dx, dz);
    if (draw.dir === null && draw.snap) {
      // 顺着被接续的那块牌出发：它是链条的末端就往空的那头接，否则取离鼠标近的方向
      const s = draw.snap, y = s.yaw;
      const ahead = hasStanding(s.px + Math.sin(y) * SPACING, s.pz + Math.cos(y) * SPACING, s);
      const behind = hasStanding(s.px - Math.sin(y) * SPACING, s.pz - Math.cos(y) * SPACING, s);
      if (behind && !ahead) draw.dir = y;
      else if (ahead && !behind) draw.dir = y + Math.PI;
      else draw.dir = Math.cos(ang - y) >= 0 ? y : y + Math.PI;
    }
    if (draw.dir !== null) {
      let da = ang - draw.dir;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      ang = draw.dir + clamp(da, -MAX_TURN, MAX_TURN);
    }
    if (!draw.first) {
      place(draw.x, draw.z, ang);
      draw.first = true;
    }
    draw.x += Math.sin(ang) * SPACING;
    draw.z += Math.cos(ang) * SPACING;
    draw.dir = ang;
    place(draw.x, draw.z, ang);
    // 转弯半径有限，够不着鼠标时每次事件只走一步，免得原地绕圈
    if (Math.hypot(p.x - draw.x, p.z - draw.z) > dist - 0.05) break;
  }
}

function strokeEnd(isClick) {
  if (!draw.active) return;
  draw.active = false;
  if (isClick && !draw.first) {
    // 单击：摆一块，正面朝向镜头看过去的方向
    place(draw.x, draw.z, Math.atan2(draw.x - camera.position.x, draw.z - camera.position.z));
  }
  if (draw.stroke.length) game.strokes.push(draw.stroke);
  draw.stroke = null;
}

let eraseLast = null;
function eraseAt(p, fresh = false) {
  // 鼠标划得快时两次事件之间隔得远，沿线段补点，不留漏网的
  const from = fresh || !eraseLast ? p : eraseLast;
  const steps = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.z - from.z) / 0.4));
  for (let s = 1; s <= steps; s++) {
    const x = from.x + ((p.x - from.x) * s) / steps, z = from.z + ((p.z - from.z) * s) / steps;
    for (let i = dominoes.list.length - 1; i >= 0; i--) {
      const d = dominoes.list[i];
      const dx = d.px - x, dz = d.pz - z;
      if (dx * dx + dz * dz < 0.5) {
        if (d.fallen) game.fallen--;
        dominoes.remove(d);
      }
    }
  }
  eraseLast = p;
}

function pushAt(e) {
  setRay(e);
  const d = dominoes.pick(raycaster);
  if (!d) return;
  const preset = game.presetStarters.find((s) => s.d === d);
  let sign = preset ? preset.sign : 0;
  if (!sign) {
    const dot = Math.sin(d.yaw) * (d.px - camera.position.x) + Math.cos(d.yaw) * (d.pz - camera.position.z);
    sign = dot >= 0 ? 1 : -1;
  }
  dominoes.push(d, sign, 1.2);
}

const ptr = { down: false, id: -1, x0: 0, y0: 0, moved: false };
const pointers = new Set();

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  game.lastInput = clock;
  pointers.add(e.pointerId);
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (pointers.size > 1) {            // 第二根手指落下：改成转视角，停笔
    strokeEnd(false);
    ptr.down = false;
    return;
  }
  if (e.button !== 0) return;
  ptr.down = true; ptr.id = e.pointerId; ptr.x0 = e.clientX; ptr.y0 = e.clientY; ptr.moved = false;
  if (game.tool === 'draw') {
    const p = groundPoint(e);
    if (p) strokeBegin(p);
  } else if (game.tool === 'erase') {
    const p = groundPoint(e);
    if (p) eraseAt(p, true);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!ptr.down || e.pointerId !== ptr.id) return;
  game.lastInput = clock;
  if (Math.hypot(e.clientX - ptr.x0, e.clientY - ptr.y0) > 5) ptr.moved = true;
  if (game.tool === 'draw' && draw.active) {
    const p = groundPoint(e);
    if (p) strokeMove(p);
  } else if (game.tool === 'erase') {
    const p = groundPoint(e);
    if (p) eraseAt(p);
  }
});

function pointerUp(e) {
  pointers.delete(e.pointerId);
  if (!ptr.down || e.pointerId !== ptr.id) return;
  ptr.down = false;
  if (game.tool === 'draw') strokeEnd(!ptr.moved);
  else if (game.tool === 'push' && !ptr.moved) pushAt(e);
}
canvas.addEventListener('pointerup', pointerUp);
canvas.addEventListener('pointercancel', pointerUp);
canvas.addEventListener('wheel', () => { game.lastInput = clock; }, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ------------------------------------------------------------ 界面

const HINTS = {
  draw: '左键拖动画线摆牌 · 右键拖动转视角 · 滚轮缩放 · 空格开始',
  push: '点击任意骨牌推倒 · 左键拖动转视角 · 右键拖动平移',
  erase: '左键拖过骨牌擦除 · 右键拖动转视角 · Ctrl+Z 撤销',
};

function setTool(tool) {
  game.tool = tool;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  $('hint').textContent = HINTS[tool];
  const orbit = tool === 'push';
  controls.mouseButtons = orbit
    ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    : { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = orbit
    ? { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    : { ONE: -1, TWO: THREE.TOUCH.DOLLY_ROTATE };
  canvas.style.cursor = tool === 'draw' ? 'crosshair' : tool === 'erase' ? 'cell' : 'grab';
}

let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function setSpeed(v) {
  game.timeScale = v;
  $('speed').value = v;
  $('speedVal').textContent = v.toFixed(v < 1 ? 2 : 1) + '×';
}

function setFollow(on) { game.follow = on; $('tFollow').classList.toggle('on', on); }
function setSound(on) { sound.setMuted(!on); $('tSound').classList.toggle('on', on); }
function setQuality(high) {
  stage.setQuality(high ? 'high' : 'low');
  $('tQuality').classList.toggle('on', high);
}
function setNight(on) {
  stage.setNight(on);
  applyType();
  $('tNight').classList.toggle('on', on);
  document.body.classList.toggle('night', on);
}

document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => { sound.unlock(); loadPreset(b.dataset.preset); }));
$('bStart').addEventListener('click', start);
$('bReset').addEventListener('click', resetAll);
$('bUndo').addEventListener('click', undo);
$('bClear').addEventListener('click', clearAll);
$('finReplay').addEventListener('click', () => { resetAll(); setTimeout(start, 350); });
$('finClose').addEventListener('click', hideFinish);
$('speed').addEventListener('input', (e) => setSpeed(parseFloat(e.target.value)));
$('tFollow').addEventListener('click', () => setFollow(!game.follow));
$('tSound').addEventListener('click', () => { sound.unlock(); setSound(sound.muted); });
$('tQuality').addEventListener('click', () => { autoQuality.done = true; setQuality(stage.quality !== 'high'); });
$('tNight').addEventListener('click', () => setNight(!stage.night));
$('muralText').addEventListener('change', () => {
  loadPreset(game.preset === 'show' ? 'show' : 'mural');
});
$('muralText').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

// 骨牌类型
for (const [id, type] of Object.entries(TYPES)) {
  const b = document.createElement('button');
  b.className = 'type' + (id === game.type ? ' on' : '');
  b.innerHTML = `<i class="tile t-${id}"></i><span>${type.name}</span>`;
  b.addEventListener('click', () => {
    game.type = id;
    document.querySelectorAll('.type').forEach((c) => c.classList.toggle('on', c === b));
    applyType();
  });
  $('types').appendChild(b);
}

// 骨牌颜色
function setPalette(id, chip) {
  game.palette = id;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === chip));
  recolorAll();
}
for (const [id, theme] of Object.entries(PALETTES)) {
  if (id === 'custom') continue;
  const b = document.createElement('button');
  b.className = 'chip' + (id === game.palette ? ' on' : '');
  b.title = theme.name;
  b.style.background = theme.block
    ? `repeating-linear-gradient(90deg, ${theme.css[0]} 0 6px, ${theme.css[1]} 6px 12px)`
    : `linear-gradient(90deg, ${theme.css.join(',')})`;
  b.addEventListener('click', () => setPalette(id, b));
  $('themes').appendChild(b);
}
{
  // 自选颜色：点开系统取色器，想要什么颜色都行
  const chip = $('customChip'), input = $('customColor');
  const pick = () => {
    setCustomColor(input.value);
    chip.style.setProperty('--c', input.value);
    setPalette('custom', chip);
  };
  input.addEventListener('input', pick);
  input.addEventListener('click', pick);
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); start(); }
  else if (k === 'r') resetAll();
  else if (k === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
  else if (k === '1') setTool('draw');
  else if (k === '2') setTool('push');
  else if (k === '3') setTool('erase');
  else if (k === 'f') setFollow(!game.follow);
  else if (k === 'm') setSound(sound.muted);
  else if (k === 'n') setNight(!stage.night);
  else if (k === 's') setSpeed(game.timeScale < 0.6 ? 1 : 0.25);   // 一键子弹时间
});

const hud = { fallen: -1, total: -1, time: '' };
function updateHud() {
  const total = dominoes.count;
  if (game.fallen !== hud.fallen) {
    hud.fallen = game.fallen;
    const el = $('fallen');
    el.textContent = game.fallen;
    el.classList.add('bump');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('bump'), 90);
  }
  if (total !== hud.total || hud.fallen !== hud.barFallen) {
    hud.total = total; hud.barFallen = hud.fallen;
    $('total').textContent = total;
    $('bar').style.width = (total ? (game.fallen / total) * 100 : 0) + '%';
  }
  const t = game.state === 'idle' ? 0 : (game.state === 'running' ? game.simTime : game.lastFallTime) - game.startTime;
  const ts = t.toFixed(1) + 's';
  if (ts !== hud.time) { hud.time = ts; $('timer').textContent = ts; }
}

// ------------------------------------------------------------ 主循环

const autoQuality = { done: false, acc: 0, n: 0 };
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  tick(Math.min(raw, 0.05), raw);
}

function tick(dt, raw = dt) {
  clock += dt;

  const simDt = Math.min(dt * game.timeScale, 8 / 120);
  physics.step(simDt);
  game.simTime += simDt;

  dominoes.sync(dt, game.simTime);

  if (game.state === 'running' && game.simTime - game.lastFallTime > 1.6) finish();

  for (let i = fireworks.length - 1; i >= 0; i--) {
    const f = fireworks[i];
    if (clock >= f.at) {
      sparks.burst(f.x, f.y, f.z, f.color);
      fireworks.splice(i, 1);
    }
  }
  sparks.uniforms.uScale.value = stage.pointScale;
  sparks.update(dt);

  updateCamera(dt);
  updateMarkers();
  updateHud();
  stage.render(clock);

  // 帧率持续偏低时自动降一档画质（只做一次）
  if (!autoQuality.done && raw < 0.2 && clock > 3) {
    autoQuality.acc += raw; autoQuality.n++;
    if (autoQuality.n >= 150) {
      if (autoQuality.acc / autoQuality.n > 1 / 34 && stage.quality === 'high') {
        setQuality(false);
        toast('已自动切换到流畅画质');
      }
      autoQuality.done = true;
    }
  }
}

camera.position.set(74, 27, 90);
controls.target.set(-12, 9, -24);
applyType();
setTool('draw');
setSpeed(1);
loadPreset('show');
requestAnimationFrame((t) => { last = t; frame(t); });
$('loading').classList.add('hide');

// 调试 / 自动化测试用
window.__domino = { sound, game, dominoes, stage, physics, sparks, start, resetAll, loadPreset, clearAll, getStarters, tick };
