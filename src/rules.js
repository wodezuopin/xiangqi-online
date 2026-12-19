(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { ROWS, COLS, SIDES, PIECE_TYPES } = X;
  const Board = X.Board;

  const ORTHO = Object.freeze([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  const DIAG = Object.freeze([[-1, -1], [-1, 1], [1, -1], [1, 1]]);

  // [行偏移, 列偏移, 马腿行偏移, 马腿列偏移]
  const HORSE_STEPS = Object.freeze([
    [-2, -1, -1, 0], [-2, 1, -1, 0],
    [2, -1, 1, 0], [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1],
    [-1, 2, 0, 1], [1, 2, 0, 1],
  ]);

  function inPalace(side, row, col) {
    if (col < 3 || col > 5) return false;
    return side === SIDES.RED ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
  }

  function onOwnSideOfRiver(side, row) {
    return side === SIDES.RED ? row >= 5 : row <= 4;
  }

  function hasCrossedRiver(side, row) {
    return side === SIDES.RED ? row <= 4 : row >= 5;
  }

  function makeMove(fromRow, fromCol, toRow, toCol, piece, captured) {
    return {
      from: { row: fromRow, col: fromCol },
      to: { row: toRow, col: toCol },
      piece,
      captured: captured || null,
    };
  }

  /**
   * 生成某一格棋子的所有“伪合法”走法（不检查走后是否被将军）。
   * variant 参数只用于兼容旧调用；'special' 只是特效模式，走子规则与 normal 完全相同。
   */
  function pieceMoves(board, row, col, variant = X.VARIANTS.NORMAL) {
    const piece = board[row][col];
    if (!piece) return [];

    const moves = [];
    const side = piece.side;

    const push = (toRow, toCol) => {
      if (!Board.inBounds(toRow, toCol)) return false;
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

    switch (piece.type) {
      case PIECE_TYPES.ROOK: {
        for (const [dr, dc] of ORTHO) {
          let r = row + dr;
          let c = col + dc;
          while (Board.inBounds(r, c)) {
            if (!push(r, c)) break;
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
          while (Board.inBounds(r, c)) {
            const target = board[r][c];
            if (!screen) {
              if (target) {
                screen = true;
              } else {
                moves.push(makeMove(row, col, r, c, piece, null));
              }
            } else if (target) {
              if (target.side !== side) {
                moves.push(makeMove(row, col, r, c, piece, target));
              }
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
          if (!Board.inBounds(r, c)) continue;
          if (board[row + lr][col + lc]) continue; // 蹩马腿
          push(r, c);
        }
        break;
      }

      case PIECE_TYPES.ELEPHANT: {
        for (const [dr, dc] of DIAG) {
          const r = row + dr * 2;
          const c = col + dc * 2;
          if (!Board.inBounds(r, c)) continue;
          if (!onOwnSideOfRiver(side, r)) continue; // 象不过河
          if (board[row + dr][col + dc]) continue; // 塞象眼
          push(r, c);
        }
        break;
      }

      case PIECE_TYPES.ADVISOR: {
        for (const [dr, dc] of DIAG) {
          const r = row + dr;
          const c = col + dc;
          if (inPalace(side, r, c)) push(r, c);
        }
        break;
      }

      case PIECE_TYPES.GENERAL: {
        for (const [dr, dc] of ORTHO) {
          const r = row + dr;
          const c = col + dc;
          if (inPalace(side, r, c)) push(r, c);
        }
        break;
      }

      case PIECE_TYPES.PAWN: {
        const forward = side === SIDES.RED ? -1 : 1;
        push(row + forward, col);
        if (hasCrossedRiver(side, row)) {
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

  function allPseudoMoves(board, side, variant = X.VARIANTS.NORMAL) {
    const moves = [];
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        const piece = board[row][col];
        if (piece && piece.side === side) {
          moves.push(...pieceMoves(board, row, col, variant));
        }
      }
    }
    return moves;
  }

  function applyMove(board, move) {
    const next = Board.clone(board);
    next[move.to.row][move.to.col] = next[move.from.row][move.from.col];
    next[move.from.row][move.from.col] = null;
    return next;
  }

  function generalsFacing(board) {
    const red = Board.findGeneral(board, SIDES.RED);
    const black = Board.findGeneral(board, SIDES.BLACK);
    if (!red || !black || red.col !== black.col) return false;

    const top = red.row < black.row ? red : black;
    const bottom = red.row < black.row ? black : red;
    for (let row = top.row + 1; row < bottom.row; row += 1) {
      if (board[row][red.col]) return false;
    }
    return true;
  }

  /**
   * 判断某方是否被将军（含“白脸将”）。
   */
  function isInCheck(board, side, variant = X.VARIANTS.NORMAL) {
    const general = Board.findGeneral(board, side);
    if (!general) return true;

    const enemy = X.otherSide(side);
    for (const move of allPseudoMoves(board, enemy, variant)) {
      if (move.to.row === general.row && move.to.col === general.col) {
        return true;
      }
    }
    return generalsFacing(board);
  }

  function generateLegalMoves(board, side, variant = X.VARIANTS.NORMAL) {
    const legal = [];
    for (const move of allPseudoMoves(board, side, variant)) {
      const next = applyMove(board, move);
      if (!isInCheck(next, side, variant)) legal.push(move);
    }
    return legal;
  }

  function legalMovesFrom(board, row, col, variant = X.VARIANTS.NORMAL) {
    const piece = Board.get(board, row, col);
    if (!piece) return [];
    return pieceMoves(board, row, col, variant).filter((move) => {
      const next = applyMove(board, move);
      return !isInCheck(next, piece.side, variant);
    });
  }

  function findLegalMove(board, side, from, to, variant = X.VARIANTS.NORMAL) {
    return generateLegalMoves(board, side, variant).find(
      (move) =>
        move.from.row === from.row &&
        move.from.col === from.col &&
        move.to.row === to.row &&
        move.to.col === to.col,
    );
  }

  /**
   * 为特殊模式的一步棋生成纯视觉的“神兵特效”描述。
   * 不走任何规则分支：special 与 normal 的合法着法完全相同；
   * triggered 只表示这步是否吃子（用于播放更夸张的觉醒效果）。
   */
  function describeTrait(board, move, variant = X.VARIANTS.NORMAL) {
    if (!move || !move.piece) return null;
    if (X.normalizeVariant(variant) !== X.VARIANTS.SPECIAL) return null;
    const info = X.TRAITS[move.piece.type];
    if (!info) return null;
    return {
      type: move.piece.type,
      name: info.name,
      rule: info.rule,
      triggered: Boolean(move.captured),
      visualOnly: true,
    };
  }

  X.Rules = {
    inPalace,
    hasCrossedRiver,
    pieceMoves,
    allPseudoMoves,
    applyMove,
    generalsFacing,
    isInCheck,
    generateLegalMoves,
    legalMovesFrom,
    findLegalMove,
    describeTrait,
  };
})(window);
