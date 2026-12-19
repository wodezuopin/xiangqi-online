(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { ROWS, COLS, SIDES, CODE_TO_TYPE } = X;

  function inBounds(row, col) {
    return row >= 0 && row < ROWS && col >= 0 && col < COLS;
  }

  function createEmpty() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  }

  function createInitial() {
    const board = createEmpty();
    for (let row = 0; row < ROWS; row += 1) {
      const line = X.INITIAL_GRID[row];
      for (let col = 0; col < COLS; col += 1) {
        const code = line[col];
        if (code === '.') continue;
        const isRed = code === code.toUpperCase();
        board[row][col] = {
          type: CODE_TO_TYPE[code.toLowerCase()],
          side: isRed ? SIDES.RED : SIDES.BLACK,
        };
      }
    }
    return board;
  }

  function clone(board) {
    return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
  }

  function get(board, row, col) {
    return inBounds(row, col) ? board[row][col] : null;
  }

  function findGeneral(board, side) {
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (piece && piece.type === X.PIECE_TYPES.GENERAL && piece.side === side) {
          return { row, col };
        }
      }
    }
    return null;
  }

  function countPieces(board, side) {
    let total = 0;
    for (let row = 0; row < board.length; row += 1) {
      for (let col = 0; col < board[0].length; col += 1) {
        const piece = board[row][col];
        if (piece && piece.side === side) total += 1;
      }
    }
    return total;
  }

  X.Board = {
    inBounds,
    createEmpty,
    createInitial,
    clone,
    get,
    findGeneral,
    countPieces,
  };
})(window);
