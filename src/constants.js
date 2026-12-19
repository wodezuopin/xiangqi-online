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

  /**
   * 玩法模式：
   * normal  = 标准象棋
   * special = 标准象棋 + 神兵觉醒夸张特效（纯视觉）
   * packed  = 翻棋 · 密排暗棋（4×8 半盘，32 子全暗，等级吃子）
   * jieqi   = 翻棋 · 洗牌揭棋（标准盘，将帅明子，其余原位暗置）
   */
  Xiangqi.VARIANTS = Object.freeze({
    NORMAL: 'normal',
    SPECIAL: 'special',
    PACKED: 'packed',
    JIEQI: 'jieqi',
  });

  Xiangqi.VARIANT_ORDER = Object.freeze(['normal', 'special', 'packed', 'jieqi']);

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
      tagline: '神兵觉醒 · 纯视觉特效，棋规完全不变',
      desc: '与正常模式完全相同的象棋规则；每一步都有专属神兵特效，吃子更夸张。',
    }),
    packed: Object.freeze({
      key: 'packed',
      label: '翻棋 · 密排暗棋',
      tagline: '4×8 半盘 · 32 子全暗',
      desc: '翻棋玩法之一：棋子挤在 4×8 半盘上全部盖住，可翻子或走一格，按等级吃子，炮隔子翻山。',
    }),
    jieqi: Object.freeze({
      key: 'jieqi',
      label: '翻棋 · 洗牌揭棋',
      tagline: '标准棋盘 · 仅将帅明着',
      desc: '翻棋玩法之二：标准棋盘上棋子原位打乱翻面，只有帅/将明着；暗子按所在起始格的棋型走，走完翻开。',
    }),
  });

  Xiangqi.normalizeVariant = function normalizeVariant(value) {
    return Object.prototype.hasOwnProperty.call(Xiangqi.VARIANT_META, value)
      ? value
      : Xiangqi.VARIANTS.NORMAL;
  };

  Xiangqi.isFlipVariant = function isFlipVariant(value) {
    return value === Xiangqi.VARIANTS.PACKED || value === Xiangqi.VARIANTS.JIEQI;
  };

  Xiangqi.isStandardVariant = function isStandardVariant(value) {
    return value === Xiangqi.VARIANTS.NORMAL || value === Xiangqi.VARIANTS.SPECIAL;
  };

  /** 特殊模式下七类棋子的专属特效（纯视觉，不改变走法；红黑通用） */
  Xiangqi.TRAIT_ORDER = Object.freeze([
    'rook', 'horse', 'cannon', 'elephant', 'advisor', 'general', 'pawn',
  ]);

  Xiangqi.TRAITS = Object.freeze({
    rook: Object.freeze({
      name: '破阵斩',
      glyph: '车',
      rule: '吃子时劈出交叉斩光',
      desc: '视觉特效：车吃子时劈出金色交叉刀光与火星；车仍只能直线行走，不能斜吃。',
      color: '#ff7a2f',
      glow: '#ffd37a',
    }),
    horse: Object.freeze({
      name: '天马行空',
      glyph: '马',
      rule: '腾跃时拖出青蓝雷电',
      desc: '视觉特效：马每步移动都会划出青蓝电弧与星屑；蹩马腿规则照常执行。',
      color: '#39d5ff',
      glow: '#d6fbff',
    }),
    cannon: Object.freeze({
      name: '火力全开',
      glyph: '炮',
      rule: '轰击时喷涌炽热炮线',
      desc: '视觉特效：炮移动时留下火力光束，吃子时爆发烈焰；仍须遵守正常的炮架规则。',
      color: '#ff5138',
      glow: '#ffe36e',
    }),
    elephant: Object.freeze({
      name: '飞象过河',
      glyph: '象',
      rule: '展翅时荡起碧水风环',
      desc: '视觉特效：相/象移动时荡起水波风环；仍不能过河，仍会被塞象眼。',
      color: '#2de0b8',
      glow: '#c9fff3',
    }),
    advisor: Object.freeze({
      name: '金钟护卫',
      glyph: '士',
      rule: '移步时展开金钟护盾',
      desc: '视觉特效：仕/士移动时展开金色护盾光轮；仍只能在九宫内斜走。',
      color: '#ffd24a',
      glow: '#fff7cc',
    }),
    general: Object.freeze({
      name: '帝王之怒',
      glyph: '将',
      rule: '走动时引落紫金天雷',
      desc: '视觉特效：帅/将移动时出现紫金天雷；仍限九宫，仍受白脸将限制。',
      color: '#b68cff',
      glow: '#f0e2ff',
    }),
    pawn: Object.freeze({
      name: '狂战之兵',
      glyph: '兵',
      rule: '推进时迸发玫红战意斩',
      desc: '视觉特效：兵/卒移动时划出玫红斩光与星火；过河前后的走法完全不变。',
      color: '#ff5fa8',
      glow: '#ffd9ec',
    }),
  });

  /** 翻棋两种玩法的规则图鉴（由界面渲染） */
  Xiangqi.FLIP_GUIDES = Object.freeze({
    packed: Object.freeze({
      title: '翻棋 · 密排暗棋规则',
      subtitle: '4×8 半盘 · 32 子全暗 · 等级吃子',
      bullets: Object.freeze([
        '棋盘为 4×8 共 32 个格位；红黑 32 枚棋子全部随机暗置，红方先行，轮流行棋。',
        '每回合二选一：翻开任意一枚暗子（本回合不移动）；或移动一枚己方明子到上下左右相邻一格（空格或可吃的敌明子）。',
        '等级：将/帅 > 士 > 相/象 > 车 > 马 > 炮 > 兵/卒。同级可互吃；兵/卒可吃将/帅，将/帅不可吃兵/卒；兵/卒不可吃炮。',
        '所有明子（含车、马、相、士、将）都只走上下左右一格；只有吃子时按上面的等级判断。',
        '炮走空格时同样只走一格；炮吃子必须沿直线隔一枚棋子（炮台）翻山，吃掉下一枚敌方明子，可吃任意等级。',
        '只能直接吃敌方的明子，暗子不能被吃；吃光对方全部棋子，或令对方无合法行动（翻子或走子）即获胜。',
      ]),
    }),
    jieqi: Object.freeze({
      title: '翻棋 · 洗牌揭棋规则',
      subtitle: '标准棋盘 · 将帅明着 · 暗子走完翻开',
      bullets: Object.freeze([
        '使用标准 9×10 棋盘。红黑双方的帅/将明着放在原位；每方其余 15 枚棋子在己方开局位置内随机打乱、全部背朝上暗置。',
        '每回合只能按正常象棋走法移动己方一枚棋子，不能单独“翻牌跳过回合”。红方先行。',
        '暗子按它所在起始格的棋型走（例如兵位上的暗子按兵走、车位上的暗子按车走）；吃掉敌子或走完这一步后翻开，露出真实身份。',
        '暗子的走法仍受标准限制：兵位按兵、相位按相（不过河、塞象眼）、仕位按仕（不出九宫）。暗子可以被吃，被吃的暗子不公开身份。',
        '翻开后的明子按真实棋型走。平衡规则：明着的仕/士可以出九宫，明着的相/象可以过河，其余同正常象棋。',
        '将死、困毙或认输判负；规则与正常象棋一样需要应将、不能送将，将帅不可照面。',
      ]),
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
