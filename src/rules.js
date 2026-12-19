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
   * variant = 'special' 时启用“神兵觉醒”专属特性；默认 'normal' 为标准走法。
   */
  function pieceMoves(board, row, col, variant = X.VARIANTS.NORMAL) {
    const piece = board[row][col];
    if (!piece) return [];

    const moves = [];
    const side = piece.side;
    const special = X.normalizeVariant(variant) === X.VARIANTS.SPECIAL;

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
        if (special) {
          // 破阵斩：车可斜向一格吃子
          for (const [dr, dc] of DIAG) {
            const r = row + dr;
            const c = col + dc;
            if (!Board.inBounds(r, c)) continue;
            const target = board[r][c];
            if (target && target.side !== side) {
              moves.push(makeMove(row, col, r, c, piece, target));
            }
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
            if (special && !screen) {
              // 火力全开：无炮架也能直击首枚敌子；敌子/己子都可继续充当炮架
              if (target) {
                if (target.side !== side) {
                  moves.push(makeMove(row, col, r, c, piece, target));
                }
                screen = true;
              } else {
                moves.push(makeMove(row, col, r, c, piece, null));
              }
            } else if (!screen) {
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
          // 天马行空：特殊模式下无视蹩马腿
          if (!special && board[row + lr][col + lc]) continue; // 蹩马腿
          push(r, c);
        }
        break;
      }

      case PIECE_TYPES.ELEPHANT: {
        for (const [dr, dc] of DIAG) {
          const r = row + dr * 2;
          const c = col + dc * 2;
          if (!Board.inBounds(r, c)) continue;
          // 飞象过河：特殊模式下允许落点越过河界
          if (!special && !onOwnSideOfRiver(side, r)) continue; // 象不过河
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
        if (special) {
          // 金钟护卫：九宫内还可直走一格
          for (const [dr, dc] of ORTHO) {
            const r = row + dr;
            const c = col + dc;
            if (inPalace(side, r, c)) push(r, c);
          }
        }
        break;
      }

      case PIECE_TYPES.GENERAL: {
        for (const [dr, dc] of ORTHO) {
          const r = row + dr;
          const c = col + dc;
          if (inPalace(side, r, c)) push(r, c);
        }
        if (special) {
          // 帝王之怒：九宫内还可斜走一格
          for (const [dr, dc] of DIAG) {
            const r = row + dr;
            const c = col + dc;
            if (inPalace(side, r, c)) push(r, c);
          }
        }
        break;
      }

      case PIECE_TYPES.PAWN: {
        const forward = side === SIDES.RED ? -1 : 1;
        push(row + forward, col);
        if (special) {
          // 狂战之兵：过河前即可横走；过河后再解锁后退
          push(row, col - 1);
          push(row, col + 1);
          if (hasCrossedRiver(side, row)) push(row - forward, col);
        } else if (hasCrossedRiver(side, row)) {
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
   * 为特殊模式的一步棋生成棋子特性描述，供棋谱与特效层使用。
   * triggered 表示这一步确实用到了该棋子的觉醒能力（而非常规走法）。
   */
  function describeTrait(board, move, variant = X.VARIANTS.NORMAL) {
    if (!move || !move.piece) return null;
    if (X.normalizeVariant(variant) !== X.VARIANTS.SPECIAL) return null;
    const piece = move.piece;
    const { from, to } = move;
    const dr = to.row - from.row;
    const dc = to.col - from.col;
    let triggered = false;

    switch (piece.type) {
      case PIECE_TYPES.ROOK:
        triggered = Math.abs(dr) === 1 && Math.abs(dc) === 1;
        break;
      case PIECE_TYPES.HORSE: {
        let lr = 0;
        let lc = 0;
        if (Math.abs(dr) === 2) lr = Math.sign(dr);
        else lc = Math.sign(dc);
        triggered = Boolean(board[from.row + lr] && board[from.row + lr][from.col + lc]);
        break;
      }
      case PIECE_TYPES.CANNON: {
        if (move.captured) {
          const sr = Math.sign(dr);
          const sc = Math.sign(dc);
          let screens = 0;
          let r = from.row + sr;
          let c = from.col + sc;
          while (r !== to.row || c !== to.col) {
            if (board[r][c]) screens += 1;
            r += sr;
            c += sc;
          }
          triggered = screens === 0;
        }
        break;
      }
      case PIECE_TYPES.ELEPHANT:
        triggered = !onOwnSideOfRiver(piece.side, to.row);
        break;
      case PIECE_TYPES.ADVISOR:
        triggered = dr === 0 || dc === 0;
        break;
      case PIECE_TYPES.GENERAL:
        triggered = Math.abs(dr) === 1 && Math.abs(dc) === 1;
        break;
      case PIECE_TYPES.PAWN: {
        const forward = piece.side === SIDES.RED ? -1 : 1;
        const sideways = dc !== 0 && dr === 0;
        const backward = dr === -forward;
        triggered = (sideways && !hasCrossedRiver(piece.side, from.row)) || backward;
        break;
      }
      default:
        break;
    }

    const info = X.TRAITS[piece.type];
    return {
      type: piece.type,
      name: info.name,
      rule: info.rule,
      triggered,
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
