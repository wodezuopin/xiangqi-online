'use strict';

/*
 * 联网服务端集成测试：房间创建/加入、SSE 推送、服务端规则校验、
 * 重复请求幂等、观战、聊天、认输、再来一局、断线状态。
 * 运行：node tests/server-test.js
 */
const assert = require('node:assert/strict');
const { createServer } = require('../server/index.js');

const passed = [];
const failed = [];

function check(name, condition, extra = '') {
  if (condition) passed.push(name);
  else failed.push(`${name}${extra ? ` — ${extra}` : ''}`);
}

function openStream(port, code, creds) {
  const controller = new AbortController();
  const events = [];
  let waiters = [];
  let cursor = 0;
  let closed = false;

  const started = (async () => {
    const url = `http://127.0.0.1:${port}/api/rooms/${code}/stream?playerId=${encodeURIComponent(creds.playerId)}&token=${encodeURIComponent(creds.token)}`;
    const res = await fetch(url, { signal: controller.signal });
    assert.equal(res.status, 200, 'SSE 应返回 200');
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index;
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const chunk = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            let event = 'message';
            let data = '';
            for (const line of chunk.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data += line.slice(5).trim();
            }
            if (event !== 'room' || !data) continue;
            let room;
            try {
              room = JSON.parse(data);
            } catch {
              continue;
            }
            events.push(room);
            for (const waiter of [...waiters]) {
              if (!waiter.pred(room)) continue;
              waiters = waiters.filter((w) => w !== waiter);
              clearTimeout(waiter.timer);
              cursor = Math.max(cursor, events.indexOf(room) + 1);
              waiter.resolve(room);
            }
          }
        }
      } catch (error) {
        if (error.name !== 'AbortError') console.error('[stream]', error);
      }
    })();
  })();

  return {
    events,
    started,
    waitNext(pred, timeout = 4000) {
      for (let i = cursor; i < events.length; i += 1) {
        if (pred(events[i])) {
          cursor = i + 1;
          return Promise.resolve(events[i]);
        }
      }
      return new Promise((resolve, reject) => {
        const waiter = { pred, resolve, timer: null };
        waiter.timer = setTimeout(() => {
          waiters = waiters.filter((w) => w !== waiter);
          reject(new Error('等待 SSE 房间事件超时'));
        }, timeout);
        waiters.push(waiter);
      });
    },
    close() {
      if (closed) return;
      closed = true;
      controller.abort();
    },
  };
}

(async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const streams = [];

  async function post(path, body) {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  function credsOf(data) {
    return { playerId: data.playerId, token: data.token };
  }

  function open(code, creds) {
    const stream = openStream(port, code, creds);
    streams.push(stream);
    return stream;
  }

  try {
    /* ---------- 静态资源 ---------- */
    const home = await fetch(`${base}/`);
    const html = await home.text();
    check('首页可访问', home.status === 200 && html.includes('中国象棋'));
    check('入口脚本已引用', html.includes('src/online.js') && html.includes('src/main.js'));
    const js = await fetch(`${base}/src/online.js`);
    check('静态 JS 可访问', js.status === 200 && /javascript/.test(js.headers.get('content-type') || ''));
    const blocked = await fetch(`${base}/server/rooms.js`);
    check('服务端源码不被静态暴露', blocked.status === 404);
    const blockedPkg = await fetch(`${base}/package.json`);
    check('package.json 不被暴露', blockedPkg.status === 404);
    const traversal = await fetch(`${base}/..%2f..%2fWindows%2fwin.ini`);
    check('路径穿越被拒绝', traversal.status === 404 || traversal.status === 403);

    /* ---------- 创建房间 ---------- */
    const badRoom = await fetch(`${base}/api/rooms/ZZZZZ/join`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '甲' }),
    });
    check('加入不存在的房间返回 404', badRoom.status === 404);

    const created = await post('/api/rooms', { name: '红方小明' });
    check('创建房间返回 201', created.status === 201 && created.data.ok === true);
    const code = created.data.roomId;
    const red = created.data;
    check('房间号为 5 位大写字母数字', /^[A-Z0-9]{5}$/.test(code));
    check('创建者执红', red.color === 'red' && red.role === 'player');
    check('创建者获得高熵凭证', typeof red.token === 'string' && red.token.length >= 24);
    check('初始棋盘完整', red.room.game.board.flat().filter(Boolean).length === 32);
    check('初始等待对手', red.room.started === false && red.room.players.length === 1);
    check('房间状态不泄露 token', !JSON.stringify(red.room).includes(red.token));

    const redStream = open(code, credsOf(red));
    await redStream.started;
    const redOnline = await redStream.waitNext((room) => room.players[0] && room.players[0].online === true);
    check('SSE 推送红方在线', redOnline.players[0].online === true);

    const waitingMove = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 9, col: 0 }, to: { row: 8, col: 0 },
    });
    check('对手未到不能走棋', waitingMove.status === 409 && waitingMove.data.code === 'waiting');

    /* ---------- 加入与在线状态 ---------- */
    const joined = await post(`/api/rooms/${code}/join`, { name: '黑方小红' });
    check('第二位玩家加入并执黑', joined.status === 200 && joined.data.color === 'black' && joined.data.role === 'player');
    const black = joined.data;
    check('加入响应声明对局开始', black.room.started === true);
    check('加入响应不泄露任何 token', !JSON.stringify(black.room).includes(black.token) && !JSON.stringify(black.room).includes(red.token));

    const blackStream = open(code, credsOf(black));
    await blackStream.started;
    const allOnline = await redStream.waitNext(
      (room) => room.players.length === 2 && room.players.every((player) => player.online),
    );
    check('双方在线状态广播给红方', allOnline.players.every((player) => player.online));
    await blackStream.waitNext((room) => room.players.every((player) => player.online));

    const third = await post(`/api/rooms/${code}/join`, { name: '路过的观众' });
    check('第三人自动成为观战者', third.status === 200 && third.data.role === 'spectator' && third.data.color === null && third.data.spectator === true);
    const spectator = third.data;
    const specStream = open(code, credsOf(spectator));
    await specStream.started;
    await specStream.waitNext((room) => room.spectators.length === 1);

    /* ---------- 服务端规则校验 ---------- */
    const illegal = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 9, col: 0 }, to: { row: 0, col: 8 },
    });
    check('非法着法被服务端拒绝', illegal.status === 409 && illegal.data.ok === false);
    const wrongTurn = await post(`/api/rooms/${code}/move`, {
      ...credsOf(black), from: { row: 0, col: 1 }, to: { row: 2, col: 2 },
    });
    check('非本方回合走棋被拒绝', wrongTurn.status === 409 && wrongTurn.data.code === 'not-your-turn');
    const badCoords = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 12, col: 0 }, to: { row: 8, col: 0 },
    });
    check('越界坐标被拒绝', badCoords.status === 400);
    const spectatorMove = await post(`/api/rooms/${code}/move`, {
      ...credsOf(spectator), from: { row: 9, col: 0 }, to: { row: 8, col: 0 },
    });
    check('观战者不能走棋', spectatorMove.status === 409 && spectatorMove.data.code === 'spectator');
    const badToken = await post(`/api/rooms/${code}/move`, {
      playerId: red.playerId, token: 'not-the-token', from: { row: 9, col: 0 }, to: { row: 8, col: 0 },
    });
    check('伪造凭证被拒绝', badToken.status === 401);
    const stateWrong = await fetch(`${base}/api/rooms/${code}/state?playerId=${red.playerId}&token=bad`);
    check('状态接口校验凭证', stateWrong.status === 401);

    /* ---------- 合法走子与广播 ---------- */
    const moveId = 'red-move-1';
    const firstMove = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 7, col: 1 }, to: { row: 7, col: 4 }, clientMoveId: moveId,
    });
    check('红方合法着法被接受', firstMove.status === 200 && firstMove.data.ok === true);
    check('着法写入历史', firstMove.data.room.game.history.length === 1);
    check('轮到黑方', firstMove.data.room.game.turn === 'black');
    check('着法带中文记谱', typeof firstMove.data.room.game.history[0].notation === 'string' && firstMove.data.room.game.history[0].notation.length > 0);
    check('广播棋谱不包含整盘快照', !('snapshot' in firstMove.data.room.game.history[0]));
    check('最后一步记录完整', firstMove.data.room.game.lastMove.to.row === 7
      && firstMove.data.room.game.lastMove.to.col === 4
      && firstMove.data.room.game.lastMove.piece.type === 'cannon');

    const blackSawMove = await blackStream.waitNext((room) => room.game.history.length === 1);
    check('黑方通过 SSE 收到红方着法', blackSawMove.game.history[0].notation === firstMove.data.room.game.history[0].notation);
    const specSawMove = await specStream.waitNext((room) => room.game.history.length === 1);
    check('观战者通过 SSE 收到着法', specSawMove.game.history.length === 1);

    const duplicate = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 7, col: 1 }, to: { row: 7, col: 4 }, clientMoveId: moveId,
    });
    check('重复提交同一着法保持幂等', duplicate.status === 200 && duplicate.data.duplicate === true && duplicate.data.room.game.history.length === 1);

    const reply = await post(`/api/rooms/${code}/move`, {
      ...credsOf(black), from: { row: 0, col: 1 }, to: { row: 2, col: 2 }, clientMoveId: 'black-1',
    });
    check('黑方走马被接受', reply.status === 200 && reply.data.room.game.history.length === 2 && reply.data.room.game.turn === 'red');
    await redStream.waitNext((room) => room.game.history.length === 2);

    /* ---------- 聊天 ---------- */
    const chat1 = await post(`/api/rooms/${code}/chat`, { ...credsOf(red), text: '  你好，承让！  ' });
    check('红方发送聊天成功', chat1.status === 200 && chat1.data.ok === true);
    const chatSeen = await blackStream.waitNext(
      (room) => room.chat.some((message) => !message.system && message.text === '你好，承让！'),
    );
    const chatMessage = chatSeen.chat.find((message) => !message.system);
    check('聊天广播保留姓名与阵营', chatMessage.name === '红方小明' && chatMessage.color === 'red' && chatMessage.playerId === red.playerId);
    check('聊天广播不泄露 token', !JSON.stringify(chatSeen).includes(red.token));
    const chatImmediate = await post(`/api/rooms/${code}/chat`, { ...credsOf(red), text: '再发一条' });
    check('聊天冷却生效', chatImmediate.status === 400 && chatImmediate.data.code === 'too-fast');
    await new Promise((resolve) => setTimeout(resolve, 380));
    const chatEmpty = await post(`/api/rooms/${code}/chat`, { ...credsOf(red), text: '    ' });
    check('空白聊天被拒绝', chatEmpty.status === 400 && chatEmpty.data.code === 'empty');
    const chatSpec = await post(`/api/rooms/${code}/chat`, { ...credsOf(spectator), text: '<script>alert(1)</script>' });
    check('观战者可以聊天', chatSpec.status === 200);
    const specSawChat = await specStream.waitNext(
      (room) => room.chat.some((message) => message.text === '<script>alert(1)</script>'),
    );
    check('聊天原文按纯文本广播', specSawChat.chat[specSawChat.chat.length - 1].role === 'spectator');
    const longText = '长'.repeat(500);
    await new Promise((resolve) => setTimeout(resolve, 380));
    const chatLong = await post(`/api/rooms/${code}/chat`, { ...credsOf(black), text: longText });
    check('超长聊天被截断', chatLong.status === 200);
    const longSeen = await redStream.waitNext(
      (room) => room.chat.some((message) => message.text.startsWith('长长长长')),
    );
    check('截断后的消息长度为 300', longSeen.chat[longSeen.chat.length - 1].text.length === 300);

    /* ---------- 认输、再来一局 ---------- */
    const rematchBeforeOver = await post(`/api/rooms/${code}/rematch`, credsOf(red));
    check('对局未结束不能重开', rematchBeforeOver.status === 409);
    const resign = await post(`/api/rooms/${code}/resign`, credsOf(black));
    check('认输结束对局并判对方胜', resign.status === 200
      && resign.data.room.game.status === 'over'
      && resign.data.room.game.winner === 'red'
      && resign.data.room.game.endReason === 'resign');
    const overSeen = await redStream.waitNext((room) => room.game.status === 'over');
    check('结束状态广播到红方', overSeen.game.winner === 'red');
    const afterOver = await post(`/api/rooms/${code}/move`, {
      ...credsOf(red), from: { row: 9, col: 0 }, to: { row: 8, col: 0 },
    });
    check('对局结束后不能再走棋', afterOver.status === 409 && afterOver.data.code === 'game-over');
    const specRematch = await post(`/api/rooms/${code}/rematch`, credsOf(spectator));
    check('观战者不能发起重开', specRematch.status === 409);
    const specResign = await post(`/api/rooms/${code}/resign`, credsOf(spectator));
    check('观战者不能认输', specResign.status === 409);

    const rematch = await post(`/api/rooms/${code}/rematch`, credsOf(red));
    check('再来一局重置棋盘', rematch.status === 200
      && rematch.data.room.game.history.length === 0
      && rematch.data.room.game.turn === 'red'
      && rematch.data.room.game.status === 'playing'
      && rematch.data.room.game.lastMove === null
      && rematch.data.room.game.board.flat().filter(Boolean).length === 32);
    const resetSeen = await blackStream.waitNext((room) => room.game.status === 'playing' && room.game.history.length === 0);
    check('重开后的初始局面广播给黑方', resetSeen.game.winner === null);
    const redResign = await post(`/api/rooms/${code}/resign`, credsOf(red));
    check('红方认输则黑方胜', redResign.status === 200 && redResign.data.room.game.winner === 'black');

    /* ---------- 断线与离开 ---------- */
    specStream.close();
    const specOffline = await redStream.waitNext(
      (room) => room.spectators.length === 1 && room.spectators[0].online === false,
    );
    check('观战者断开连接后状态更新', specOffline.spectators[0].online === false);
    const left = await post(`/api/rooms/${code}/leave`, credsOf(black));
    check('离开房间请求成功', left.status === 200 && left.data.ok === true);
    const seatOpen = await redStream.waitNext(
      (room) => room.players.length === 1 && !room.players.some((player) => player.color === 'black'),
    );
    check('主动离开后释放座位并广播', seatOpen.started === false && seatOpen.players.length === 1);
    const replacement = await post(`/api/rooms/${code}/join`, { name: '新黑方' });
    check('空出的黑方座位可由新玩家补上', replacement.status === 200
      && replacement.data.color === 'black' && replacement.data.role === 'player' && replacement.data.room.started === true);

    /* ---------- 服务器重启场景：重新加入 ---------- */
    const rejoin = await post(`/api/rooms/${code}/rejoin`, credsOf(red));
    check('凭证可用于重新加入', rejoin.status === 200 && rejoin.data.role === 'player' && rejoin.data.color === 'red');
    const stolen = await post(`/api/rooms/${code}/rejoin`, { playerId: red.playerId, token: 'x'.repeat(36) });
    check('错误凭证无法重新加入', stolen.status === 401);
    const longName = await post('/api/rooms', { name: '超长昵称超长昵称超长昵称超长昵称超长昵称' });
    check('昵称被限制在 12 字以内', longName.status === 201 && longName.data.name.length === 12);

    /* ---------- 规则模式：神兵觉醒 ---------- */
    const specialCreated = await post('/api/rooms', { name: '神兵房主', variant: 'special' });
    const specialCode = specialCreated.data.roomId;
    const specialRed = specialCreated.data;
    check('创建房间可选择特殊模式', specialCreated.status === 201
      && specialCreated.data.room.game.variant === 'special'
      && specialCreated.data.room.variant === 'special');
    check('创建快照不泄露令牌与非法字段', specialCreated.status === 201
      && !JSON.stringify(specialCreated.data.room).includes(specialRed.token)
      && specialCreated.data.room.game.variant === 'special');

    const specialJoined = await post(`/api/rooms/${specialCode}/join`, { name: '神兵黑方' });
    const specialBlack = specialJoined.data;
    check('加入方自动沿用房间的特殊规则', specialJoined.status === 200
      && specialJoined.data.room.game.variant === 'special'
      && specialJoined.data.room.variant === 'special'
      && specialJoined.data.color === 'black');

    const specialRedStream = open(specialCode, credsOf(specialRed));
    const specialBlackStream = open(specialCode, credsOf(specialBlack));
    await specialRedStream.started;
    await specialBlackStream.started;
    await specialRedStream.waitNext((room) => room.players.length === 2);
    await specialBlackStream.waitNext((room) => room.players.length === 2);

    const specialMove = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: { row: 6, col: 0 }, to: { row: 6, col: 1 }, clientMoveId: 'special-red-1',
    });
    const specialEntry = specialMove.data.room && specialMove.data.room.game.history.slice(-1)[0];
    check('服务端接受特殊模式下的未过河兵横走', specialMove.status === 200 && specialMove.data.ok === true
      && specialEntry && specialEntry.move.from.row === 6 && specialEntry.move.from.col === 0
      && specialEntry.move.to.row === 6 && specialEntry.move.to.col === 1
      && specialMove.data.room.game.turn === 'black'
      && specialMove.data.room.game.variant === 'special');
    check('特殊着法的特性写入棋盘快照', Boolean(specialEntry && specialEntry.trait)
      && specialEntry.trait.name === '狂战之兵' && specialEntry.trait.triggered === true);

    const specialSeenByBlack = await specialBlackStream.waitNext((room) => room.game.history.length === 1);
    check('SSE 广播保留特殊规则与特性', specialSeenByBlack.game.variant === 'special'
      && specialSeenByBlack.game.history[0].trait
      && specialSeenByBlack.game.history[0].trait.name === '狂战之兵'
      && specialSeenByBlack.game.history[0].trait.triggered === true);
    await specialRedStream.waitNext((room) => room.game.history.length === 1);

    const specialReply = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialBlack), from: { row: 3, col: 0 }, to: { row: 3, col: 1 }, clientMoveId: 'special-black-1',
    });
    const specialReplyEntry = specialReply.data.room && specialReply.data.room.game.history.slice(-1)[0];
    check('黑方同样可用特殊走法且带特性', specialReply.status === 200
      && specialReplyEntry && specialReplyEntry.trait && specialReplyEntry.trait.triggered === true
      && specialReply.data.room.game.turn === 'red');
    await specialRedStream.waitNext((room) => room.game.history.length === 2);
    await specialBlackStream.waitNext((room) => room.game.history.length === 2);

    // 对照：相同坐标在正常模式里必须继续被拒绝
    const normalCreated = await post('/api/rooms', { name: '正常房主' });
    const normalJoined = await post(`/api/rooms/${normalCreated.data.roomId}/join`, { name: '正常黑方' });
    check('正常模式房间默认 normal', normalCreated.status === 201
      && normalCreated.data.room.game.variant === 'normal'
      && normalJoined.data.room.game.variant === 'normal');
    const normalRejected = await post(`/api/rooms/${normalCreated.data.roomId}/move`, {
      ...credsOf(normalCreated.data), from: { row: 6, col: 0 }, to: { row: 6, col: 1 },
      clientMoveId: 'normal-rejected-1',
    });
    check('正常模式仍然拒绝未过河兵横走', normalRejected.status === 409
      && normalRejected.data.ok === false && normalRejected.data.code === 'illegal'
      && normalRejected.data.room === undefined);
    const fallbackVariant = await post('/api/rooms', { name: '未知模式', variant: 'anything-else' });
    check('非法规则值安全回退到 normal', fallbackVariant.status === 201
      && fallbackVariant.data.room.game.variant === 'normal'
      && fallbackVariant.data.room.variant === 'normal');

    const specialResign = await post(`/api/rooms/${specialCode}/resign`, credsOf(specialBlack));
    check('特殊房间正常结算认输', specialResign.status === 200
      && specialResign.data.room.game.winner === 'red'
      && specialResign.data.room.game.endReason === 'resign');
    const specialRematch = await post(`/api/rooms/${specialCode}/rematch`, credsOf(specialRed));
    check('再来一局保留特殊模式并重置棋盘', specialRematch.status === 200
      && specialRematch.data.room.game.variant === 'special'
      && specialRematch.data.room.variant === 'special'
      && specialRematch.data.room.game.history.length === 0
      && specialRematch.data.room.game.turn === 'red'
      && specialRematch.data.room.game.board.flat().filter(Boolean).length === 32);
    const specialAgain = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: { row: 6, col: 4 }, to: { row: 6, col: 5 }, clientMoveId: 'special-red-again',
    });
    check('重开后的特殊房间仍接受觉醒走法', specialAgain.status === 200
      && specialAgain.data.room.game.history[0].trait
      && specialAgain.data.room.game.history[0].trait.triggered === true);
    const specialState = await fetch(`${base}/api/rooms/${specialCode}/state?playerId=${specialRed.playerId}&token=${specialRed.token}`);
    const specialStateData = await specialState.json();
    check('状态接口也返回规则和特性', specialState.status === 200
      && specialStateData.room.game.variant === 'special'
      && specialStateData.room.game.history[0].trait.name === '狂战之兵');

    /* ---------- 输入健壮性 ---------- */
    const malformed = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    check('非法 JSON 返回 400 而不是崩溃', malformed.status === 400);
    const stillAlive = await fetch(`${base}/api/rooms/${code}/state?playerId=${red.playerId}&token=${red.token}`);
    const aliveData = await stillAlive.json();
    check('畸形请求之后服务仍可用', stillAlive.status === 200 && aliveData.room.id === code);
  } catch (error) {
    failed.push(`未捕获异常：${error.stack || error.message}`);
  } finally {
    for (const stream of streams) stream.close();
    await new Promise((resolve) => server.close(resolve));
    if (server.manager.cleanupTimer) clearInterval(server.manager.cleanupTimer);
  }

  console.log(`\n联网服务端测试：${passed.length} 项通过，${failed.length} 项失败`);
  if (failed.length) {
    for (const item of failed) console.log('  ✗', item);
    process.exitCode = 1;
  }
})();
