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

  /** 规则模式：normal = 标准象棋；special = 神兵觉醒（娱乐规则） */
  Xiangqi.VARIANTS = Object.freeze({
    NORMAL: 'normal',
    SPECIAL: 'special',
  });

  Xiangqi.VARIANT_META = Object.freeze({
    normal: Object.freeze({
      key: 'normal',
      label: '正常模式',
      tagline: '经典规则 · 爆裂吃子',
      desc: '标准中国象棋走子与胜负规则；吃子时有夸张爆炸。',
    }),
    special: Object.freeze({
      key: 'special',
      label: '特殊模式 · 神兵觉醒',
      tagline: '神兵觉醒 · 七类棋子全体觉醒',
      desc: '双方棋子同时获得专属特性；每一次觉醒走法都有独立特效。',
    }),
  });

  Xiangqi.normalizeVariant = function normalizeVariant(value) {
    return value === Xiangqi.VARIANTS.SPECIAL ? Xiangqi.VARIANTS.SPECIAL : Xiangqi.VARIANTS.NORMAL;
  };

  /** 特殊模式下七类棋子的专属特性（红黑通用） */
  Xiangqi.TRAIT_ORDER = Object.freeze([
    'rook', 'horse', 'cannon', 'elephant', 'advisor', 'general', 'pawn',
  ]);

  Xiangqi.TRAITS = Object.freeze({
    rook: Object.freeze({
      name: '破阵斩',
      glyph: '车',
      rule: '斜向一格可吃子',
      desc: '车在直线走法之外，还可斜向一格吃掉敌子。',
      color: '#ff7a2f',
      glow: '#ffd37a',
    }),
    horse: Object.freeze({
      name: '天马行空',
      glyph: '马',
      rule: '无视蹩马腿',
      desc: '马的所有走法不再被马腿阻挡，可腾空越过棋子。',
      color: '#39d5ff',
      glow: '#d6fbff',
    }),
    cannon: Object.freeze({
      name: '火力全开',
      glyph: '炮',
      rule: '无需炮架直击 · 仍可隔子轰击',
      desc: '炮可直接轰击直线上遇到的首枚敌子，也可越过它轰击后面的敌子。',
      color: '#ff5138',
      glow: '#ffe36e',
    }),
    elephant: Object.freeze({
      name: '飞象过河',
      glyph: '象',
      rule: '可飞越楚河汉界',
      desc: '相/象的落点不再限于己方半场，但仍会被塞象眼。',
      color: '#2de0b8',
      glow: '#c9fff3',
    }),
    advisor: Object.freeze({
      name: '金钟护卫',
      glyph: '士',
      rule: '九宫内可直走一格',
      desc: '仕/士在九宫内除斜走外，还可上、下、左、右直走一格。',
      color: '#ffd24a',
      glow: '#fff7cc',
    }),
    general: Object.freeze({
      name: '帝王之怒',
      glyph: '将',
      rule: '九宫内可斜走一格',
      desc: '帅/将在九宫内除直走外，还可斜走一格；仍受将帅照面限制。',
      color: '#b68cff',
      glow: '#f0e2ff',
    }),
    pawn: Object.freeze({
      name: '狂战之兵',
      glyph: '兵',
      rule: '未过河可横走 · 过河后可后退',
      desc: '兵/卒过河前即可左右横走；过河后可向前、后、左、右任一方向走一格。',
      color: '#ff5fa8',
      glow: '#ffd9ec',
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
