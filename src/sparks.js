import * as THREE from 'three';

// 彩纸屑：环形缓冲池，CPU 更新
export class Sparks {
  constructor(scene, max = 9000) {
    this.max = max;
    this.cursor = 0;
    this.alive = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);      // 剩余寿命比例 1 → 0
    this.rate = new Float32Array(max);      // 1 / 总寿命
    this.size = new Float32Array(max);
    this.drag = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aLife = new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aColor', this.aCol);
    g.setAttribute('aLife', this.aLife);
    g.setAttribute('aSize', this.aSize);

    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aLife;
        attribute float aSize;
        uniform float uScale;
        varying vec3 vColor;
        varying float vLife;
        void main() {
          vColor = aColor;
          vLife = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // 纸片翻飞：大小忽宽忽窄
          float flip = 0.5 + 0.5 * abs(sin(aLife * 26.0 + aSize * 90.0));
          gl_PointSize = step(0.001, aLife) * aSize * flip * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vLife;
        void main() {
          vec2 q = abs(gl_PointCoord - 0.5);
          if (max(q.x, q.y * 1.6) > 0.5) discard;
          gl_FragColor = vec4(vColor, smoothstep(0.0, 0.18, vLife));
        }`,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, color, count, speed = 3, up = 2.5, life = 0.6, size = 0.14, gravity = 1) {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 2 - 1;
      const h = Math.sqrt(1 - e * e);
      const s = speed * (0.35 + Math.random() * 0.65);
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * h * s;
      this.vel[i * 3 + 1] = Math.abs(e) * s + up * Math.random();
      this.vel[i * 3 + 2] = Math.sin(a) * h * s;
      this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
      this.life[i] = 1;
      this.rate[i] = 1 / (life * (0.6 + Math.random() * 0.8));
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      this.drag[i] = gravity;
    }
    this.alive = Math.max(this.alive, 1);
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }

  /** 礼花筒：彩纸从空中炸开，慢慢飘落到地板上 */
  burst(x, y, z, color, count = 110, speed = 9) {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 2 - 1;
      const h = Math.sqrt(1 - e * e);
      const s = speed * (0.75 + Math.random() * 0.25);
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * h * s;
      this.vel[i * 3 + 1] = e * s;
      this.vel[i * 3 + 2] = Math.sin(a) * h * s;
      this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
      this.life[i] = 1;
      this.rate[i] = 1 / (3.2 + Math.random() * 1.8);
      this.size[i] = 0.3 + Math.random() * 0.3;
      this.drag[i] = 0.5;
    }
    this.alive = Math.max(this.alive, 1);
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }

  update(dt) {
    if (!this.alive) return;
    const { pos, vel, life, rate, drag } = this;
    const damp = Math.exp(-dt * 1.6);
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      const l = life[i] - rate[i] * dt;
      if (l <= 0) { life[i] = 0; continue; }
      life[i] = l;
      alive++;
      const k = i * 3;
      vel[k] *= damp; vel[k + 2] *= damp;
      vel[k + 1] = vel[k + 1] * damp - 14 * drag[i] * dt;
      pos[k] += vel[k] * dt;
      pos[k + 1] += vel[k + 1] * dt;
      pos[k + 2] += vel[k + 2] * dt;
      if (pos[k + 1] < 0.05) { pos[k + 1] = 0.05; vel[k + 1] = 0; vel[k] *= 0.8; vel[k + 2] *= 0.8; }
    }
    this.alive = alive;
    this.aPos.needsUpdate = true;
    this.aLife.needsUpdate = true;
  }
}
