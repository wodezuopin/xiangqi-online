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
      this.rafId = null;
      this._game = null;
      this._view = {};
      this._lastFrame = 0;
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
      this.drawParticles();
    }

    startLoop() {
      if (this.rafId !== null) return;
      const tick = (now) => {
        this.rafId = null;
        this.renderFrame(now);
        if (this.animation || this.particles.length) {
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

    /** 播放一步棋的移动/吃子动画 */
    playMove(move) {
      if (!move || !move.from || !move.to) return;
      this.animation = { move, start: performance.now(), duration: 300 };
      if (move.captured) this.spawnCaptureBurst(move.to);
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
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this._game) this.renderFrame(performance.now());
    }

    spawnCaptureBurst(point) {
      const cx = this.sx(point.col);
      const cy = this.sy(point.row);
      const colors = ['#f4c95d', '#e08b4c', '#fff2cf', '#b23a2c'];
      for (let i = 0; i < 20; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 60 + Math.random() * 190;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 70,
          gravity: 380,
          drag: 0.99,
          life: 0,
          maxLife: 450 + Math.random() * 350,
          size: 2 + Math.random() * 3.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          shape: 'circle',
          rot: 0,
          vr: 0,
        });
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
        (p) => p.life < p.maxLife && p.y < this.height + 40,
      );
    }

    drawParticles() {
      if (this.particles.length === 0) return;
      const ctx = this.ctx;
      ctx.save();
      for (const p of this.particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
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
      const x0 = this.px(0);
      const y0 = this.py(0);
      const x1 = this.px(COLS - 1);
      const y1 = this.py(ROWS - 1);

      ctx.save();
      ctx.strokeStyle = 'rgba(104,64,28,0.82)';
      ctx.lineWidth = 1.15;
      ctx.lineJoin = 'miter';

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
      ctx.strokeStyle = 'rgba(104,64,28,0.95)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.restore();
    }

    drawRiver() {
      const ctx = this.ctx;
      const y = this.py(4.5);
      ctx.save();
      ctx.fillStyle = 'rgba(104,64,28,0.55)';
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
      ctx.strokeStyle = 'rgba(104,64,28,0.72)';
      ctx.lineWidth = 1.2;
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
      const size = this.cell * 0.94;
      ctx.save();
      for (const point of [lastMove.from, lastMove.to]) {
        const x = this.sx(point.col) - size / 2;
        const y = this.sy(point.row) - size / 2;
        ctx.fillStyle = 'rgba(196,142,48,0.22)';
        this.roundRect(x, y, size, size, 8);
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,110,32,0.5)';
        ctx.lineWidth = 1.2;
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

    drawPieceAt(piece, cx, cy, options = {}) {
      const ctx = this.ctx;
      const alpha = options.alpha ?? 1;
      const scale = options.scale ?? 1;
      const lift = options.lift ?? 0;
      const r = this.pieceRadius * scale;
      const y = cy - lift;
      const isRed = piece.side === SIDES.RED;
      const ink = isRed ? '#a52a22' : '#20262c';

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = 'rgba(60,35,10,0.38)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      const grad = ctx.createRadialGradient(cx - r * 0.35, y - r * 0.42, r * 0.12, cx, y, r);
      grad.addColorStop(0, '#fffdf4');
      grad.addColorStop(0.55, '#f7ead0');
      grad.addColorStop(1, '#d9bb88');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = isRed ? '#9c3a2c' : '#3a3f45';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(cx, y, r - 0.9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120,84,46,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, y, Math.max(1, r - 5.2), 0, Math.PI * 2);
      ctx.stroke();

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
      ctx.strokeStyle = '#d6453d';
      ctx.lineWidth = 3.2;
      ctx.shadowColor = 'rgba(214,69,61,0.75)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, this.pieceRadius + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawSelection(view, board) {
      const ctx = this.ctx;
      const r = this.pieceRadius;

      if (view.selected) {
        const cx = this.sx(view.selected.col);
        const cy = this.sy(view.selected.row);
        ctx.save();
        ctx.strokeStyle = '#d79a2b';
        ctx.lineWidth = 3.2;
        ctx.shadowColor = 'rgba(215,154,43,0.85)';
        ctx.shadowBlur = 10;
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
          ctx.strokeStyle = 'rgba(198,64,50,0.92)';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 3.5, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // 可落子：绿色圆点
          ctx.fillStyle = 'rgba(38,120,84,0.16)';
          ctx.beginPath();
          ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(38,120,84,0.85)';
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
