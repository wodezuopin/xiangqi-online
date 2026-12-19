(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES, PIECE_TYPES } = X;
  const Board = X.Board;
  const RED = SIDES.RED;
  const BLACK = SIDES.BLACK;

  const PACKED_ROWS = 4;
  const PACKED_COLS = 8;
  const ORTHO = Object.freeze([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  const DIAG = Object.freeze([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  const HORSE_STEPS = Object.freeze([
    [-2, -1, -1, 0], [-2, 1, -1, 0],
    [2, -1, 1, 0], [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1],
    [-1, 2, 0, 1], [1, 2, 0, 1],
  ]);

  /** 暗棋等级：将 > 士 > 象 > 车 > 马 > 炮 > 兵（另有兵吃将等例外） */
  const BANQI_RANKS = Object.freeze({
    general: 7,
    advisor: 6,
    elephant: 5,
    rook: 4,
    horse: 3,
    cannon: 2,
    pawn: 1,
  });

  const STANDARD_COUNTS = Object.freeze([
    [PIECE_TYPES.GENERAL, 1],
    [PIECE_TYPES.ADVISOR, 2],
    [PIECE_TYPES.ELEPHANT, 2],
    [PIECE_TYPES.HORSE, 2],
    [PIECE_TYPES.ROOK, 2],
    [PIECE_TYPES.CANNON, 2],
    [PIECE_TYPES.PAWN, 5],
  ]);

  function otherSide(side) {
    return side === RED ? BLACK : RED;
  }

  function inBounds(board, row, col) {
    return row >= 0 && row < board.length && col >= 0 && col < board[0].length;
  }

  function pieceAt(board, row, col) {
    return inBounds(board, row, col) ? board[row][col] : null;
  }

  function shuffle(list, random = Math.random) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.max(0, Math.min(i, Math.floor(random() * (i + 1))));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function makeMove(fromRow, fromCol, toRow, toCol, piece, captured) {
    return {
      from: { row: fromRow, col: fromCol },
      to: { row: toRow, col: toCol },
      piece,
      captured: captured || null,
    };
  }

  /* ============================ 密排暗棋（4×8） ============================ */

  function createPackedBoard(random = Math.random) {
    const pieces = [];
    for (const side of [BLACK, RED]) {
      for (const [type, count] of STANDARD_COUNTS) {
        for (let i = 0; i < count; i += 1) {
          pieces.push({ type, side, hidden: true });
        }
      }
    }
    shuffle(pieces, random);
    return Array.from({ length: PACKED_ROWS }, (_, row) =>
      Array.from({ length: PACKED_COLS }, (_, col) => ({ ...pieces[row * PACKED_COLS + col] })));
  }

  function packedCanCapture(attackerType, defenderType) {
    if (!attackerType || !defenderType) return false;
    if (attackerType === PIECE_TYPES.CANNON) return false; // 炮只能隔子翻山吃，不能直接吃
    if (attackerType === defenderType) return true;
    if (attackerType === PIECE_TYPES.PAWN) return defenderType === PIECE_TYPES.GENERAL;
    if (attackerType === PIECE_TYPES.GENERAL && defenderType === PIECE_TYPES.PAWN) return false;
    return BANQI_RANKS[attackerType] > BANQI_RANKS[defenderType];
  }

  function packedFlipMove(board, row, col) {
    return {
      from: { row, col },
      to: { row, col },
      piece: board[row][col],
      captured: null,
      action: 'flip',
      flip: true,
    };
  }

  /** 某个密排暗棋格的可行动作（暗子返回翻子动作，明子返回相邻移动/吃子） */
  function packedMovesFrom(board, row, col) {
    const piece = pieceAt(board, row, col);
    if (!piece) return [];
    if (piece.hidden) return [packedFlipMove(board, row, col)];
    const moves = [];
    const side = piece.side;

    for (const [dr, dc] of ORTHO) {
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(board, nr, nc)) continue;
      const target = board[nr][nc];
      if (!target) {
        moves.push(makeMove(row, col, nr, nc, piece, null));
        continue;
      }
      if (target.hidden || target.side === side) continue;
      if (piece.type === PIECE_TYPES.CANNON) continue; // 炮不可直接吃
      if (packedCanCapture(piece.type, target.type)) {
        moves.push(makeMove(row, col, nr, nc, piece, target));
      }
    }

    if (piece.type === PIECE_TYPES.CANNON) {
      // 炮隔一枚棋子（任意明暗、任意阵营）翻山吃下一枚敌明子
      for (const [dr, dc] of ORTHO) {
        let r = row + dr;
        let c = col + dc;
        let screen = false;
        while (inBounds(board, r, c)) {
          const target = board[r][c];
          if (target) {
            if (!screen) {
              screen = true;
            } else {
              if (!target.hidden && target.side !== side) {
                moves.push(makeMove(row, col, r, c, piece, target));
              }
              break;
            }
          }
          r += dr;
          c += dc;
        }
      }
    }
    return moves;
  }

  function packedLegalMoves(board, side) {
    const moves = [];
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (!piece) continue;
        if (piece.hidden) {
          // 任何一方都可以翻开任意一枚暗子
          moves.push(packedFlipMove(board, row, col));
        } else if (piece.side === side) {
          moves.push(...packedMovesFrom(board, row, col));
        }
      }
    }
    return moves;
  }

  function packedNotation(move) {
    const piece = move.piece;
    const label = X.PIECE_LABELS[piece.side] ? X.PIECE_LABELS[piece.side][piece.type] : '暗子';
    const fromText = `${move.from.row + 1},${move.from.col + 1}`;
    if (move.flip) return `翻出 ${label}（${fromText}）`;
    const toText = `${move.to.row + 1},${move.to.col + 1}`;
    const target = move.captured ? ` 吃${X.PIECE_LABELS[move.captured.side][move.captured.type]}` : '';
    return `${label} ${fromText}→${toText}${target}`;
  }

  /* ============================ 洗牌揭棋（9×10） ============================ */

  function createJieqiBoard(random = Math.random) {
    const initial = Board.createInitial();
    const board = Board.clone(initial);
    for (const side of [BLACK, RED]) {
      const slots = [];
      const pool = [];
      for (let row = 0; row < X.ROWS; row += 1) {
        for (let col = 0; col < X.COLS; col += 1) {
          const original = initial[row][col];
          if (!original || original.side !== side) continue;
          if (original.type === PIECE_TYPES.GENERAL) continue; // 将/帅固定明着
          slots.push({ row, col, slotType: original.type });
          pool.push({ type: original.type, side: original.side });
        }
      }
      shuffle(pool, random);
      slots.forEach((slot, index) => {
        board[slot.row][slot.col] = {
          ...pool[index],
          hidden: true,
          moveAs: slot.slotType,
        };
      });
    }
    return board;
  }

  function binPalace(side, row, col) {
    if (col < 3 || col > 5) return false;
    return side === RED ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
  }

  function binOwnSideOfRiver(side, row) {
    return side === RED ? row >= 5 : row <= 4;
  }

  function binCrossedRiver(side, row) {
    return side === RED ? row <= 4 : row >= 5;
  }

  /**
   * 揭棋伪合法着法：
   *  - 暗子一律按所在起始格的棋型走（hidden + moveAs）
   *  - 明子用真实棋型；唯一放宽的是明仕可出九宫、明相可过河
   */
  function jieqiPseudoMoves(board, row, col) {
    const piece = pieceAt(board, row, col);
    if (!piece) return [];
    const hidden = Boolean(piece.hidden);
    const side = piece.side;
    const type = hidden ? piece.moveAs : piece.type;
    if (!type) return [];
    const moves = [];

    const push = (toRow, toCol) => {
      if (!inBounds(board, toRow, toCol)) return false;
      const target = board[toRow][toCol];
      if (!target) {
        moves.push(makeMove(row, col, toRow, toCol, piece, null));
        return true;
      }
      if (target.side !== side) {
        moves.push(makeMove(row, col, toRow, toCol, piece, target));
      }
      return false;
    };

    switch (type) {
      case PIECE_TYPES.ROOK: {
        for (const [dr, dc] of ORTHO) {
          let r = row + dr;
          let c = col + dc;
          while (inBounds(board, r, c) && push(r, c)) {
            r += dr;
            c += dc;
          }
        }
        break;
      }
      case PIECE_TYPES.CANNON: {
        for (const [dr, dc] of ORTHO) {
          let r = row + dr;
          let c = col + dc;
          let screen = false;
          while (inBounds(board, r, c)) {
            const target = board[r][c];
            if (!screen) {
              if (target) screen = true;
              else moves.push(makeMove(row, col, r, c, piece, null));
            } else if (target) {
              if (target.side !== side) moves.push(makeMove(row, col, r, c, piece, target));
              break;
            }
            r += dr;
            c += dc;
          }
        }
        break;
      }
      case PIECE_TYPES.HORSE: {
        for (const [dr, dc, lr, lc] of HORSE_STEPS) {
          const r = row + dr;
          const c = col + dc;
          if (!inBounds(board, r, c)) continue;
          if (pieceAt(board, row + lr, col + lc)) continue; // 蹩马腿
          push(r, c);
        }
        break;
      }
      case PIECE_TYPES.ELEPHANT: {
        for (const [dr, dc] of DIAG) {
          const r = row + dr * 2;
          const c = col + dc * 2;
          if (!inBounds(board, r, c)) continue;
          if (hidden && !binOwnSideOfRiver(side, r)) continue; // 暗相按原位棋型，不可过河
          if (pieceAt(board, row + dr, col + dc)) continue; // 塞象眼
          push(r, c);
        }
        break;
      }
      case PIECE_TYPES.ADVISOR: {
        for (const [dr, dc] of DIAG) {
          const r = row + dr;
          const c = col + dc;
          if (!inBounds(board, r, c)) continue;
          if (hidden && !binPalace(side, r, c)) continue; // 暗仕按原位棋型，不出九宫
          push(r, c);
        }
        break;
      }
      case PIECE_TYPES.GENERAL: {
        for (const [dr, dc] of ORTHO) {
          const r = row + dr;
          const c = col + dc;
          if (binPalace(side, r, c)) push(r, c);
        }
        break;
      }
      case PIECE_TYPES.PAWN: {
        const forward = side === RED ? -1 : 1;
        push(row + forward, col);
        if (binCrossedRiver(side, row)) {
          push(row, col - 1);
          push(row, col + 1);
        }
        break;
      }
      default:
        break;
    }
    return moves;
  }

  /** 对揭棋棋盘执行一步：暗子移动后揭开真实身份 */
  function applyJieqiMove(board, move) {
    const next = Board.clone(board);
    const moving = next[move.from.row][move.from.col];
    const revealed = { type: moving.type, side: moving.side, hidden: false };
    next[move.to.row][move.to.col] = revealed;
    next[move.from.row][move.from.col] = null;
    return next;
  }

  function isJieqiInCheck(board, side) {
    const general = Board.findGeneral(board, side);
    if (!general) return true;
    const enemy = otherSide(side);
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (!piece || piece.side !== enemy) continue;
        for (const move of jieqiPseudoMoves(board, row, col)) {
          if (move.to.row === general.row && move.to.col === general.col) return true;
        }
      }
    }
    return X.Rules.generalsFacing(board);
  }

  function jieqiLegalMovesFrom(board, row, col) {
    const piece = pieceAt(board, row, col);
    if (!piece) return [];
    return jieqiPseudoMoves(board, row, col).filter((move) => {
      const next = applyJieqiMove(board, move);
      return !isJieqiInCheck(next, piece.side);
    });
  }

  function jieqiLegalMoves(board, side) {
    const moves = [];
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (!piece || piece.side !== side) continue;
        moves.push(...jieqiLegalMovesFrom(board, row, col));
      }
    }
    return moves;
  }

  /** 对局界面/联网客户端取的某格合法着法（在线快照里的暗子 type 已被隐藏） */
  function legalMovesFromGame(game, row, col) {
    if (!game || !game.board) return [];
    if (game.variant === X.VARIANTS.PACKED) return packedMovesFrom(game.board, row, col);
    if (game.variant === X.VARIANTS.JIEQI) return jieqiLegalMovesFrom(game.board, row, col);
    return X.Rules.legalMovesFrom(game.board, row, col);
  }

  /* ============================ 联网快照脱敏 ============================ */

  /**
   * 暗子身份不能在联网快照中泄露：
   *  - packed：阵营与棋种都隐藏，连翻子方也不知道
   *  - jieqi：阵营由座位/原位可知，但真实棋种隐藏，保留所在原位棋型 moveAs
   */
  function publicPiece(piece, variant) {
    if (!piece) return null;
    if (!piece.hidden) {
      const copy = { ...piece };
      delete copy.moveAs;
      if (X.isFlipVariant(variant)) copy.hidden = false;
      return copy;
    }
    if (variant === X.VARIANTS.PACKED) {
      return { hidden: true, type: null, side: null };
    }
    if (variant === X.VARIANTS.JIEQI) {
      return { hidden: true, type: null, side: piece.side, moveAs: piece.moveAs };
    }
    return { ...piece };
  }

  function publicBoard(board, variant) {
    return board.map((row) => row.map((piece) => publicPiece(piece, variant)));
  }

  function publicMove(move, variant) {
    if (!move) return null;
    return {
      ...move,
      from: { ...move.from },
      to: { ...move.to },
      piece: publicPiece(move.piece, variant),
      captured: publicPiece(move.captured, variant),
    };
  }

  X.FlipRules = {
    PACKED_ROWS,
    PACKED_COLS,
    BANQI_RANKS,
    packedCanCapture,
    createPackedBoard,
    createJieqiBoard,
    packedMovesFrom,
    packedLegalMoves,
    jieqiPseudoMoves,
    jieqiLegalMovesFrom,
    jieqiLegalMoves,
    isJieqiInCheck,
    applyJieqiMove,
    legalMovesFromGame,
    publicPiece,
    publicBoard,
    publicMove,
  };
  X.legalMovesFromGame = legalMovesFromGame;

  /* ============================ 翻棋对局状态机 ============================ */

  class FlipGame {
    constructor(options = {}) {
      const variant = X.normalizeVariant(options.variant);
      if (!X.isFlipVariant(variant)) {
        throw new Error('FlipGame 需要 packed 或 jieqi 玩法');
      }
      this.variant = variant;
      this.random = typeof options.random === 'function' ? options.random : Math.random;
      this.rows = variant === X.VARIANTS.PACKED ? PACKED_ROWS : X.ROWS;
      this.cols = variant === X.VARIANTS.PACKED ? PACKED_COLS : X.COLS;
      this.reset();
    }

    reset() {
      this.board = this.variant === X.VARIANTS.PACKED
        ? createPackedBoard(this.random)
        : createJieqiBoard(this.random);
      this.turn = RED;
      this.history = [];
      this.status = 'playing';
      this.winner = null;
      this.endReason = null;
      this.lastMove = null;
      this.inCheck = false;
    }

    getLegalMoves(side = this.turn) {
      if (this.variant === X.VARIANTS.PACKED) return packedLegalMoves(this.board, side);
      return jieqiLegalMoves(this.board, side);
    }

    getLegalMovesFrom(row, col) {
      if (this.variant === X.VARIANTS.PACKED) return packedMovesFrom(this.board, row, col);
      return jieqiLegalMovesFrom(this.board, row, col);
    }

    play(from, to) {
      if (this.status !== 'playing') return { ok: false, reason: 'game-over' };
      if (!from || !to) return { ok: false, reason: 'illegal' };
      const piece = pieceAt(this.board, from.row, from.col);
      if (!piece) return { ok: false, reason: 'empty' };

      const candidates = this.getLegalMoves(this.turn);
      const index = candidates.findIndex((move) =>
        move.from.row === from.row && move.from.col === from.col
        && move.to.row === to.row && move.to.col === to.col);
      if (index < 0) {
        // 非翻子动作时沿用原状态机的错误优先级
        if (this.variant === X.VARIANTS.JIEQI && piece.side !== this.turn) {
          return { ok: false, reason: 'not-your-turn' };
        }
        return { ok: false, reason: 'illegal' };
      }

      const move = candidates[index];
      const mover = this.turn;
      const snapshot = Board.clone(this.board);
      let playedMove;
      let notation;
      let nextBoard;

      if (this.variant === X.VARIANTS.PACKED) {
        nextBoard = Board.clone(this.board);
        if (move.flip) {
          const cell = nextBoard[move.from.row][move.from.col];
          cell.hidden = false;
          delete cell.moveAs;
          playedMove = {
            from: { ...move.from },
            to: { ...move.to },
            piece: { ...cell },
            captured: null,
            action: 'flip',
            flip: true,
            wasHidden: true,
          };
          notation = packedNotation(playedMove);
        } else {
          const moving = nextBoard[move.from.row][move.from.col];
          nextBoard[move.to.row][move.to.col] = moving;
          nextBoard[move.from.row][move.from.col] = null;
          playedMove = { ...move, piece: moving, action: 'move' };
          notation = packedNotation(playedMove);
        }
      } else {
        const wasHidden = Boolean(move.piece.hidden);
        nextBoard = applyJieqiMove(this.board, move);
        const landed = nextBoard[move.to.row][move.to.col];
        playedMove = {
          ...move,
          piece: landed,
          action: 'move',
          revealed: wasHidden,
          wasHidden,
        };
        if (wasHidden) {
          // 暗子按“原位棋型”移动、翻开后露出真实棋种：此时传统着法名容易误导，改用坐标记谱。
          const label = X.PIECE_LABELS[landed.side][landed.type];
          notation = `揭·${label} ${move.from.row + 1},${move.from.col + 1}→${move.to.row + 1},${move.to.col + 1}`;
        } else {
          notation = X.Notation.describe(this.board, { ...move, piece: landed });
        }
      }

      this.board = nextBoard;
      this.history.push({
        move: playedMove,
        notation,
        snapshot,
        side: mover,
        captured: playedMove.captured ? { ...playedMove.captured } : null,
        trait: null,
      });
      this.lastMove = playedMove;
      this.turn = otherSide(mover);
      this.inCheck = this.variant === X.VARIANTS.JIEQI
        ? isJieqiInCheck(this.board, this.turn)
        : false;

      if (this.variant === X.VARIANTS.PACKED) {
        if (Board.countPieces(this.board, this.turn) === 0) {
          this.status = 'over';
          this.winner = mover;
          this.endReason = 'all-captured';
        } else if (this.getLegalMoves(this.turn).length === 0) {
          this.status = 'over';
          this.winner = mover;
          this.endReason = 'stalemate';
        }
      } else if (this.getLegalMoves(this.turn).length === 0) {
        this.status = 'over';
        this.winner = mover;
        this.endReason = this.inCheck ? 'checkmate' : 'stalemate';
      }

      return { ok: true, move: playedMove, notation, trait: null };
    }

    undo() {
      const entry = this.history.pop();
      if (!entry) return false;
      this.board = entry.snapshot;
      this.turn = entry.side;
      this.status = 'playing';
      this.winner = null;
      this.endReason = null;
      this.lastMove = this.history.length ? this.history[this.history.length - 1].move : null;
      this.inCheck = this.variant === X.VARIANTS.JIEQI
        ? isJieqiInCheck(this.board, this.turn)
        : false;
      return true;
    }
  }

  X.FlipGame = FlipGame;

  /** 统一工厂：标准象棋/纯特效模式用 Game，翻棋用 FlipGame */
  X.createGame = function createGame(options = {}) {
    const variant = X.normalizeVariant(options.variant);
    if (X.isFlipVariant(variant)) return new FlipGame({ ...options, variant });
    return new X.Game({ ...options, variant });
  };
})(window);
