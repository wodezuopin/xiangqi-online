(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES } = X;
  const Board = X.Board;
  const Rules = X.Rules;

  /**
   * 对局状态机：负责行棋、回合切换、胜负判定与悔棋。
   * 不涉及任何 DOM，可在 Node 中直接测试。
   */
  class Game {
    constructor(options = {}) {
      if (X.isFlipVariant(options.variant)) {
        throw new Error('翻棋玩法请通过 Xiangqi.createGame({ variant }) 创建');
      }
      this.variant = X.normalizeVariant(options.variant);
      this.reset();
    }

    reset() {
      this.board = Board.createInitial();
      this.turn = SIDES.RED;
      this.history = [];
      this.status = 'playing'; // playing | over
      this.winner = null;
      this.endReason = null; // checkmate | stalemate
      this.lastMove = null;
      this.inCheck = false;
    }

    /** 切换规则并重开一局（对局中由界面先确认） */
    setVariant(variant) {
      if (X.isFlipVariant(variant)) {
        throw new Error('请在界面中切换翻棋模式，Game.setVariant 只切换标准/特效模式');
      }
      this.variant = X.normalizeVariant(variant);
      this.reset();
    }

    isOver() {
      return this.status === 'over';
    }

    getLegalMoves(side = this.turn) {
      return Rules.generateLegalMoves(this.board, side, this.variant);
    }

    getLegalMovesFrom(row, col) {
      return Rules.legalMovesFrom(this.board, row, col, this.variant);
    }

    /**
     * 行棋。from / to 均为 { row, col }。
     * 返回 { ok, move?, reason? }，只有在合法时才会修改状态。
     */
    play(from, to) {
      if (this.status !== 'playing') {
        return { ok: false, reason: 'game-over' };
      }

      const piece = Board.get(this.board, from.row, from.col);
      if (!piece) return { ok: false, reason: 'empty' };
      if (piece.side !== this.turn) return { ok: false, reason: 'not-your-turn' };

      const move = Rules.findLegalMove(this.board, this.turn, from, to, this.variant);
      if (!move) return { ok: false, reason: 'illegal' };

      const notation = X.Notation.describe(this.board, move);
      const snapshot = Board.clone(this.board);
      const trait = Rules.describeTrait(this.board, move, this.variant);

      this.board = Rules.applyMove(this.board, move);
      this.history.push({
        move,
        notation,
        snapshot,
        side: piece.side,
        captured: move.captured ? { ...move.captured } : null,
        trait,
      });
      this.lastMove = move;
      this.turn = X.otherSide(this.turn);

      this.inCheck = Rules.isInCheck(this.board, this.turn, this.variant);
      const replies = this.getLegalMoves(this.turn);
      if (replies.length === 0) {
        this.status = 'over';
        this.winner = X.otherSide(this.turn);
        this.endReason = this.inCheck ? 'checkmate' : 'stalemate';
      }

      return { ok: true, move, notation, trait };
    }

    undo() {
      const entry = this.history.pop();
      if (!entry) return false;

      this.board = entry.snapshot;
      this.turn = entry.side;
      this.status = 'playing';
      this.winner = null;
      this.endReason = null;
      this.lastMove = this.history.length
        ? this.history[this.history.length - 1].move
        : null;
      this.inCheck = Rules.isInCheck(this.board, this.turn, this.variant);
      return true;
    }
  }

  X.Game = Game;
})(window);
