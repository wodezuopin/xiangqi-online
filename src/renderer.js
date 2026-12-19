(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { ROWS, COLS, SIDES } = X;

  const STAR_POINTS = Object.freeze([
    [2, 1], [2, 7], [7, 1], [7, 7],
    [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
    [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
  ]);

  /**
   * 只负责“画”：把棋盘与棋子绘制到 canvas 上，并负责屏幕坐标换算。
   * 所有绘制坐标使用逻辑像素，通过 dpr 变换适配高分屏。
   */
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cell = 62;
      this.margin = 46;
      this.width = this.margin * 2 + (COLS - 1) * this.cell;
      this.height = this.margin * 2 + (ROWS - 1) * this.cell;
      this.pieceRadius = this.cell * 0.42;
      this.dpr = Math.min(global.devicePixelRatio || 1, 3);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.aspectRatio = `${this.width} / ${this.height}`;

      this.flipped = false;
      this.animation = null;
      this.particles = [];
      this.fx = [];
      this.rafId = null;
      this._game = null;
      this._view = {};
      this._lastFrame = 0;
      this.variant = X.VARIANTS.NORMAL;
    }

    px(col) {
      return this.margin + col * this.cell;
    }

    py(row) {
      return this.margin + row * this.cell;
    }

    /** 棋盘坐标 → 屏幕坐标（支持黑方视角翻转） */
    sx(col) {
      return this.px(this.flipped ? COLS - 1 - col : col);
    }

    sy(row) {
      return this.py(this.flipped ? ROWS - 1 - row : row);
    }

    setFlipped(flipped) {
      const next = Boolean(flipped);
      if (next === this.flipped) return;
      this.flipped = next;
      if (this._game) this.renderFrame(performance.now());
    }

    /**
     * view = { selected: {row,col}|null, targets: move[] }
     */
    draw(game, view = {}) {
      this._game = game;
      this._view = view;
      this.variant = X.normalizeVariant(game && game.variant);
      this.renderFrame(performance.now());
      this.startLoop();
    }

    renderFrame(now = performance.now()) {
      const game = this._game;
      if (!game) return;
      const view = this._view;
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      this.drawSurface();
      this.drawGrid();
      this.drawRiver();
      this.drawStarPoints();
      this.drawLastMove(game.lastMove);
      const anim = this.getAnimation(now);
      this.drawPieces(game.board, anim);
      if (anim) this.drawMoveAnimation(anim);
      this.drawCheck(game);
      this.drawSelection(view, game.board);
      this.updateParticles(now);
      this.drawBackFx(now);
      this.drawParticles();
      this.drawFrontFx(now);
      this.updateFx(now);
    }

    startLoop() {
      if (this.rafId !== null) return;
      const tick = (now) => {
        this.rafId = null;
        this.renderFrame(now);
        if (this.animation || this.particles.length || this.fx.length) {
          this.rafId = global.requestAnimationFrame(tick);
        }
      };
      this.rafId = global.requestAnimationFrame(tick);
    }

    getAnimation(now) {
      const anim = this.animation;
      if (!anim) return null;
      const progress = (now - anim.start) / anim.duration;
      if (progress >= 1) {
        this.animation = null;
        return null;
      }
      return { ...anim, progress: Math.max(0, progress) };
    }

    /**
     * 播放一步棋：滑行动画 + 吃子爆炸（正常模式也有，特殊模式更夸张）
     * options = { variant, trait }
     */
    playMove(move, options = {}) {
      if (!move || !move.from || !move.to) return;
      const now = performance.now();
      const variant = X.normalizeVariant(
        options.variant || (this._game && this._game.variant) || this.variant,
      );
      const special = variant === X.VARIANTS.SPECIAL;
      const trait = special ? (options.trait || null) : null;
      const duration = special ? 360 : 300;
      this.variant = variant;
      this.animation = { move, start: now, duration, variant, trait };
      const landingDelay = duration * 0.42;
      if (move.captured) {
        this.spawnExplosion(move.to, {
          power: special ? (trait && trait.triggered ? 1.85 : 1.55) : 1,
          trait,
          delay: landingDelay,
        });
      }
      if (special && trait) {
        this.spawnTrait(move, trait, {
          delay: move.captured ? landingDelay : 0,
          power: move.captured ? 1.15 : 1,
        });
      }
      this.startLoop();
    }

    /** 胜利彩带 */
    celebrate() {
      const colors = ['#e9b949', '#d64b3c', '#f6e3b4', '#4b8f6b', '#6a8caf'];
      for (let i = 0; i < 130; i += 1) {
        this.particles.push({
          x: Math.random() * this.width,
          y: -20 - Math.random() * this.height * 0.4,
          vx: (Math.random() - 0.5) * 120,
          vy: 60 + Math.random() * 170,
          gravity: 120,
          drag: 0.996,
          life: 0,
          maxLife: 2200 + Math.random() * 1800,
          size: 3 + Math.random() * 5,
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: 'rect',
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 6,
        });
      }
      this.startLoop();
    }

    /** 清除滑行、粒子和彩带（新局 / 退出房间时调用） */
    clearEffects() {
      this.animation = null;
      this.particles = [];
      this.fx = [];
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this._game) this.renderFrame(performance.now());
    }

    addFx(effect) {
      this.fx.push(effect);
    }

    addFloater(x, y, text, {
      start = performance.now(),
      duration = 1000,
      color = '#ffd36e',
      size = 24,
      rise = 46,
    } = {}) {
      this.addFx({ kind: 'floater', x, y, text, start, duration, color, size, rise });
    }

    /** 吃子大爆炸：火球闪光、多重冲击波、火星、木屑、浓烟与浮字 */
    spawnExplosion(point, { power = 1, trait = null, delay = 0 } = {}) {
      const now = performance.now();
      const start = now + delay;
      const x = this.sx(point.col);
      const y = this.sy(point.row);
      const info = trait && trait.type ? X.TRAITS[trait.type] : null;
      const mainColor = info ? info.color : '#ff9b32';
      const glow = info ? info.glow : '#fff1b8';
      const palette = ['#fffbe6', '#ffe07a', '#ffb13b', '#ff6a2c', '#e33a22'];
      if (info) palette.push(info.color, info.glow);

      this.addFx({
        kind: 'flash', x, y, start,
        duration: 430 + power * 90,
        radius: 92 * power,
        color: mainColor,
        glow,
      });
      this.addFx({
        kind: 'ring', x, y, start,
        duration: 440 + power * 90,
        maxRadius: 82 * power,
        width: 8 * power,
        color: '#fff3c4',
      });
      this.addFx({
        kind: 'ring', x, y, start: start + 45,
        duration: 520 + power * 100,
        maxRadius: 122 * power,
        width: 5 * power,
        color: mainColor,
      });
      if (power > 1.2) {
        this.addFx({
          kind: 'ring', x, y, start: start + 105,
          duration: 640,
          maxRadius: 164 * power,
          width: 3,
          color: glow,
        });
        this.addFx({
          kind: 'ring', x, y, start: start + 180,
          duration: 560,
          maxRadius: 98 * power,
          width: 2.2,
          color: '#ff8a4a',
        });
      }
      this.addFloater(x, y - 30, power > 1.2 ? '轰隆！！' : '轰！', {
        start,
        duration: 980,
        color: power > 1.2 ? glow : '#ffd36e',
        size: 25 * Math.min(1.55, power),
        rise: 56,
      });

      // 浓烟（先推入，绘制在底层）
      const smokeCount = Math.round(16 * power);
      for (let i = 0; i < smokeCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 18 + Math.random() * 95 * power;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 34,
          gravity: -24,
          drag: 0.965,
          life: 0,
          maxLife: 620 + Math.random() * 520,
          size: 10 + Math.random() * 12,
          grow: 20 + Math.random() * 18,
          color: Math.random() < 0.45 ? '#3a2a22' : '#6d4a36',
          shape: 'smoke',
        });
      }
      // 爆裂火球核心
      const coreCount = Math.round(18 * power);
      for (let i = 0; i < coreCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 20 + Math.random() * 150 * power;
        this.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 20,
          gravity: 40,
          drag: 0.94,
          life: 0,
          maxLife: 260 + Math.random() * 250,
          size: 3 + Math.random() * 5.5 * power,
          color: palette[Math.floor(Math.random() * palette.length)],
          shape: 'circle',
        });
      }
      // 木屑碎片
      const debrisCount = Math.round(14 * power);
      for (let i = 0; i < debrisCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 90 + Math.random() * 260 * power;
        this.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 110,
          gravity: 720,
          drag: 0.992,
          life: 0,
          maxLife: 560 + Math.random() * 420,
          size: 3 + Math.random() * 4.5,
          color: ['#3a2416', '#7a4a25', '#c99552', '#1a100b'][Math.floor(Math.random() * 4)],
          shape: 'rect',
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 16,
        });
      }
      // 高速火星
      const sparkCount = Math.round(38 * power);
      for (let i = 0; i < sparkCount; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 180 + Math.random() * 520 * power;
        this.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 50,
          gravity: 480,
          drag: 0.985,
          life: 0,
          maxLife: 280 + Math.random() * 540,
          size: 1.2 + Math.random() * 2.2 * power,
          color: palette[Math.floor(Math.random() * palette.length)],
          shape: 'spark',
        });
      }
      this.startLoop();
    }

    makeBolt(x1, y1, x2, y2, segments = 10, jag = 16) {
      const points = [];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length;
      const ny = dx / length;
      for (let i = 0; i <= segments; i += 1) {
        const t = i / segments;
        const offset = i === 0 || i === segments ? 0 : (Math.random() - 0.5) * 2 * jag;
        points.push({ x: x1 + dx * t + nx * offset, y: y1 + dy * t + ny * offset });
      }
      return points;
    }

    addBolt(x1, y1, x2, y2, {
      start, duration = 420, color = '#7fe7ff', glow = '#e8fbff',
      width = 3, jag = 18, segments = 11, glowWidth = 10,
    } = {}) {
      this.addFx({
        kind: 'bolt', start, duration, color, glow, width, glowWidth,
        points: this.makeBolt(x1, y1, x2, y2, segments, jag),
      });
    }

    /** 特殊模式：七类棋子的专属觉醒视觉 */
    spawnTrait(move, trait, { delay = 0, power = 1 } = {}) {
      const info = X.TRAITS[trait.type];
      if (!info) return;
      const now = performance.now();
      const start = now + delay;
      const fromX = this.sx(move.from.col);
      const fromY = this.sy(move.from.row);
      const toX = this.sx(move.to.col);
      const toY = this.sy(move.to.row);
      const boost = trait.triggered ? 1.45 : 1;
      const p = power * boost;
      const angle = Math.atan2(toY - fromY, toX - fromX);
      const colors = [info.color, info.glow, '#ffffff'];

      this.addFx({
        kind: 'flash', x: toX, y: toY, start,
        duration: 360, radius: 48 * p, color: info.color, glow: info.glow,
      });
      this.addFx({
        kind: 'ring', x: toX, y: toY, start,
        duration: 480, maxRadius: 62 * p, width: 3.5 * Math.min(1.6, p), color: info.color,
      });
      if (trait.triggered) {
        this.addFloater(toX, toY - 38, `觉醒 · ${trait.name}`, {
          start,
          duration: 1150,
          color: info.glow,
          size: 22,
          rise: 38,
        });
      }

      const spread = (count, options = {}) => {
        const {
          speed = 120, speedVar = 220, gravity = 120, maxLife = 620,
          size = 2.2, shape = 'circle', drag = 0.975, upward = 0, colorList = colors,
        } = options;
        for (let i = 0; i < count; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const speedNow = speed + Math.random() * speedVar;
          this.particles.push({
            x: toX,
            y: toY,
            vx: Math.cos(a) * speedNow,
            vy: Math.sin(a) * speedNow - upward,
            gravity,
            drag,
            life: 0,
            maxLife: maxLife * (0.65 + Math.random() * 0.55),
            size: size * (0.7 + Math.random() * 0.7),
            color: colorList[Math.floor(Math.random() * colorList.length)],
            shape,
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 12,
          });
        }
      };

      switch (trait.type) {
        case 'rook': {
          // 破阵斩：交叉裂空刀光
          this.addFx({
            kind: 'slash', x: toX, y: toY, start, duration: 380,
            color: info.color, glow: info.glow, angle: angle + Math.PI / 4,
            length: 96 * p, width: 7 * Math.min(1.55, p),
          });
          this.addFx({
            kind: 'slash', x: toX, y: toY, start: start + 55, duration: 400,
            color: info.color, glow: info.glow, angle: angle - Math.PI / 4,
            length: 112 * p, width: 6 * Math.min(1.55, p),
          });
          spread(Math.round(20 * boost), { shape: 'spark', speed: 150, speedVar: 320, gravity: 260, colorList: ['#ff7a2f', '#ffd37a', '#ffffff'] });
          break;
        }
        case 'horse': {
          // 天马行空：青蓝雷电 + 星屑
          this.addBolt(fromX, fromY, toX, toY, {
            start, duration: 420, color: info.color, glow: info.glow,
            width: 2.6 * Math.min(1.5, boost), jag: 14 * boost, segments: 9, glowWidth: 11,
          });
          if (trait.triggered) {
            this.addBolt(fromX + 14, fromY - 8, toX + 8, toY, {
              start: start + 35, duration: 390, color: '#b9f5ff', glow: '#ffffff',
              width: 1.8, jag: 22, segments: 11, glowWidth: 8,
            });
          }
          spread(Math.round(22 * boost), { speed: 90, speedVar: 260, gravity: 210, maxLife: 760, colorList: ['#39d5ff', '#bff6ff', '#ffffff', '#7c9dff'] });
          break;
        }
        case 'cannon': {
          // 火力全开：炽热炮线 + 烈焰
          this.addFx({
            kind: 'beam', x1: fromX, y1: fromY, x2: toX, y2: toY, start,
            duration: 400, color: info.color, glow: info.glow,
            width: (move.captured ? 8 : 5) * Math.min(1.5, p),
          });
          spread(Math.round(26 * boost), { speed: 80, speedVar: 250, gravity: 130, upward: 40, maxLife: 700, colorList: ['#ff5138', '#ffa53a', '#ffe36e', '#fff6d6'] });
          break;
        }
        case 'elephant': {
          // 飞象过河：碧水风环 + 水珠
          this.addFx({
            kind: 'ring', x: toX, y: toY, start: start + 50, duration: 560,
            maxRadius: 78 * p, width: 4.5, color: info.glow,
          });
          spread(Math.round(26 * boost), { speed: 70, speedVar: 210, gravity: 300, upward: 55, maxLife: 780, size: 2.8, colorList: ['#2de0b8', '#9bffec', '#ffffff', '#4fc3ff'] });
          if (trait.triggered) {
            const riverY = this.py(4.5);
            this.addFx({
              kind: 'ring', x: toX, y: riverY, start: start + 30, duration: 640,
              maxRadius: 112, width: 3.2, color: '#72f4e4',
            });
          }
          break;
        }
        case 'advisor': {
          // 金钟护卫：金色护盾与符文光点
          this.addFx({
            kind: 'shield', x: toX, y: toY, start, duration: 680,
            radius: 54 * Math.min(1.45, p), color: info.color, glow: info.glow,
          });
          spread(Math.round(22 * boost), { speed: 70, speedVar: 180, gravity: -30, drag: 0.955, maxLife: 850, colorList: ['#ffd24a', '#fff7cc', '#ffb347'] });
          break;
        }
        case 'general': {
          // 帝王之怒：紫金天雷从天而降
          this.addBolt(toX + (Math.random() - 0.5) * 34, 0, toX, toY, {
            start, duration: 480, color: info.color, glow: info.glow,
            width: 4 * Math.min(1.5, boost), jag: 26, segments: 12, glowWidth: 16,
          });
          if (trait.triggered) {
            this.addBolt(toX - 38, 0, toX, toY, {
              start: start + 70, duration: 430, color: '#ffd66e', glow: '#ffffff',
              width: 2.4, jag: 24, segments: 11, glowWidth: 10,
            });
          }
          spread(Math.round(26 * boost), { speed: 110, speedVar: 260, gravity: 60, upward: 30, maxLife: 780, colorList: ['#b68cff', '#e9d8ff', '#ffd66e', '#ffffff'] });
          break;
        }
        case 'pawn': {
          // 狂战之兵：玫红战意斩 + 狂暴火花
          this.addFx({
            kind: 'slash', x: toX, y: toY, start, duration: 360,
            color: info.color, glow: info.glow, angle,
            length: 86 * p, width: 5.5 * Math.min(1.5, p),
          });
          if (trait.triggered) {
            this.addFx({
              kind: 'slash', x: toX, y: toY, start: start + 50, duration: 340,
              color: info.color, glow: info.glow, angle: angle + 1.15,
              length: 68 * p, width: 3.6,
            });
          }
          spread(Math.round(24 * boost), { shape: 'spark', speed: 120, speedVar: 290, gravity: 260, upward: 35, colorList: ['#ff5fa8', '#ffd9ec', '#ffffff', '#ff8a5c'] });
          break;
        }
        default:
          break;
      }
      this.startLoop();
    }

    updateParticles(now) {
      if (this.particles.length === 0) {
        this._lastFrame = now;
        return;
      }
      const dt = Math.min(50, this._lastFrame ? now - this._lastFrame : 16) / 1000;
      this._lastFrame = now;
      for (const p of this.particles) {
        p.life += dt * 1000;
        p.vy += p.gravity * dt;
        p.vx *= p.drag ?? 0.995;
        p.vy *= p.drag ?? 0.995;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += (p.vr || 0) * dt;
      }
      this.particles = this.particles.filter(
        (p) => p.life < p.maxLife && p.y > -240 && p.y < this.height + 240,
      );
    }

    drawParticles() {
      if (this.particles.length === 0) return;
      const ctx = this.ctx;
      ctx.save();
      for (const p of this.particles) {
        const progress = Math.min(1, p.life / p.maxLife);
        let alpha = Math.max(0, 1 - progress);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.shape === 'smoke') {
          alpha = Math.pow(1 - progress, 1.4) * 0.4;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size + (p.grow || 0) * progress, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'spark') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
          ctx.stroke();
        } else if (p.shape === 'rect') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot || 0);
          ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawBackFx(now) {
      const ctx = this.ctx;
      ctx.save();
      for (const e of this.fx) {
        const t = (now - e.start) / e.duration;
        if (t < 0 || t >= 1) continue;
        const ease = 1 - (1 - t) * (1 - t);
        if (e.kind === 'flash') {
          const radius = e.radius * (0.35 + 0.85 * ease);
          const alpha = Math.pow(1 - t, 1.8);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, radius);
          grad.addColorStop(0, `rgba(255,255,255,${0.95 * alpha})`);
          grad.addColorStop(0.25, this.hexToRgba(e.glow || '#ffe8a8', 0.9 * alpha));
          grad.addColorStop(0.58, this.hexToRgba(e.color || '#ff8a32', 0.58 * alpha));
          grad.addColorStop(1, this.hexToRgba(e.color || '#ff8a32', 0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(e.x, e.y, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (e.kind === 'shield') {
          const alpha = Math.pow(1 - t, 1.3);
          const radius = e.radius * (0.72 + 0.28 * ease);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const grad = ctx.createRadialGradient(e.x, e.y, radius * 0.2, e.x, e.y, radius);
          grad.addColorStop(0, this.hexToRgba(e.glow, 0.1 * alpha));
          grad.addColorStop(0.7, this.hexToRgba(e.color, 0.14 * alpha));
          grad.addColorStop(1, this.hexToRgba(e.glow, 0.5 * alpha));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(e.x, e.y, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = e.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 4.2;
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.arc(e.x, e.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 2;
          ctx.strokeStyle = e.glow;
          ctx.beginPath();
          ctx.arc(e.x, e.y, radius * 0.8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (e.kind === 'ring') {
          const alpha = Math.pow(1 - t, 1.25);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = e.color;
          ctx.lineWidth = Math.max(0.5, e.width * (1 - t * 0.55));
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.arc(e.x, e.y, Math.max(0.1, e.maxRadius * ease), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    drawFrontFx(now) {
      const ctx = this.ctx;
      ctx.save();
      for (const e of this.fx) {
        const t = (now - e.start) / e.duration;
        if (t < 0 || t >= 1) continue;
        const ease = 1 - (1 - t) * (1 - t);
        const fade = Math.pow(1 - t, 1.1);
        if (e.kind === 'beam') {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          ctx.globalAlpha = fade;
          ctx.strokeStyle = e.color;
          ctx.lineWidth = e.width * 2.4;
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 22;
          ctx.beginPath();
          ctx.moveTo(e.x1, e.y1);
          ctx.lineTo(e.x2, e.y2);
          ctx.stroke();
          ctx.strokeStyle = e.glow;
          ctx.lineWidth = Math.max(1.2, e.width * 0.55) * (1 - t * 0.5);
          ctx.beginPath();
          ctx.moveTo(e.x1, e.y1);
          ctx.lineTo(e.x2, e.y2);
          ctx.stroke();
          ctx.restore();
        } else if (e.kind === 'slash') {
          const reach = e.length * (0.35 + 0.65 * ease);
          const dx = Math.cos(e.angle);
          const dy = Math.sin(e.angle);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade;
          ctx.lineCap = 'round';
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 20;
          ctx.strokeStyle = e.color;
          ctx.lineWidth = e.width * 1.9;
          ctx.beginPath();
          ctx.moveTo(e.x - dx * reach * 0.5, e.y - dy * reach * 0.5);
          ctx.lineTo(e.x + dx * reach * 0.5, e.y + dy * reach * 0.5);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, e.width * 0.55);
          ctx.beginPath();
          ctx.moveTo(e.x - dx * reach * 0.36, e.y - dy * reach * 0.36);
          ctx.lineTo(e.x + dx * reach * 0.42, e.y + dy * reach * 0.42);
          ctx.stroke();
          ctx.restore();
        } else if (e.kind === 'bolt') {
          const trace = (color, width, blur) => {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = fade;
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.shadowColor = e.color;
            ctx.shadowBlur = blur;
            ctx.beginPath();
            e.points.forEach((point, index) => {
              if (index === 0) ctx.moveTo(point.x, point.y);
              else ctx.lineTo(point.x, point.y);
            });
            ctx.stroke();
            ctx.restore();
          };
          trace(e.color, e.glowWidth, 22);
          trace(e.glow, Math.max(1.2, e.width), 12);
          trace('#ffffff', Math.max(0.8, e.width * 0.45), 4);
        } else if (e.kind === 'floater') {
          const rise = (e.rise || 46) * ease;
          const flicker = Math.sin(t * Math.PI);
          const size = e.size * (0.78 + 0.22 * Math.min(1, t * 7));
          ctx.save();
          ctx.globalAlpha = Math.min(fade * 2.4, 1);
          ctx.translate(e.x, e.y - rise);
          ctx.rotate(-0.045 * flicker);
          ctx.font = `900 ${Math.round(size)}px "KaiTi", "STKaiti", "Kaiti SC", "Noto Serif SC", "SimSun", serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(28,12,8,0.88)';
          ctx.lineWidth = Math.max(3, size * 0.16);
          ctx.strokeText(e.text, 0, 0);
          ctx.fillStyle = e.color;
          ctx.shadowColor = e.color;
          ctx.shadowBlur = 16;
          ctx.fillText(e.text, 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    updateFx(now) {
      if (this.fx.length === 0) return;
      this.fx = this.fx.filter((e) => now < e.start + e.duration);
    }

    hexToRgba(hex, alpha) {
      const clean = String(hex || '').replace('#', '');
      if (clean.length !== 6) return `rgba(255,200,110,${alpha})`;
      const value = Number.parseInt(clean, 16);
      const r = (value >> 16) & 255;
      const g = (value >> 8) & 255;
      const b = value & 255;
      return `rgba(${r},${g},${b},${alpha})`;
    }

    drawMoveAnimation(anim) {
      const t = Math.min(1, Math.max(0, anim.progress));
      const e = t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
      const move = anim.move;
      const fromX = this.sx(move.from.col);
      const fromY = this.sy(move.from.row);
      const toX = this.sx(move.to.col);
      const toY = this.sy(move.to.row);

      // 运动残影
      for (let i = 2; i >= 1; i -= 1) {
        const ghost = Math.max(0, e - i * 0.07);
        const gx = fromX + (toX - fromX) * ghost;
        const gy = fromY + (toY - fromY) * ghost;
        this.drawPieceAt(move.piece, gx, gy, { alpha: 0.1 / i, scale: 0.96 });
      }

      // 被吃棋子淡出
      if (move.captured) {
        this.drawPieceAt(move.captured, toX, toY, {
          alpha: (1 - t) * 0.75,
          scale: 1 - 0.18 * t,
        });
      }

      const x = fromX + (toX - fromX) * e;
      const y = fromY + (toY - fromY) * e;
      const lift = Math.sin(Math.PI * t) * 7;
      this.drawPieceAt(move.piece, x, y, {
        scale: 1 + 0.06 * Math.sin(Math.PI * t),
        lift,
      });
    }

    drawSurface() {
      const ctx = this.ctx;
      const { width: W, height: H } = this;

      if (this.isSpecial()) {
        // 特殊模式：星穹玄铁棋盘（与正常模式的暖木棋盘一眼可辨）
        const bg = ctx.createRadialGradient(W * 0.5, H * 0.38, 30, W * 0.5, H * 0.5, W * 0.86);
        bg.addColorStop(0, '#2c265e');
        bg.addColorStop(0.46, '#171735');
        bg.addColorStop(1, '#090d1f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        const nebulaA = ctx.createRadialGradient(W * 0.12, H * 0.18, 0, W * 0.12, H * 0.18, W * 0.62);
        nebulaA.addColorStop(0, 'rgba(72,110,255,0.24)');
        nebulaA.addColorStop(0.55, 'rgba(120,72,255,0.08)');
        nebulaA.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = nebulaA;
        ctx.fillRect(0, 0, W, H);
        const nebulaB = ctx.createRadialGradient(W * 0.9, H * 0.82, 0, W * 0.9, H * 0.82, W * 0.62);
        nebulaB.addColorStop(0, 'rgba(28,220,210,0.16)');
        nebulaB.addColorStop(0.6, 'rgba(30,120,200,0.06)');
        nebulaB.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = nebulaB;
        ctx.fillRect(0, 0, W, H);

        let seed = 8675309;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        const starColors = ['#c4efff', '#fff2c4', '#d6c8ff', '#9ff5e8'];
        ctx.save();
        for (let i = 0; i < 105; i += 1) {
          const x = rand() * W;
          const y = rand() * H;
          const r = 0.6 + rand() * 1.9;
          ctx.globalAlpha = 0.2 + rand() * 0.68;
          ctx.fillStyle = starColors[Math.floor(rand() * starColors.length)];
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          if (i % 13 === 0) {
            ctx.strokeStyle = 'rgba(200,240,255,0.45)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(x - 5, y);
            ctx.lineTo(x + 5, y);
            ctx.moveTo(x, y - 5);
            ctx.lineTo(x, y + 5);
            ctx.stroke();
          }
        }
        ctx.restore();

        // 星轨外框
        ctx.save();
        ctx.strokeStyle = 'rgba(246,205,120,0.5)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(12, 12, W - 24, H - 24);
        ctx.strokeStyle = 'rgba(104,225,255,0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(18, 18, W - 36, H - 36);
        ctx.restore();
        return;
      }

      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f7e7c4');
      bg.addColorStop(0.5, '#efd7a9');
      bg.addColorStop(1, '#e2c28c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 细木纹：固定种子，避免逐帧闪烁
      let seed = 20240607;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      ctx.save();
      ctx.globalAlpha = 0.045;
      ctx.strokeStyle = '#7a4a20';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 36; i += 1) {
        const y = rand() * H;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W * 0.3, y + rand() * 18 - 9, W * 0.7, y + rand() * 18 - 9, W, y + rand() * 10 - 5);
        ctx.stroke();
      }
      ctx.restore();

      // 外框装饰线
      ctx.save();
      ctx.strokeStyle = 'rgba(122,74,32,0.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(13, 13, W - 26, H - 26);
      ctx.restore();
    }

    drawGrid() {
      const ctx = this.ctx;
      const special = this.isSpecial();
      const x0 = this.px(0);
      const y0 = this.py(0);
      const x1 = this.px(COLS - 1);
      const y1 = this.py(ROWS - 1);

      ctx.save();
      ctx.strokeStyle = special ? 'rgba(118,216,255,0.5)' : 'rgba(104,64,28,0.82)';
      ctx.lineWidth = special ? 1.25 : 1.15;
      ctx.lineJoin = 'miter';
      if (special) {
        ctx.shadowColor = 'rgba(84,180,255,0.72)';
        ctx.shadowBlur = 5;
      }

      ctx.beginPath();
      for (let row = 0; row < ROWS; row += 1) {
        ctx.moveTo(x0, this.py(row));
        ctx.lineTo(x1, this.py(row));
      }
      for (let col = 0; col < COLS; col += 1) {
        if (col === 0 || col === COLS - 1) {
          ctx.moveTo(this.px(col), y0);
          ctx.lineTo(this.px(col), y1);
        } else {
          // 中间列在楚河汉界处断开
          ctx.moveTo(this.px(col), y0);
          ctx.lineTo(this.px(col), this.py(4));
          ctx.moveTo(this.px(col), this.py(5));
          ctx.lineTo(this.px(col), y1);
        }
      }
      ctx.stroke();

      // 九宫斜线
      ctx.beginPath();
      ctx.moveTo(this.px(3), this.py(0));
      ctx.lineTo(this.px(5), this.py(2));
      ctx.moveTo(this.px(5), this.py(0));
      ctx.lineTo(this.px(3), this.py(2));
      ctx.moveTo(this.px(3), this.py(7));
      ctx.lineTo(this.px(5), this.py(9));
      ctx.moveTo(this.px(5), this.py(7));
      ctx.lineTo(this.px(3), this.py(9));
      ctx.stroke();

      // 棋盘加粗外框
      ctx.strokeStyle = special ? 'rgba(244,200,112,0.92)' : 'rgba(104,64,28,0.95)';
      ctx.lineWidth = special ? 2.2 : 2;
      if (special) {
        ctx.shadowColor = 'rgba(244,200,112,0.62)';
        ctx.shadowBlur = 10;
      }
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.restore();
    }

    drawRiver() {
      const ctx = this.ctx;
      const y = this.py(4.5);
      ctx.save();
      const special = this.isSpecial();
      ctx.fillStyle = special ? 'rgba(136,224,255,0.82)' : 'rgba(104,64,28,0.55)';
      if (special) {
        ctx.shadowColor = 'rgba(72,196,255,0.9)';
        ctx.shadowBlur = 14;
      }
      ctx.font = `${Math.round(this.cell * 0.5)}px "KaiTi", "STKaiti", "Kaiti SC", "SimSun", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.flipped ? '汉 界' : '楚 河', this.px(1.9), y);
      ctx.fillText(this.flipped ? '楚 河' : '汉 界', this.px(6.1), y);
      ctx.restore();
    }

    drawStarPoints() {
      const ctx = this.ctx;
      ctx.save();
      ctx.strokeStyle = this.isSpecial() ? 'rgba(112,220,255,0.8)' : 'rgba(104,64,28,0.72)';
      ctx.lineWidth = 1.2;
      if (this.isSpecial()) {
        ctx.shadowColor = 'rgba(90,200,255,0.7)';
        ctx.shadowBlur = 6;
      }
      for (const [row, col] of STAR_POINTS) {
        this.drawStarMark(row, col);
      }
      ctx.restore();
    }

    drawStarMark(row, col) {
      const ctx = this.ctx;
      const gap = 5;
      const len = 6;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const outsideCol = (col === 0 && sx < 0) || (col === COLS - 1 && sx > 0);
          const outsideRow = (row === 0 && sy < 0) || (row === ROWS - 1 && sy > 0);
          if (outsideCol || outsideRow) continue;
          ctx.beginPath();
          ctx.moveTo(this.px(col) + sx * gap, this.py(row) + sy * (gap + len));
          ctx.lineTo(this.px(col) + sx * gap, this.py(row) + sy * gap);
          ctx.lineTo(this.px(col) + sx * (gap + len), this.py(row) + sy * gap);
          ctx.stroke();
        }
      }
    }

    drawLastMove(lastMove) {
      if (!lastMove) return;
      const ctx = this.ctx;
      const special = this.isSpecial();
      const size = this.cell * 0.94;
      ctx.save();
      for (const point of [lastMove.from, lastMove.to]) {
        const x = this.sx(point.col) - size / 2;
        const y = this.sy(point.row) - size / 2;
        ctx.fillStyle = special ? 'rgba(116,106,255,0.22)' : 'rgba(196,142,48,0.22)';
        this.roundRect(x, y, size, size, 8);
        ctx.fill();
        ctx.strokeStyle = special ? 'rgba(104,224,255,0.58)' : 'rgba(160,110,32,0.5)';
        ctx.lineWidth = 1.2;
        if (special) {
          ctx.shadowColor = 'rgba(100,214,255,0.75)';
          ctx.shadowBlur = 8;
        }
        this.roundRect(x, y, size, size, 8);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawPieces(board, anim) {
      const skip = anim ? `${anim.move.to.row}:${anim.move.to.col}` : null;
      for (let row = 0; row < ROWS; row += 1) {
        for (let col = 0; col < COLS; col += 1) {
          const piece = board[row][col];
          if (!piece) continue;
          if (skip && row === anim.move.to.row && col === anim.move.to.col) continue;
          this.drawPiece(piece, row, col);
        }
      }
    }

    drawPiece(piece, row, col, options = {}) {
      this.drawPieceAt(piece, this.sx(col), this.sy(row), options);
    }

    isSpecial() {
      return this.variant === X.VARIANTS.SPECIAL;
    }

    drawPieceAt(piece, cx, cy, options = {}) {
      const ctx = this.ctx;
      const special = this.isSpecial();
      const traitInfo = special ? X.TRAITS[piece.type] : null;
      const alpha = options.alpha ?? 1;
      const scale = options.scale ?? 1;
      const lift = options.lift ?? 0;
      const r = this.pieceRadius * scale;
      const y = cy - lift;
      const isRed = piece.side === SIDES.RED;
      const ink = special ? (isRed ? '#8e1c26' : '#111d30') : (isRed ? '#a52a22' : '#20262c');

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = special ? this.hexToRgba(traitInfo.color, 0.78) : 'rgba(60,35,10,0.38)';
      ctx.shadowBlur = special ? 15 : 8;
      ctx.shadowOffsetY = 3;
      const grad = ctx.createRadialGradient(cx - r * 0.35, y - r * 0.42, r * 0.12, cx, y, r);
      grad.addColorStop(0, special ? '#fffefa' : '#fffdf4');
      grad.addColorStop(0.55, special ? '#f4eddf' : '#f7ead0');
      grad.addColorStop(1, special ? '#d5c8b1' : '#d9bb88');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = special
        ? (isRed ? '#ff8a72' : '#7bdcff')
        : (isRed ? '#9c3a2c' : '#3a3f45');
      ctx.lineWidth = special ? 2.1 : 1.7;
      if (special) {
        ctx.shadowColor = isRed ? 'rgba(255,110,88,0.85)' : 'rgba(80,208,255,0.85)';
        ctx.shadowBlur = 9;
      }
      ctx.beginPath();
      ctx.arc(cx, y, r - 0.9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = special ? this.hexToRgba(traitInfo.color, 0.88) : 'rgba(120,84,46,0.45)';
      ctx.lineWidth = special ? 1.5 : 1;
      if (special) {
        ctx.shadowColor = traitInfo.color;
        ctx.shadowBlur = 7;
      }
      ctx.beginPath();
      ctx.arc(cx, y, Math.max(1, r - 5.2), 0, Math.PI * 2);
      ctx.stroke();

      if (special) {
        // 觉醒标记：棋子顶部的属性宝石
        ctx.shadowColor = traitInfo.glow;
        ctx.shadowBlur = 8;
        ctx.fillStyle = traitInfo.glow;
        ctx.beginPath();
        ctx.arc(cx, y - r + 6.2, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = traitInfo.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, y - r + 6.2, 3.1, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.fillStyle = ink;
      ctx.font = `700 ${Math.round(this.cell * 0.52 * scale)}px "KaiTi", "STKaiti", "Kaiti SC", "Noto Serif SC", "SimSun", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(X.PIECE_LABELS[piece.side][piece.type], cx, y + 1.5);
      ctx.restore();
    }

    drawCheck(game) {
      if (!game.inCheck || game.status !== 'playing') return;
      const general = X.Board.findGeneral(game.board, game.turn);
      if (!general) return;

      const ctx = this.ctx;
      const cx = this.sx(general.col);
      const cy = this.sy(general.row);
      ctx.save();
      const special = this.isSpecial();
      ctx.strokeStyle = special ? '#ff7b9c' : '#d6453d';
      ctx.lineWidth = 3.2;
      ctx.shadowColor = special ? 'rgba(255,90,154,0.9)' : 'rgba(214,69,61,0.75)';
      ctx.shadowBlur = special ? 18 : 12;
      ctx.beginPath();
      ctx.arc(cx, cy, this.pieceRadius + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawSelection(view, board) {
      const ctx = this.ctx;
      const r = this.pieceRadius;
      const special = this.isSpecial();

      if (view.selected) {
        const cx = this.sx(view.selected.col);
        const cy = this.sy(view.selected.row);
        ctx.save();
        ctx.strokeStyle = special ? '#7fe7ff' : '#d79a2b';
        ctx.lineWidth = 3.2;
        ctx.shadowColor = special ? 'rgba(90,220,255,0.95)' : 'rgba(215,154,43,0.85)';
        ctx.shadowBlur = special ? 16 : 10;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (!view.targets || view.targets.length === 0) return;

      ctx.save();
      for (const move of view.targets) {
        const cx = this.sx(move.to.col);
        const cy = this.sy(move.to.row);
        const occupied = Boolean(board[move.to.row][move.to.col]);

        if (occupied) {
          // 可吃子：红色瞄准环
          ctx.strokeStyle = special ? 'rgba(255,108,130,0.96)' : 'rgba(198,64,50,0.92)';
          ctx.lineWidth = 3.2;
          if (special) {
            ctx.shadowColor = '#ff5b9c';
            ctx.shadowBlur = 12;
          }
          ctx.beginPath();
          ctx.arc(cx, cy, r + 3.5, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // 可落子：绿色圆点
          ctx.fillStyle = special ? 'rgba(60,232,210,0.2)' : 'rgba(38,120,84,0.16)';
          ctx.beginPath();
          ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = special ? 'rgba(84,255,225,0.92)' : 'rgba(38,120,84,0.85)';
          if (special) {
            ctx.shadowColor = '#2de0b8';
            ctx.shadowBlur = 10;
          }
          ctx.beginPath();
          ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    roundRect(x, y, w, h, radius) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    /**
     * 将鼠标/触摸事件的 client 坐标换算为棋盘交叉点。
     */
    hitTest(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;

      const x = ((clientX - rect.left) / rect.width) * this.width;
      const y = ((clientY - rect.top) / rect.height) * this.height;
      const dCol = Math.round((x - this.margin) / this.cell);
      const dRow = Math.round((y - this.margin) / this.cell);
      if (dRow < 0 || dRow >= ROWS || dCol < 0 || dCol >= COLS) return null;

      const dx = x - this.px(dCol);
      const dy = y - this.py(dRow);
      if (Math.hypot(dx, dy) > this.cell * 0.48) return null;
      return {
        row: this.flipped ? ROWS - 1 - dRow : dRow,
        col: this.flipped ? COLS - 1 - dCol : dCol,
      };
    }
  }

  X.Renderer = Renderer;
})(window);
