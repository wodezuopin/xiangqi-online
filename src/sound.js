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
