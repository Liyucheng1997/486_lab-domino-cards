import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DOMINO, MAX_DOMINOES } from './config.js';

const FALL_UP_Y = 0.9;       // 倾斜超过约 26° 判定为倒下
const FLASH_DECAY = 4.5;     // 倒下瞬间微微一亮，很快褪去
const FREEZE_AFTER = 0.9;    // 倒下后静止这么久就冻结成静态体，省物理开销
const SPAWN_TIME = 0.3;

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);

const easeOutBack = (k) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

// 所有骨牌共用一个材质；“类型”通过 uType 在着色器里切换牌面画法
// 0 彩色积木（素面） 1 经典点数 2 原木 3 麻将牌 4 金属
function makeMaterial(uType) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uType = uType;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 aColor;
        attribute float aGlow;
        attribute float aSeed;
        varying vec3 vACol;
        varying float vGlow;
        varying float vSeed;
        varying vec3 vLPos;
        varying vec3 vLNrm;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vACol = aColor;
        vGlow = aGlow;
        vSeed = aSeed;
        vLPos = position;
        vLNrm = normal;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float uType;
        varying vec3 vACol;
        varying float vGlow;
        varying float vSeed;
        varying vec3 vLPos;
        varying vec3 vLNrm;
        vec3 gBody;

        // 牌面上的分隔线和点数（每块骨牌点数随机），返回 (线, 点)
        vec2 dominoMark(vec3 p, float seed) {
          // 抗锯齿要守恒：离远了线条和圆点按真实覆盖率变淡，而不是越糊越粗
          float aa = fwidth(p.y) * 1.3 + 0.0005;
          float bar = (1.0 - smoothstep(0.011 - aa * 0.5, 0.011 + aa * 0.5, abs(p.y))) * step(abs(p.x), 0.18) * min(1.0, 0.022 / aa);
          float top = step(0.0, p.y);
          float n1 = floor(fract(seed * 7.13 + 0.17) * 7.0);
          float n2 = floor(fract(seed * 13.71 + 0.53) * 7.0);
          float cnt = mix(n1, n2, top);
          vec2 g = vec2((p.x + 0.18) / 0.36, (abs(p.y) - 0.07) / 0.36) * 3.0;
          float inside = step(0.0, g.x) * step(g.x, 3.0) * step(0.0, g.y) * step(g.y, 3.0);
          vec2 cell = clamp(floor(g), 0.0, 2.0);
          vec2 f = g - cell - 0.5;
          float isC = step(abs(cell.x - 1.0), 0.1) * step(abs(cell.y - 1.0), 0.1);
          float dA = step(abs(cell.x - cell.y), 0.1) * (1.0 - isC);
          float dB = step(abs(cell.x + cell.y - 2.0), 0.1) * (1.0 - isC);
          float mid = step(abs(cell.y - 1.0), 0.1) * (1.0 - isC);
          float on = isC * mod(cnt, 2.0) + dA * step(2.0, cnt) + dB * step(4.0, cnt) + mid * step(6.0, cnt);
          float aa2 = fwidth(g.x) * 1.3 + 0.001;
          float thin = min(1.0, 0.54 / aa2);
          float pip = clamp(on, 0.0, 1.0) * (1.0 - smoothstep(0.27 - aa2 * 0.5, 0.27 + aa2 * 0.5, length(f))) * inside * thin * thin;
          return vec2(bar, pip);
        }

        // 顺着牌长方向的木纹
        float woodGrain(vec3 p, float seed) {
          float x = p.x * 3.0 + seed * 17.0 + sin(p.y * 4.0 + seed * 30.0) * 0.12 + p.z * 2.0;
          float rings = sin(x * 13.0 + sin(p.y * 5.0 + seed * 9.0) * 1.6);
          float fw = fwidth(x) * 70.0;
          float fine = (sin(x * 70.0) * 0.5 + 0.5) * clamp(1.0 - fw / 3.0, 0.0, 1.0);
          float dark = smoothstep(0.55, 1.0, rings);
          return 0.9 + 0.1 * rings - 0.2 * dark + 0.1 * fine;
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float seedA = abs(vSeed);
          float marked = step(0.0, vSeed);          // seed < 0：壁画用的素面牌
          vec3 body = vACol;
          vec3 ivory = vec3(0.74, 0.68, 0.56);
          float bigFace = step(0.9, abs(vLNrm.z));
          vec2 mk = vec2(0.0);
          if (uType > 0.5 && uType < 3.5) mk = dominoMark(vLPos, seedA) * marked;

          if (uType > 1.5 && uType < 2.5) body *= woodGrain(vLPos, seedA);

          if (uType > 2.5 && uType < 3.5) {
            // 麻将牌：背面一层彩色，正面象牙白，刻着彩色的“筒”
            float front = 1.0 - smoothstep(0.012, 0.02, vLPos.z);
            body = mix(body, ivory, front * marked);
            float topHalf = step(0.0, vLPos.y);
            float k = fract(seedA * 3.71 + topHalf * 0.37);
            vec3 ink = k < 0.34 ? vec3(0.62, 0.06, 0.05) : (k < 0.67 ? vec3(0.03, 0.3, 0.14) : vec3(0.05, 0.14, 0.45));
            body = mix(body, ink, mk.y * step(vLNrm.z, -0.9));
          } else {
            float lum = dot(body, vec3(0.3, 0.59, 0.11));
            vec3 ink = mix(vec3(0.93, 0.9, 0.84), vec3(0.035, 0.03, 0.03), step(0.3, lum));
            body = mix(body, ink, max(mk.x, mk.y) * bigFace);
          }
          gBody = body;
          diffuseColor.rgb *= body;
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += gBody * vGlow;`);
  };
  mat.customProgramCacheKey = () => 'cozy-domino-v3';
  return mat;
}

export class DominoSet {
  constructor(scene, physics) {
    this.physics = physics;
    this.list = [];
    this.onFall = null;

    const geo = new RoundedBoxGeometry(DOMINO.w, DOMINO.h, DOMINO.t, 2, 0.028);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DOMINOES * 3), 3);
    this.aGlow = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DOMINOES), 1);
    this.aSeed = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DOMINOES), 1);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aGlow.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aGlow', this.aGlow);
    geo.setAttribute('aSeed', this.aSeed);

    this.uType = { value: 1 };
    this.material = makeMaterial(this.uType);
    this.mesh = new THREE.InstancedMesh(geo, this.material, MAX_DOMINOES);
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  get count() { return this.list.length; }

  /** 切换骨牌类型：type 是 themes.js 里 TYPES 的一项 */
  setType(type, envMap) {
    this.uType.value = type.id;
    this.material.roughness = type.roughness;
    this.material.metalness = type.metalness;
    this.material.envMap = envMap;
    this.material.envMapIntensity = type.env;
    this.material.needsUpdate = true;
  }

  /** spec: { x, z, yaw, seq, base, lit, spawnDelay, meta, plain } */
  add(spec) {
    if (this.list.length >= MAX_DOMINOES) return null;
    const d = {
      i: this.list.length,
      body: this.physics.addDomino(spec.x, spec.z, spec.yaw),
      x: spec.x, z: spec.z, yaw: spec.yaw,
      px: spec.x, py: DOMINO.h / 2, pz: spec.z,
      seq: spec.seq || 0,
      meta: spec.meta || null,
      base: (spec.base || WHITE).clone(),
      lit: (spec.lit || WHITE).clone(),
      fallen: false, frozen: false, fallTime: 0, flash: 0,
      wasAwake: false, dead: false,
      spawn: 0, spawnT: 0, spawnDelay: spec.spawnDelay || 0,
    };
    this.list.push(d);
    this.mesh.count = this.list.length;
    this.aSeed.setX(d.i, (spec.plain ? -1 : 1) * (0.02 + Math.random() * 0.98));
    this.aSeed.needsUpdate = true;
    this._writeColor(d);
    this._writeMatrix(d, 0);
    this.mesh.instanceMatrix.needsUpdate = true;
    return d;
  }

  remove(d) {
    if (d.dead) return;
    d.dead = true;
    this.physics.world.removeRigidBody(d.body);
    const last = this.list.pop();
    if (last !== d) {
      const seed = this.aSeed.getX(last.i);
      last.i = d.i;
      this.list[d.i] = last;
      this.aSeed.setX(last.i, seed);
      this.aSeed.needsUpdate = true;
      this._writeColor(last);
      this._writeMatrix(last, last.spawn >= 1 ? 1 : 0);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    this.mesh.count = this.list.length;
  }

  clear() {
    for (const d of this.list) {
      d.dead = true;
      this.physics.world.removeRigidBody(d.body);
    }
    this.list.length = 0;
    this.mesh.count = 0;
  }

  /** 全部扶起来，回到摆好的状态 */
  reset() {
    const { RAPIER } = this.physics;
    const zero = { x: 0, y: 0, z: 0 };
    for (const d of this.list) {
      const b = d.body;
      if (d.frozen) b.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
      b.setTranslation({ x: d.x, y: DOMINO.h / 2, z: d.z }, false);
      b.setRotation({ x: 0, y: Math.sin(d.yaw / 2), z: 0, w: Math.cos(d.yaw / 2) }, false);
      b.setLinvel(zero, false);
      b.setAngvel(zero, false);
      b.sleep();
      d.fallen = false; d.frozen = false; d.flash = 0; d.wasAwake = false;
      this._writeColor(d);
      this._writeMatrix(d, d.spawn >= 1 ? 1 : 0);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  setColors(d, base, lit) {
    d.base.copy(base);
    d.lit.copy(lit);
    this._writeColor(d);
  }

  /** 沿骨牌法线方向推一把，sign 决定朝前还是朝后 */
  push(d, sign = 1, strength = 1) {
    if (d.dead || d.fallen || d.frozen) return false;
    const J = 0.06 * strength * sign;
    const b = d.body;
    const t = b.translation();
    b.wakeUp();
    b.applyImpulseAtPoint(
      { x: Math.sin(d.yaw) * J, y: 0, z: Math.cos(d.yaw) * J },
      { x: t.x, y: t.y + 0.4, z: t.z },
      true,
    );
    return true;
  }

  _writeColor(d) {
    if (d.fallen) {
      _c.copy(d.lit).lerp(WHITE, d.flash * 0.12);
      this.aGlow.setX(d.i, d.flash * 0.22);
    } else {
      _c.copy(d.base);
      this.aGlow.setX(d.i, 0);
    }
    this.aColor.setXYZ(d.i, _c.r, _c.g, _c.b);
    this.aColor.needsUpdate = true;
    this.aGlow.needsUpdate = true;
  }

  _writeMatrix(d, scale) {
    const t = d.body.translation();
    const r = d.body.rotation();
    d.px = t.x; d.py = t.y; d.pz = t.z;
    _q.set(r.x, r.y, r.z, r.w);
    // 出场动画：从地面“长”出来
    _p.set(t.x, scale < 1 ? t.y * scale : t.y, t.z);
    _s.setScalar(scale);
    _m.compose(_p, _q, _s);
    this.mesh.setMatrixAt(d.i, _m);
  }

  sync(dt, simTime) {
    const { RAPIER } = this.physics;
    const list = this.list;
    let matrixDirty = false;

    for (let n = 0; n < list.length; n++) {
      const d = list[n];
      const b = d.body;
      let write = false;
      let scale = 1;

      if (d.spawn < 1) {
        d.spawnT += dt;
        const k = Math.min(1, Math.max(0, (d.spawnT - d.spawnDelay) / SPAWN_TIME));
        d.spawn = k;
        scale = k <= 0 ? 0 : easeOutBack(k);
        write = true;
      }

      const asleep = d.frozen || b.isSleeping();
      if (!asleep || d.wasAwake) write = true;
      d.wasAwake = !asleep;

      if (write) {
        this._writeMatrix(d, scale);
        matrixDirty = true;
        if (!d.fallen && !asleep && 1 - 2 * (_q.x * _q.x + _q.z * _q.z) < FALL_UP_Y) {
          d.fallen = true;
          d.fallTime = simTime;
          d.flash = 1;
          this._writeColor(d);
          if (this.onFall) this.onFall(d);
        }
      }

      if (d.fallen) {
        if (d.flash > 0) {
          d.flash *= Math.exp(-dt * FLASH_DECAY);
          if (d.flash < 0.01) d.flash = 0;
          this._writeColor(d);
        }
        if (!d.frozen && simTime - d.fallTime > FREEZE_AFTER) {
          const lv = b.linvel(), av = b.angvel();
          const still = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z < 0.02 && av.x * av.x + av.y * av.y + av.z * av.z < 0.08;
          if (still || simTime - d.fallTime > 6) {
            b.setBodyType(RAPIER.RigidBodyType.Fixed, false);
            d.frozen = true;
          }
        }
      }
    }

    if (matrixDirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 屏幕射线拾取骨牌 */
  pick(raycaster) {
    this.mesh.boundingSphere = null;
    this.mesh.boundingBox = null;
    const hit = raycaster.intersectObject(this.mesh, false)[0];
    return hit && hit.instanceId !== undefined ? this.list[hit.instanceId] : null;
  }
}
