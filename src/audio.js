// 纯 Web Audio 合成：每块骨牌倒下弹一个五声音阶的音，连起来就是一串琶音
const SCALE = [0, 2, 4, 7, 9];
const SPAN = 15;            // 三个八度
const BASE_FREQ = 196;      // G3

function stepToFreq(step) {
  const period = 2 * SPAN - 2;
  let k = ((step % period) + period) % period;
  if (k >= SPAN) k = period - k;
  const semis = SCALE[k % 5] + 12 * Math.floor(k / 5);
  return BASE_FREQ * Math.pow(2, semis / 12);
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastNote = 0;
  }

  /** 浏览器要求用户手势后才能出声 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);

    this.bus = ctx.createGain();
    this.bus.connect(this.master);

    // 混响：用衰减噪声当脉冲响应
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    this.bus.connect(reverb).connect(wet).connect(this.master);

    const nlen = Math.floor(ctx.sampleRate * 0.05);
    this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  _pluck(freq, when, gain, decay) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    g.connect(this.bus);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    o1.connect(g);
    o1.start(when);
    o1.stop(when + decay + 0.02);

    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = 'triangle';
    o2.frequency.value = freq * 3;
    g2.gain.setValueAtTime(0.28, when);
    g2.gain.exponentialRampToValueAtTime(0.001, when + decay * 0.35);
    o2.connect(g2).connect(g);
    o2.start(when);
    o2.stop(when + decay * 0.4);
  }

  _clack(when, gain) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400 + Math.random() * 1400;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
    src.connect(bp).connect(g).connect(this.bus);
    src.start(when);
  }

  /** 骨牌倒下：seq 决定音高 */
  fall(seq) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastNote < 0.024) return;   // 同一瞬间倒一大片时不至于糊成噪音
    this.lastNote = now;
    this._pluck(stepToFreq(Math.floor(seq / 2)), now, 0.2, 0.34);
    this._clack(now, 0.1);
  }

  /** 摆放一块骨牌 */
  place(seq) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this._pluck(stepToFreq(seq) * 2, now, 0.07, 0.12);
  }

  /** 完美连锁的收尾和弦 */
  fanfare() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [0, 2, 4, 5, 7, 9, 10, 12, 14].forEach((s, i) => {
      this._pluck(stepToFreq(s), now + i * 0.07, 0.22, 1.6);
    });
  }
}
