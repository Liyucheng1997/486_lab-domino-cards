import { SPACING as S } from './config.js';

const PI = Math.PI;
const PITCH = 0.6;                 // 并排骨牌的横向间距
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 朝向约定：yaw 对应的前进方向是 (sin yaw, cos yaw)，yaw = π 即朝 -z（远离镜头）

/** 海龟画线：前进、圆弧转弯、向内卷的螺旋 */
class Turtle {
  constructor(x, z, h) {
    this.x = x; this.z = z; this.h = h;
    this.pts = [[x, z]];
  }
  forward(len) {
    const n = Math.max(1, Math.ceil(len / 0.05));
    const d = len / n;
    for (let i = 0; i < n; i++) {
      this.x += Math.sin(this.h) * d;
      this.z += Math.cos(this.h) * d;
      this.pts.push([this.x, this.z]);
    }
    return this;
  }
  arc(radius, angle) {
    const n = Math.max(2, Math.ceil(Math.abs(angle) * radius / 0.05));
    const dh = angle / n;
    const d = Math.abs(angle) * radius / n;
    for (let i = 0; i < n; i++) {
      this.h += dh / 2;
      this.x += Math.sin(this.h) * d;
      this.z += Math.cos(this.h) * d;
      this.h += dh / 2;
      this.pts.push([this.x, this.z]);
    }
    return this;
  }
  /** 曲率半径随转角线性缩小 = 圆的渐开线，圈与圈之间等距 */
  spiralIn(r0, gap, rmin, dir) {
    let r = r0;
    const ds = 0.05;
    while (r > rmin) {
      const dh = dir * ds / r;
      this.h += dh;
      this.x += Math.sin(this.h) * ds;
      this.z += Math.cos(this.h) * ds;
      r -= gap * Math.abs(dh) / (2 * PI);
      this.pts.push([this.x, this.z]);
    }
    return this;
  }
}

/** 沿折线按弧长等距取点，并算出每个点的朝向 */
function resample(pts, spacing = S) {
  const out = [{ x: pts[0][0], z: pts[0][1] }];
  let need = spacing;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1][0], az = pts[i - 1][1];
    const bx = pts[i][0], bz = pts[i][1];
    let seg = Math.hypot(bx - ax, bz - az);
    while (seg >= need) {
      const f = need / seg;
      ax += (bx - ax) * f;
      az += (bz - az) * f;
      seg -= need;
      out.push({ x: ax, z: az });
      need = spacing;
    }
    need -= seg;
  }
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(n - 1, i + 1)];
    out[i].yaw = Math.atan2(b.x - a.x, b.z - a.z);
  }
  return out;
}

class Layout {
  constructor() {
    this.items = [];
    this.starters = [];
    this.finale = null;
  }
  put(x, z, yaw, seq, meta) {
    this.items.push({ x, z, yaw, seq, meta: meta || { kind: 'chain' } });
    return this.items.length - 1;
  }
  path(pts, seq0 = 0) {
    const r = resample(pts);
    const first = this.items.length;
    r.forEach((p, i) => this.put(p.x, p.z, p.yaw, seq0 + i));
    return { first, last: this.items.length - 1, endSeq: seq0 + r.length };
  }
  done(view, dz = 0, cycle = 250) {
    for (const it of this.items) {
      it.z += dz;
      if (it.meta.u === undefined) it.meta.u = it.seq / cycle;
    }
    if (this.finale) { this.finale.pos[2] += dz; this.finale.target[2] += dz; }
    return { items: this.items, starters: this.starters, view, finale: this.finale };
  }
}

/** 把文字栅格化成 cols × rows 的点阵（1 = 笔画） */
export function textMask(text, cols, rows) {
  text = (text || '').trim() || '❤';
  const cw = 12, ch = 10;   // 与骨牌横纵间距 0.6 : 0.5 同比例，字不变形
  const W = cols * cw, H = rows * ch;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const family = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC","Segoe UI",system-ui,sans-serif';
  let size = H * 0.98;
  ctx.font = `900 ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > W * 0.94) size *= (W * 0.94) / w;
  ctx.font = `900 ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  const m = ctx.measureText(text);
  const y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  ctx.fillText(text, W / 2, y);

  const data = ctx.getImageData(0, 0, W, H).data;
  const mask = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      for (let yy = 0; yy < ch; yy++) {
        for (let xx = 0; xx < cw; xx++) sum += data[((r * ch + yy) * W + c * cw + xx) * 4 + 3];
      }
      mask[r * cols + c] = sum / (cw * ch * 255) > 0.42 ? 1 : 0;
    }
  }
  return mask;
}

/** 三角扇形把一路扩成 cols 路，后面接一整片点阵壁画 */
function addMural(L, cx, zApex, seq0, text, cols = 40, rows = 28) {
  const mask = textMask(text, cols, rows);
  for (let k = 0; k < cols; k++) {
    const z = zApex - k * S;
    for (let j = 0; j <= k; j++) L.put(cx + (j - k / 2) * PITCH, z, PI, seq0 + k, { kind: 'chain', dense: true });
  }
  for (let r = 0; r < rows; r++) {
    const z = zApex - (cols + r) * S;
    for (let c = 0; c < cols; c++) {
      L.put(cx + (c - (cols - 1) / 2) * PITCH, z, PI, seq0 + cols + r, {
        kind: 'px',
        on: mask[(rows - 1 - r) * cols + c] === 1,   // 离镜头最近的一排是字的底边
        u: (c / cols) * 0.85,
      });
    }
  }
  // 壁画倒下时镜头飞到正前上方，字才看得清
  const mz = zApex - (cols + rows / 2) * S;
  L.finale = { pos: [cx, 31, mz + 19.5], target: [cx, 0, mz] };
  return seq0 + cols + rows;
}

// ---------------------------------------------------------------- 图案

function buildSpiral() {
  const L = new Layout();
  const R = 11.5, rmin = 1.7, gap = 2.4;
  const thMax = ((R - rmin) / gap) * 2 * PI;
  for (let a = 0; a < 2; a++) {
    const th0 = a * PI;
    const pts = [];
    for (let th = 0; th <= thMax; th += 0.004) {
      const r = R - (gap * th) / (2 * PI);
      pts.push([r * Math.cos(th0 + th), r * Math.sin(th0 + th)]);
    }
    const [x0, z0] = pts[0], [x1, z1] = pts[1];
    const l = Math.hypot(x1 - x0, z1 - z0);
    const tx = (x1 - x0) / l, tz = (z1 - z0) / l;
    const lead = [];
    for (let s = 5; s > 0.01; s -= 0.05) lead.push([x0 - tx * s, z0 - tz * s]);
    const seg = L.path(lead.concat(pts), 0);
    L.starters.push({ index: seg.first, sign: 1 });
  }
  return L.done({ pos: [0, 30, 27], target: [0, 0, 0] }, 0, 150);
}

function buildGalaxy() {
  const L = new Layout();
  const arms = 8, r0 = 3.5, rmax = 20, b = 0.277;
  const thMax = Math.log(rmax / r0) / b;
  for (let a = 0; a < arms; a++) {
    const th0 = (a / arms) * 2 * PI;
    const pts = [];
    for (let th = 0; th <= thMax; th += 0.003) {
      const r = r0 * Math.exp(b * th);
      pts.push([r * Math.cos(th0 + th), r * Math.sin(th0 + th)]);
    }
    const seg = L.path(pts, 0);
    L.starters.push({ index: seg.first, sign: 1 });
  }
  return L.done({ pos: [0, 44, 34], target: [0, 0, 0] }, 0, 125);
}

function buildSnake() {
  const L = new Layout();
  const T = new Turtle(-12, 12, PI / 2);
  for (let i = 0; i < 9; i++) {
    T.forward(24);
    if (i < 8) T.arc(1.5, i % 2 === 0 ? PI : -PI);
  }
  const seg = L.path(T.pts, 0);
  L.starters.push({ index: seg.first, sign: 1 });
  return L.done({ pos: [-4, 30, 32], target: [0, 0, 0] }, 0, 280);
}

function buildHeart() {
  const L = new Layout();
  const k = 0.9;
  const hp = (t, s) => {
    const sn = Math.sin(t);
    const hx = 16 * sn * sn * sn;
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [k * s * hx, -k * s * (hy + 2.5)];
  };
  // 右半边：从底部尖角（t = π）绕到顶部凹口（t = 0）
  const branch = (s, off) => {
    const pts = [];
    for (let t = PI; t >= 0; t -= 0.002) {
      const p = hp(t, s);
      if (!pts.length && p[0] < off) continue;
      if (t < 1 && p[0] < 0.34) break;
      pts.push(p);
    }
    return pts;
  };

  const scales = [1, 0.62, 0.3];
  let seq = 0;
  let cz = 14.5 * k * scales[0] + 7;
  for (let j = 0; j < scales.length; j++) {
    const three = j < scales.length - 1;    // 外面两层在尖角处一分三：左、右、中线继续往里
    const pts = branch(scales[j], three ? 0.6 : 0.3);
    const zb = pts[0][1];
    const z1 = zb + (three ? 2 : 1) * S;
    const n = Math.max(1, Math.round((cz - z1) / S));
    const step = (cz - z1) / n;
    for (let i = j === 0 ? 0 : 1; i <= n; i++) L.put(0, cz - i * step, PI, seq++);
    if (three) {
      L.put(-0.3, zb + S, PI, seq);
      L.put(0.3, zb + S, PI, seq);
      seq++;
    }
    resample(pts).forEach((p, i) => {
      L.put(p.x, p.z, p.yaw, seq + i);
      L.put(-p.x, p.z, -p.yaw, seq + i);
    });
    if (three) {
      L.put(0, zb, PI, seq++);
      cz = zb;
    }
  }
  L.starters.push({ index: 0, sign: 1 });
  return L.done({ pos: [0, 40, 32], target: [0, 0, 1] }, 0, 120);
}

function buildMural({ text }) {
  const L = new Layout();
  const lead = new Turtle(0, 22, PI).forward(4.5);
  const a = L.path(lead.pts, 0);
  L.starters.push({ index: a.first, sign: 1 });
  addMural(L, 0, L.items[a.last].z - S, a.endSeq, text);
  return L.done({ pos: [0, 46, 30], target: [0, 0, -3] }, 0, 90);
}

function buildShow({ text }) {
  const L = new Layout();

  // 1. 开场 S 弯
  const pts = [];
  const len = 24, amp = 2.4, w = (2 * PI) / 12;
  for (let s = -2; s <= len; s += 0.05) {
    const env = s < 0 ? 0 : sstep(0, 5, s) * sstep(0, 5, len - s);
    pts.push([amp * Math.sin(w * s) * env, 60 - s]);
  }
  const a = L.path(pts, 0);
  L.starters.push({ index: a.first, sign: 1 });
  let seq = a.endSeq;

  // 2. 一分三
  const zl = L.items[a.last].z;
  L.put(-0.3, zl - S, PI, seq);
  L.put(0.3, zl - S, PI, seq);
  seq++;
  const z3 = zl - 2 * S;

  // 3. 左右两路各卷成一个螺旋（镜像）
  const side = new Turtle(0.6, z3, PI).arc(1.5, -PI / 2).forward(16.9).spiralIn(6.5, 1.2, 1.5, 1);
  resample(side.pts).forEach((p, i) => {
    L.put(p.x, p.z, p.yaw, seq + i);
    L.put(-p.x, p.z, -p.yaw, seq + i);
  });

  // 4. 中路走一段蛇形，给两侧螺旋留出时间
  const mid = new Turtle(0, z3, PI)
    .forward(3).arc(1.5, PI / 2).forward(4.5)
    .arc(1.5, -PI).forward(12)
    .arc(1.5, PI).forward(12)
    .arc(1.5, -PI).forward(12)
    .arc(1.5, PI).forward(4.5)
    .arc(1.5, -PI / 2).forward(0.5);
  const c = L.path(mid.pts, seq);
  seq = c.endSeq;

  // 5. 扇形展开 + 文字壁画
  addMural(L, L.items[c.last].x, L.items[c.last].z - S, seq, text);

  return L.done({ pos: [36, 50, 66], target: [0, 0, 3] }, -22, 260);
}

export const PRESETS = {
  show: buildShow,
  mural: buildMural,
  galaxy: buildGalaxy,
  heart: buildHeart,
  spiral: buildSpiral,
  snake: buildSnake,
};
