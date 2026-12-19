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

for (const name of ['constants', 'board', 'rules', 'notation', 'game', 'flip', 'ai']) {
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

/* ------------------------------ 特殊模式：纯视觉特效 ------------------------------ */

section('特殊模式 · 纯视觉特效（棋规不变）');
{
  const has = (moves, row, col) => moves.some((m) => m.to.row === row && m.to.col === col);
  const signature = (moves) => moves.map((m) =>
    `${m.from.row},${m.from.col}>${m.to.row},${m.to.col},${m.captured ? m.captured.type : '-'}`).sort().join('|');

  assert(X.normalizeVariant(undefined) === 'normal', '缺省规则模式为 normal');
  assert(X.normalizeVariant('special') === 'special', 'special 特效模式被识别');
  assert(X.normalizeVariant('packed') === 'packed' && X.normalizeVariant('jieqi') === 'jieqi', '翻棋的两种玩法被识别');
  assert(X.normalizeVariant('unknown') === 'normal', '未知玩法回退 normal');
  assert(X.isFlipVariant('packed') && X.isFlipVariant('jieqi') && !X.isFlipVariant('special'), '翻棋判定覆盖密排和揭棋');
  assert(X.TRAIT_ORDER.length === 7, '共有 7 类棋子的专属特效');
  assert(X.TRAIT_ORDER.every((type) => X.TRAITS[type] && X.TRAITS[type].name && X.TRAITS[type].rule), '每种特效都有名称与视觉说明');
  assert(X.TRAITS.rook.rule.includes('吃子') && X.TRAITS.horse.rule.includes('雷电'), '特性文案描述的是视觉触发而非新增走法');

  const initial = Board.createInitial();
  const normalMoves = Rules.generateLegalMoves(initial, RED, 'normal');
  const specialMoves = Rules.generateLegalMoves(initial, RED, 'special');
  assert(normalMoves.length === 44 && specialMoves.length === 44, '特殊模式初始合法着法与正常模式同为 44');
  assert(signature(specialMoves) === signature(normalMoves), '特殊模式初始着法集合与正常模式逐项相同');
  assert(signature(Rules.generateLegalMoves(initial, BLACK, 'special')) === signature(Rules.generateLegalMoves(initial, BLACK, 'normal')), '黑方特殊模式着法集合也完全一致');
  assert(Rules.isInCheck(initial, RED, 'special') === Rules.isInCheck(initial, RED, 'normal'), '特殊模式将军判断不变');

  // 旧版“超规走法”全部不再存在：special 与 normal 的伪合法着法必须一致
  let board = position([[5, 4, 'rook', RED], [4, 3, 'pawn', BLACK]]);
  assert(!has(Rules.pieceMoves(board, 5, 4, 'special'), 4, 3), '特殊模式：车不能斜吃');
  board = position([[5, 4, 'horse', RED], [4, 4, 'pawn', RED]]);
  assert(!has(Rules.pieceMoves(board, 5, 4, 'special'), 3, 3) && !has(Rules.pieceMoves(board, 5, 4, 'special'), 3, 5), '特殊模式：马仍会被蹩马腿');
  board = position([[7, 4, 'cannon', RED], [2, 4, 'rook', BLACK]]);
  assert(!has(Rules.pieceMoves(board, 7, 4, 'special'), 2, 4), '特殊模式：炮无炮架仍不能吃子');
  board = position([[5, 2, 'elephant', RED]]);
  assert(signature(Rules.pieceMoves(board, 5, 2, 'special')) === signature(Rules.pieceMoves(board, 5, 2, 'normal')), '特殊模式：相不能过河');
  board = position([[9, 3, 'advisor', RED]]);
  assert(!has(Rules.pieceMoves(board, 9, 3, 'special'), 9, 4), '特殊模式：仕不能直走');
  board = position([[9, 4, 'general', RED]]);
  assert(!has(Rules.pieceMoves(board, 9, 4, 'special'), 8, 3), '特殊模式：帅不能斜走');
  board = position([[6, 4, 'pawn', RED], [4, 4, 'pawn', RED]]);
  assert(!has(Rules.pieceMoves(board, 6, 4, 'special'), 6, 3) && !has(Rules.pieceMoves(board, 4, 4, 'special'), 5, 4), '特殊模式：兵不能横走或后退');

  board = position([[0, 4, 'general', BLACK], [2, 2, 'elephant', RED], [9, 3, 'general', RED]]);
  assert(!Rules.isInCheck(board, BLACK, 'normal') && !Rules.isInCheck(board, BLACK, 'special'), '特殊模式：相不会因“过河”将军');
  board = position([[0, 4, 'general', BLACK], [2, 3, 'rook', RED], [9, 3, 'general', RED]]);
  assert(signature(Rules.legalMovesFrom(board, 0, 4, 'special')) === signature(Rules.legalMovesFrom(board, 0, 4, 'normal')), '特殊模式：被将军时的合法应将也完全相同');

  const normalGame = new Game();
  assert(normalGame.variant === 'normal', 'Game 默认 normal');
  const specialGame = new Game({ variant: 'special' });
  assert(specialGame.variant === 'special' && specialGame instanceof Game, 'Game 接受 variant=special 并仍为标准对局状态机');
  assert(specialGame.getLegalMoves(RED).length === 44, '特殊模式 Game 的初始合法着法仍为 44');
  assert(specialGame.play({ row: 6, col: 0 }, { row: 6, col: 1 }).ok === false, '特殊模式：未过河兵横走仍然非法');
  const opening = specialGame.play({ row: 7, col: 7 }, { row: 7, col: 4 });
  const normalOpening = normalGame.play({ row: 7, col: 7 }, { row: 7, col: 4 });
  assert(opening.ok && opening.trait && opening.trait.name === '火力全开' && opening.trait.triggered === false && opening.trait.visualOnly === true, '特殊模式普通走子也产生视觉特效描述但不增强');
  assert(opening.notation === normalOpening.notation && opening.move.to.col === normalOpening.move.to.col, '特殊与正常的走法、记谱一致');
  assert(normalOpening.trait === null, '正常模式不产生神兵特效描述');
  const blackPawn = specialGame.play({ row: 3, col: 4 }, { row: 4, col: 4 });
  assert(blackPawn.ok && blackPawn.trait.name === '狂战之兵' && blackPawn.trait.triggered === false, '黑卒常规前进只返回纯视觉特效');
  const specialCapture = specialGame.play({ row: 7, col: 4 }, { row: 4, col: 4 });
  assert(specialCapture.ok && specialCapture.move.captured && specialCapture.trait.name === '火力全开' && specialCapture.trait.triggered === true, '特殊模式吃子提升特效强度，但仍走标准炮架规则');
  const normalBoard = Board.createInitial();
  normalBoard[7][7] = null;
  normalBoard[7][4] = { type: 'cannon', side: RED };
  normalBoard[3][4] = null;
  normalBoard[4][4] = { type: 'pawn', side: BLACK };
  const normalCapture = Rules.findLegalMove(normalBoard, RED, { row: 7, col: 4 }, { row: 4, col: 4 });
  assert(Boolean(normalCapture) && normalCapture.captured.type === 'pawn' && specialCapture.move.captured.type === 'pawn', '特殊模式吃子与正常模式按相同规则判定');
  assert(Rules.describeTrait(normalBoard, normalCapture, 'normal') === null, '正常模式没有特性描述');
  assert(Rules.describeTrait(normalBoard, normalCapture, 'special').name === '火力全开', '普通炮吃子同样带视觉特效');
  assert(specialGame.undo() && specialGame.variant === 'special' && specialGame.history.length === 2 && specialGame.board[4][4].type === 'pawn', '悔棋恢复棋盘且保留特效模式');

  const fresh = new Game({ variant: 'special' });
  fresh.setVariant('normal');
  assert(fresh.variant === 'normal' && fresh.history.length === 0 && fresh.turn === RED && Board.countPieces(fresh.board, RED) + Board.countPieces(fresh.board, BLACK) === 32, '切换回正常模式会重置为完整标准开局');
  let guarded = false;
  try { new Game({ variant: 'packed' }); } catch { guarded = true; }
  assert(guarded && X.createGame({ variant: 'special' }) instanceof Game, '翻棋由 createGame 返回独立状态机，标准 Game 不会拿错棋盘');

  const specialAiPick = AI.chooseMove(new Game({ variant: 'special' }), RED);
  assert(Boolean(specialAiPick) && Rules.generateLegalMoves(initial, RED, 'special').some((m) =>
    m.from.row === specialAiPick.from.row && m.from.col === specialAiPick.from.col
    && m.to.row === specialAiPick.to.row && m.to.col === specialAiPick.to.col), '特殊模式 AI 给出的着法属于标准合法着法');
}

/* ------------------------------ 翻棋：密排暗棋 ------------------------------ */

section('翻棋 · 密排暗棋（4×8）');
{
  const packedPosition = (pieces) => {
    const board = Array.from({ length: 4 }, () => new Array(8).fill(null));
    for (const [row, col, type, side, hidden] of pieces) {
      board[row][col] = { type, side, hidden: Boolean(hidden) };
    }
    return board;
  };
  const packedWith = (board, turn = RED) => {
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const game = new X.FlipGame({ variant: 'packed', random });
    game.board = board;
    game.turn = turn;
    game.history = [];
    game.status = 'playing';
    game.winner = null;
    game.endReason = null;
    game.lastMove = null;
    game.inCheck = false;
    return game;
  };

  const game = X.createGame({ variant: 'packed' });
  assert(game instanceof X.FlipGame && game.variant === 'packed' && game.rows === 4 && game.cols === 8, '密排暗棋使用 4×8 棋盘');
  assert(game.board.length === 4 && game.board.every((row) => row.length === 8), '密排棋盘为 4 行 8 列');
  assert(game.board.flat().filter(Boolean).length === 32 && game.board.flat().every((p) => p && p.hidden === true), '密排棋盘 32 个位置全部摆满暗子');
  assert(Board.countPieces(game.board, RED) === 16 && Board.countPieces(game.board, BLACK) === 16, '密排暗棋红黑各 16 枚棋子');
  const openingMoves = game.getLegalMoves(RED);
  assert(openingMoves.length === 32 && openingMoves.every((m) => m.flip && m.from.row === m.to.row && m.from.col === m.to.col), '初始回合只能翻一枚暗子，共 32 个选择');

  const firstPiece = { ...game.board[0][0] };
  const flipped = game.play({ row: 0, col: 0 }, { row: 0, col: 0 });
  assert(flipped.ok && flipped.move.flip && flipped.move.piece.hidden === false && game.board[0][0].hidden === false, '翻子动作翻开 0,0 的暗子');
  assert(game.turn === BLACK && game.history.length === 1 && game.history[0].notation.startsWith('翻出'), '翻子后换手并写入坐标记谱');
  assert(flipped.move.piece.type === firstPiece.type && flipped.move.piece.side === firstPiece.side, '翻开后显示暗子的真实身份');
  assert(game.play({ row: 0, col: 0 }, { row: 0, col: 0 }).ok === false, '已经翻开的明子不能再原地当作翻子');
  assert(game.undo() && game.board[0][0].hidden === true && game.turn === RED && game.history.length === 0, '悔棋重新盖回暗子并恢复回合');

  assert(X.FlipRules.packedCanCapture('general', 'advisor') && X.FlipRules.packedCanCapture('advisor', 'elephant') && X.FlipRules.packedCanCapture('elephant', 'rook'), '暗棋等级：将 > 士 > 象 > 车');
  assert(X.FlipRules.packedCanCapture('rook', 'horse') && X.FlipRules.packedCanCapture('horse', 'cannon') && X.FlipRules.packedCanCapture('horse', 'horse'), '暗棋等级：车 > 马 > 炮，同级可互吃');
  assert(X.FlipRules.packedCanCapture('pawn', 'general') && X.FlipRules.packedCanCapture('pawn', 'pawn'), '兵/卒可吃将/帅和同级兵');
  assert(!X.FlipRules.packedCanCapture('general', 'pawn') && !X.FlipRules.packedCanCapture('pawn', 'cannon') && !X.FlipRules.packedCanCapture('pawn', 'advisor'), '将不能吃兵，兵也不能吃炮或更高级棋子');
  assert(!X.FlipRules.packedCanCapture('rook', 'general') && !X.FlipRules.packedCanCapture('cannon', 'pawn'), '车不能越级吃将，炮不可直接吃子');

  let board = packedPosition([
    [1, 1, 'pawn', RED, false], [1, 2, 'pawn', BLACK, false], [2, 1, 'rook', BLACK, false],
    [0, 1, 'horse', RED, false], [1, 0, 'cannon', BLACK, true],
  ]);
  let moves = X.FlipRules.packedMovesFrom(board, 1, 1);
  assert(moves.length === 1 && moves[0].to.row === 1 && moves[0].to.col === 2 && moves[0].captured.type === 'pawn', '明兵可吃相邻同级敌兵');
  assert(!moves.some((m) => m.to.row === 2 && m.to.col === 1), '兵不可吃更高级的敌车');
  assert(!moves.some((m) => m.to.row === 1 && m.to.col === 0), '明子不可吃暗子');

  board = packedPosition([[2, 2, 'rook', RED, false], [2, 3, 'pawn', BLACK, true], [2, 4, 'pawn', BLACK, false]]);
  assert(!X.FlipRules.packedMovesFrom(board, 2, 2).some((m) => m.to.row === 2 && m.to.col === 3), '车不能吃相邻暗子');
  board[2][3].hidden = false;
  moves = X.FlipRules.packedMovesFrom(board, 2, 2);
  assert(moves.some((m) => m.to.row === 2 && m.to.col === 3) && !moves.some((m) => m.to.row === 2 && m.to.col === 4), '暗子翻开为敌兵后可被吃，但仍挡住后面的棋子');

  board = packedPosition([
    [0, 0, 'cannon', RED, false], [0, 2, 'horse', RED, true],
    [0, 4, 'rook', BLACK, false], [0, 6, 'general', BLACK, false], [1, 0, 'pawn', BLACK, false],
  ]);
  moves = X.FlipRules.packedMovesFrom(board, 0, 0);
  assert(moves.some((m) => m.to.row === 0 && m.to.col === 4), '炮可隔一个炮台翻山吃任意敌明子');
  assert(!moves.some((m) => m.to.row === 0 && m.to.col === 6), '炮只能吃翻山后的第一枚敌子');
  assert(!moves.some((m) => m.to.row === 1 && m.to.col === 0) && !moves.some((m) => m.to.row === 0 && m.to.col === 2), '炮不能直接吃相邻敌子，也不能吃炮台');
  assert(moves.some((m) => m.to.row === 0 && m.to.col === 1 && !m.captured), '炮可走一格到相邻空格');

  const winning = packedWith(packedPosition([[0, 0, 'rook', RED, false], [0, 1, 'pawn', BLACK, false]]));
  const lastCapture = winning.play({ row: 0, col: 0 }, { row: 0, col: 1 });
  assert(lastCapture.ok && winning.status === 'over' && winning.winner === RED && winning.endReason === 'all-captured', '吃光对方所有棋子即获胜');

  const masked = X.FlipRules.publicBoard(game.board, 'packed');
  assert(masked.every((row) => row.every((p) => p === null || (p.hidden === true && p.type === null && p.side === null))), '密排联网快照对暗子的棋种与阵营都脱敏');
  const aiPick = AI.chooseMove(winning, BLACK);
  assert(aiPick === null || winning.getLegalMoves(BLACK).some((m) => m.from.row === aiPick.from.row && m.from.col === aiPick.from.col
    && m.to.row === aiPick.to.row && m.to.col === aiPick.to.col), '密排翻棋 AI 只从合法动作中选择');
}

/* ------------------------------ 翻棋：洗牌揭棋 ------------------------------ */

section('翻棋 · 洗牌揭棋（标准 9×10 棋盘）');
{
  const seededRandom = (seed) => {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  };
  const game = X.createGame({ variant: 'jieqi', random: seededRandom(20261219) });
  assert(game instanceof X.FlipGame && game.variant === 'jieqi' && game.rows === 10 && game.cols === 9, '揭棋使用标准 10×9 棋盘点位');
  assert(game.board.flat().filter(Boolean).length === 32 && Board.countPieces(game.board, RED) === 16 && Board.countPieces(game.board, BLACK) === 16, '揭棋保留标准开局的 32 枚棋子与红黑各 16 枚');
  const original = Board.createInitial();
  let hiddenCount = 0;
  let slotMismatch = 0;
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      const piece = game.board[row][col];
      if (!piece) continue;
      if (piece.type === 'general') {
        if (piece.hidden) slotMismatch += 1;
      } else {
        if (piece.hidden) hiddenCount += 1;
        if (piece.moveAs !== original[row][col].type) slotMismatch += 1;
      }
    }
  }
  assert(hiddenCount === 30, '除两个将帅外其余 30 枚棋子全部暗置');
  assert(slotMismatch === 0, '每枚暗子所在的起始格棋型与原棋盘一致，将帅明着放在原位');
  assert(game.board[0][4].type === 'general' && !game.board[0][4].hidden && game.board[9][4].type === 'general' && !game.board[9][4].hidden, '黑将、红帅保持明子');

  const empty = () => Board.createEmpty();
  let board = empty();
  board[6][0] = { type: 'rook', side: RED, hidden: true, moveAs: 'pawn' };
  let pseudo = X.FlipRules.jieqiPseudoMoves(board, 6, 0);
  assert(pseudo.length === 1 && pseudo[0].to.row === 5 && pseudo[0].to.col === 0, '揭棋暗子按所在起始格的兵型走：只能前进一格，不按真实车走');
  board[6][0] = { type: 'rook', side: RED, hidden: false };
  pseudo = X.FlipRules.jieqiPseudoMoves(board, 6, 0);
  assert(pseudo.length > 1 && pseudo.some((m) => m.to.row === 0 && m.to.col === 0), '翻开后的车按真实棋型直线走');

  board = empty();
  board[6][4] = { type: 'advisor', side: RED, hidden: false };
  assert(X.FlipRules.jieqiPseudoMoves(board, 6, 4).some((m) => m.to.row === 5 && m.to.col === 3), '揭棋明仕可以离开九宫');
  board = empty();
  board[9][3] = { type: 'advisor', side: RED, hidden: true, moveAs: 'advisor' };
  pseudo = X.FlipRules.jieqiPseudoMoves(board, 9, 3);
  assert(pseudo.length === 1 && pseudo[0].to.row === 8 && pseudo[0].to.col === 4, '揭棋暗仕仍按原位仕型受九宫限制');
  board = empty();
  board[5][2] = { type: 'elephant', side: RED, hidden: true, moveAs: 'elephant' };
  pseudo = X.FlipRules.jieqiPseudoMoves(board, 5, 2);
  assert(pseudo.every((m) => m.to.row >= 5) && pseudo.some((m) => m.to.row === 7), '揭棋暗相仍按原位相型受河界限制');
  board[5][2] = { type: 'elephant', side: RED, hidden: false };
  pseudo = X.FlipRules.jieqiPseudoMoves(board, 5, 2);
  assert(pseudo.some((m) => m.to.row === 3 && m.to.col === 0) && pseudo.some((m) => m.to.row === 3 && m.to.col === 4), '揭棋明相可以过河');

  // 暗子按原位棋型参与将军
  board = empty();
  board[0][4] = { type: 'general', side: BLACK, hidden: false };
  board[9][3] = { type: 'general', side: RED, hidden: false };
  board[0][0] = { type: 'pawn', side: RED, hidden: true, moveAs: 'rook' };
  assert(X.FlipRules.isJieqiInCheck(board, BLACK), '揭棋暗车按原位车型攻击黑将');
  board[0][0] = { type: 'pawn', side: RED, hidden: false };
  assert(!X.FlipRules.isJieqiInCheck(board, BLACK), '翻开后恢复真实兵型，不再将军');

  // 不能走出让己方被暗子将军的棋
  board = empty();
  board[9][4] = { type: 'general', side: RED, hidden: false };
  board[0][3] = { type: 'general', side: BLACK, hidden: false };
  board[7][4] = { type: 'pawn', side: BLACK, hidden: true, moveAs: 'rook' };
  board[8][4] = { type: 'rook', side: RED, hidden: false };
  const safeMoves = X.FlipRules.jieqiLegalMovesFrom(board, 8, 4);
  assert(!safeMoves.some((m) => m.to.row === 8 && m.to.col === 3), '揭棋合法着法过滤：移开挡箭牌会暴露在暗车火力下');
  assert(safeMoves.some((m) => m.to.row === 7 && m.to.col === 4), '揭棋合法着法过滤：仍可吃掉暗着的攻击子');

  // 暗子走一步后翻开真实身份
  const hiddenPawn = game.board[6][0];
  assert(hiddenPawn.hidden === true && hiddenPawn.moveAs === 'pawn', '初始红方 6,0 暗子的原位棋型为兵');
  const revealMove = game.play({ row: 6, col: 0 }, { row: 5, col: 0 });
  assert(revealMove.ok && revealMove.move.revealed === true && revealMove.move.piece.hidden === false, '揭棋暗子移动后翻开');
  assert(game.board[5][0].hidden === false && game.board[5][0].type === hiddenPawn.type && game.board[6][0] === null, '暗子落在新位后露出真实棋种');
  assert(game.history[0].notation.startsWith('揭·') && game.turn === BLACK, '揭棋记谱带“揭·”且走后换手');
  assert(game.undo() && game.board[6][0].hidden === true && game.board[6][0].type === hiddenPawn.type && game.turn === RED, '悔棋重新盖住并还原真实棋种');

  const masked = X.FlipRules.publicBoard(game.board, 'jieqi');
  assert(masked[6][0].hidden === true && masked[6][0].type === null && masked[6][0].moveAs === 'pawn' && masked[6][0].side === RED, '揭棋联网快照隐藏真实棋种、保留原位棋型与阵营');
  assert(masked[9][4].type === 'general' && !masked[9][4].hidden, '揭棋快照保留明着的将帅');
  assert(signatureForMasked(X.FlipRules.jieqiLegalMovesFrom(masked, 6, 0)) === signatureForMasked(X.FlipRules.jieqiLegalMovesFrom(game.board, 6, 0)), '对脱敏快照仍能计算暗子的合法着法');
  const maskedPick = AI.chooseMove(game, RED);
  assert(Boolean(maskedPick) && game.getLegalMoves(RED).some((m) => m.from.row === maskedPick.from.row && m.from.col === maskedPick.from.col
    && m.to.row === maskedPick.to.row && m.to.col === maskedPick.to.col), '揭棋 AI 从当前合法着法集合中选择');
}

function signatureForMasked(moves) {
  return moves.map((m) => `${m.from.row},${m.from.col}>${m.to.row},${m.to.col}`).sort().join('|');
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

/* ------------------------------ 人机强度 ------------------------------ */

section('人机强度：简单 / 普通 / 困难');
{
  const same = (a, b) => Boolean(a && b) && a.from.row === b.from.row && a.from.col === b.from.col
    && a.to.row === b.to.row && a.to.col === b.to.col;
  assert(AI.DEFAULT_LEVEL === 'normal' && AI.DEFAULT_LEVEL === AI.LEVELS.NORMAL, '人机强度默认是普通');
  assert(AI.LEVEL_ORDER.join(',') === 'easy,normal,hard', '人机提供简单/普通/困难三档');
  assert(AI.DIFFICULTY_META.easy.label === '简单' && AI.DIFFICULTY_META.normal.label === '普通'
    && AI.DIFFICULTY_META.hard.label === '困难', '三档强度的中文名称正确');
  assert(AI.DIFFICULTY_META.hard.desc.includes('Alpha-Beta') && AI.DIFFICULTY_META.easy.desc.includes('随机'), '难度说明准确描述不同策略');
  assert(AI.normalizeLevel('unknown') === 'normal' && AI.normalizeLevel('hard') === 'hard', '未知强度回退普通，已知强度保留');

  const game = new Game();
  game.play({ row: 7, col: 7 }, { row: 7, col: 4 });
  const legal = game.getLegalMoves(BLACK);
  for (const level of AI.LEVEL_ORDER) {
    let pick = null;
    for (let i = 0; i < 8; i += 1) {
      const candidate = AI.chooseMove(game, BLACK, level);
      assert(Boolean(candidate) && legal.some((m) => same(m, candidate)), `人机 ${level} 第 ${i + 1} 次给出的着法必须合法`);
      pick = candidate;
    }
    assert(Boolean(pick), `人机 ${level} 可给出着法`);
  }

  // 经典陷阱：黑车吃红兵后会被红车反吃；普通贪心只看一步，困难 Alpha-Beta 应躲开
  const trap = new Game();
  trap.board = position([
    [0, 4, 'general', BLACK], [9, 4, 'general', RED], [5, 4, 'pawn', BLACK],
    [0, 0, 'rook', BLACK], [1, 0, 'pawn', RED], [1, 3, 'rook', RED],
  ]);
  trap.turn = BLACK;
  trap.status = 'playing';
  trap.winner = null;
  trap.endReason = null;
  trap.history = [];
  trap.lastMove = null;
  trap.inCheck = Rules.isInCheck(trap.board, BLACK, 'normal');
  assert(trap.getLegalMoves(BLACK).some((m) => m.from.row === 0 && m.from.col === 0 && m.to.row === 1 && m.to.col === 0), '陷阱局面：黑车可以吃兵');
  const greedyTrap = AI.chooseMove(trap, BLACK, 'normal');
  assert(greedyTrap && greedyTrap.to.row === 1 && greedyTrap.to.col === 0 && greedyTrap.captured && greedyTrap.captured.type === 'pawn', '普通难度贪心一步会吃掉陷阱兵');
  const hardTrap = AI.chooseMove(trap, BLACK, 'hard');
  assert(Boolean(hardTrap) && !(hardTrap.to.row === 1 && hardTrap.to.col === 0), '困难难度会算到红车反吃，避开陷阱兵');
  assert(trap.getLegalMoves(BLACK).some((m) => same(m, hardTrap)), '困难难度的躲陷阱着法也合法');

  // 翻棋三种强度都从合法动作中选（不抛错）
  for (const variant of ['packed', 'jieqi']) {
    const flipGame = X.createGame({ variant });
    const flipLegal = flipGame.getLegalMoves(RED);
    for (const level of AI.LEVEL_ORDER) {
      const pick = AI.chooseMove(flipGame, RED, level);
      assert(Boolean(pick) && flipLegal.some((m) => same(m, pick)), `${variant} 翻棋的 ${level} 人机着法合法`);
    }
  }

  const started = Date.now();
  const hardPick = AI.chooseMove(game, BLACK, 'hard');
  const searchMs = Date.now() - started;
  assert(Boolean(hardPick) && searchMs < 4000, `困难搜索应快速完成（实际 ${searchMs}ms）`);
  console.log(`  困难 AI 在开局中局搜索耗时约 ${searchMs}ms（预算 ${AI.SEARCH_BUDGET_MS}ms）`);
}

/* ------------------------------ 汇总 ------------------------------ */

console.log(`\n通过 ${passed} 项断言，失败 ${failures.length} 项。`);
if (failures.length > 0) {
  console.error('失败列表：');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('全部冒烟测试通过 ✅');
