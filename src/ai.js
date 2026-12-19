(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES, PIECE_TYPES } = X;

  const VALUES = Object.freeze({
    [PIECE_TYPES.GENERAL]: 10000,
    [PIECE_TYPES.ROOK]: 900,
    [PIECE_TYPES.CANNON]: 450,
    [PIECE_TYPES.HORSE]: 400,
    [PIECE_TYPES.ELEPHANT]: 200,
    [PIECE_TYPES.ADVISOR]: 200,
    [PIECE_TYPES.PAWN]: 100,
  });

  /**
   * 框架自带的入门级 AI：在所有合法着法中按“吃子价值 + 中路位置”打分。
   * 没有搜索，仅用于让框架开箱可玩；后续可在 chooseMove 中替换为
   * Minimax / Alpha-Beta / 置换表等更强实现。
   */
  const AI = {
    chooseMove(game, side = game.turn) {
      const moves = game.getLegalMoves(side);
      if (moves.length === 0) return null;

      let best = [];
      let bestScore = -Infinity;

      for (const move of moves) {
        let score = Math.random() * 2;
        if (move.captured) score += VALUES[move.captured.type] || 0;
        score += (4 - Math.abs(move.to.col - 4)) * 0.6; // 略偏好中路
        if (move.piece.type === PIECE_TYPES.PAWN) {
          const forward = side === SIDES.RED ? move.from.row - move.to.row : move.to.row - move.from.row;
          score += forward * 4;
        }

        if (score > bestScore + 1e-9) {
          bestScore = score;
          best = [move];
        } else if (Math.abs(score - bestScore) < 1e-9) {
          best.push(move);
        }
      }

      return best[Math.floor(Math.random() * best.length)];
    },
  };

  X.AI = AI;
})(window);
