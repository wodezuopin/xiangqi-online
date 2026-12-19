/*
 * Node 冒烟测试：不依赖浏览器，直接加载棋类核心模块。
 * 运行：node tests/smoke.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
ctx.window.window = ctx.window;
vm.createContext(ctx);

for (const name of ['constants', 'board', 'rules', 'notation', 'game', 'ai']) {
  const file = path.join(__dirname, '..', 'src', `${name}.js`);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}

const X = ctx.window.Xiangqi;
const { Board, Rules, Game, Notation, AI } = X;
const RED = X.SIDES.RED;
const BLACK = X.SIDES.BLACK;

let passed = 0;
const failures = [];

function assert(condition, message) {
  if (condition) {
    passed += 1;
  } else {
    failures.push(message);
    console.error('  ✗ ' + message);
  }
}

function section(name) {
  console.log('\n' + name);
}

function gridOf(board) {
  const map = {
    general: 'g', advisor: 'a', elephant: 'e', horse: 'h',
    rook: 'r', cannon: 'c', pawn: 'p',
  };
  return board.map((row) =>
    row.map((p) => (p ? (p.side === RED ? map[p.type].toUpperCase() : map[p.type]) : '.')).join(''),
  ).join('/');
}

/** 用 [row, col, type, side] 列表构造棋盘（默认空盘）。 */
function position(pieces) {
  const board = Board.createEmpty();
  for (const [row, col, type, side] of pieces) board[row][col] = { type, side };
  return board;
}

function movesFrom(board, row, col) {
  return Rules.pieceMoves(board, row, col);
}

function perft(board, side, depth) {
  const moves = Rules.generateLegalMoves(board, side);
  if (depth === 1) return moves.length;
  let total = 0;
  for (const move of moves) {
    total += perft(Rules.applyMove(board, move), X.otherSide(side), depth - 1);
  }
  return total;
}

/* ------------------------------ 初始局面 ------------------------------ */

section('初始局面');
{
  const board = Board.createInitial();
  assert(Board.countPieces(board, RED) === 16, '红方初始 16 子');
  assert(Board.countPieces(board, BLACK) === 16, '黑方初始 16 子');
  assert(Board.findGeneral(board, RED).row === 9 && Board.findGeneral(board, RED).col === 4, '红帅在九宫中心');
  assert(Board.findGeneral(board, BLACK).row === 0 && Board.findGeneral(board, BLACK).col === 4, '黑将在九宫中心');
  assert(!Rules.isInCheck(board, RED) && !Rules.isInCheck(board, BLACK), '初始局面双方均未被将军');

  const redMoves = Rules.generateLegalMoves(board, RED);
  const blackMoves = Rules.generateLegalMoves(board, BLACK);
  assert(redMoves.length === 44, `红方初始合法着法应为 44，实际 ${redMoves.length}`);
  assert(blackMoves.length === 44, `黑方初始合法着法应为 44，实际 ${blackMoves.length}`);

  const t0 = Date.now();
  const two = perft(board, RED, 2);
  assert(two === 1920, `perft(2) 应为 1920，实际 ${two}`);
  const three = perft(board, RED, 3);
  assert(three === 79666, `perft(3) 应为 79666，实际 ${three}`);
  console.log(`  perft(1)=44, perft(2)=${two}, perft(3)=${three}  (${Date.now() - t0} ms)`);

  // 中炮 → 屏风马，经典开局
  const game = new Game();
  assert(game.play({ row: 7, col: 7 }, { row: 7, col: 4 }).ok, '红炮二平五合法');
  assert(game.turn === BLACK, '红走完后轮到黑方');
  assert(game.play({ row: 2, col: 1 }, { row: 2, col: 4 }).ok, '黑炮2平5合法');
  assert(game.history.length === 2, '棋谱记录 2 手');
  assert(game.history[0].notation === '炮二平五', `记谱: 期望 炮二平五, 实际 ${game.history[0].notation}`);
  assert(game.history[1].notation === '炮2平5', `记谱: 期望 炮2平5, 实际 ${game.history[1].notation}`);
  assert(game.undo() && game.turn === BLACK, '悔棋后轮到黑方');
  assert(game.undo() && game.turn === RED, '再悔棋后轮到红方');
  assert(gridOf(game.board) === gridOf(Board.createInitial()), '悔棋后棋盘还原');
  assert(game.play({ row: 9, col: 0 }, { row: 8, col: 1 }).ok === false, '车走斜线非法');
  assert(game.play({ row: 6, col: 0 }, { row: 6, col: 1 }).ok === false, '未过河兵不能横走');
}

/* ------------------------------ 车 ------------------------------ */

section('车');
{
  const board = position([[5, 4, 'rook', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const moves = movesFrom(board, 5, 4);
  assert(moves.length === 17, `空盘车应有 17 步，实际 ${moves.length}`);

  const blocked = position([
    [5, 4, 'rook', RED], [5, 6, 'pawn', RED], [3, 4, 'pawn', BLACK],
    [9, 3, 'general', RED], [0, 5, 'general', BLACK],
  ]);
  const bm = movesFrom(blocked, 5, 4);
  assert(bm.length === 11, `被阻挡的车应有 11 步，实际 ${bm.length}`);
  assert(bm.some((m) => m.to.row === 3 && m.to.col === 4 && m.captured), '车可吃第一枚敌方棋子');
  assert(!bm.some((m) => m.to.row === 5 && m.to.col === 6), '车不能吃己方棋子或越过它');
}

/* ------------------------------ 马 ------------------------------ */

section('马');
{
  const board = position([[5, 4, 'horse', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  assert(movesFrom(board, 5, 4).length === 8, '空盘马有 8 步');

  const blocked = position([
    [5, 4, 'horse', RED], [4, 4, 'pawn', RED], [5, 5, 'pawn', RED],
    [9, 3, 'general', RED], [0, 5, 'general', BLACK],
  ]);
  const bm = movesFrom(blocked, 5, 4);
  assert(bm.length === 4, `蹩马腿（上方与右侧两条腿）后剩 4 步，实际 ${bm.length}`);
  assert(!bm.some((m) => m.to.row === 3 && m.to.col === 3), '向上马腿被蹩，不能走 (3,3)');
  assert(!bm.some((m) => m.to.row === 4 && m.to.col === 6), '向右马腿被蹩，不能走 (4,6)');
  assert(bm.some((m) => m.to.row === 4 && m.to.col === 2), '向左马腿未被蹩，可走 (4,2)');
}

/* ------------------------------ 象 / 士 / 将 ------------------------------ */

section('象 / 士 / 将');
{
  const elephant = position([[9, 2, 'elephant', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const em = movesFrom(elephant, 9, 2);
  assert(em.length === 2 && em.every((m) => m.to.row === 7), '底象只能走 (7,0)/(7,4)，不能过河');

  const blockedEye = position([
    [9, 2, 'elephant', RED], [8, 3, 'pawn', RED],
    [9, 3, 'general', RED], [0, 5, 'general', BLACK],
  ]);
  assert(movesFrom(blockedEye, 9, 2).length === 1, '塞象眼后只剩 1 步');

  const riverElephant = position([[5, 2, 'elephant', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const rem = movesFrom(riverElephant, 5, 2);
  assert(rem.length === 2 && rem.every((m) => m.to.row === 7), '河沿象不能走向对岸');

  const advisor = position([[8, 4, 'advisor', RED], [9, 4, 'general', RED], [0, 3, 'general', BLACK]]);
  assert(movesFrom(advisor, 8, 4).length === 4, '九宫中心仕有 4 步');

  const outsideAdvisor = position([[4, 4, 'advisor', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  assert(movesFrom(outsideAdvisor, 4, 4).length === 0, '仕不能离开九宫');

  const general = position([[9, 4, 'general', RED], [0, 3, 'general', BLACK]]);
  assert(movesFrom(general, 9, 4).length === 3, '底帅有 3 步（不能出九宫）');

  const centerGeneral = position([[8, 4, 'general', RED], [0, 3, 'general', BLACK]]);
  assert(movesFrom(centerGeneral, 8, 4).length === 4, '九宫中心帅有 4 步');
}

/* ------------------------------ 炮 ------------------------------ */

section('炮');
{
  const board = position([
    [7, 4, 'cannon', RED], [5, 4, 'pawn', RED], [3, 4, 'pawn', BLACK],
    [9, 3, 'general', RED], [0, 5, 'general', BLACK],
  ]);
  const cm = movesFrom(board, 7, 4);
  // 上行：(6,4) 空位 + 隔屏吃 (3,4)；下行 2 步；横向 8 步 → 12
  assert(cm.length === 12, `炮应有 12 步，实际 ${cm.length}`);
  assert(cm.some((m) => m.to.row === 3 && m.to.col === 4 && m.captured), '炮隔子可吃');
  assert(!cm.some((m) => m.to.row === 5 && m.to.col === 4), '炮不能吃充当炮架的棋子');
  assert(cm.some((m) => m.to.row === 6 && m.to.col === 4 && !m.captured), '炮可走到炮架前空位');

  const noScreen = position([
    [7, 4, 'cannon', RED], [3, 4, 'pawn', BLACK],
    [9, 3, 'general', RED], [0, 5, 'general', BLACK],
  ]);
  const nm = movesFrom(noScreen, 7, 4);
  assert(!nm.some((m) => m.to.row === 3 && m.to.col === 4), '无炮架不能吃子');
  assert(!nm.some((m) => m.to.row === 2 && m.to.col === 4), '炮不能越过未充当炮架的敌子');
}

/* ------------------------------ 兵 ------------------------------ */

section('兵 / 卒');
{
  const board = position([[6, 4, 'pawn', RED], [4, 4, 'pawn', RED], [0, 0, 'pawn', BLACK], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  // 未过河兵：只有向前 1 步
  const notCrossed = position([[6, 4, 'pawn', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const ncm = movesFrom(notCrossed, 6, 4);
  assert(ncm.length === 1 && ncm[0].to.row === 5 && ncm[0].to.col === 4, '未过河兵只能向前');

  const crossed = position([[4, 4, 'pawn', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const ccm = movesFrom(crossed, 4, 4);
  assert(ccm.length === 3, `过河兵有 3 步，实际 ${ccm.length}`);
  assert(ccm.some((m) => m.to.col === 3) && ccm.some((m) => m.to.col === 5), '过河兵可左右横走');

  const blackCrossed = position([[5, 4, 'pawn', BLACK], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const bcm = movesFrom(blackCrossed, 5, 4);
  assert(bcm.length === 3 && bcm.some((m) => m.to.row === 6), '黑卒过河后可向两侧和向前（向下）走');
}

/* ------------------------------ 将军 / 白脸将 / 将死 ------------------------------ */

section('将军 / 白脸将 / 将死 / 困毙');
{
  const faceToFace = position([[9, 4, 'general', RED], [0, 4, 'general', BLACK]]);
  assert(Rules.generalsFacing(faceToFace), '双方将帅照面会被识别');
  assert(Rules.isInCheck(faceToFace, RED) && Rules.isInCheck(faceToFace, BLACK), '照面时双方均视为被将军');

  const blockerBoard = position([
    [9, 4, 'general', RED], [0, 4, 'general', BLACK], [5, 4, 'rook', RED],
  ]);
  const legalRed = Rules.generateLegalMoves(blockerBoard, RED);
  assert(!Rules.isInCheck(blockerBoard, RED), '有子遮挡时不算照面');
  assert(!legalRed.some((m) => m.from.row === 5 && m.from.col === 4 && m.to.col === 3), '不能移开唯一遮将的子（会照面）');
  assert(legalRed.some((m) => m.from.row === 5 && m.from.col === 4 && m.to.row === 4), '沿将帅之间移动仍可保持遮挡');

  // 红方一步绝杀
  const mateBase = position([
    [9, 3, 'general', RED], [1, 8, 'rook', RED], [2, 0, 'rook', RED], [0, 4, 'general', BLACK],
  ]);
  const game = new Game();
  game.board = mateBase;
  game.turn = RED;
  game.history = [];
  game.lastMove = null;
  const r = game.play({ row: 2, col: 0 }, { row: 0, col: 0 });
  assert(r.ok, '车二进二（2,0 → 0,0）是合法着法');
  assert(game.status === 'over' && game.winner === RED && game.endReason === 'checkmate',
    `应判红方将死获胜，实际 status=${game.status} winner=${game.winner} reason=${game.endReason}`);
  assert(game.history[0].notation === '车九进二', `记谱应为 车九进二，实际 ${game.history[0].notation}`);
  const undone = game.undo();
  assert(undone && game.status === 'playing' && game.turn === RED && game.winner === null, '将死后悔棋恢复正常对局');

  // 红方一步困毙（黑方未被将军但无子可动）
  const staleBase = position([
    [9, 3, 'general', RED], [1, 8, 'rook', RED], [2, 3, 'rook', RED], [2, 6, 'rook', RED], [0, 4, 'general', BLACK],
  ]);
  const g2 = new Game();
  g2.board = staleBase;
  g2.turn = RED;
  g2.history = [];
  g2.lastMove = null;
  assert(!Rules.isInCheck(staleBase, BLACK), '困毙前黑方未被将军');
  const r2 = g2.play({ row: 2, col: 6 }, { row: 2, col: 5 });
  assert(r2.ok, '车三平四形成困毙是合法着法');
  assert(g2.status === 'over' && g2.winner === RED && g2.endReason === 'stalemate',
    `困毙应判红胜且未将军，实际 status=${g2.status} winner=${g2.winner} reason=${g2.endReason}`);

  // 被将军时只能应将
  const checkBoard = position([
    [9, 4, 'general', RED], [0, 3, 'general', BLACK], [9, 0, 'rook', BLACK], [6, 8, 'rook', RED],
  ]);
  assert(Rules.isInCheck(checkBoard, RED), '黑车横线将军应被识别');
  const responses = Rules.generateLegalMoves(checkBoard, RED);
  assert(responses.length > 0 && responses.every((m) => !Rules.isInCheck(Rules.applyMove(checkBoard, m), RED)),
    '被将军时生成的所有合法着法都能解除将军');
  // 红帅被黑将“照面”时的应对（示例：红帅不能走到与黑将同列）
  const palace = position([[9, 4, 'general', RED], [0, 3, 'general', BLACK]]);
  const freeMoves = Rules.generateLegalMoves(palace, RED);
  assert(!freeMoves.some((m) => m.to.row === 9 && m.to.col === 3), '红帅不能走到与黑将同列照面');
}

/* ------------------------------ 记谱 ------------------------------ */

section('中文记谱');
{
  const b = Board.createInitial();
  const desc = (from, to) => {
    const piece = b[from.row][from.col];
    return Notation.describe(b, { from, to, piece, captured: null });
  };
  assert(desc({ row: 7, col: 7 }, { row: 7, col: 4 }) === '炮二平五', '红炮二平五');
  assert(desc({ row: 7, col: 1 }, { row: 7, col: 4 }) === '炮八平五', '红炮八平五');
  assert(desc({ row: 9, col: 7 }, { row: 7, col: 6 }) === '马二进三', '红马二进三');
  assert(desc({ row: 9, col: 8 }, { row: 7, col: 8 }) === '车一进二', '红车一进二');
  assert(desc({ row: 6, col: 4 }, { row: 5, col: 4 }) === '兵五进一', '红兵五进一');
  assert(desc({ row: 9, col: 3 }, { row: 8, col: 4 }) === '仕六进五', '红仕六进五');

  const blackBoard = position([
    [0, 4, 'general', BLACK], [2, 1, 'cannon', BLACK], [3, 0, 'pawn', BLACK],
    [2, 7, 'cannon', BLACK], [9, 3, 'general', RED],
  ]);
  const bd = (from, to) => {
    const piece = blackBoard[from.row][from.col];
    return Notation.describe(blackBoard, { from, to, piece, captured: null });
  };
  assert(bd({ row: 2, col: 1 }, { row: 2, col: 4 }) === '炮2平5', '黑炮2平5');
  assert(bd({ row: 3, col: 0 }, { row: 4, col: 0 }) === '卒1进1', '黑卒1进1');
  assert(bd({ row: 0, col: 4 }, { row: 1, col: 4 }) === '将5进1', '黑将5进1');

  // 同列双车：前/后
  const twoRooks = position([[4, 0, 'rook', RED], [6, 0, 'rook', RED], [9, 3, 'general', RED], [0, 5, 'general', BLACK]]);
  const front = twoRooks[4][0];
  const back = twoRooks[6][0];
  assert(Notation.describe(twoRooks, { from: { row: 4, col: 0 }, to: { row: 3, col: 0 }, piece: front, captured: null }) === '前车进一', '前车进一');
  assert(Notation.describe(twoRooks, { from: { row: 6, col: 0 }, to: { row: 6, col: 1 }, piece: back, captured: null }) === '后车平八', '后车平八');
}

/* ------------------------------ 特殊模式 · 神兵觉醒 ------------------------------ */

section('特殊模式 · 神兵觉醒');
{
  const special = (moves, row, col) => moves.some((m) => m.to.row === row && m.to.col === col);

  assert(X.normalizeVariant(undefined) === 'normal', '缺省规则模式为 normal');
  assert(X.normalizeVariant('special') === 'special', 'special 规则模式被识别');
  assert(X.normalizeVariant('unknown') === 'normal', '未知规则模式回退 normal');
  assert(X.TRAIT_ORDER.length === 7, '共有 7 类棋子的专属特性');
  assert(X.TRAIT_ORDER.every((type) => X.TRAITS[type] && X.TRAITS[type].name && X.TRAITS[type].rule), '每种特性都有名称与规则说明');

  const initial = Board.createInitial();
  assert(Rules.generateLegalMoves(initial, RED, 'normal').length === 44, 'normal 初始合法着法仍为 44');
  assert(Rules.generateLegalMoves(initial, RED, 'special').length > 44, 'special 初始合法着法应多于 44');
  assert(Rules.generateLegalMoves(initial, BLACK, 'special').length > 44, '黑方同样获得所有觉醒特性');
  console.log(`  special 初始合法着法：红 ${Rules.generateLegalMoves(initial, RED, 'special').length}，黑 ${Rules.generateLegalMoves(initial, BLACK, 'special').length}`);

  // 车 · 破阵斩
  let board = position([[5, 4, 'rook', RED], [4, 3, 'pawn', BLACK]]);
  assert(!special(Rules.pieceMoves(board, 5, 4), 4, 3), 'normal：车不能斜吃');
  const rookDiag = Rules.pieceMoves(board, 5, 4, 'special').find((m) => m.to.row === 4 && m.to.col === 3);
  assert(Boolean(rookDiag) && rookDiag.captured && rookDiag.captured.type === 'pawn', 'special：车可斜向一格吃子');
  let freeRook = position([[5, 4, 'rook', RED]]);
  assert(!special(Rules.pieceMoves(freeRook, 5, 4, 'special'), 4, 3), '破阵斩只允许斜吃，不可斜走空格');
  assert(Rules.describeTrait(board, rookDiag, 'special').name === '破阵斩' && Rules.describeTrait(board, rookDiag, 'special').triggered, '车斜吃触发破阵斩');
  assert(Rules.describeTrait(board, Rules.pieceMoves(board, 5, 4, 'special').find((m) => m.to.row === 5 && m.to.col === 5), 'special').triggered === false, '车直走不标记为破阵斩触发');
  assert(Rules.describeTrait(board, rookDiag, 'normal') === null, 'normal 模式没有特性描述');

  // 马 · 天马行空
  board = position([[5, 4, 'horse', RED], [4, 4, 'pawn', RED]]);
  assert(!special(Rules.pieceMoves(board, 5, 4), 3, 3), 'normal：蹩马腿不能跳');
  const jump = Rules.pieceMoves(board, 5, 4, 'special').find((m) => m.to.row === 3 && m.to.col === 3);
  assert(Boolean(jump), 'special：马无视蹩马腿仍可跳');
  assert(special(Rules.pieceMoves(board, 5, 4, 'special'), 3, 5), 'special：蹩腿两侧都可通过');
  assert(Rules.describeTrait(board, jump, 'special').name === '天马行空' && Rules.describeTrait(board, jump, 'special').triggered, '被蹩腿仍跳出标记天马行空触发');
  const freeHorse = position([[5, 4, 'horse', RED]]);
  assert(Rules.describeTrait(freeHorse, Rules.pieceMoves(freeHorse, 5, 4, 'special').find((m) => m.to.row === 3 && m.to.col === 3), 'special').triggered === false, '未被蹩腿的普通马步不触发');

  // 炮 · 火力全开
  board = position([[7, 4, 'cannon', RED], [2, 4, 'rook', BLACK]]);
  assert(!special(Rules.pieceMoves(board, 7, 4), 2, 4), 'normal：无炮架不能吃子');
  const direct = Rules.pieceMoves(board, 7, 4, 'special').find((m) => m.to.row === 2 && m.to.col === 4);
  assert(Boolean(direct) && direct.captured && direct.captured.type === 'rook', 'special：炮无炮架可直击首枚敌子');
  assert(Rules.describeTrait(board, direct, 'special').name === '火力全开' && Rules.describeTrait(board, direct, 'special').triggered, '无架直击标记火力全开触发');
  board = position([[7, 4, 'cannon', RED], [5, 4, 'pawn', RED], [2, 4, 'rook', BLACK]]);
  assert(special(Rules.pieceMoves(board, 7, 4), 2, 4) && special(Rules.pieceMoves(board, 7, 4, 'special'), 2, 4), '仍保留隔一子轰击');
  assert(!special(Rules.pieceMoves(board, 7, 4, 'special'), 5, 4), '火力全开不能吃掉己方炮架');
  const overScreen = Rules.pieceMoves(board, 7, 4, 'special').find((m) => m.to.row === 2 && m.to.col === 4);
  assert(Rules.describeTrait(board, overScreen, 'special').triggered === false, '隔炮架轰击是常规走法，不标记为超规触发');
  board = position([[7, 4, 'cannon', RED], [5, 4, 'pawn', BLACK], [2, 4, 'rook', BLACK]]);
  const doubleTarget = Rules.pieceMoves(board, 7, 4, 'special');
  assert(special(doubleTarget, 5, 4) && special(doubleTarget, 2, 4), 'special：炮可直击首敌，也可借其作炮架轰击后方敌子');

  // 相/象 · 飞象过河
  board = position([[5, 2, 'elephant', RED]]);
  assert(!special(Rules.pieceMoves(board, 5, 2), 3, 4), 'normal：相不能过河');
  const fly = Rules.pieceMoves(board, 5, 2, 'special').find((m) => m.to.row === 3 && m.to.col === 4);
  assert(Boolean(fly), 'special：相可飞越河界');
  assert(Rules.describeTrait(board, fly, 'special').name === '飞象过河' && Rules.describeTrait(board, fly, 'special').triggered, '过河飞相标记飞象过河触发');
  board = position([[5, 2, 'elephant', RED], [4, 3, 'pawn', RED]]);
  assert(!special(Rules.pieceMoves(board, 5, 2, 'special'), 3, 4), 'special：塞象眼时仍不能飞过河');
  board = position([[9, 2, 'elephant', RED]]);
  assert(Rules.describeTrait(board, Rules.pieceMoves(board, 9, 2, 'special').find((m) => m.to.row === 7 && m.to.col === 4), 'special').triggered === false, '己方半场普通飞相不触发');

  // 仕/士 · 金钟护卫
  board = position([[9, 3, 'advisor', RED]]);
  assert(!special(Rules.pieceMoves(board, 9, 3), 9, 4), 'normal：仕不能直走');
  const advisorStep = Rules.pieceMoves(board, 9, 3, 'special').find((m) => m.to.row === 9 && m.to.col === 4);
  assert(Boolean(advisorStep), 'special：仕在九宫内可直走一格');
  assert(Rules.describeTrait(board, advisorStep, 'special').name === '金钟护卫' && Rules.describeTrait(board, advisorStep, 'special').triggered, '仕直走触发金钟护卫');
  assert(!special(Rules.pieceMoves(board, 9, 3, 'special'), 9, 2), '金钟护卫不能直走离开九宫');
  const advisorVertical = position([[8, 4, 'advisor', RED]]);
  const verticalStep = Rules.pieceMoves(advisorVertical, 8, 4, 'special').find((m) => m.to.row === 9 && m.to.col === 4);
  assert(Boolean(verticalStep) && Rules.describeTrait(advisorVertical, verticalStep, 'special').triggered, '仕纵向直走同样触发金钟护卫');
  const diagAdvisor = Rules.pieceMoves(board, 9, 3, 'special').find((m) => m.to.row === 8 && m.to.col === 4);
  assert(Rules.describeTrait(board, diagAdvisor, 'special').triggered === false, '仕斜走是常规走法，不触发');

  // 帅/将 · 帝王之怒
  board = position([[9, 4, 'general', RED]]);
  assert(!special(Rules.pieceMoves(board, 9, 4), 8, 3), 'normal：帅不能斜走');
  const emperorStep = Rules.pieceMoves(board, 9, 4, 'special').find((m) => m.to.row === 8 && m.to.col === 3);
  assert(Boolean(emperorStep), 'special：帅在九宫内可斜走一格');
  assert(Rules.describeTrait(board, emperorStep, 'special').name === '帝王之怒' && Rules.describeTrait(board, emperorStep, 'special').triggered, '帅斜走触发帝王之怒');
  assert(!special(Rules.pieceMoves(board, 9, 4, 'special'), 8, 6) && !special(Rules.pieceMoves(board, 9, 4, 'special'), 8, 2), '帝王之怒斜走不能离开九宫');
  const straightGeneral = Rules.pieceMoves(board, 9, 4, 'special').find((m) => m.to.row === 8 && m.to.col === 4);
  assert(Rules.describeTrait(board, straightGeneral, 'special').triggered === false, '帅直走是常规走法，不触发');

  // 兵/卒 · 狂战之兵
  board = position([[6, 4, 'pawn', RED]]);
  assert(!special(Rules.pieceMoves(board, 6, 4), 6, 3), 'normal：未过河兵不能横走');
  const earlySide = Rules.pieceMoves(board, 6, 4, 'special').find((m) => m.to.row === 6 && m.to.col === 3);
  assert(Boolean(earlySide) && special(Rules.pieceMoves(board, 6, 4, 'special'), 6, 5), 'special：未过河兵可左右横走');
  assert(!special(Rules.pieceMoves(board, 6, 4, 'special'), 7, 4), 'special：未过河兵不能后退');
  assert(Rules.describeTrait(board, earlySide, 'special').name === '狂战之兵' && Rules.describeTrait(board, earlySide, 'special').triggered, '未过河横走触发狂战之兵');
  board = position([[4, 4, 'pawn', RED]]);
  const backStep = Rules.pieceMoves(board, 4, 4, 'special').find((m) => m.to.row === 5 && m.to.col === 4);
  assert(Boolean(backStep), 'special：过河兵可后退一格');
  assert(Rules.describeTrait(board, backStep, 'special').triggered, '过河后退触发狂战之兵');
  const grownSide = Rules.pieceMoves(board, 4, 4, 'special').find((m) => m.to.row === 4 && m.to.col === 3);
  assert(Rules.describeTrait(board, grownSide, 'special').triggered === false, '过河后横走是常规走法，不触发');
  board = position([[3, 4, 'pawn', BLACK]]);
  assert(special(Rules.pieceMoves(board, 3, 4, 'special'), 3, 5) && !special(Rules.pieceMoves(board, 3, 4, 'special'), 2, 4), '特殊模式黑卒未过河也可横走，不能后退');
  board = position([[5, 4, 'pawn', BLACK]]);
  assert(special(Rules.pieceMoves(board, 5, 4, 'special'), 4, 4), '特殊模式黑卒过河后可后退');

  // 特殊走法参与将军判断与合法着法过滤
  board = position([[0, 4, 'general', BLACK], [2, 2, 'elephant', RED], [9, 3, 'general', RED]]);
  assert(!Rules.isInCheck(board, BLACK, 'normal'), 'normal：飞过河的相不构成攻击');
  assert(Rules.isInCheck(board, BLACK, 'special'), 'special：过河相可将军');
  board = position([[0, 4, 'general', BLACK], [2, 3, 'rook', RED], [9, 3, 'general', RED]]);
  const normals = Rules.legalMovesFrom(board, 0, 4, 'normal');
  const specials = Rules.legalMovesFrom(board, 0, 4, 'special');
  assert(special(normals, 1, 4), 'normal：黑将可走到 (1,4)');
  assert(!special(specials, 1, 4), 'special：不能走进斜线车 (2,3) 的攻击范围');
  assert(special(specials, 1, 5), 'special：黑将仍可走到安全格');

  // Game 接入
  const normalGame = new Game();
  assert(normalGame.variant === 'normal', 'Game 默认 normal');
  assert(normalGame.play({ row: 6, col: 0 }, { row: 6, col: 1 }).ok === false, 'normal：未过河兵横走仍非法');
  const specialGame = new Game({ variant: 'special' });
  assert(specialGame.variant === 'special', 'Game 接受 variant 选项');
  const yokai = specialGame.play({ row: 6, col: 0 }, { row: 6, col: 1 });
  assert(yokai.ok && yokai.trait && yokai.trait.name === '狂战之兵' && yokai.trait.triggered, 'special：Game.play 接受兵横走并返回特性');
  assert(specialGame.history[0].trait && specialGame.history[0].trait.name === '狂战之兵', '特殊走法特性写入历史');
  assert(specialGame.board[6][1] && !specialGame.board[6][0], '特殊走法真实移动棋子');
  assert(specialGame.undo() && specialGame.variant === 'special' && specialGame.board[6][0] && !specialGame.board[6][1], '悔棋恢复棋盘且保留规则');
  const normalTrait = specialGame.play({ row: 6, col: 4 }, { row: 5, col: 4 });
  assert(normalTrait.ok && normalTrait.trait && normalTrait.trait.triggered === false, 'special：常规走法也带特性但不标记触发');
  assert(new Game().play({ row: 7, col: 7 }, { row: 7, col: 4 }).trait === null, 'normal：Game.play 返回的 trait 为 null');
  const fresh = new Game({ variant: 'special' });
  fresh.play({ row: 6, col: 0 }, { row: 6, col: 1 });
  fresh.setVariant('normal');
  assert(fresh.variant === 'normal' && fresh.history.length === 0 && fresh.turn === RED && Board.countPieces(fresh.board, RED) + Board.countPieces(fresh.board, BLACK) === 32, '切换规则会重置为完整标准开局');

  // AI 复用 Game.getLegalMoves，在特殊模式下也应从新走法集合里选择
  const specialAiGame = new Game({ variant: 'special' });
  const specialAiMoves = specialAiGame.getLegalMoves(RED);
  const specialAiPick = AI.chooseMove(specialAiGame, RED);
  assert(specialAiMoves.length > 44 && Boolean(specialAiPick) && specialAiMoves.some((m) => m.from.row === specialAiPick.from.row
    && m.from.col === specialAiPick.from.col && m.to.row === specialAiPick.to.row && m.to.col === specialAiPick.to.col), '特殊模式 AI 给出的着法属于特殊合法着法');
}

/* ------------------------------ AI ------------------------------ */

section('AI 占位实现');
{
  const game = new Game();
  game.play({ row: 7, col: 7 }, { row: 7, col: 4 });
  const legal = game.getLegalMoves(BLACK);
  for (let i = 0; i < 30; i += 1) {
    const move = AI.chooseMove(game, BLACK);
    assert(Boolean(move) && legal.some((m) =>
      m.from.row === move.from.row && m.from.col === move.from.col &&
      m.to.row === move.to.row && m.to.col === move.to.col), `AI 第 ${i + 1} 次给出的着法必须合法`);
  }
  assert(AI.chooseMove(game, RED) !== null, 'AI 可为有子可动的红方选步');
}

/* ------------------------------ 汇总 ------------------------------ */

console.log(`\n通过 ${passed} 项断言，失败 ${failures.length} 项。`);
if (failures.length > 0) {
  console.error('失败列表：');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('全部冒烟测试通过 ✅');
