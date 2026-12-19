(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES, PIECE_TYPES, NUMERALS } = X;
  const Board = X.Board;

  const STRAIGHT_MOVERS = new Set([
    PIECE_TYPES.ROOK,
    PIECE_TYPES.CANNON,
    PIECE_TYPES.PAWN,
    PIECE_TYPES.GENERAL,
  ]);

  function fileOf(side, col) {
    return side === SIDES.RED ? 9 - col : col + 1;
  }

  // 传统记谱：红方用汉字数字，黑方用阿拉伯数字。
  function numeral(side, value) {
    return side === SIDES.RED ? NUMERALS[value] : String(value);
  }

  /**
   * 同列同种棋子超过一枚时，用“前/后”区分；更多枚时退回坐标记法。
   */
  function disambiguate(board, move) {
    const { piece, from } = move;
    const peers = [];
    for (let row = 0; row < X.ROWS; row += 1) {
      const other = board[row][from.col];
      if (other && other.side === piece.side && other.type === piece.type) {
        peers.push(row);
      }
    }
    if (peers.length < 2) return null;
    if (peers.length > 2) return 'multi';

    peers.sort((a, b) => a - b);
    const frontRow = piece.side === SIDES.RED ? peers[0] : peers[peers.length - 1];
    return from.row === frontRow ? '前' : '后';
  }

  function describe(board, move) {
    const { piece, from, to } = move;
    const side = piece.side;
    const label = X.PIECE_LABELS[side][piece.type];
    const prefix = disambiguate(board, move);

    if (prefix === 'multi') {
      return `${label}(${from.col + 1},${from.row + 1})→(${to.col + 1},${to.row + 1})`;
    }

    const fromFile = fileOf(side, from.col);
    const toFile = fileOf(side, to.col);
    const isForward = side === SIDES.RED ? to.row < from.row : to.row > from.row;

    let action;
    if (from.row === to.row) {
      action = `平${numeral(side, toFile)}`;
    } else {
      const step = isForward ? '进' : '退';
      const amount = STRAIGHT_MOVERS.has(piece.type)
        ? Math.abs(to.row - from.row)
        : toFile;
      action = `${step}${numeral(side, amount)}`;
    }

    const subject = prefix ? `${prefix}${label}` : `${label}${numeral(side, fromFile)}`;
    return `${subject}${action}`;
  }

  X.Notation = { describe, fileOf };
})(window);
