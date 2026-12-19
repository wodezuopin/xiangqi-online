(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const STORAGE_KEY = 'xq.muted';

  /**
   * 用 WebAudio 现场合成音效，不依赖任何音频文件。
   * 浏览器要求首次发声发生在用户手势之后，因此音频上下文延迟创建。
   */
  class Sound {
    constructor() {
      this.ctx = null;
      let muted = false;
      try {
        muted = global.localStorage.getItem(STORAGE_KEY) === '1';
      } catch {
        muted = false;
      }
      this.muted = muted;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      try {
        global.localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      } catch {
        /* 隐私模式下忽略 */
      }
    }

    toggle() {
      this.setMuted(!this.muted);
      if (!this.muted) this.tick();
      return this.muted;
    }

    ensureContext() {
      if (this.muted) return null;
      try {
        if (!this.ctx) {
          const AudioCtor = global.AudioContext || global.webkitAudioContext;
          if (!AudioCtor) return null;
          this.ctx = new AudioCtor();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch {
        return null;
      }
    }

    tone(freq, duration, { type = 'sine', volume = 0.07, endFreq = 0, delay = 0 } = {}) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    }

    noise(duration, volume = 0.09, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      gain.gain.value = volume;
      source.buffer = buffer;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(ctx.currentTime + delay);
    }

    /** 选子轻响 */
    tick() {
      this.tone(760, 0.045, { type: 'triangle', volume: 0.04 });
    }

    /** 落子：木质轻敲 */
    move() {
      this.tone(430, 0.055, { type: 'triangle', volume: 0.07, endFreq: 300 });
      this.noise(0.035, 0.035);
    }

    /** 吃子：木块碰撞的低沉声 + 碎响 */
    capture() {
      this.tone(150, 0.2, { type: 'sine', volume: 0.14, endFreq: 62 });
      this.tone(520, 0.06, { type: 'square', volume: 0.025, endFreq: 260 });
      this.noise(0.13, 0.11);
    }

    /** 夸张吃子爆炸：低频冲击 + 碎裂噪声 + 火花高频（power 越大越震撼） */
    boom(power = 1) {
      const p = Math.min(1.6, Math.max(0.6, power));
      this.tone(165, 0.42, { type: 'sine', volume: 0.24 * p, endFreq: 34 });
      this.tone(92, 0.55, { type: 'triangle', volume: 0.16 * p, endFreq: 40, delay: 0.015 });
      this.tone(480, 0.17, { type: 'square', volume: 0.055 * p, endFreq: 72 });
      this.noise(0.32, 0.25 * p);
      this.noise(0.12, 0.12 * p, 0.075);
      if (p > 1.15) {
        this.tone(1450, 0.12, { type: 'sawtooth', volume: 0.035, endFreq: 190, delay: 0.025 });
        this.tone(2200, 0.2, { type: 'sine', volume: 0.028, endFreq: 520, delay: 0.06 });
        this.noise(0.24, 0.08, 0.16);
      }
    }

    /** 神兵觉醒：按棋子类型播放不同的专属音色 */
    trait(type, triggered = false) {
      const v = triggered ? 1 : 0.64;
      switch (type) {
        case 'rook':
          this.tone(1760, 0.09, { type: 'square', volume: 0.03 * v });
          this.tone(1396, 0.22, { type: 'sawtooth', volume: 0.045 * v, endFreq: 155, delay: 0.025 });
          this.noise(0.09, 0.06 * v, 0.02);
          break;
        case 'horse':
          [1174.66, 1567.98, 2093, 2637].forEach((freq, i) => {
            this.tone(freq, 0.15, { type: 'sine', volume: 0.05 * v, delay: i * 0.04 });
          });
          this.tone(420, 0.13, { type: 'triangle', volume: 0.035 * v, endFreq: 1300 });
          break;
        case 'cannon':
          this.tone(240, 0.22, { type: 'triangle', volume: 0.09 * v, endFreq: 75 });
          this.noise(0.14, 0.1 * v);
          if (!triggered) this.boom(0.75);
          break;
        case 'elephant':
          this.tone(440, 0.26, { type: 'sine', volume: 0.055 * v, endFreq: 880 });
          this.tone(659.25, 0.36, { type: 'sine', volume: 0.04 * v, delay: 0.07, endFreq: 987 });
          this.noise(0.18, 0.035 * v, 0.05);
          break;
        case 'advisor':
          [1318.51, 1975.53, 2637].forEach((freq, i) => {
            this.tone(freq, 0.42, { type: 'sine', volume: (i === 0 ? 0.07 : 0.035) * v, delay: i * 0.085 });
          });
          break;
        case 'general':
          this.tone(72, 0.55, { type: 'sawtooth', volume: 0.1 * v, endFreq: 42 });
          this.tone(196, 0.42, { type: 'triangle', volume: 0.07 * v, delay: 0.08 });
          this.tone(293.66, 0.5, { type: 'sine', volume: 0.05 * v, delay: 0.16 });
          this.noise(0.34, 0.12 * v);
          break;
        case 'pawn':
          this.tone(196, 0.13, { type: 'sawtooth', volume: 0.045 * v, endFreq: 490 });
          this.tone(392, 0.18, { type: 'square', volume: 0.03 * v, delay: 0.06, endFreq: 784 });
          this.noise(0.1, 0.06 * v, 0.04);
          break;
        default:
          break;
      }
    }

    /** 切换规则模式：星光上升 */
    modeSwitch() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        this.tone(freq, 0.24, { type: 'sine', volume: 0.045, delay: i * 0.055 });
      });
    }

    /** 将军：两声警示 */
    check() {
      this.tone(880, 0.12, { type: 'square', volume: 0.035 });
      this.tone(1175, 0.18, { type: 'square', volume: 0.035, delay: 0.11 });
      this.tone(1760, 0.25, { type: 'sine', volume: 0.03, delay: 0.24 });
    }

    /** 获胜小号角 */
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, index) => {
        this.tone(freq, 0.34, { type: 'triangle', volume: 0.07, delay: index * 0.11 });
      });
      this.tone(1318.5, 0.6, { type: 'sine', volume: 0.05, delay: 0.46 });
    }

    /** 落败：下行短句 */
    lose() {
      const notes = [392, 329.63, 261.63];
      notes.forEach((freq, index) => {
        this.tone(freq, 0.3, { type: 'sine', volume: 0.06, delay: index * 0.14 });
      });
    }

    /** 服务器连通提示 */
    online() {
      this.tone(659.25, 0.12, { type: 'sine', volume: 0.045 });
      this.tone(880, 0.2, { type: 'sine', volume: 0.045, delay: 0.1 });
    }

    /** 收到聊天消息 */
    pop() {
      this.tone(980, 0.06, { type: 'sine', volume: 0.035, endFreq: 1240 });
    }
  }

  X.Sound = Sound;
})(window);
