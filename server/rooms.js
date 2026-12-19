'use strict';

const crypto = require('node:crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL = 6 * 60 * 60 * 1000;
const EMPTY_ROOM_TTL = 60 * 60 * 1000;
const CHAT_MAX_LENGTH = 300;
const CHAT_COOLDOWN = 350;
const CHAT_KEEP = 150;

function randomRoomCode() {
  let code = '';
  for (let i = 0; i < 5; i += 1) {
    code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function cleanName(value, fallback = '棋友') {
  const name = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  return name || fallback;
}

function publicMember(member) {
  return {
    id: member.id,
    name: member.name,
    color: member.color,
    role: member.role,
    online: member.online,
    joinedAt: member.joinedAt,
  };
}

function gameSnapshot(game) {
  return {
    variant: game.variant,
    board: game.board,
    turn: game.turn,
    status: game.status,
    winner: game.winner,
    endReason: game.endReason,
    inCheck: game.inCheck,
    lastMove: game.lastMove,
    history: game.history.map((entry) => ({
      move: entry.move,
      notation: entry.notation,
      side: entry.side,
      captured: entry.captured,
      trait: entry.trait || null,
    })),
  };
}

function reasonText(reason) {
  switch (reason) {
    case 'checkmate': return '将死';
    case 'stalemate': return '困毙';
    case 'resign': return '认输';
    default: return '对局结束';
  }
}

function moveErrorText(reason) {
  switch (reason) {
    case 'not-your-turn': return '还没轮到你走棋';
    case 'illegal': return '这步棋不合法';
    case 'empty': return '这里没有棋子';
    case 'game-over': return '对局已经结束';
    default: return '无法走这步棋';
  }
}

function writeEvent(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

class Room {
  constructor(id, manager, variant) {
    this.id = id;
    this.manager = manager;
    this.X = manager.X;
    this.createdAt = Date.now();
    this.updatedAt = Date.now();
    this.version = 0;
    this.members = [];
    this.variant = this.X.normalizeVariant(variant);
    this.game = new this.X.Game({ variant: this.variant });
    this.chat = [];
    this.clients = new Set();
    this.lastMoveId = new Map();
  }

  bump() {
    this.version += 1;
    this.updatedAt = Date.now();
  }

  hasBothPlayers() {
    return this.members.some((m) => m.role === 'player' && m.color === 'red')
      && this.members.some((m) => m.role === 'player' && m.color === 'black');
  }

  findMember(id) {
    return this.members.find((m) => m.id === id) || null;
  }

  authenticate(playerId, token) {
    const member = this.findMember(String(playerId || ''));
    if (!member || !token || member.token !== String(token)) return null;
    return member;
  }

  addPlayer(name) {
    const member = {
      id: crypto.randomUUID(),
      token: crypto.randomBytes(18).toString('hex'),
      name: cleanName(name, '红方'),
      color: 'red',
      role: 'player',
      online: false,
      joinedAt: Date.now(),
      lastChatAt: 0,
    };
    this.members.push(member);
    this.addSystem(`${member.name} 创建了房间，执红先行`);
    return member;
  }

  join(name) {
    const redTaken = this.members.some((m) => m.role === 'player' && m.color === 'red');
    const blackTaken = this.members.some((m) => m.role === 'player' && m.color === 'black');
    let color = null;
    if (!redTaken) color = 'red';
    else if (!blackTaken) color = 'black';
    const member = {
      id: crypto.randomUUID(),
      token: crypto.randomBytes(18).toString('hex'),
      name: cleanName(name, '棋友'),
      color,
      role: color ? 'player' : 'spectator',
      online: false,
      joinedAt: Date.now(),
      lastChatAt: 0,
    };
    this.members.push(member);
    if (member.role === 'player') {
      this.addSystem(`${member.name} 加入房间，${member.color === 'red' ? '执红先行' : '执黑后行'}`);
    } else {
      this.addSystem(`${member.name} 进入观战`);
    }
    return member;
  }

  serialize() {
    return {
      id: this.id,
      version: this.version,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      variant: this.variant,
      started: this.hasBothPlayers(),
      players: this.members.filter((m) => m.role === 'player').map(publicMember),
      spectators: this.members.filter((m) => m.role === 'spectator').map(publicMember),
      game: gameSnapshot(this.game),
      chat: this.chat,
    };
  }

  addSystem(text) {
    this.chat.push({
      id: crypto.randomUUID(),
      system: true,
      name: '系统',
      color: null,
      text,
      at: Date.now(),
    });
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.bump();
  }

  addClient(res, member) {
    const client = { res, memberId: member.id };
    this.clients.add(client);
    if (!member.online) {
      member.online = true;
      this.bump();
    }
    this.broadcast();
    return client;
  }

  removeClient(client) {
    this.clients.delete(client);
    const member = this.findMember(client.memberId);
    if (!member) return;
    const stillOnline = [...this.clients].some((c) => c.memberId === member.id);
    if (!stillOnline && member.online) {
      member.online = false;
      this.bump();
      this.broadcast();
    }
  }

  broadcast() {
    const payload = this.serialize();
    for (const client of [...this.clients]) {
      try {
        writeEvent(client.res, 'room', payload);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  applyMove(member, from, to, clientMoveId) {
    if (member.role !== 'player') {
      return { ok: false, code: 'spectator', error: '观战者不能走棋' };
    }
    // 幂等：网络重试可能晚于对手走子甚至对局结束，重复请求直接回放当前快照
    const moveKey = String(clientMoveId || '');
    if (moveKey && this.lastMoveId.get(member.id) === moveKey) {
      return { ok: true, duplicate: true, room: this.serialize() };
    }
    if (!this.hasBothPlayers()) {
      return { ok: false, code: 'waiting', error: '还在等待对手加入' };
    }
    if (this.game.status !== 'playing') {
      return { ok: false, code: 'game-over', error: '对局已经结束' };
    }
    if (this.game.turn !== member.color) {
      return { ok: false, code: 'not-your-turn', error: '还没轮到你走棋' };
    }

    const result = this.game.play(from, to);
    if (!result.ok) {
      return { ok: false, code: result.reason, error: moveErrorText(result.reason) };
    }
    if (moveKey) this.lastMoveId.set(member.id, moveKey);
    this.bump();

    if (this.game.status === 'over') {
      const winnerName = this.game.winner === 'red' ? '红方' : '黑方';
      this.addSystem(`${winnerName}获胜（${reasonText(this.game.endReason)}）`);
    } else if (this.game.inCheck) {
      const side = this.game.turn === 'red' ? '红方' : '黑方';
      this.addSystem(`将军！${side}需要应将`);
    }

    this.broadcast();
    return { ok: true, room: this.serialize() };
  }

  sendChat(member, text) {
    const now = Date.now();
    if (now - (member.lastChatAt || 0) < CHAT_COOLDOWN) {
      return { ok: false, code: 'too-fast', error: '发言太快了，稍等一下' };
    }
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
    if (!clean) return { ok: false, code: 'empty', error: '消息不能为空' };

    member.lastChatAt = now;
    this.chat.push({
      id: crypto.randomUUID(),
      system: false,
      playerId: member.id,
      name: member.name,
      color: member.color,
      role: member.role,
      text: clean,
      at: now,
    });
    if (this.chat.length > CHAT_KEEP) this.chat.splice(0, this.chat.length - CHAT_KEEP);
    this.bump();
    this.broadcast();
    return { ok: true };
  }

  rematch(member) {
    if (member.role !== 'player') {
      return { ok: false, code: 'spectator', error: '观战者不能发起新对局' };
    }
    if (this.game.status !== 'over') {
      return { ok: false, code: 'playing', error: '对局尚未结束' };
    }
    this.game.reset();
    this.lastMoveId.clear();
    this.addSystem('新对局开始，红方先行');
    this.broadcast();
    return { ok: true, room: this.serialize() };
  }

  resign(member) {
    if (member.role !== 'player') {
      return { ok: false, code: 'spectator', error: '观战者不能认输' };
    }
    if (this.game.status !== 'playing') {
      return { ok: false, code: 'game-over', error: '对局已经结束' };
    }
    this.game.status = 'over';
    this.game.winner = member.color === 'red' ? 'black' : 'red';
    this.game.endReason = 'resign';
    this.game.inCheck = false;
    this.bump();
    const winnerName = this.game.winner === 'red' ? '红方' : '黑方';
    this.addSystem(`${member.name} 认输，${winnerName}获胜`);
    this.broadcast();
    return { ok: true, room: this.serialize() };
  }

  leave(member) {
    const index = this.members.indexOf(member);
    if (index < 0) return { ok: true };
    this.members.splice(index, 1);
    this.lastMoveId.delete(member.id);
    // 主动退出才释放座位；关闭页面 / 断线只标记离线，凭证仍可重连
    for (const client of [...this.clients]) {
      if (client.memberId !== member.id) continue;
      this.clients.delete(client);
      try { client.res.end(); } catch { /* 已断开 */ }
    }
    this.addSystem(`${member.name} 离开了房间，座位已空出`);
    this.broadcast();
    return { ok: true };
  }
}

class RoomManager {
  constructor(X) {
    this.X = X;
    this.rooms = new Map();
    this.cleanupTimer = setInterval(() => this.cleanup(), 10 * 60 * 1000);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  create(name, variant) {
    let id = randomRoomCode();
    while (this.rooms.has(id)) id = randomRoomCode();
    const room = new Room(id, this, variant);
    const player = room.addPlayer(name);
    this.rooms.set(id, room);
    return { room, player };
  }

  get(id) {
    return this.rooms.get(String(id || '').toUpperCase()) || null;
  }

  join(id, name) {
    const room = this.get(id);
    if (!room) return null;
    return { room, member: room.join(name) };
  }

  cleanup() {
    const now = Date.now();
    for (const [id, room] of this.rooms) {
      const idle = now - room.updatedAt;
      if (idle > ROOM_TTL || (room.clients.size === 0 && idle > EMPTY_ROOM_TTL)) {
        for (const client of room.clients) {
          try { client.res.end(); } catch { /* 已断开 */ }
        }
        room.clients.clear();
        this.rooms.delete(id);
      }
    }
  }
}

module.exports = { RoomManager, reasonText };
