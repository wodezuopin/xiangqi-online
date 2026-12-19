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
