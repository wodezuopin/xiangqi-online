(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const NICK_KEY = 'xq.nickname';

  function formatTime(timestamp) {
    const date = new Date(timestamp);
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  /**
   * 联网相关的界面：大厅弹窗、房间卡片、玩家列表、聊天标签与消息、提示条。
   * 不直接操作棋盘，也不直接发请求；用户操作通过 actions 回调交给 main.js。
   */
  class OnlineUI {
    constructor(actions = {}) {
      const doc = global.document;
      const $ = (id) => doc.getElementById(id);
      this.actions = actions;
      this.els = {
        lobby: $('lobby'),
        lobbyError: $('lobbyError'),
        nickname: $('nickname'),
        joinCode: $('joinCode'),
        createRoom: $('createRoom'),
        joinRoom: $('joinRoom'),
        lobbyClose: $('lobbyClose'),
        lobbyRules: $('lobbyRules'),
        lobbyRuleHint: $('lobbyRuleHint'),
        roomCard: $('roomCard'),
        roomCode: $('roomCode'),
        roomRule: $('roomRule'),
        roomRuleText: $('roomRuleText'),
        connDot: $('connDot'),
        roomPlayers: $('roomPlayers'),
        roomHint: $('roomHint'),
        copyInvite: $('copyInvite'),
        resign: $('resign'),
        leaveRoom: $('leaveRoom'),
        rematch: $('rematch'),
        tabs: $('tabs'),
        historyPane: $('historyPane'),
        chatPane: $('chatPane'),
        chatLog: $('chatLog'),
        chatForm: $('chatForm'),
        chatInput: $('chatInput'),
        chatSend: $('chatSend'),
        chatTab: $('chatTab'),
        chatBadge: $('chatBadge'),
        toast: $('toast'),
      };

      this.room = null;
      this.you = null;
      this.tab = 'history';
      this.unread = 0;
      this.busy = false;
      this.variant = 'normal';
      this.lobbyVariantButtons = Array.from(this.els.lobbyRules.querySelectorAll('button[data-variant]'));
      this.chatSending = false;
      this.knownChatIds = new Set();
      this.toastTimer = null;
      this.restoreNickname();
      this.setVariant(this.variant);
      this.bind();
    }

    restoreNickname() {
      try {
        const saved = global.localStorage.getItem(NICK_KEY);
        if (saved) this.els.nickname.value = saved;
      } catch {
        /* ignore */
      }
    }

    rememberNickname(name) {
      try {
        global.localStorage.setItem(NICK_KEY, name);
      } catch {
        /* ignore */
      }
    }

    bind() {
      const { els } = this;
      els.createRoom.addEventListener('click', () => this.submitCreate());
      els.joinRoom.addEventListener('click', () => this.submitJoin());
      els.lobbyClose.addEventListener('click', () => {
        this.closeLobby();
        if (this.actions.onCancelLobby) this.actions.onCancelLobby();
      });
      els.lobbyRules.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-variant]');
        if (!button || button.disabled || this.busy) return;
        this.setVariant(button.dataset.variant);
      });

      els.nickname.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (els.joinCode.value.trim()) this.submitJoin();
        else this.submitCreate();
      });
      els.joinCode.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          this.submitJoin();
        }
      });
      els.joinCode.addEventListener('input', () => {
        els.joinCode.value = els.joinCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      });

      els.copyInvite.addEventListener('click', () => this.copyInviteLink());
      els.resign.addEventListener('click', () => this.actions.onResign && this.actions.onResign());
      els.leaveRoom.addEventListener('click', () => this.actions.onLeave && this.actions.onLeave());
      els.rematch.addEventListener('click', () => this.actions.onRematch && this.actions.onRematch());

      els.tabs.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-tab]');
        if (!button || button.hidden) return;
        this.setTab(button.dataset.tab, { focus: true, fromUser: true });
      });

      els.chatForm.addEventListener('submit', (event) => {
        event.preventDefault();
        this.submitChat();
      });
    }

    /* ---------------------------- 大厅 ---------------------------- */

    openLobby({ code = '', error = '', note = '' } = {}) {
      const { els } = this;
      els.lobby.hidden = false;
      if (code) els.joinCode.value = code.toUpperCase();
      this.setLobbyMessage(error || note, error ? 'error' : 'note');
      this.setBusy(false);
      global.setTimeout(() => els.nickname.focus(), 30);
    }

    closeLobby() {
      this.els.lobby.hidden = true;
      this.setLobbyMessage('');
    }

    setLobbyMessage(text = '', kind = 'error') {
      const el = this.els.lobbyError;
      el.textContent = text;
      el.hidden = !text;
      el.dataset.kind = kind;
    }

    setBusy(busy) {
      this.busy = Boolean(busy);
      this.els.createRoom.disabled = this.busy;
      this.els.joinRoom.disabled = this.busy;
      for (const button of this.lobbyVariantButtons) button.disabled = this.busy;
    }

    setVariant(variant) {
      this.variant = X.normalizeVariant(variant);
      const meta = X.VARIANT_META[this.variant];
      for (const button of this.lobbyVariantButtons) {
        const active = button.dataset.variant === this.variant;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      if (this.els.lobbyRuleHint) {
        this.els.lobbyRuleHint.textContent = meta.tagline;
        this.els.lobbyRuleHint.dataset.variant = this.variant;
      }
    }

    getVariant() {
      return this.variant;
    }

    readName() {
      return this.els.nickname.value.replace(/\s+/g, ' ').trim().slice(0, 12);
    }

    async submitCreate() {
      if (this.busy) return;
      const name = this.readName();
      if (!name) {
        this.setLobbyMessage('先给自己起个昵称吧', 'error');
        this.els.nickname.focus();
        return;
      }
      this.rememberNickname(name);
      this.setLobbyMessage('');
      this.setBusy(true);
      try {
        await this.actions.onCreate(name, this.variant);
        this.closeLobby();
      } catch (error) {
        this.setLobbyMessage(error.message || '创建房间失败', 'error');
      } finally {
        this.setBusy(false);
      }
    }

    async submitJoin() {
      if (this.busy) return;
      const name = this.readName();
      const code = this.els.joinCode.value.trim().toUpperCase();
      if (!name) {
        this.setLobbyMessage('先给自己起个昵称吧', 'error');
        this.els.nickname.focus();
        return;
      }
      if (!/^[A-Z0-9]{5}$/.test(code)) {
        this.setLobbyMessage('房间号是 5 位字母或数字', 'error');
        this.els.joinCode.focus();
        return;
      }
      this.rememberNickname(name);
      this.setLobbyMessage('');
      this.setBusy(true);
      try {
        await this.actions.onJoin(code, name);
        this.closeLobby();
      } catch (error) {
        this.setLobbyMessage(error.message || '加入房间失败', 'error');
      } finally {
        this.setBusy(false);
      }
    }

    /* ---------------------------- 房间卡片 ---------------------------- */

    setConnection(status) {
      const titles = {
        connected: '已连接服务器',
        connecting: '正在连接服务器…',
        reconnecting: '连接中断，正在自动重连…',
        idle: '未连接',
      };
      this.els.connDot.dataset.status = status || 'idle';
      this.els.connDot.title = titles[status] || titles.idle;
      this.connection = status;
    }

    setRoom(room, you) {
      const { els } = this;
      const previousRoomId = this.room ? this.room.id : '';
      this.room = room || null;
      this.you = you || null;

      if (!room || !you) {
        els.roomCard.hidden = true;
        els.chatTab.hidden = true;
        this.closeChat();
        this.knownChatIds.clear();
        this.chatRoomId = '';
        this.unread = 0;
        this.updateBadge();
        this.setTab('history');
        return;
      }

      if (previousRoomId !== room.id) {
        this.knownChatIds.clear();
        this.chatRoomId = '';
        this.unread = 0;
      }

      els.roomCard.hidden = false;
      els.chatTab.hidden = false;
      els.roomCode.textContent = room.id;
      const variant = X.normalizeVariant(room.game && room.game.variant);
      const meta = X.VARIANT_META[variant];
      els.roomRule.dataset.variant = variant;
      els.roomRule.title = meta.desc;
      els.roomRuleText.textContent = `规则 · ${meta.label}`;
      els.chatInput.disabled = false;
      this.renderPlayers(room, you);
      this.renderRoomControls(room, you);
      this.renderChat(room, you);
      this.updateBadge();
    }

    closeChat() {
      const { els } = this;
      els.chatLog.textContent = '';
      els.chatInput.value = '';
      els.chatInput.disabled = true;
    }

    renderPlayers(room, you) {
      const box = this.els.roomPlayers;
      box.textContent = '';
      const red = room.players.find((player) => player.color === 'red');
      const black = room.players.find((player) => player.color === 'black');

      const addRow = (color, label, player) => {
        const row = global.document.createElement('div');
        row.className = `player-row ${color}${player ? '' : ' waiting'}`;

        const dot = global.document.createElement('span');
        dot.className = 'side-dot';
        row.append(dot);

        const name = global.document.createElement('span');
        name.className = 'player-name';
        name.textContent = player ? player.name : label;
        row.append(name);

        if (player && player.id === you.playerId) {
          const tag = global.document.createElement('span');
          tag.className = 'player-tag';
          tag.textContent = '你';
          row.append(tag);
        }
        if (player) {
          const status = global.document.createElement('span');
          status.className = `player-status${player.online ? '' : ' offline'}`;
          status.textContent = player.online ? '在线' : '离线';
          row.append(status);
        }
        box.append(row);
      };

      addRow('red', '等待红方…', red);
      addRow('black', '等待对手加入…', black);

      if (room.spectators.length > 0) {
        const line = global.document.createElement('p');
        line.className = 'spectators';
        const names = room.spectators
          .map((spectator) => `${spectator.name}${spectator.id === you.playerId ? '（你）' : ''}`)
          .join('、');
        line.textContent = `观战：${names}`;
        box.append(line);
      }
    }

    renderRoomControls(room, you) {
      const { els } = this;
      const game = room.game;
      const isPlayer = you.role === 'player';
      els.resign.hidden = !(isPlayer && room.started && game.status === 'playing');
      els.rematch.hidden = !(isPlayer && room.started && game.status === 'over');

      let hint;
      if (!isPlayer) {
        hint = '正在观战，可在“聊天”里和其他人交流';
      } else if (!room.started) {
        hint = '等待对手加入 · 把邀请链接发给朋友';
      } else if (game.status === 'over') {
        hint = '对局结束 · 可点击“再来一局”';
      } else {
        const opponent = room.players.find((player) => player.id !== you.playerId);
        if (opponent && !opponent.online) hint = '对手暂时离线，等待对方重连…';
        else if (this.connection && this.connection !== 'connected') hint = '连接中断，正在自动重连…';
        else if (game.turn === you.color) hint = `你执${you.color === 'red' ? '红' : '黑'}，轮到你走棋`;
        else hint = `你执${you.color === 'red' ? '红' : '黑'}，等待对手走棋`;
      }
      els.roomHint.textContent = hint;
      els.roomHint.classList.toggle('alert', Boolean(room.started && game.inCheck && game.status === 'playing'));
    }

    inviteLink(roomId) {
      let url;
      try {
        const origin = this.actions.inviteOrigin ? this.actions.inviteOrigin() : '';
        url = new URL(origin || global.location.href);
      } catch {
        url = new URL(global.location.href);
      }
      url.hash = '';
      url.search = '';
      url.searchParams.set('room', roomId);
      return url.toString();
    }

    async copyInviteLink() {
      if (!this.room) return;
      const link = this.inviteLink(this.room.id);
      let copied = false;
      try {
        if (global.navigator.clipboard && global.isSecureContext) {
          await global.navigator.clipboard.writeText(link);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied) {
        try {
          const area = global.document.createElement('textarea');
          area.value = link;
          area.setAttribute('readonly', '');
          area.style.position = 'fixed';
          area.style.opacity = '0';
          global.document.body.append(area);
          area.select();
          copied = global.document.execCommand('copy');
          area.remove();
        } catch {
          copied = false;
        }
      }
      this.toast(copied ? '邀请链接已复制，发给朋友就能开战' : `邀请链接：${link}`, copied ? 'success' : 'info', 3200);
    }

    /* ---------------------------- 聊天 ---------------------------- */

    renderChat(room, you) {
      const { els } = this;
      const log = els.chatLog;
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
      const previousTop = log.scrollTop;
      const messages = room.chat || [];
      const firstRender = this.chatRoomId !== room.id;
      this.chatRoomId = room.id;
      let newFromOthers = 0;
      let hasNewMine = false;

      for (const message of messages) {
        if (this.knownChatIds.has(message.id)) continue;
        this.knownChatIds.add(message.id);
        if (firstRender) continue;
        if (message.playerId === you.playerId) hasNewMine = true;
        else if (!message.system) newFromOthers += 1;
      }

      // 首次进入房间的历史消息不算未读；之后只有别人发的新消息才计数
      if (newFromOthers > 0 && this.tab !== 'chat') {
        this.unread += newFromOthers;
        if (this.actions.onIncomingChat) this.actions.onIncomingChat();
      }

      while (this.knownChatIds.size > 400) {
        this.knownChatIds.delete(this.knownChatIds.values().next().value);
      }

      log.textContent = '';
      if (messages.length === 0) {
        const empty = global.document.createElement('p');
        empty.className = 'chat-empty';
        empty.textContent = '还没有人说话，打个招呼吧';
        log.append(empty);
      }
      for (const message of messages) {
        const item = global.document.createElement('div');
        if (message.system) {
          item.className = 'chat-msg system';
          const text = global.document.createElement('span');
          text.className = 'chat-text';
          text.textContent = message.text;
          item.append(text);
        } else {
          const mine = message.playerId === you.playerId;
          const color = message.color || 'spectator';
          item.className = `chat-msg color-${color}${mine ? ' mine' : ''}`;
          const meta = global.document.createElement('div');
          meta.className = 'chat-meta';
          const name = global.document.createElement('span');
          name.className = 'chat-name';
          name.textContent = message.name + (mine ? '（你）' : '');
          const side = global.document.createElement('span');
          side.className = 'chat-side';
          side.textContent = color === 'red' ? '红方' : color === 'black' ? '黑方' : '观战';
          const time = global.document.createElement('time');
          time.textContent = formatTime(message.at);
          meta.append(name, side, time);
          const text = global.document.createElement('p');
          text.className = 'chat-text';
          text.textContent = message.text;
          item.append(meta, text);
        }
        log.append(item);
      }

      if (this.tab === 'chat' || nearBottom || hasNewMine) {
        log.scrollTop = log.scrollHeight;
      } else {
        log.scrollTop = previousTop;
      }
    }

    async submitChat() {
      if (this.chatSending || !this.room || !this.you) return;
      const text = this.els.chatInput.value.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!text) return;
      this.chatSending = true;
      this.els.chatSend.disabled = true;
      try {
        await this.actions.onChat(text);
        this.els.chatInput.value = '';
      } catch (error) {
        this.toast(error.message || '消息发送失败', 'error');
      } finally {
        this.chatSending = false;
        this.els.chatSend.disabled = false;
        this.els.chatInput.focus();
      }
    }

    updateBadge() {
      const badge = this.els.chatBadge;
      badge.hidden = this.unread <= 0;
      badge.textContent = this.unread > 99 ? '99+' : String(this.unread);
    }

    setTab(tab, { focus = false, fromUser = false } = {}) {
      const { els } = this;
      const next = tab === 'chat' && this.room ? 'chat' : 'history';
      this.tab = next;
      for (const button of els.tabs.querySelectorAll('button[data-tab]')) {
        const active = button.dataset.tab === next;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      els.historyPane.hidden = next !== 'history';
      els.chatPane.hidden = next !== 'chat';
      if (next === 'chat') {
        this.unread = 0;
        this.updateBadge();
        els.chatLog.scrollTop = els.chatLog.scrollHeight;
        if (fromUser && focus && !els.chatInput.disabled) {
          global.setTimeout(() => els.chatInput.focus(), 0);
        }
      }
    }

    toast(message, kind = 'info', duration = 2600) {
      const el = this.els.toast;
      if (!el) return;
      if (this.toastTimer) clearTimeout(this.toastTimer);
      el.textContent = message;
      el.dataset.kind = kind;
      el.hidden = false;
      global.requestAnimationFrame(() => el.classList.add('show'));
      this.toastTimer = global.setTimeout(() => {
        el.classList.remove('show');
        this.toastTimer = global.setTimeout(() => {
          el.hidden = true;
        }, 260);
      }, duration);
    }
  }

  X.OnlineUI = OnlineUI;
})(window);
