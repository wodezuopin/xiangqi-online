(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const STORAGE_PREFIX = 'xq.room.';
  const LAST_ROOM_KEY = 'xq.lastRoom';

  /**
   * 联网后端地址解析：
   * - window.XQ_API_BASE 留空 = 与页面同源（本地 node server.js 或自带后端的托管）。
   * - 页面托管在纯静态站点（如 GitHub Pages）时，在 index.html 里把它设为外部 Node 后端地址。
   * - 若后端访问接口需要 sharecode（WorkBuddy 分享托管），用 window.XQ_API_SHARE_CODE 指定，
   *   会自动附加到所有接口请求（含 SSE 订阅）。
   */
  function apiBase() {
    return typeof global.XQ_API_BASE === 'string' ? global.XQ_API_BASE.trim().replace(/\/+$/, '') : '';
  }

  function apiUrl(path, params) {
    const search = new URLSearchParams(params || {});
    const shareCode = typeof global.XQ_API_SHARE_CODE === 'string' ? global.XQ_API_SHARE_CODE.trim() : '';
    if (shareCode) search.set('sharecode', shareCode);
    const query = search.toString();
    return apiBase() + path + (query ? `?${query}` : '');
  }

  function makeId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  /**
   * 联网客户端：只负责与服务端通信和保存房间状态。
   * 传输采用 SSE（服务端推送） + JSON POST（上行操作），无需任何第三方依赖。
   */
  class OnlineClient {
    constructor() {
      this.room = null;
      this.you = null; // { playerId, token, name, color, role }
      this.lanOrigins = [];
      this.status = 'idle'; // idle | connecting | connected | reconnecting
      this.stream = null;
      this.listeners = new Map();
      this.probeTimer = null;
      this.pollTimer = null;
      this.statePolling = false;
    }

    on(event, handler) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(handler);
      return this;
    }

    emit(event, payload) {
      for (const handler of this.listeners.get(event) || []) {
        try {
          handler(payload);
        } catch (error) {
          console.error(`[online:${event}]`, error);
        }
      }
    }

    setStatus(status) {
      if (this.status === status) return;
      this.status = status;
      this.emit('status', status);
    }

    async request(path, body, options = {}) {
      let response;
      try {
        response = await fetch(apiUrl(path), {
          method: options.method || 'POST',
          headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          keepalive: Boolean(options.keepalive),
          cache: 'no-store',
        });
      } catch {
        const error = new Error('无法连接联网服务器，请确认后端服务已启动');
        error.code = 'network';
        throw error;
      }
      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (!response.ok || data.ok === false) {
        const error = new Error(data.error || `请求失败（${response.status}）`);
        error.code = data.code || 'http';
        error.status = response.status;
        throw error;
      }
      return data;
    }

    saveCredentials() {
      if (!this.room || !this.you) return;
      try {
        global.localStorage.setItem(
          STORAGE_PREFIX + this.room.id,
          JSON.stringify({ ...this.you, roomId: this.room.id }),
        );
        global.localStorage.setItem(LAST_ROOM_KEY, this.room.id);
      } catch {
        /* 隐私模式下仅本次会话有效 */
      }
    }

    loadCredentials(roomId) {
      try {
        const raw = global.localStorage.getItem(STORAGE_PREFIX + roomId);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }

    clearCredentials(roomId) {
      try {
        global.localStorage.removeItem(STORAGE_PREFIX + roomId);
        if (global.localStorage.getItem(LAST_ROOM_KEY) === roomId) {
          global.localStorage.removeItem(LAST_ROOM_KEY);
        }
      } catch {
        /* ignore */
      }
    }

    lastRoom() {
      try {
        return global.localStorage.getItem(LAST_ROOM_KEY) || '';
      } catch {
        return '';
      }
    }

    adopt(data) {
      this.you = {
        playerId: data.playerId,
        token: data.token,
        name: data.name,
        color: data.color,
        role: data.role,
      };
      this.room = data.room;
      this.lanOrigins = Array.isArray(data.lanOrigins) ? data.lanOrigins : [];
      this.saveCredentials();
      this.emit('room', this.room);
    }

    /** 本机用 localhost 打开时，邀请链接改用服务端提供的局域网地址，朋友才打得开 */
    shareOrigin() {
      const location = global.location;
      const localHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
        || location.hostname === '::1' || location.hostname === '[::1]';
      if (localHost && this.lanOrigins.length > 0) return this.lanOrigins[0];
      return location.origin;
    }

    async createRoom(name, variant = X.VARIANTS.NORMAL) {
      const data = await this.request('/api/rooms', { name, variant: X.normalizeVariant(variant) });
      this.adopt(data);
      this.connect();
      return data;
    }

    async joinRoom(code, name) {
      const roomId = String(code || '').trim().toUpperCase();
      const data = await this.request(`/api/rooms/${encodeURIComponent(roomId)}/join`, { name });
      this.adopt(data);
      this.connect();
      return data;
    }

    async rejoin(code) {
      const roomId = String(code || '').trim().toUpperCase();
      const credentials = this.loadCredentials(roomId);
      if (!credentials) throw new Error('没有保存的房间凭证');
      const data = await this.request(`/api/rooms/${encodeURIComponent(roomId)}/rejoin`, {
        playerId: credentials.playerId,
        token: credentials.token,
      });
      this.adopt(data);
      this.connect();
      return data;
    }

    connect() {
      this.closeStream();
      if (!this.room || !this.you) return;
      this.setStatus('connecting');
      const query = new URLSearchParams({
        playerId: this.you.playerId,
        token: this.you.token,
      });
      const stream = new EventSource(apiUrl(`/api/rooms/${encodeURIComponent(this.room.id)}/stream`, query));
      this.stream = stream;

      stream.addEventListener('room', (event) => {
        if (this.stream !== stream) return;
        try {
          this.applyRoom(JSON.parse(event.data));
        } catch (error) {
          console.error('[online] 无法解析房间消息', error);
        }
      });
      stream.onopen = () => {
        if (this.stream !== stream) return;
        if (this.probeTimer) {
          clearTimeout(this.probeTimer);
          this.probeTimer = null;
        }
        this.setStatus('connected');
        // 一些静态托管/分享网关会缓冲 SSE，只把第一条事件送给浏览器。
        // 连接成功后同时定时查询 state（只取 version 更新的快照），保证联网走子仍能同步。
        this.startStatePolling(stream);
      };
      stream.onerror = () => {
        if (this.stream !== stream) return;
        this.setStatus('reconnecting');
        this.scheduleProbe();
      };
    }

    closeStream() {
      if (this.probeTimer) {
        clearTimeout(this.probeTimer);
        this.probeTimer = null;
      }
      if (this.pollTimer) {
        clearTimeout(this.pollTimer);
        this.pollTimer = null;
      }
      this.statePolling = false;
      if (this.stream) {
        const stream = this.stream;
        this.stream = null;
        stream.close();
      }
    }

    /**
     * SSE 之外的轻量兜底：约每秒读取一次房间 state，收到更新后的快照才触发 room。
     * 仅对触发本次连接的这个 stream 生效，防止退出/重建房间后旧请求串到新房间。
     */
    startStatePolling(stream) {
      if (this.pollTimer) {
        clearTimeout(this.pollTimer);
        this.pollTimer = null;
      }
      this.statePolling = true;
      const tick = async () => {
        this.pollTimer = null;
        if (this.stream !== stream || !this.room || !this.you) return;
        const roomId = this.room.id;
        const query = new URLSearchParams({
          playerId: this.you.playerId,
          token: this.you.token,
        });
        try {
          const response = await fetch(
            apiUrl(`/api/rooms/${encodeURIComponent(roomId)}/state`, query),
            { cache: 'no-store' },
          );
          const data = await response.json().catch(() => ({}));
          if (this.stream !== stream) return;
          if (response.status === 404 || response.status === 401) {
            this.closeStream();
            this.emit('expired', data.error || '房间已失效，请重新创建或加入');
            return;
          }
          if (response.ok && data.room) this.applyRoom(data.room);
        } catch {
          /* 暂时断网：继续下一次轮询，EventSource 也会自动重连 */
        }
        if (this.stream === stream) this.pollTimer = global.setTimeout(tick, 1000);
      };
      this.pollTimer = global.setTimeout(tick, 700);
    }

    scheduleProbe() {
      if (this.probeTimer) return;
      this.probeTimer = global.setTimeout(async () => {
        this.probeTimer = null;
        if (!this.room || !this.you) return;
        const query = new URLSearchParams({
          playerId: this.you.playerId,
          token: this.you.token,
        });
        try {
          const response = await fetch(
            apiUrl(`/api/rooms/${encodeURIComponent(this.room.id)}/state`, query),
            { cache: 'no-store' },
          );
          const data = await response.json().catch(() => ({}));
          if (response.status === 404 || response.status === 401) {
            this.closeStream();
            this.emit('expired', data.error || '房间已失效，请重新创建或加入');
          } else if (response.ok && data.room) {
            this.applyRoom(data.room);
          }
        } catch {
          /* 网络仍不可用，EventSource 会继续自动重连 */
        }
      }, 2500);
    }

    applyRoom(room) {
      if (!room) return;
      if (this.room && room.version <= this.room.version) return;
      this.room = room;
      this.emit('room', room);
    }

    async sendMove(from, to) {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/move`, {
        playerId: this.you.playerId,
        token: this.you.token,
        from: { row: from.row, col: from.col },
        to: { row: to.row, col: to.col },
        clientMoveId: makeId(),
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    async proposeMode(variant) {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/propose-mode`, {
        playerId: this.you.playerId,
        token: this.you.token,
        variant,
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    async respondMode(proposalId, accept) {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/respond-mode`, {
        playerId: this.you.playerId,
        token: this.you.token,
        proposalId,
        accept: Boolean(accept),
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    async cancelModeProposal(proposalId) {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/cancel-mode`, {
        playerId: this.you.playerId,
        token: this.you.token,
        proposalId,
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    async sendChat(text) {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      return this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/chat`, {
        playerId: this.you.playerId,
        token: this.you.token,
        text,
      });
    }

    async rematch() {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/rematch`, {
        playerId: this.you.playerId,
        token: this.you.token,
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    async resign() {
      if (!this.room || !this.you) throw new Error('尚未加入房间');
      const data = await this.request(`/api/rooms/${encodeURIComponent(this.room.id)}/resign`, {
        playerId: this.you.playerId,
        token: this.you.token,
      });
      if (data.room) this.applyRoom(data.room);
      return data;
    }

    /** 主动退出房间并清理本地凭证 */
    async leave() {
      const roomId = this.room ? this.room.id : '';
      const you = this.you;
      this.closeStream();
      if (roomId && you) {
        try {
          await this.request(
            `/api/rooms/${encodeURIComponent(roomId)}/leave`,
            { playerId: you.playerId, token: you.token },
            { keepalive: true },
          );
        } catch {
          /* 离线退出也允许 */
        }
      }
      if (roomId) this.clearCredentials(roomId);
      this.room = null;
      this.you = null;
      this.setStatus('idle');
    }

    /** 仅断开连接，保留凭证以便稍后重连（页面刷新时由浏览器自动处理） */
    disconnect() {
      this.closeStream();
      this.setStatus('idle');
    }
  }

  X.OnlineClient = OnlineClient;
  X.ONLINE_STORAGE_PREFIX = STORAGE_PREFIX;
})(window);
