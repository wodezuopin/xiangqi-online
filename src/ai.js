(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES, PIECE_TYPES } = X;
  const RED = SIDES.RED;

  const VALUES = Object.freeze({
    [PIECE_TYPES.GENERAL]: 10000,
    [PIECE_TYPES.ROOK]: 900,
    [PIECE_TYPES.CANNON]: 450,
    [PIECE_TYPES.HORSE]: 400,
    [PIECE_TYPES.ELEPHANT]: 200,
    [PIECE_TYPES.ADVISOR]: 200,
    [PIECE_TYPES.PAWN]: 100,
  });

  const LEVELS = Object.freeze({
    EASY: 'easy',
    NORMAL: 'normal',
    HARD: 'hard',
  });
  const LEVEL_ORDER = Object.freeze(['easy', 'normal', 'hard']);
  const DEFAULT_LEVEL = LEVELS.NORMAL;
  const DIFFICULTY_META = Object.freeze({
    easy: Object.freeze({
      key: 'easy',
      label: '简单',
      desc: '随机走子，偶尔吃子；适合新手热身。',
    }),
    normal: Object.freeze({
      key: 'normal',
      label: '普通',
      desc: '贪心看一步：优先吃高价值棋子、占中路，偶尔随机。',
    }),
    hard: Object.freeze({
      key: 'hard',
      label: '困难',
      desc: 'Alpha-Beta 搜索，会算吃子反吃与简单陷阱；翻棋中采用加强启发式。',
    }),
  });

  const MAX_SEARCH_DEPTH = 3;
  const SEARCH_BUDGET_MS = 900;
  const MATE = 1000000;
  const EVAL_VALUES = Object.freeze({ ...VALUES, [PIECE_TYPES.GENERAL]: 100000 });
  const CENTER_WEIGHTS = Object.freeze({
    [PIECE_TYPES.ROOK]: 1.8,
    [PIECE_TYPES.HORSE]: 3,
    [PIECE_TYPES.CANNON]: 2.2,
    [PIECE_TYPES.ELEPHANT]: 0.4,
    [PIECE_TYPES.ADVISOR]: 0.5,
    [PIECE_TYPES.GENERAL]: 0.3,
    [PIECE_TYPES.PAWN]: 1.4,
  });

  function normalizeLevel(level) {
    return LEVEL_ORDER.includes(level) ? level : DEFAULT_LEVEL;
  }

  function otherSide(side) {
    return X.otherSide(side);
  }

  /**
   * 一步启发式评分（普通/简单的基础）：
   *  - 只按公开信息算被吃棋子的价值（翻棋暗子按预期值，不偷看真实棋种）
   *  - 偏好中路、兵向前推进
   *  - 翻棋翻子动作没有明面收益，给一个小的行动权重
   */
  function greedyMoveScore(game, move, side) {
    let score = 0;
    const piece = move.piece;
    const isHiddenPiece = Boolean(piece && piece.hidden);
    const knownType = isHiddenPiece ? (piece.moveAs || null) : (piece && piece.type) || null;

    if (move.captured) {
      score += move.captured.hidden ? 140 : (VALUES[move.captured.type] || 0);
    }
    if (move.flip) {
      // 密排暗棋的翻子：不可以使用暗子的真实棋种/阵营评分
      score += 4;
    } else if (knownType) {
      if (knownType === PIECE_TYPES.PAWN) {
        const forward = side === RED
          ? move.from.row - move.to.row
          : move.to.row - move.from.row;
        score += forward * 8;
      }
      const center = 4 - Math.abs(move.to.col - 4);
      score += center * (CENTER_WEIGHTS[knownType] || 1) * 1.5;
    }

    // 轻微对称随机：同分候选中做变化，避免每局完全一样
    score += Math.random() * 2.5;
    return score;
  }

  function pickBestScored(moves, scoreFn) {
    let best = [];
    let bestScore = -Infinity;
    for (const move of moves) {
      const score = scoreFn(move);
      if (score > bestScore + 1e-9) {
        bestScore = score;
        best = [move];
      } else if (Math.abs(score - bestScore) < 1e-9) {
        best.push(move);
      }
    }
    return best[Math.floor(Math.random() * best.length)] || moves[0] || null;
  }

  function chooseEasy(moves) {
    return moves[Math.floor(Math.random() * moves.length)] || null;
  }

  function chooseNormal(game, side, moves) {
    return pickBestScored(moves, (move) => greedyMoveScore(game, move, side));
  }

  /* ============================ 标准象棋的 Alpha-Beta 搜索 ============================ */

  function evaluateBoard(board, side) {
    let redScore = 0;
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (!piece) continue;
        let value = EVAL_VALUES[piece.type] || 0;
        const center = 4 - Math.abs(col - 4);
        if (piece.type === PIECE_TYPES.PAWN) {
          const advanced = piece.side === RED ? 6 - row : row - 3;
          value += Math.max(0, Math.min(5, advanced)) * 12;
        } else {
          value += center * (CENTER_WEIGHTS[piece.type] || 0) * 0.8;
        }
        redScore += piece.side === RED ? value : -value;
      }
    }
    return side === RED ? redScore : -redScore;
  }

  function moveOrderScore(move) {
    let score = 0;
    if (move.captured) score += 10000 + (VALUES[move.captured.type] || 0);
    if (move.piece.type === PIECE_TYPES.PAWN) score += 20;
    return score;
  }

  function orderedMoves(moves) {
    return moves.slice().sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  }

  /**
   * Negamax + Alpha-Beta。返回从 side 视角看的分数；
   * 超时返回 null，让上层放弃未完成的深度、沿用上一轮已完成的结果。
   */
  function negamax(board, side, depth, alpha, beta, ply, deadline) {
    if (Date.now() > deadline) return null;
    if (depth <= 0) return evaluateBoard(board, side);

    const moves = X.Rules.generateLegalMoves(board, side);
    if (moves.length === 0) {
      // 中国象棋将死、困毙都判负；越快的杀棋分值越高
      return -MATE + ply;
    }

    let best = -Infinity;
    const ordered = orderedMoves(moves);
    for (let i = 0; i < ordered.length; i += 1) {
      if ((i & 7) === 3 && Date.now() > deadline) return null;
      const move = ordered[i];
      const next = X.Rules.applyMove(board, move);
      const score = -negamax(next, otherSide(side), depth - 1, -beta, -alpha, ply + 1, deadline);
      if (score === null) return null;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function chooseHardStandard(game, side, moves) {
    const deadline = Date.now() + SEARCH_BUDGET_MS;
    let ordered = orderedMoves(moves);
    let bestMove = ordered[0];
    let bestScore = -Infinity;

    for (let depth = 1; depth <= MAX_SEARCH_DEPTH; depth += 1) {
      let alpha = -Infinity;
      let iterationBest = null;
      let iterationScore = -Infinity;
      let aborted = false;

      for (const move of ordered) {
        if (depth > 1 && Date.now() > deadline) {
          aborted = true;
          break;
        }
        const next = X.Rules.applyMove(game.board, move);
        const score = -negamax(next, otherSide(side), depth - 1, -Infinity, -alpha, 1, deadline);
        if (score === null) {
          aborted = true;
          break;
        }
        if (score > iterationScore) {
          iterationScore = score;
          iterationBest = move;
          alpha = score;
        }
      }

      if (!aborted && iterationBest) {
        bestMove = iterationBest;
        bestScore = iterationScore;
        // 根节点着法排序：下一轮先搜当前最佳，提高剪枝效率
        ordered = [bestMove, ...ordered.filter((move) => move !== bestMove)];
      }
      if (aborted) break;
      if (bestScore >= MATE - 100) break;
    }
    return bestMove;
  }

  /* ============================ 翻棋的加强启发式（不偷看暗子身份） ============================ */

  function simulateFlipBoard(game, move) {
    if (game.variant === X.VARIANTS.PACKED) {
      const next = X.Board.clone(game.board);
      if (move.flip) {
        const cell = next[move.from.row][move.from.col];
        cell.hidden = false;
        delete cell.moveAs;
        return next;
      }
      next[move.to.row][move.to.col] = next[move.from.row][move.from.col];
      next[move.from.row][move.from.col] = null;
      return next;
    }
    return X.FlipRules.applyJieqiMove(game.board, move);
  }

  function flipReplies(game, board, side) {
    if (game.variant === X.VARIANTS.PACKED) return X.FlipRules.packedLegalMoves(board, side);
    return X.FlipRules.jieqiLegalMoves(board, side);
  }

  function chooseHardFlip(game, side, moves) {
    let bestMove = moves[0];
    let bestScore = -Infinity;
    for (const move of moves) {
      let score = greedyMoveScore(game, move, side);
      const next = simulateFlipBoard(game, move);
      const opponent = otherSide(side);
      const replies = flipReplies(game, next, opponent);
      if (replies.length === 0) {
        // 令对方无合法行动（翻棋吃光/困毙或揭棋将死/困毙）
        score += MATE;
      } else {
        let worstVisibleLoss = 0;
        for (const reply of replies) {
          if (reply.captured && !reply.captured.hidden) {
            worstVisibleLoss = Math.max(worstVisibleLoss, VALUES[reply.captured.type] || 0);
          }
        }
        // 一眼看穿对手下一手能白吃多少明子，避开明显送子；暗子按公开信息忽略
        score -= worstVisibleLoss * 0.58;
      }
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }
    return bestMove;
  }

  /**
   * 入门/人机 AI。
   * chooseMove(game, side = game.turn, level = 'normal')
   *  - easy   随机合法着法
   *  - normal 贪心看一步（吃子价值 + 中路 + 兵推进）
   *  - hard   标准象棋用 Alpha-Beta（最大 3 层，含时间预算）；
   *           翻棋用公开信息的加强启发式（避开对手下一手明子反吃）
   */
  const AI = {
    LEVELS,
    LEVEL_ORDER,
    DEFAULT_LEVEL,
    DIFFICULTY_META,
    MAX_SEARCH_DEPTH,
    SEARCH_BUDGET_MS,
    normalizeLevel,
    chooseMove(game, side = game.turn, level = DEFAULT_LEVEL) {
      const moves = game.getLegalMoves(side);
      if (moves.length === 0) return null;
      const resolved = normalizeLevel(level);

      if (resolved === LEVELS.EASY) return chooseEasy(moves);
      if (resolved === LEVELS.HARD) {
        if (X.isFlipVariant(game.variant)) return chooseHardFlip(game, side, moves);
        return chooseHardStandard(game, side, moves);
      }
      return chooseNormal(game, side, moves);
    },
  };

  X.AI = AI;
})(window);
