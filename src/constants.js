(function (global) {
  'use strict';

  const Xiangqi = (global.Xiangqi = global.Xiangqi || {});

  Xiangqi.ROWS = 10;
  Xiangqi.COLS = 9;

  Xiangqi.SIDES = Object.freeze({
    RED: 'red',
    BLACK: 'black',
  });

  Xiangqi.PIECE_TYPES = Object.freeze({
    GENERAL: 'general',
    ADVISOR: 'advisor',
    ELEPHANT: 'elephant',
    HORSE: 'horse',
    ROOK: 'rook',
    CANNON: 'cannon',
    PAWN: 'pawn',
  });

  Xiangqi.PIECE_LABELS = Object.freeze({
    red: Object.freeze({
      general: '帅', advisor: '仕', elephant: '相', horse: '马',
      rook: '车', cannon: '炮', pawn: '兵',
    }),
    black: Object.freeze({
      general: '将', advisor: '士', elephant: '象', horse: '马',
      rook: '车', cannon: '炮', pawn: '卒',
    }),
  });

  // 初始局面：小写为黑方（上方），大写为红方（下方），"." 为空位。
  Xiangqi.INITIAL_GRID = Object.freeze([
    'rheagaehr',
    '.........',
    '.c.....c.',
    'p.p.p.p.p',
    '.........',
    '.........',
    'P.P.P.P.P',
    '.C.....C.',
    '.........',
    'RHEAGAEHR',
  ]);

  Xiangqi.CODE_TO_TYPE = Object.freeze({
    r: 'rook', h: 'horse', e: 'elephant', a: 'advisor',
    g: 'general', c: 'cannon', p: 'pawn',
  });

  Xiangqi.NUMERALS = Object.freeze(['', '一', '二', '三', '四', '五', '六', '七', '八', '九']);

  Xiangqi.otherSide = function otherSide(side) {
    return side === Xiangqi.SIDES.RED ? Xiangqi.SIDES.BLACK : Xiangqi.SIDES.RED;
  };
})(window);
