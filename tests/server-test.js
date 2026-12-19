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

    /* ---------- 特殊模式：纯视觉特效，走法不变 ---------- */
    const specialCreated = await post('/api/rooms', { name: '神兵房主', variant: 'special' });
    const specialCode = specialCreated.data.roomId;
    const specialRed = specialCreated.data;
    check('创建房间可选择特殊模式', specialCreated.status === 201
      && specialCreated.data.room.game.variant === 'special'
      && specialCreated.data.room.variant === 'special'
      && !JSON.stringify(specialCreated.data.room).includes(specialRed.token));

    const specialJoined = await post(`/api/rooms/${specialCode}/join`, { name: '神兵黑方' });
    const specialBlack = specialJoined.data;
    check('加入方自动沿用特殊模式', specialJoined.status === 200
      && specialJoined.data.room.game.variant === 'special'
      && specialJoined.data.room.variant === 'special'
      && specialJoined.data.color === 'black');
    const specialSpectator = await post(`/api/rooms/${specialCode}/join`, { name: '翻棋观众' });

    const specialRedStream = open(specialCode, credsOf(specialRed));
    const specialBlackStream = open(specialCode, credsOf(specialBlack));
    await specialRedStream.started;
    await specialBlackStream.started;
    await specialRedStream.waitNext((room) => room.players.length === 2 && room.players.every((p) => p.online));
    await specialBlackStream.waitNext((room) => room.players.length === 2 && room.players.every((p) => p.online));

    const rejectedOldSpecialMove = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: { row: 6, col: 0 }, to: { row: 6, col: 1 }, clientMoveId: 'special-red-old-1',
    });
    check('特殊模式不再允许未过河兵横走', rejectedOldSpecialMove.status === 409
      && rejectedOldSpecialMove.data.ok === false && rejectedOldSpecialMove.data.code === 'illegal');

    const specialMove = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: { row: 6, col: 0 }, to: { row: 5, col: 0 }, clientMoveId: 'special-red-1',
    });
    const specialEntry = specialMove.data.room && specialMove.data.room.game.history.slice(-1)[0];
    check('特殊模式接受标准兵前进着法', specialMove.status === 200 && specialMove.data.ok === true
      && specialEntry && specialEntry.move.from.row === 6 && specialEntry.move.to.row === 5
      && specialEntry.move.to.col === 0 && specialMove.data.room.game.turn === 'black'
      && specialMove.data.room.game.variant === 'special');
    check('标准着法的视觉特效描述写入快照', Boolean(specialEntry && specialEntry.trait)
      && specialEntry.trait.name === '狂战之兵' && specialEntry.trait.triggered === false
      && specialEntry.trait.visualOnly === true);
    const specialSeenByBlack = await specialBlackStream.waitNext((room) => room.game.history.length === 1);
    check('SSE 广播保留特效模式与视觉描述', specialSeenByBlack.game.variant === 'special'
      && specialSeenByBlack.game.history[0].trait
      && specialSeenByBlack.game.history[0].trait.name === '狂战之兵'
      && specialSeenByBlack.game.history[0].trait.triggered === false);
    await specialRedStream.waitNext((room) => room.game.history.length === 1);

    const specialReply = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialBlack), from: { row: 3, col: 0 }, to: { row: 4, col: 0 }, clientMoveId: 'special-black-1',
    });
    check('黑方在特殊模式同样按标准走法落子', specialReply.status === 200
      && specialReply.data.room.game.history[1].trait
      && specialReply.data.room.game.history[1].trait.name === '狂战之兵'
      && specialReply.data.room.game.turn === 'red');
    await specialRedStream.waitNext((room) => room.game.history.length === 2);
    await specialBlackStream.waitNext((room) => room.game.history.length === 2);

    // 对照：相同坐标在正常模式也被拒绝；非法 variant 回退 normal
    const normalCreated = await post('/api/rooms', { name: '正常房主' });
    const normalJoined = await post(`/api/rooms/${normalCreated.data.roomId}/join`, { name: '正常黑方' });
    check('正常模式房间默认 normal', normalCreated.status === 201
      && normalCreated.data.room.game.variant === 'normal'
      && normalJoined.data.room.game.variant === 'normal');
    const normalRejected = await post(`/api/rooms/${normalCreated.data.roomId}/move`, {
      ...credsOf(normalCreated.data), from: { row: 6, col: 0 }, to: { row: 6, col: 1 },
      clientMoveId: 'normal-rejected-1',
    });
    check('正常模式仍然拒绝未过河兵横走', normalRejected.status === 409 && normalRejected.data.code === 'illegal');
    const fallbackVariant = await post('/api/rooms', { name: '未知模式', variant: 'anything-else' });
    check('非法规则值安全回退到 normal', fallbackVariant.status === 201
      && fallbackVariant.data.room.game.variant === 'normal' && fallbackVariant.data.room.variant === 'normal');

    /* ---------- 联网双方同意的模式更换 ---------- */
    const spRoomState = () => server.manager.get(specialCode);
    const spectatorPropose = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialSpectator.data), variant: 'packed',
    });
    check('观战者不能申请更换模式', spectatorPropose.status === 409 && spectatorPropose.data.code === 'spectator',
      `status=${spectatorPropose.status} body=${JSON.stringify(spectatorPropose.data).slice(0, 300)}`);
    const invalidProposal = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialRed), variant: 'alien-rule',
    });
    check('未知玩法不能作为更换申请', invalidProposal.status === 409 && invalidProposal.data.code === 'bad-variant');

    const proposePacked = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialRed), variant: 'packed',
    });
    const proposalPacked = proposePacked.data.room && proposePacked.data.room.modeProposal;
    check('发起更换模式仅进入待同意状态，不立即改局', proposePacked.status === 200
      && proposalPacked && proposalPacked.variant === 'packed'
      && proposalPacked.by === specialRed.playerId && proposalPacked.byName === '神兵房主'
      && proposePacked.data.room.game.variant === 'special'
      && proposePacked.data.room.game.history.length === 2);
    await specialRedStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalPacked.id);
    await specialBlackStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalPacked.id);
    const selfAccept = await post(`/api/rooms/${specialCode}/respond-mode`, {
      ...credsOf(specialRed), proposalId: proposalPacked.id, accept: true,
    });
    check('申请人不能自己同意自己的申请', selfAccept.status === 409 && selfAccept.data.code === 'self-respond');
    const staleAccept = await post(`/api/rooms/${specialCode}/respond-mode`, {
      ...credsOf(specialBlack), proposalId: 'not-the-current-proposal', accept: true,
    });
    check('过期的更换申请不能被执行', staleAccept.status === 409 && staleAccept.data.code === 'stale-proposal');
    const rejectPacked = await post(`/api/rooms/${specialCode}/respond-mode`, {
      ...credsOf(specialBlack), proposalId: proposalPacked.id, accept: false,
    });
    check('对手拒绝后模式不变且申请清除', rejectPacked.status === 200
      && rejectPacked.data.room.modeProposal === null
      && rejectPacked.data.room.game.variant === 'special'
      && rejectPacked.data.room.game.history.length === 2);
    await specialRedStream.waitNext((room) => room.modeProposal === null);
    await specialBlackStream.waitNext((room) => room.modeProposal === null);

    const proposePackedAgain = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialRed), variant: 'packed',
    });
    const proposalAgain = proposePackedAgain.data.room.modeProposal;
    await specialRedStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalAgain.id);
    await specialBlackStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalAgain.id);
    const acceptPacked = await post(`/api/rooms/${specialCode}/respond-mode`, {
      ...credsOf(specialBlack), proposalId: proposalAgain.id, accept: true,
    });
    const packedSnapshot = acceptPacked.data.room;
    check('双方同意后才切换模式并重新开局', acceptPacked.status === 200
      && packedSnapshot.variant === 'packed' && packedSnapshot.game.variant === 'packed'
      && packedSnapshot.game.history.length === 0 && packedSnapshot.game.turn === 'red'
      && packedSnapshot.modeProposal === null
      && packedSnapshot.chat.slice(-1)[0].system && packedSnapshot.chat.slice(-1)[0].text.includes('同意了更换模式'));
    check('切换到密排暗棋后棋盘变为 4×8 全暗', packedSnapshot.game.board.length === 4
      && packedSnapshot.game.board.every((row) => row.length === 8)
      && packedSnapshot.game.board.flat().filter(Boolean).length === 32
      && packedSnapshot.game.board.flat().every((p) => p.hidden === true && p.type === null && p.side === null));
    await specialRedStream.waitNext((room) => room.variant === 'packed' && room.game.history.length === 0);
    await specialBlackStream.waitNext((room) => room.variant === 'packed' && room.game.history.length === 0);

    const sameModeProposal = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialRed), variant: 'packed',
    });
    check('不能申请切换到当前已经使用的模式', sameModeProposal.status === 409 && sameModeProposal.data.code === 'same-mode');

    const packedFlipRed = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: { row: 0, col: 0 }, to: { row: 0, col: 0 }, clientMoveId: 'packed-red-flip-1',
    });
    const packedFlipEntry = packedFlipRed.data.room && packedFlipRed.data.room.game.history[0];
    check('密排房间接受翻子且返回真实身份', packedFlipRed.status === 200 && packedFlipEntry
      && packedFlipEntry.move.flip === true && packedFlipEntry.move.piece.hidden === false
      && typeof packedFlipEntry.move.piece.type === 'string'
      && packedFlipRed.data.room.game.turn === 'black');
    check('密排快照只公开已翻开的格子，其余仍脱敏', (() => {
      const cells = packedFlipRed.data.room.game.board.flat().filter(Boolean);
      const opened = packedFlipRed.data.room.game.board[0][0];
      const concealed = cells.filter((p) => p.hidden);
      return opened && opened.hidden === false && typeof opened.type === 'string'
        && concealed.length === 31 && concealed.every((p) => p.type === null && p.side === null);
    })());
    await specialRedStream.waitNext((room) => room.game.history.length === 1);
    await specialBlackStream.waitNext((room) => room.game.history.length === 1);

    const hiddenCell = (() => {
      const board = spRoomState().game.board;
      for (let row = 0; row < board.length; row += 1) {
        for (let col = 0; col < board[0].length; col += 1) {
          if (board[row][col] && board[row][col].hidden && !(row === 0 && col === 0)) return { row, col };
        }
      }
      return null;
    })();
    const packedFlipBlack = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialBlack), from: hiddenCell, to: hiddenCell, clientMoveId: 'packed-black-flip-1',
    });
    check('黑方也能翻开任意暗子，翻子后换手', packedFlipBlack.status === 200
      && packedFlipBlack.data.room.game.history.length === 2
      && packedFlipBlack.data.room.game.history[1].move.flip === true
      && packedFlipBlack.data.room.game.turn === 'red');
    await specialRedStream.waitNext((room) => room.game.history.length === 2);
    await specialBlackStream.waitNext((room) => room.game.history.length === 2);

    /* ---------- 再从密排换到揭棋 ---------- */
    const proposeJieqi = await post(`/api/rooms/${specialCode}/propose-mode`, {
      ...credsOf(specialBlack), variant: 'jieqi',
    });
    const proposalJieqi = proposeJieqi.data.room.modeProposal;
    await specialRedStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalJieqi.id);
    await specialBlackStream.waitNext((room) => room.modeProposal && room.modeProposal.id === proposalJieqi.id);
    const acceptJieqi = await post(`/api/rooms/${specialCode}/respond-mode`, {
      ...credsOf(specialRed), proposalId: proposalJieqi.id, accept: true,
    });
    const jieqiSnapshot = acceptJieqi.data.room;
    check('再次双方同意可从密排切换到揭棋', acceptJieqi.status === 200
      && jieqiSnapshot.variant === 'jieqi' && jieqiSnapshot.game.variant === 'jieqi'
      && jieqiSnapshot.game.history.length === 0
      && jieqiSnapshot.game.board.length === 10 && jieqiSnapshot.game.board[0].length === 9);
    check('揭棋快照：将帅明着，其余暗子隐藏真实棋种', jieqiSnapshot.game.board[9][4].type === 'general'
      && jieqiSnapshot.game.board[9][4].hidden === false
      && jieqiSnapshot.game.board[0][4].type === 'general'
      && jieqiSnapshot.game.board[6][0].hidden === true
      && jieqiSnapshot.game.board[6][0].type === null
      && jieqiSnapshot.game.board[6][0].side === 'red'
      && jieqiSnapshot.game.board[6][0].moveAs === 'pawn'
      && jieqiSnapshot.game.board.flat().filter((p) => p && p.hidden).length === 30);
    await specialRedStream.waitNext((room) => room.variant === 'jieqi' && room.game.history.length === 0);
    await specialBlackStream.waitNext((room) => room.variant === 'jieqi' && room.game.history.length === 0);

    const jieqiServerGame = spRoomState().game;
    const jieqiCandidate = jieqiServerGame.getLegalMoves('red').find((m) =>
      m.piece.hidden && m.from.row === 6 && m.from.col === 0);
    const jieqiPick = jieqiCandidate || jieqiServerGame.getLegalMoves('red').find((m) => m.piece.hidden);
    check('揭棋暗子具有按原位棋型计算的合法着法', Boolean(jieqiPick));
    const jieqiMoveResp = await post(`/api/rooms/${specialCode}/move`, {
      ...credsOf(specialRed), from: jieqiPick.from, to: jieqiPick.to, clientMoveId: 'jieqi-red-1',
    });
    const jieqiMoveEntry = jieqiMoveResp.data.room && jieqiMoveResp.data.room.game.history[0];
    check('服务端接受揭棋暗子移动并在落点翻开', jieqiMoveResp.status === 200 && jieqiMoveEntry
      && jieqiMoveEntry.move.revealed === true && jieqiMoveEntry.move.piece.hidden === false
      && jieqiMoveEntry.notation.startsWith('揭·')
      && jieqiMoveResp.data.room.game.board[jieqiPick.to.row][jieqiPick.to.col].hidden === false
      && jieqiMoveResp.data.room.game.board[jieqiPick.from.row][jieqiPick.from.col] === null);
    await specialRedStream.waitNext((room) => room.game.history.length === 1);
    await specialBlackStream.waitNext((room) => room.game.history.length === 1);

    const specialState = await fetch(`${base}/api/rooms/${specialCode}/state?playerId=${specialRed.playerId}&token=${specialRed.token}`);
    const specialStateData = await specialState.json();
    check('状态接口返回揭棋规则与已翻开的真实身份', specialState.status === 200
      && specialStateData.room.game.variant === 'jieqi'
      && specialStateData.room.game.history[0].move.revealed === true
      && typeof specialStateData.room.game.history[0].move.piece.type === 'string');

    const jieqiResign = await post(`/api/rooms/${specialCode}/resign`, credsOf(specialBlack));
    check('揭棋房间按认输正常结算', jieqiResign.status === 200
      && jieqiResign.data.room.game.winner === 'red' && jieqiResign.data.room.game.endReason === 'resign');
    const jieqiRematch = await post(`/api/rooms/${specialCode}/rematch`, credsOf(specialRed));
    check('揭棋再来一局保留玩法并重新洗牌暗置', jieqiRematch.status === 200
      && jieqiRematch.data.room.variant === 'jieqi'
      && jieqiRematch.data.room.game.variant === 'jieqi'
      && jieqiRematch.data.room.game.history.length === 0
      && jieqiRematch.data.room.game.turn === 'red'
      && jieqiRematch.data.room.game.board.length === 10
      && jieqiRematch.data.room.game.board.flat().filter((p) => p && p.hidden).length === 30
      && jieqiRematch.data.room.game.board.flat().filter(Boolean).length === 32);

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
