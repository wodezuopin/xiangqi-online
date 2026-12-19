(function (global) {
  'use strict';

  const X = global.Xiangqi;
  const { SIDES } = X;
  const RED = SIDES.RED;
  const BLACK = SIDES.BLACK;
  const doc = global.document;
  const byId = (id) => doc.getElementById(id);

  const els = {
    canvas: byId('board'),
    boardCard: byId('boardCard'),
    turnDot: byId('turnDot'),
    turnText: byId('turnText'),
    statusText: byId('statusText'),
    modeButtons: Array.from(doc.querySelectorAll('#modeSwitch button')),
    localControls: byId('localControls'),
    onlineControls: byId('onlineControls'),
    newGame: byId('newGame'),
    undo: byId('undo'),
    rematch: byId('rematch'),
    moveCount: byId('moveCount'),
    moveList: byId('moveList'),
    emptyHint: byId('emptyHint'),
    hint: byId('hint'),
    soundToggle: byId('soundToggle'),
    checkFlash: byId('checkFlash'),
    resultOverlay: byId('resultOverlay'),
    resultKicker: byId('resultKicker'),
    resultTitle: byId('resultTitle'),
    resultSub: byId('resultSub'),
    resultPrimary: byId('resultPrimary'),
    resultSecondary: byId('resultSecondary'),
    rulesBar: byId('rulesBar'),
    rulesSwitch: byId('rulesSwitch'),
    rulesDesc: byId('rulesDesc'),
    traitGuide: byId('traitGuide'),
    traitList: byId('traitList'),
    skillCallout: byId('skillCallout'),
    traitBanner: byId('traitBanner'),
    traitBannerName: byId('traitBannerName'),
    traitBannerSub: byId('traitBannerSub'),
  };
  els.rulesButtons = Array.from(els.rulesSwitch.querySelectorAll('button'));

  const localGame = new X.Game();
  const renderer = new X.Renderer(els.canvas);
  const sound = new X.Sound();
  const online = new X.OnlineClient();

  const ui = {
    mode: 'local', // local | ai（玩家执红）| online
    selected: null,
    targets: [],
    aiTimer: null,
    aiThinking: false,
    aiToken: 0,
    onlineRoom: null,
    pendingMove: false,
    lastOnlineRoomId: '',
    lastOnlineHistory: 0,
    lastOnlineOver: false,
    lastOnlineInCheck: false,
    lastOnlineChatId: '',
    resultOpen: false,
    lastTrait: null,
  };

  /* ---------------------------- 联网界面回调 ---------------------------- */

  const onlineUI = new X.OnlineUI({
    onCreate: async (name, variant) => {
      await online.createRoom(name, variant);
      sound.online();
      onlineUI.toast('房间已创建，点击“复制邀请”发给朋友吧', 'success');
    },
    onJoin: async (code, name) => {
      // 本机保存过该房间的座位凭证时优先恢复原身份（例如断网后重试）
      if (online.loadCredentials(code)) {
        try {
          await online.rejoin(code);
          sound.online();
          onlineUI.toast('已重新连接到房间', 'success');
          return;
        } catch (error) {
          if (error.code === 'network') throw error;
          online.clearCredentials(code);
        }
      }
      const data = await online.joinRoom(code, name);
      sound.online();
      onlineUI.toast(data.spectator ? '房间已满，你以观战身份加入' : '已加入房间，你执黑后行', 'success');
    },
    onCancelLobby: () => {
      ui.mode = 'local';
      applyModeToDom();
      clearSelection();
      clearUrlRoom();
      refresh();
    },
    onChat: (text) => online.sendChat(text),
    inviteOrigin: () => online.shareOrigin(),
    onRematch: async () => {
      try {
        await online.rematch();
      } catch (error) {
        onlineUI.toast(error.message || '暂时无法开始新对局', 'error');
      }
    },
    onResign: async () => {
      const room = ui.onlineRoom;
      if (!room || room.game.status !== 'playing') return;
      if (!global.confirm('确定认输吗？对手将获得胜利。')) return;
      try {
        await online.resign();
      } catch (error) {
        onlineUI.toast(error.message || '认输失败', 'error');
      }
    },
    onLeave: () => {
      const room = ui.onlineRoom;
      if (room && room.started && room.game.status === 'playing'
        && !global.confirm('对局还在进行，确定退出房间吗？')) return;
      leaveRoom({ toLocal: true });
    },
  });

  /* ---------------------------- 通用视图 ---------------------------- */

  function activeGame() {
    if (ui.mode === 'online' && ui.onlineRoom) return ui.onlineRoom.game;
    return localGame;
  }

  function refresh() {
    const game = activeGame();
    const isBlackPlayer = ui.mode === 'online' && online.you
      && online.you.role === 'player' && online.you.color === BLACK;
    renderer.setFlipped(Boolean(isBlackPlayer));
    renderer.draw(game, { selected: ui.selected, targets: ui.targets });
    renderRulesUI(game);
    renderPanel(game);
  }

  /** 在侧栏展示规则开关、特性图鉴与最近一次觉醒 */
  function renderRulesUI(game) {
    const variant = X.normalizeVariant(game && game.variant);
    const meta = X.VARIANT_META[variant];
    const onlineMode = ui.mode === 'online';
    const special = variant === X.VARIANTS.SPECIAL;
    const onlineRoom = onlineMode && Boolean(ui.onlineRoom);

    // 联网大厅里规则由大厅的“创建房间”选项决定；进入房间后仍展示规则与图鉴，但锁定不可切换。
    els.rulesBar.hidden = onlineMode && !onlineRoom;
    for (const button of els.rulesButtons) {
      const active = button.dataset.variant === variant;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = onlineMode;
    }
    els.boardCard.dataset.variant = variant;
    els.rulesDesc.textContent = onlineRoom ? `本房间已锁定：${meta.desc}` : meta.desc;

    const showGuide = special && (!onlineMode || onlineRoom);
    els.traitGuide.hidden = !showGuide;
    els.skillCallout.hidden = !showGuide;
    if (showGuide) {
      const trait = ui.lastTrait;
      els.skillCallout.textContent = trait
        ? `最近觉醒：${trait.name} · ${trait.rule}`
        : '神兵觉醒已开启：走一步，看专属技能特效！';
    } else {
      els.skillCallout.textContent = '';
    }

    if (!onlineMode) {
      els.hint.textContent = special
        ? '神兵觉醒：七类棋子都获得额外走法（含斜线、直击、过河等），被将军的判断也同步改变。'
        : '点击己方棋子选中，再点击绿色标记处落子；点击其他己方棋子可切换选择。';
    }
  }

  function buildTraitGuide() {
    if (!els.traitList) return;
    els.traitList.textContent = '';
    for (const type of X.TRAIT_ORDER) {
      const info = X.TRAITS[type];
      const item = doc.createElement('li');
      item.className = 'trait-item';
      item.dataset.type = type;
      item.title = info.desc;
      item.style.setProperty('--trait-color', info.color);
      const gem = doc.createElement('span');
      gem.className = 'trait-gem';
      gem.textContent = info.glyph;
      const name = doc.createElement('b');
      name.textContent = info.name;
      const rule = doc.createElement('span');
      rule.className = 'trait-rule';
      rule.textContent = info.rule;
      item.append(gem, name, rule);
      els.traitList.append(item);
    }
  }

  function applyModeToDom() {
    for (const button of els.modeButtons) {
      const active = button.dataset.mode === ui.mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const onlineMode = ui.mode === 'online';
    els.localControls.hidden = onlineMode;
    els.onlineControls.hidden = !onlineMode;
    els.rulesBar.hidden = onlineMode && !ui.onlineRoom;
    els.hint.textContent = onlineMode
      ? '联网对局由服务器校验每一步；在“聊天”里可与对手交流，中途切到其它模式会退出房间。'
      : '点击己方棋子选中，再点击绿色标记处落子；点击其他己方棋子可切换选择。';
  }

  function reasonDescription(game) {
    const loserName = game.winner === RED ? '黑方' : '红方';
    if (game.endReason === 'checkmate') return `${loserName}被将死`;
    if (game.endReason === 'stalemate') return `${loserName}无子可动，困毙`;
    if (game.endReason === 'resign') return `${loserName}认输`;
    return '对局结束';
  }

  function renderPanel(game) {
    const isRedTurn = game.turn === RED;
    const showRed = game.status === 'over' ? game.winner === RED : isRedTurn;
    els.turnDot.classList.toggle('red', showRed);
    els.turnDot.classList.toggle('black', !showRed);

    if (game.status === 'over') {
      els.turnText.textContent = `${game.winner === RED ? '红方' : '黑方'}获胜`;
    } else {
      els.turnText.textContent = `${isRedTurn ? '红方' : '黑方'}走棋`;
    }

    let status = '';
    let alert = false;
    let inCheckAlert = false;

    if (ui.mode === 'online') {
      const room = ui.onlineRoom;
      const you = online.you;
      els.undo.disabled = true;
      if (!room || !you) {
        status = '创建或加入房间后开始联网对弈';
      } else if (!room.started) {
        status = '等待对手加入，把邀请链接发给朋友吧';
      } else if (online.status === 'reconnecting') {
        status = '连接中断，正在自动重连…';
      } else if (online.status === 'connecting' || online.status === 'idle') {
        status = '正在连接服务器…';
      } else if (game.status === 'over') {
        if (you.role === 'spectator') status = '观战结束，对局分出胜负';
        else if (game.winner === you.color) status = '恭喜获胜！点击“再来一局”继续切磋';
        else status = '惜败，点击“再来一局”再战一盘';
      } else if (you.role === 'spectator') {
        status = `观战中 · ${isRedTurn ? '红方' : '黑方'}行棋`;
      } else {
        const myTurn = you.role === 'player' && game.turn === you.color;
        if (game.inCheck) {
          status = myTurn ? '将军！轮到你应将' : '将军！等待对手应将';
          alert = true;
          inCheckAlert = true;
        } else if (myTurn) {
          status = '轮到你走棋，请选择棋子';
        } else {
          status = ui.pendingMove ? '正在同步落子…' : '等待对手走棋…';
        }
      }
    } else if (ui.mode === 'ai') {
      if (game.status === 'over') {
        status = `${game.winner === RED ? '你赢了' : '电脑获胜'} · ${reasonDescription(game)}`;
      } else if (ui.aiThinking) {
        status = '电脑思考中…';
      } else if (game.inCheck) {
        status = '将军！轮到你应将';
        alert = true;
        inCheckAlert = true;
      } else {
        status = isRedTurn ? '轮到你走棋（执红）' : '轮到电脑行棋';
      }
      els.undo.disabled = game.history.length === 0 || ui.aiThinking;
    } else {
      if (game.status === 'over') {
        status = `${game.winner === RED ? '红方' : '黑方'}获胜 · ${reasonDescription(game)}`;
      } else if (game.inCheck) {
        status = `将军！${isRedTurn ? '红方' : '黑方'}需要应将`;
        alert = true;
        inCheckAlert = true;
      } else {
        status = `${isRedTurn ? '红方' : '黑方'}行棋，请选择棋子`;
      }
      els.undo.disabled = game.history.length === 0;
    }

    els.statusText.textContent = status;
    els.statusText.classList.toggle(
      'alert',
      alert || (Boolean(inCheckAlert) && game.inCheck && game.status === 'playing'),
    );
    els.statusText.classList.toggle('win', game.status === 'over' && ui.mode !== 'online');
    renderHistory(game);
  }

  function renderHistory(game) {
    const moves = game.history;
    els.moveCount.textContent = `${moves.length} 手`;
    els.emptyHint.hidden = moves.length > 0;
    els.moveList.textContent = '';

    for (let i = 0; i < moves.length; i += 2) {
      const li = doc.createElement('li');
      const no = doc.createElement('span');
      no.className = 'move-no';
      no.textContent = `${i / 2 + 1}.`;

      const red = doc.createElement('span');
      red.className = 'mv red';
      red.textContent = moves[i] ? moves[i].notation : '';

      const black = doc.createElement('span');
      black.className = 'mv black';
      black.textContent = moves[i + 1] ? moves[i + 1].notation : '';

      li.append(no, red, black);
      els.moveList.append(li);
    }
    els.moveList.scrollTop = els.moveList.scrollHeight;
  }

  /* ---------------------------- 特效 ---------------------------- */

  let quakeTimer = null;
  let bannerTimer = null;

  function flashCheck() {
    const flash = els.checkFlash;
    const card = els.boardCard;
    flash.classList.remove('show');
    card.classList.remove('shake');
    void flash.offsetWidth;
    flash.classList.add('show');
    card.classList.add('shake');
    global.setTimeout(() => {
      flash.classList.remove('show');
      card.classList.remove('shake');
    }, 1250);
  }

  function boardQuake(strong = false) {
    const card = els.boardCard;
    card.classList.remove('quake', 'quake-special');
    void card.offsetWidth;
    card.classList.add(strong ? 'quake-special' : 'quake');
    global.clearTimeout(quakeTimer);
    quakeTimer = global.setTimeout(() => {
      card.classList.remove('quake', 'quake-special');
    }, strong ? 760 : 560);
  }

  function showTraitBanner(trait) {
    if (!els.traitBanner || !trait) return;
    const info = X.TRAITS[trait.type];
    if (!info) return;
    els.traitBanner.dataset.type = trait.type;
    els.traitBanner.dataset.triggered = trait.triggered ? 'true' : 'false';
    els.traitBanner.style.setProperty('--trait-color', info.color);
    els.traitBannerName.textContent = trait.triggered ? `觉醒 · ${trait.name}` : trait.name;
    els.traitBannerSub.textContent = `${info.glyph} · ${info.rule}`;
    els.traitBanner.classList.remove('show');
    void els.traitBanner.offsetWidth;
    els.traitBanner.classList.add('show');
    global.clearTimeout(bannerTimer);
    bannerTimer = global.setTimeout(() => {
      els.traitBanner.classList.remove('show');
    }, trait.triggered ? 1500 : 1050);
    els.skillCallout.textContent = `最近觉醒：${trait.name} · ${trait.rule}`;
  }

  function clearTraitVisuals() {
    ui.lastTrait = null;
    global.clearTimeout(bannerTimer);
    if (els.traitBanner) els.traitBanner.classList.remove('show');
    els.boardCard.classList.remove('quake', 'quake-special');
    if (els.skillCallout) els.skillCallout.textContent = '';
  }

  function playMoveEffects(move, trait = null, variant = null) {
    const game = activeGame();
    const v = X.normalizeVariant(variant || (game && game.variant));
    const special = v === X.VARIANTS.SPECIAL;
    const activeTrait = special ? trait : null;
    renderer.playMove(move, { variant: v, trait: activeTrait });
    if (activeTrait) {
      ui.lastTrait = activeTrait;
      showTraitBanner(activeTrait);
    }
    if (move.captured) {
      const power = special ? (activeTrait && activeTrait.triggered ? 1.55 : 1.4) : 1;
      sound.boom(power);
      boardQuake(special);
    } else {
      sound.move();
      if (activeTrait && activeTrait.triggered) boardQuake(true);
    }
    if (activeTrait) sound.trait(activeTrait.type, activeTrait.triggered);
  }

  function playWinSound(winner) {
    if (ui.mode === 'ai' && winner !== RED) sound.lose();
    else sound.win();
  }

  function handleLocalMoveEffects(move, trait = null) {
    playMoveEffects(move, trait, localGame.variant);
    if (localGame.status === 'over') {
      showResult(localGame);
      renderer.celebrate();
      playWinSound(localGame.winner);
    } else if (localGame.inCheck) {
      flashCheck();
      sound.check();
    }
  }

  function showResult(game) {
    const winnerName = game.winner === RED ? '红方' : '黑方';
    let kicker = '对局结束';
    if (ui.mode === 'online') {
      const you = online.you;
      if (you && you.role === 'player') kicker = game.winner === you.color ? '恭喜，你赢了' : '惜败，再接再厉';
      else kicker = '观战 · 对局结束';
    } else if (ui.mode === 'ai') {
      kicker = game.winner === RED ? '漂亮！你赢了电脑' : '电脑赢了这一局';
    }
    els.resultKicker.textContent = kicker;
    els.resultTitle.textContent = `${winnerName}胜`;
    els.resultSub.textContent = reasonDescription(game);

    const canRematch = ui.mode !== 'online' || (online.you && online.you.role === 'player');
    els.resultPrimary.textContent = ui.mode === 'online' ? '再来一局' : '新对局';
    els.resultPrimary.hidden = !canRematch;
    els.resultPrimary.parentElement.classList.toggle('single', !canRematch);
    els.resultOverlay.hidden = false;
    ui.resultOpen = true;
  }

  function hideResult() {
    els.resultOverlay.hidden = true;
    ui.resultOpen = false;
  }

  /* ---------------------------- 棋盘交互 ---------------------------- */

  function clearSelection() {
    ui.selected = null;
    ui.targets = [];
  }

  function canHumanAct() {
    if (ui.mode === 'online') {
      const room = ui.onlineRoom;
      const you = online.you;
      if (!room || !you || you.role !== 'player' || !room.started) return false;
      if (online.status !== 'connected' || ui.pendingMove) return false;
      return room.game.status === 'playing' && room.game.turn === you.color;
    }
    if (localGame.status !== 'playing' || ui.aiThinking) return false;
    if (ui.mode === 'ai' && localGame.turn !== RED) return false;
    return true;
  }

  function onBoardClick(event) {
    if (!canHumanAct()) return;
    const point = renderer.hitTest(event.clientX, event.clientY);
    if (point) handlePoint(point);
  }

  function handlePoint(point) {
    const game = activeGame();
    const piece = game.board[point.row][point.col];
    const isTarget = ui.targets.some((m) => m.to.row === point.row && m.to.col === point.col);

    if (ui.selected && isTarget) {
      const from = ui.selected;
      clearSelection();
      if (ui.mode === 'online') {
        submitOnlineMove(from, { row: point.row, col: point.col });
        return;
      }
      const result = localGame.play(from, point);
      refresh();
      if (result.ok) {
        handleLocalMoveEffects(result.move, result.trait);
        if (ui.mode === 'ai') maybeStartAiTurn();
      }
      return;
    }

    if (piece && piece.side === game.turn) {
      if (ui.selected && ui.selected.row === point.row && ui.selected.col === point.col) {
        clearSelection();
      } else {
        ui.selected = { row: point.row, col: point.col };
        ui.targets = X.Rules.legalMovesFrom(game.board, point.row, point.col, game.variant);
        sound.tick();
      }
      refresh();
      return;
    }

    if (ui.selected) {
      clearSelection();
      refresh();
    }
  }

  function onPointerMove(event) {
    if (!canHumanAct()) {
      els.canvas.style.cursor = 'default';
      return;
    }
    const game = activeGame();
    const point = renderer.hitTest(event.clientX, event.clientY);
    let pointer = false;
    if (point) {
      const piece = game.board[point.row][point.col];
      pointer = Boolean(piece && piece.side === game.turn)
        || ui.targets.some((m) => m.to.row === point.row && m.to.col === point.col);
    }
    els.canvas.style.cursor = pointer ? 'pointer' : 'default';
  }

  function submitOnlineMove(from, to) {
    ui.pendingMove = true;
    refresh();
    online.sendMove(from, to).then(() => {
      ui.pendingMove = false;
      refresh();
    }).catch((error) => {
      ui.pendingMove = false;
      onlineUI.toast(error.message || '落子失败，请重试', 'error');
      refresh();
    });
  }

  /* ---------------------------- 本地 / 人机 ---------------------------- */

  function cancelAiTimer() {
    ui.aiToken += 1;
    global.clearTimeout(ui.aiTimer);
    ui.aiTimer = null;
    ui.aiThinking = false;
  }

  function maybeStartAiTurn() {
    if (ui.mode !== 'ai' || localGame.status !== 'playing' || localGame.turn !== BLACK) return;

    ui.aiThinking = true;
    refresh();
    const token = ++ui.aiToken;
    ui.aiTimer = global.setTimeout(() => {
      if (token !== ui.aiToken) return;
      ui.aiThinking = false;
      if (ui.mode !== 'ai' || localGame.status !== 'playing' || localGame.turn !== BLACK) {
        refresh();
        return;
      }
      const move = X.AI.chooseMove(localGame, BLACK);
      let result = null;
      if (move) result = localGame.play(move.from, move.to);
      clearSelection();
      refresh();
      if (result && result.ok) handleLocalMoveEffects(result.move, result.trait);
    }, 450);
  }

  function startNewGame() {
    if (ui.mode === 'online') return;
    cancelAiTimer();
    localGame.reset();
    clearSelection();
    hideResult();
    clearTraitVisuals();
    renderer.clearEffects();
    refresh();
  }

  function undoMove() {
    if (ui.mode === 'online' || localGame.history.length === 0 || ui.aiThinking) return;
    cancelAiTimer();
    localGame.undo();
    // 人机模式下撤销到玩家回合，避免电脑立刻又走一步
    while (ui.mode === 'ai' && localGame.history.length > 0 && localGame.turn !== RED) {
      localGame.undo();
    }
    clearSelection();
    hideResult();
    clearTraitVisuals();
    renderer.clearEffects();
    refresh();
  }

  /** 本地/人机切换规则：重新开局，联网房间的规则由房主创建时决定 */
  function setLocalVariant(variant) {
    if (ui.mode === 'online') return;
    const next = X.normalizeVariant(variant);
    if (next === localGame.variant) return;
    if (localGame.history.length > 0 && localGame.status === 'playing') {
      if (!global.confirm('切换规则会重新开局，当前棋局进度将清空。确定切换吗？')) return;
    }
    cancelAiTimer();
    clearSelection();
    hideResult();
    clearTraitVisuals();
    localGame.setVariant(next);
    renderer.clearEffects();
    sound.modeSwitch();
    refresh();
    if (ui.mode === 'ai') maybeStartAiTurn();
  }

  /* ---------------------------- 联网状态 ---------------------------- */

  function resetOnlineTracking() {
    ui.lastOnlineRoomId = '';
    ui.lastOnlineHistory = 0;
    ui.lastOnlineOver = false;
    ui.lastOnlineInCheck = false;
    ui.lastOnlineChatId = '';
  }

  function onRoomUpdate(room) {
    const you = online.you;
    const game = room.game;
    const sameRoom = ui.lastOnlineRoomId === room.id;
    const prevHistory = ui.lastOnlineHistory;
    const wasOver = ui.lastOnlineOver;
    const wasInCheck = ui.lastOnlineInCheck;
    const lastChat = room.chat && room.chat.length ? room.chat[room.chat.length - 1] : null;
    const newChat = Boolean(lastChat && lastChat.id !== ui.lastOnlineChatId);

    ui.onlineRoom = room;
    if (ui.mode !== 'online') {
      ui.mode = 'online';
      applyModeToDom();
    }
    updateUrlRoom(room.id);

    if (!sameRoom) {
      ui.lastOnlineRoomId = room.id;
      ui.selected = null;
      ui.targets = [];
      ui.pendingMove = false;
      hideResult();
      clearTraitVisuals();
      renderer.clearEffects();
    } else {
      if (game.history.length > prevHistory) {
        const entry = game.history[game.history.length - 1];
        if (entry && entry.move) playMoveEffects(entry.move, entry.trait, game.variant);
        clearSelection();
      }
      if (game.status === 'over' && !wasOver) {
        showResult(game);
        renderer.celebrate();
        const myWin = you && you.role === 'player' && game.winner === you.color;
        if (you && you.role === 'player' && !myWin) sound.lose();
        else sound.win();
      } else if (game.status === 'playing' && game.inCheck && !wasInCheck) {
        flashCheck();
        sound.check();
      }
      if (game.status === 'playing' && game.history.length === 0 && wasOver) {
        hideResult();
        clearTraitVisuals();
        renderer.clearEffects();
      }
      if (newChat && lastChat && !lastChat.system && you && lastChat.playerId !== you.playerId) {
        sound.pop();
      }
    }

    ui.lastOnlineHistory = game.history.length;
    ui.lastOnlineOver = game.status === 'over';
    ui.lastOnlineInCheck = Boolean(game.inCheck);
    ui.lastOnlineChatId = lastChat ? lastChat.id : '';

    onlineUI.setConnection(online.status);
    onlineUI.setRoom(room, you);
    refresh();
  }

  function onExpired(message) {
    const code = ui.onlineRoom ? ui.onlineRoom.id : (online.room ? online.room.id : '');
    if (online.room) online.clearCredentials(online.room.id);
    online.room = null;
    online.you = null;
    online.setStatus('idle');
    ui.onlineRoom = null;
    ui.pendingMove = false;
    resetOnlineTracking();
    hideResult();
    clearTraitVisuals();
    onlineUI.setConnection('idle');
    onlineUI.setRoom(null, null);
    if (ui.mode === 'online') {
      openLobbyForOnline({ code, error: message || '房间已失效，请重新创建或加入' });
    }
    refresh();
  }

  function updateUrlRoom(roomId) {
    try {
      const url = new URL(global.location.href);
      if (url.searchParams.get('room') === roomId) return;
      url.searchParams.set('room', roomId);
      url.hash = '';
      global.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }

  function clearUrlRoom() {
    try {
      const url = new URL(global.location.href);
      if (!url.searchParams.has('room')) return;
      url.searchParams.delete('room');
      url.hash = '';
      global.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }

  function openLobbyForOnline({ code = '', error = '', note = '' } = {}) {
    if (ui.mode !== 'online') {
      ui.mode = 'online';
      applyModeToDom();
    }
    onlineUI.openLobby({ code, error, note });
    refresh();
  }

  async function leaveRoom({ toLocal = true, silent = false } = {}) {
    await online.leave();
    ui.onlineRoom = null;
    ui.pendingMove = false;
    resetOnlineTracking();
    resetOnlineView();
    hideResult();
    clearTraitVisuals();
    renderer.clearEffects();
    clearUrlRoom();
    if (toLocal) {
      ui.mode = 'local';
      applyModeToDom();
      refresh();
    }
    if (!silent) onlineUI.toast('已退出房间', 'info');
  }

  function resetOnlineView() {
    onlineUI.closeLobby();
    onlineUI.setConnection('idle');
    onlineUI.setRoom(null, null);
  }

  async function enterOnline() {
    if (ui.mode !== 'online') return;
    if (ui.onlineRoom) {
      refresh();
      return;
    }
    const params = new URLSearchParams(global.location.search);
    const roomParam = (params.get('room') || '').trim().toUpperCase();
    const candidates = [];
    if (roomParam) candidates.push(roomParam);
    else {
      const last = online.lastRoom();
      if (last) candidates.push(last);
    }

    let failure = '';
    for (const code of candidates) {
      if (!online.loadCredentials(code)) continue;
      try {
        await online.rejoin(code);
        if (ui.mode !== 'online') return;
        onlineUI.closeLobby();
        refresh();
        return;
      } catch (error) {
        if (error.code === 'room-not-found' || error.code === 'unauthorized') {
          online.clearCredentials(code);
          failure = '';
        } else {
          failure = error.message || '无法恢复房间';
          if (error.code === 'network') break;
        }
      }
    }
    if (ui.mode !== 'online') return;
    openLobbyForOnline({
      code: roomParam,
      error: failure,
      note: failure ? '' : '输入昵称后创建房间；或输入好友的房间号加入对局',
    });
  }

  async function switchMode(mode) {
    if (mode === ui.mode) {
      if (mode === 'online' && !ui.onlineRoom) enterOnline();
      return;
    }
    if (ui.mode === 'online' && ui.onlineRoom) {
      if (!global.confirm('离开当前房间并切换到其它模式？')) return;
      await leaveRoom({ toLocal: false, silent: true });
    }
    cancelAiTimer();
    clearSelection();
    hideResult();
    clearTraitVisuals();
    ui.mode = mode;
    if (mode === 'online') {
      applyModeToDom();
      enterOnline();
    } else {
      resetOnlineView();
      applyModeToDom();
      refresh();
      if (mode === 'ai') maybeStartAiTurn();
    }
  }

  async function onResultPrimary() {
    if (ui.mode === 'online') {
      try {
        await online.rematch();
      } catch (error) {
        onlineUI.toast(error.message || '暂时无法开始新对局', 'error');
      }
    } else {
      startNewGame();
    }
  }

  function updateSoundButton() {
    els.soundToggle.setAttribute('aria-pressed', sound.muted ? 'false' : 'true');
    els.soundToggle.title = sound.muted ? '音效已关闭，点击开启' : '音效已开启，点击静音';
  }

  /* ---------------------------- 事件绑定与启动 ---------------------------- */

  online.on('room', onRoomUpdate);
  online.on('status', (status) => {
    onlineUI.setConnection(status);
    if (ui.mode === 'online') refresh();
  });
  online.on('expired', onExpired);

  els.canvas.addEventListener('click', onBoardClick);
  els.canvas.addEventListener('pointermove', onPointerMove);
  els.newGame.addEventListener('click', startNewGame);
  els.undo.addEventListener('click', undoMove);
  els.resultPrimary.addEventListener('click', onResultPrimary);
  els.resultSecondary.addEventListener('click', () => hideResult());
  els.resultOverlay.addEventListener('click', (event) => {
    if (event.target === els.resultOverlay) hideResult();
  });
  els.soundToggle.addEventListener('click', () => {
    sound.toggle();
    updateSoundButton();
  });
  for (const button of els.modeButtons) {
    button.addEventListener('click', () => switchMode(button.dataset.mode));
  }
  for (const button of els.rulesButtons) {
    button.addEventListener('click', () => setLocalVariant(button.dataset.variant));
  }

  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (ui.selected) {
      clearSelection();
      refresh();
    } else if (ui.resultOpen) {
      hideResult();
    }
  });

  function bootstrap() {
    updateSoundButton();
    buildTraitGuide();
    const params = new URLSearchParams(global.location.search);
    const roomParam = (params.get('room') || '').trim().toUpperCase();
    if (roomParam) {
      ui.mode = 'online';
      applyModeToDom();
      enterOnline();
    } else {
      ui.mode = 'local';
      applyModeToDom();
      refresh();
    }
  }

  // 方便在控制台调试 / 二次开发
  global.XiangqiApp = {
    get game() { return activeGame(); },
    localGame,
    renderer,
    ui,
    online,
    onlineUI,
    sound,
    startNewGame,
    setLocalVariant,
  };

  bootstrap();
})(window);
