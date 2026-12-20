'use strict';

const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { RoomManager } = require('./rooms');
const { serveStatic } = require('./static');
const X = require('./engine');

const ROOT = path.resolve(__dirname, '..');
const MAX_BODY = 64 * 1024;

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function fail(res, status, error, code) {
  json(res, status, { ok: false, error, code });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    const bad = (message) => {
      const error = new Error(message);
      error.status = 400;
      return error;
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(bad('请求体过大'));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(bad('请求格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function parsePoint(point) {
  if (!point || typeof point !== 'object') return null;
  const row = Number(point.row);
  const col = Number(point.col);
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (row < 0 || row >= X.ROWS || col < 0 || col >= X.COLS) return null;
  return { row, col };
}

function memberInfo(member) {
  return {
    playerId: member.id,
    token: member.token,
    name: member.name,
    color: member.color,
    role: member.role,
  };
}

/** 本机可被局域网访问的地址；仅用于把 localhost 的邀请链接换成局域网链接 */
function lanOrigins(req) {
  const port = req.socket && req.socket.localPort;
  if (!port) return [];
  const origins = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) origins.push(`http://${net.address}:${port}`);
    }
  }
  return origins;
}

function handleStream(req, res, room, member) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  if (res.flushHeaders) res.flushHeaders();

  const client = room.addClient(res, member);
  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(ping);
    }
  }, 15000);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(ping);
    room.removeClient(client);
  };
  res.on('close', close);
  res.on('error', close);
}

/**
 * 允许纯静态页面（例如托管在 GitHub Pages 的前端）跨域调用联网接口。
 * 身份校验走请求体/查询参数里的房间凭证，不依赖 Cookie，所以直接反射 Origin 即可。
 */
function applyCors(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  if (origin) res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
}

function createServer() {
  const manager = new RoomManager(X);

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return fail(res, 400, '请求地址无效');
    }

    if (!url.pathname.startsWith('/api/')) {
      return serveStatic(req, res, url.pathname, ROOT);
    }

    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[1] !== 'rooms') return fail(res, 404, '接口不存在');

    try {
      if (parts.length === 2) {
        if (req.method !== 'POST') return fail(res, 405, '请使用 POST');
        const body = await readJson(req);
        const { room, player } = manager.create(body.name, body.variant);
        return json(res, 201, {
          ok: true,
          roomId: room.id,
          ...memberInfo(player),
          lanOrigins: lanOrigins(req),
          room: room.serialize(),
        });
      }

      const room = manager.get(parts[2]);
      if (!room) return fail(res, 404, '房间不存在或已过期', 'room-not-found');
      const action = parts[3] || '';

      if (action === 'stream') {
        if (req.method !== 'GET') return fail(res, 405, '请使用 GET');
        const member = room.authenticate(url.searchParams.get('playerId'), url.searchParams.get('token'));
        if (!member) return fail(res, 401, '身份校验失败，请重新加入房间', 'unauthorized');
        return handleStream(req, res, room, member);
      }

      if (action === 'state') {
        if (req.method !== 'GET') return fail(res, 405, '请使用 GET');
        const member = room.authenticate(url.searchParams.get('playerId'), url.searchParams.get('token'));
        if (!member) return fail(res, 401, '身份校验失败，请重新加入房间', 'unauthorized');
        return json(res, 200, { ok: true, room: room.serialize(), you: memberInfo(member) });
      }

      if (req.method !== 'POST') return fail(res, 405, '请使用 POST');
      const body = await readJson(req);

      if (action === 'join') {
        const { member } = manager.join(room.id, body.name);
        return json(res, 200, {
          ok: true,
          roomId: room.id,
          ...memberInfo(member),
          lanOrigins: lanOrigins(req),
          spectator: member.role === 'spectator',
          room: room.serialize(),
        });
      }

      const member = room.authenticate(body.playerId, body.token);
      if (!member) return fail(res, 401, '身份校验失败，请重新加入房间', 'unauthorized');

      if (action === 'rejoin') {
        return json(res, 200, {
          ok: true,
          roomId: room.id,
          ...memberInfo(member),
          lanOrigins: lanOrigins(req),
          spectator: member.role === 'spectator',
          room: room.serialize(),
        });
      }

      if (action === 'move') {
        const from = parsePoint(body.from);
        const to = parsePoint(body.to);
        if (!from || !to) return fail(res, 400, '坐标不合法');
        const result = room.applyMove(member, from, to, body.clientMoveId);
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room, duplicate: Boolean(result.duplicate) });
      }

      if (action === 'propose-mode') {
        const result = room.proposeMode(member, body.variant);
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room });
      }

      if (action === 'respond-mode') {
        const result = room.respondMode(member, body.proposalId, Boolean(body.accept));
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room });
      }

      if (action === 'cancel-mode') {
        const result = room.cancelModeProposal(member, body.proposalId);
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room });
      }

      if (action === 'chat') {
        const result = room.sendChat(member, body.text);
        if (!result.ok) return fail(res, 400, result.error, result.code);
        return json(res, 200, { ok: true });
      }

      if (action === 'rematch') {
        const result = room.rematch(member);
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room });
      }

      if (action === 'resign') {
        const result = room.resign(member);
        if (!result.ok) return fail(res, 409, result.error, result.code);
        return json(res, 200, { ok: true, room: result.room });
      }

      if (action === 'leave') {
        room.leave(member);
        return json(res, 200, { ok: true });
      }

      return fail(res, 404, '接口不存在');
    } catch (error) {
      if (!error.status) console.error('[api]', error);
      return fail(res, error.status || 500, error.status ? error.message : '服务器内部错误');
    }
  });

  server.manager = manager;
  return server;
}

module.exports = { createServer, ROOT };
