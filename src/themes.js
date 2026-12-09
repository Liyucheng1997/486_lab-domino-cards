import * as THREE from 'three';

const mk = (name, hexes, opt = {}) => ({
  name,
  css: hexes,
  stops: hexes.map((h) => new THREE.Color(h)),
  block: opt.block || 0,                                  // > 0：不渐变，每 block 块换一个颜色
  muralBg: new THREE.Color(opt.muralBg || '#3d312b'),     // 壁画里“没字”的格子倒下后的颜色
});

// ---- 配色 ----
export const PALETTES = {
  rainbow: mk('彩虹', ['#e8443a', '#f08a2c', '#f6c83a', '#58b860', '#3aa6d8', '#4a6fd0', '#9a5fc8']),
  macaron: mk('马卡龙', ['#f4a9bb', '#f9cf9a', '#f7e69a', '#a9dcb4', '#9bcdea', '#c3aee6']),
  wood: mk('原木', ['#e6c796', '#cf9f66', '#a9713f', '#7d4d2b', '#a9713f', '#cf9f66'], { muralBg: '#f1e6d2' }),
  morandi: mk('莫兰迪', ['#b79f93', '#9fae9c', '#8ba0ae', '#c0a19b', '#cdbf9f']),
  ocean: mk('海洋', ['#1f5f8b', '#2f8fb8', '#63c2c9', '#bfe6dc', '#63c2c9', '#2f8fb8'], { muralBg: '#f1e6d2' }),
  mono: mk('黑白', ['#f4efe4', '#2b2a2d'], { block: 5, muralBg: '#b9623f' }),
  custom: mk('自选', ['#e8734a']),
};

/** 自选颜色：以选中的颜色为主，带一点深浅起伏 */
export function setCustomColor(hex) {
  const c = new THREE.Color(hex);
  const hsl = c.getHSL({});
  const shade = (dl) => new THREE.Color().setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l + dl, 0.04, 0.96));
  const p = PALETTES.custom;
  p.css = [hex];
  p.stops = [c, shade(0.07), c.clone(), shade(-0.07)];
  p.muralBg.set(hsl.l > 0.45 ? '#3d312b' : '#f1e6d2');
}
setCustomColor('#e8734a');

// ---- 类型（材质 + 牌面）----
export const TYPES = {
  classic: { name: '经典点数', id: 1, roughness: 0.34, metalness: 0, env: 0.55 },
  plastic: { name: '彩色积木', id: 0, roughness: 0.26, metalness: 0, env: 0.6 },
  wood: { name: '原木', id: 2, roughness: 0.66, metalness: 0, env: 0.4 },
  mahjong: { name: '麻将牌', id: 3, roughness: 0.22, metalness: 0, env: 0.6 },
  metal: { name: '金属', id: 4, roughness: 0.27, metalness: 1, env: 1.6 },
};

/** 在调色板上循环取色，u 每增加 1 走完一圈（约 250 块骨牌） */
export function sampleTheme(theme, u, out) {
  const stops = theme.stops;
  const n = stops.length;
  if (theme.block) return out.copy(stops[Math.floor(Math.abs(u) * 250 / theme.block + 1e-4) % n]);
  const f = (((u % 1) + 1) % 1) * n;
  const i = Math.floor(f);
  return out.copy(stops[i % n]).lerp(stops[(i + 1) % n], f - i);
}

const IVORY = new THREE.Color('#e8decb');

/** 根据骨牌的 meta 算出站立时的颜色 base 和倒下后的颜色 lit */
export function colorsFor(theme, meta, base, lit) {
  if (meta.kind === 'px') {
    // 壁画格子：立着时是一色的象牙白，倒下才显出颜色
    base.copy(IVORY);
    if (!meta.on) lit.copy(theme.muralBg);
    else if (theme.block) lit.copy(theme.stops[0]);
    else sampleTheme(theme, meta.u, lit);
    return;
  }
  sampleTheme(theme, meta.u, lit);
  base.copy(lit);
}
