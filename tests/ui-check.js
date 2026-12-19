'use strict';

/*
 * 无头 Chrome 端到端冒烟测试：
 *  - 本地双人：选中、落子、动画、吃子粒子、悔棋、新局、将军特效
 *  - 人机：电脑思考与悔棋
 *  - 联网：两个标签页创建/加入房间、走子同步、聊天未读、吃子特效、认输结算、再来一局、退出
 *  - 手机视口响应式
 * 运行：node tests/ui-check.js
 * 截图输出到 docs/screenshots/
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server/index.js');

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const DEBUG_PORT = 9339;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function requestJson(method, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: DEBUG_PORT,
      path: pathname,
      method,
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();
    const client = {
      exceptions: [],
      send(method, params = {}) {
        const id = nextId++;
        return new Promise((res, rej) => {
          pending.set(id, { res, rej, method });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      on(method, handler) {
        if (!listeners.has(method)) listeners.set(method, new Set());
        listeners.get(method).add(handler);
        return () => listeners.get(method).delete(handler);
      },
      waitFor(method, timeout = 15000) {
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error(`等待 ${method} 超时`)), timeout);
          const off = client.on(method, (params) => { clearTimeout(timer); off(); res(params); });
        });
      },
    };

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.error) entry.rej(new Error(`${entry.method}: ${msg.error.message}`));
        else entry.res(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Runtime.exceptionThrown') {
          client.exceptions.push(JSON.stringify(msg.params.exceptionDetails));
        }
        const handlers = listeners.get(msg.method);
        if (handlers) for (const fn of [...handlers]) fn(msg.params);
      }
    });
    ws.addEventListener('open', () => resolve(client));
    ws.addEventListener('error', () => reject(new Error('无法连接 Chrome DevTools')));
  });
}

async function evaluate(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (res.exceptionDetails) {
    throw new Error('页面求值失败: ' + JSON.stringify(res.exceptionDetails).slice(0, 700));
  }
  return res.result.value;
}

async function waitUntil(cdp, expression, timeout = 8000, interval = 60) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await evaluate(cdp, expression);
    if (last) return last;
    await sleep(interval);
  }
  throw new Error(`等待条件超时：${expression}`);
}

async function setValue(cdp, selector, value) {
  await evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('缺少元素 ${selector}');
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value;
  })()`);
}

async function clickSelector(cdp, selector) {
  await evaluate(cdp, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('缺少元素 ${selector}');
    el.click();
    return true;
  })()`);
  await sleep(70);
}

async function pointOf(cdp, row, col) {
  return evaluate(cdp, `(() => {
    const app = window.XiangqiApp;
    const r = app.renderer;
    const rect = r.canvas.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      r.canvas.scrollIntoView({ block: 'center', inline: 'center' });
    }
    const box = r.canvas.getBoundingClientRect();
    return {
      x: box.left + r.sx(${col}) * box.width / r.width,
      y: box.top + r.sy(${row}) * box.height / r.height,
    };
  })()`);
}

async function clickCell(cdp, row, col) {
  const { x, y } = await pointOf(cdp, row, col);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x, y, button: 'left', clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x, y, button: 'left', clickCount: 1,
  });
  await sleep(80);
}

async function screenshot(cdp, name) {
  const metrics = await cdp.send('Page.getLayoutMetrics');
  const { width, height } = metrics.cssContentSize;
  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: Math.ceil(width), height: Math.ceil(height), scale: 1 },
  });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(shot.data, 'base64'));
}

async function createPage(viewport = { width: 1280, height: 1000 }, browserContextId = null, browserCdp = null) {
  let target;
  if (browserContextId && browserCdp) {
    const created = await browserCdp.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
    });
    const list = await requestJson('GET', '/json/list');
    target = list.find((item) => item.id === created.targetId);
    if (!target) throw new Error('无法找到新标签页');
  } else {
    target = await requestJson('PUT', '/json/new?about:blank');
  }
  const cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  cdp.on('Page.javascriptDialogOpening', () => {
    cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  });
  return cdp;
}

async function navigate(cdp, url) {
  const loaded = cdp.waitFor('Page.loadEventFired');
  await cdp.send('Page.navigate', { url });
  await loaded;
  await evaluate(cdp, 'document.fonts.ready.then(() => true)');
  await evaluate(cdp, 'window.confirm = () => true; true');
  await sleep(250);
}

async function main() {
  if (!fs.existsSync(CHROME)) throw new Error(`未找到 Chrome: ${CHROME}`);
  fs.mkdirSync(SHOTS, { recursive: true });

  const gameServer = createServer();
  await new Promise((resolve) => gameServer.listen(0, '127.0.0.1', resolve));
  const gamePort = gameServer.address().port;
  const baseUrl = `http://127.0.0.1:${gamePort}/`;

  const profile = path.join(os.tmpdir(), 'opencode', `xiangqi-chrome-${Date.now()}`);
  fs.mkdirSync(profile, { recursive: true });

  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,1000',
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  chrome.on('error', (error) => { console.error('Chrome 启动失败:', error.message); });

  const pages = [];
  let passed = 0;
  const failures = [];
  const check = (condition, message) => {
    if (condition) passed += 1;
    else { failures.push(message); console.log('  ✗ ' + message); }
  };

  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i += 1) {
      try {
        const list = await requestJson('GET', '/json/list');
        ready = Array.isArray(list) && list.some((t) => t.type === 'page');
      } catch { /* 还没就绪 */ }
      if (!ready) await sleep(150);
    }
    if (!ready) throw new Error('Chrome 调试端口未就绪');

    const version = await requestJson('GET', '/json/version');
    const browserCdp = await connect(version.webSocketDebuggerUrl);
    const list = await requestJson('GET', '/json/list');
    const first = list.find((t) => t.type === 'page');
    const page1 = await connect(first.webSocketDebuggerUrl);
    pages.push(page1);
    await page1.send('Page.enable');
    await page1.send('Runtime.enable');
    await page1.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false,
    });
    page1.on('Page.javascriptDialogOpening', () => {
      page1.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    });
    await navigate(page1, baseUrl);

    console.log('\n[1] 初始渲染');
    const initial = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const rect = app.renderer.canvas.getBoundingClientRect();
      return {
        pieceCount: app.game.board.flat().filter(Boolean).length,
        turn: app.game.turn,
        mode: app.ui.mode,
        modeButtons: document.querySelectorAll('#modeSwitch button').length,
        activeMode: document.querySelector('#modeSwitch button.active').dataset.mode,
        roomHidden: document.getElementById('roomCard').hidden,
        chatHidden: document.getElementById('chatTab').hidden,
        canvas: { w: Math.round(rect.width), h: Math.round(rect.height) },
        turnText: document.getElementById('turnText').textContent,
        statusText: document.getElementById('statusText').textContent,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        horizontalScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    })()`);
    check(initial.pieceCount === 32, `页面应渲染 32 枚棋子，实际 ${initial.pieceCount}`);
    check(initial.turn === 'red', '初始应为红方回合');
    check(initial.mode === 'local' && initial.activeMode === 'local', '默认应为本地双人模式');
    check(initial.modeButtons === 3, '应提供本地/人机/联网三种模式');
    check(initial.roomHidden && initial.chatHidden, '本地模式不应显示房间卡片和聊天标签');
    check(initial.canvas.w > 500 && initial.canvas.h > 550, `棋盘应有合理尺寸，实际 ${JSON.stringify(initial.canvas)}`);
    check(initial.turnText === '红方走棋', `回合标题应为 红方走棋，实际 ${initial.turnText}`);
    check(!initial.overflowX, `桌面端不应出现横向滚动（溢出 ${initial.horizontalScroll}px）`);
    await screenshot(page1, '01-start.png');

    console.log('[2] 本地走子与落子动画');
    await clickCell(page1, 7, 7);
    const selected = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        selected: app.ui.selected,
        targets: app.ui.targets.length,
        hasTarget: app.ui.targets.some(m => m.to.row === 7 && m.to.col === 4),
        cursor: app.renderer.canvas.style.cursor,
      };
    })()`);
    check(selected.selected && selected.selected.row === 7 && selected.selected.col === 7, '点击红炮后应被选中');
    check(selected.targets > 0 && selected.hasTarget, '选中红炮后应显示可走位置（含炮二平五）');

    await clickCell(page1, 7, 4);
    const afterRed = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        history: app.game.history.map(h => h.notation),
        turn: app.game.turn,
        selected: app.ui.selected,
        animation: Boolean(app.renderer.animation),
        moveCount: document.getElementById('moveCount').textContent,
        moveList: document.getElementById('moveList').textContent,
        turnText: document.getElementById('turnText').textContent,
        undoDisabled: document.getElementById('undo').disabled,
        soundOn: document.getElementById('soundToggle').getAttribute('aria-pressed'),
      };
    })()`);
    check(afterRed.history.length === 1 && afterRed.history[0] === '炮二平五', `棋谱应记录 炮二平五，实际 ${JSON.stringify(afterRed.history)}`);
    check(afterRed.turn === 'black', '红走后应轮到黑方');
    check(afterRed.selected === null, '落子后应清除选中状态');
    check(afterRed.animation, '落子后应启动滑行动画');
    check(afterRed.moveCount === '1 手', `手数应为 1 手，实际 ${afterRed.moveCount}`);
    check(afterRed.moveList.includes('炮二平五'), '棋谱列表应显示 炮二平五');
    check(afterRed.turnText === '黑方走棋', '回合标题应切换为黑方走棋');
    check(afterRed.undoDisabled === false, '有棋谱后悔棋按钮应可用');
    check(afterRed.soundOn === 'true', '默认应开启音效');

    await clickCell(page1, 2, 1);
    await clickCell(page1, 2, 4);
    const afterBlack = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        history: app.game.history.map(h => h.notation),
        turn: app.game.turn,
        moveCount: document.getElementById('moveCount').textContent,
        rows: document.querySelectorAll('#moveList li').length,
        lastText: document.querySelector('#moveList li').textContent,
      };
    })()`);
    check(afterBlack.history.length === 2 && afterBlack.history[1] === '炮2平5', `黑方记谱应为 炮2平5，实际 ${JSON.stringify(afterBlack.history)}`);
    check(afterBlack.turn === 'red', '黑走后应轮到红方');
    check(afterBlack.rows === 1 && afterBlack.lastText.includes('炮2平5'), '棋谱应按回合合并显示一行');
    await screenshot(page1, '02-midgame.png');

    console.log('[3] 吃子粒子 / 悔棋 / 新局');
    await clickCell(page1, 7, 4);
    await clickCell(page1, 3, 4);
    const captured = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const last = app.game.history[app.game.history.length - 1];
      return {
        n: app.game.history.length,
        captured: last && last.captured,
        particles: app.renderer.particles.length,
        animation: Boolean(app.renderer.animation),
        pieces: app.game.board.flat().filter(Boolean).length,
      };
    })()`);
    check(captured.n === 3 && captured.captured && captured.captured.type === 'pawn', '炮五进四应吃掉黑卒');
    check(captured.particles > 0, '吃子时应产生粒子爆发');
    check(captured.animation, '吃子时应有滑行动画');
    check(captured.pieces === 31, '吃子后棋盘应剩 31 枚棋子');

    await clickSelector(page1, '#undo');
    const afterUndo = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return { n: app.game.history.length, turn: app.game.turn, pieces: app.game.board.flat().filter(Boolean).length };
    })()`);
    check(afterUndo.n === 2 && afterUndo.turn === 'red' && afterUndo.pieces === 32, '悔棋一次应回滚吃子');

    await clickSelector(page1, '#newGame');
    const afterNew = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        n: app.game.history.length, turn: app.game.turn,
        pieces: app.game.board.flat().filter(Boolean).length,
        undoDisabled: document.getElementById('undo').disabled,
        emptyVisible: !document.getElementById('emptyHint').hidden,
      };
    })()`);
    check(afterNew.n === 0 && afterNew.turn === 'red' && afterNew.pieces === 32, '新对局应恢复初始局面');
    check(afterNew.undoDisabled, '新对局后悔棋按钮应禁用');
    check(afterNew.emptyVisible, '新对局后应显示“尚未落子”');

    console.log('[4] 将军特效');
    await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const g = app.localGame;
      g.reset();
      const board = Array.from({ length: 10 }, () => Array(9).fill(null));
      board[0][4] = { type: 'general', side: 'black' };
      board[9][4] = { type: 'general', side: 'red' };
      board[2][0] = { type: 'rook', side: 'red' };
      board[5][4] = { type: 'pawn', side: 'black' };
      g.board = board;
      g.turn = 'red';
      g.status = 'playing';
      g.winner = null;
      g.endReason = null;
      g.inCheck = false;
      g.lastMove = null;
      g.history = [];
      app.ui.selected = null;
      app.ui.targets = [];
      app.renderer.draw(g, { selected: null, targets: [] });
      return true;
    })()`);
    await clickCell(page1, 2, 0);
    await clickCell(page1, 0, 0);
    const checkState = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        inCheck: app.game.inCheck,
        flash: document.getElementById('checkFlash').classList.contains('show'),
        shake: document.getElementById('boardCard').classList.contains('shake'),
        status: document.getElementById('statusText').textContent,
        history: app.game.history.length,
      };
    })()`);
    check(checkState.inCheck && checkState.history === 1, '车沉底应将黑方一军');
    check(checkState.flash && checkState.shake, '将军时应出现闪屏与棋盘抖动');
    check(checkState.status.includes('将军'), `状态栏应提示将军，实际 ${checkState.status}`);
    await screenshot(page1, '03-check.png');
    await clickSelector(page1, '#newGame');

    console.log('[5] 人机对战');
    await clickSelector(page1, '#modeSwitch button[data-mode="ai"]');
    check(await evaluate(page1, `window.XiangqiApp.ui.mode === 'ai'`), '应切换到人机模式');
    await clickCell(page1, 7, 7);
    await clickCell(page1, 7, 4);
    const thinking = await evaluate(page1, `({
      thinking: window.XiangqiApp.ui.aiThinking,
      status: document.getElementById('statusText').textContent,
    })`);
    check(thinking.thinking === true && thinking.status.includes('思考'), '人机模式电脑应进入思考状态');
    await sleep(1200);
    const afterAi = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        n: app.game.history.length,
        turn: app.game.turn,
        thinking: app.ui.aiThinking,
        history: app.game.history.map(h => h.notation),
      };
    })()`);
    check(afterAi.n === 2 && afterAi.turn === 'red' && !afterAi.thinking, `电脑应完成一步，实际 ${JSON.stringify(afterAi)}`);
    check(afterAi.history[0] === '炮二平五', '人机模式红方记谱正确');
    await screenshot(page1, '04-pve.png');
    await clickSelector(page1, '#undo');
    await sleep(120);
    const afterAiUndo = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return { n: app.game.history.length, turn: app.game.turn, thinking: app.ui.aiThinking };
    })()`);
    check(afterAiUndo.n === 0 && afterAiUndo.turn === 'red' && !afterAiUndo.thinking, '人机模式悔棋应回到玩家回合');

    console.log('[6] 音效开关与联网大厅');
    await clickSelector(page1, '#soundToggle');
    check(await evaluate(page1, `document.getElementById('soundToggle').getAttribute('aria-pressed') === 'false'`), '点击音效应静音');
    await clickSelector(page1, '#soundToggle');
    check(await evaluate(page1, `document.getElementById('soundToggle').getAttribute('aria-pressed') === 'true'`), '再次点击应恢复音效');

    await clickSelector(page1, '#modeSwitch button[data-mode="online"]');
    await waitUntil(page1, `!document.getElementById('lobby').hidden`);
    check(await evaluate(page1, `window.XiangqiApp.ui.mode === 'online'`), '应进入联网模式并打开大厅');
    await setValue(page1, '#nickname', '红方小明');
    await clickSelector(page1, '#createRoom');
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom !== null`, 10000);
    const roomInfo = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        code: app.ui.onlineRoom.id,
        color: app.online.you.color,
        role: app.online.you.role,
        roomCodeText: document.getElementById('roomCode').textContent,
        roomHidden: document.getElementById('roomCard').hidden,
        chatHidden: document.getElementById('chatTab').hidden,
        started: app.ui.onlineRoom.started,
        url: location.search,
        conn: document.getElementById('connDot').dataset.status,
      };
    })()`);
    const roomCode = roomInfo.code;
    check(/^[A-Z0-9]{5}$/.test(roomCode), `房间码应为 5 位，实际 ${roomCode}`);
    check(roomInfo.color === 'red' && roomInfo.role === 'player', '创建者应执红');
    check(roomInfo.roomCodeText === roomCode && !roomInfo.roomHidden, '房间卡片应显示房间码');
    check(!roomInfo.chatHidden, '进入房间后应显示聊天标签');
    check(roomInfo.started === false, '创建后应等待对手');
    check(roomInfo.url.includes('room=' + roomCode), '地址栏应带上房间邀请参数');
    await waitUntil(page1, `document.getElementById('connDot').dataset.status === 'connected'`, 8000);
    check(true, '红方 SSE 已连接');
    const invite = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        link: app.onlineUI.inviteLink(app.online.room.id),
        lan: app.online.lanOrigins,
        origin: location.origin,
      };
    })()`);
    const expectedOrigin = invite.lan.length > 0 ? invite.lan[0] : invite.origin;
    check(invite.link === `${expectedOrigin}/?room=${roomCode}`, `邀请链接应可直接发给朋友，实际 ${invite.link}`);
    await sleep(350);
    await screenshot(page1, '05-online-waiting.png');

    console.log('[7] 第二标签页加入房间');
    // 用独立的浏览器上下文模拟另一台设备，避免两个标签页共享 localStorage 中的座位凭证
    const { browserContextId } = await browserCdp.send('Target.createBrowserContext');
    const page2 = await createPage(undefined, browserContextId, browserCdp);
    pages.push(page2);
    await navigate(page2, `${baseUrl}?room=${roomCode}`);
    await waitUntil(page2, `!document.getElementById('lobby').hidden`);
    const lobbyPrefill = await evaluate(page2, `(() => ({
      code: document.getElementById('joinCode').value,
      note: document.getElementById('lobbyError').textContent,
    }))()`);
    check(lobbyPrefill.code === roomCode, '邀请链接应预填房间号');
    check(lobbyPrefill.note.length > 0, '邀请链接应给出加入提示');
    await setValue(page2, '#nickname', '黑方小红');
    await clickSelector(page2, '#joinRoom');
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom !== null`, 10000);
    const blackInfo = await evaluate(page2, `(() => {
      const app = window.XiangqiApp;
      return {
        color: app.online.you.color,
        role: app.online.you.role,
        started: app.ui.onlineRoom.started,
        flipped: app.renderer.flipped,
        status: document.getElementById('statusText').textContent,
        players: app.ui.onlineRoom.players.map(p => ({ color: p.color, online: p.online, name: p.name })),
      };
    })()`);
    check(blackInfo.color === 'black' && blackInfo.role === 'player', '第二位玩家应执黑');
    check(blackInfo.started, '双方就位后应自动开始');
    check(blackInfo.flipped === true, '黑方视角应翻转棋盘');
    check(blackInfo.players.length === 2 && blackInfo.players.every((p) => p.online), '双方在线状态应同步');
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom && window.XiangqiApp.ui.onlineRoom.players.length === 2`);
    await waitUntil(page1, `document.getElementById('connDot').dataset.status === 'connected'`, 8000);
    await waitUntil(page2, `document.getElementById('connDot').dataset.status === 'connected'`, 8000);

    console.log('[8] 联网走子同步与动画');
    await clickCell(page1, 7, 7);
    await clickCell(page1, 7, 4);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.game.history.length === 1`, 8000);
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom.game.history.length === 1`, 8000);
    const redSynced = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        notation: app.ui.onlineRoom.game.history[0].notation,
        turn: app.ui.onlineRoom.game.turn,
        status: document.getElementById('statusText').textContent,
      };
    })()`);
    check(redSynced.notation === '炮二平五' && redSynced.turn === 'black', '红方着法应被服务端接受并轮到黑方');
    check(redSynced.status.includes('等待对手'), `红方应等待对手，实际 ${redSynced.status}`);
    const blackAnim = await evaluate(page2, `({ animation: Boolean(window.XiangqiApp.renderer.animation) })`);
    check(blackAnim.animation, '黑方收到着法后应播放滑行动画');

    await clickCell(page2, 0, 1);
    await clickCell(page2, 2, 2);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.game.history.length === 2`, 8000);
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom.game.history.length === 2`, 8000);
    const blackSynced = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        notation: app.ui.onlineRoom.game.history[1].notation,
        turn: app.ui.onlineRoom.game.turn,
        status: document.getElementById('statusText').textContent,
      };
    })()`);
    check(blackSynced.notation === '马8进7' || blackSynced.notation.includes('马'), `黑方记谱应同步，实际 ${blackSynced.notation}`);
    check(blackSynced.turn === 'red', '黑方走子后应轮到红方');
    check(blackSynced.status.includes('轮到你'), `红方应看到轮到自己，实际 ${blackSynced.status}`);

    console.log('[9] 联网聊天与未读提示');
    await clickSelector(page2, '#chatTab');
    await setValue(page2, '#chatInput', '你好，红方！请多指教。');
    await clickSelector(page2, '#chatSend');
    await waitUntil(page2, `document.getElementById('chatLog').textContent.includes('请多指教')`, 8000);
    await waitUntil(page1, `document.getElementById('chatBadge').hidden === false`, 8000);
    const unread = await evaluate(page1, `(() => ({
      badge: document.getElementById('chatBadge').textContent,
      badgeHidden: document.getElementById('chatBadge').hidden,
    }))()`);
    check(!unread.badgeHidden && unread.badge === '1', `红方应收到 1 条未读，实际 ${JSON.stringify(unread)}`);
    await clickSelector(page1, '#chatTab');
    const chatOnRed = await evaluate(page1, `(() => {
      const log = document.getElementById('chatLog');
      const msg = [...log.querySelectorAll('.chat-msg')].find(m => m.textContent.includes('请多指教'));
      return {
        badgeHidden: document.getElementById('chatBadge').hidden,
        found: Boolean(msg),
        colorClass: msg ? msg.className : '',
        name: msg ? msg.querySelector('.chat-name').textContent : '',
        text: msg ? msg.querySelector('.chat-text').textContent : '',
        mine: msg ? msg.classList.contains('mine') : null,
      };
    })()`);
    check(chatOnRed.found && chatOnRed.text.includes('请多指教'), '红方聊天面板应显示黑方消息');
    check(chatOnRed.name === '黑方小红' && chatOnRed.colorClass.includes('color-black'), '聊天应显示昵称与黑方颜色');
    check(chatOnRed.mine === false, '黑方消息在红方一侧不应显示为自己的消息');
    check(chatOnRed.badgeHidden, '打开聊天后未读角标应消失');
    await screenshot(page1, '06-online-chat.png');

    await setValue(page1, '#chatInput', '承让承让，开始吧！');
    await clickSelector(page1, '#chatSend');
    await waitUntil(page2, `document.getElementById('chatLog').textContent.includes('承让承让')`, 8000);
    const mineOnBlack = await evaluate(page2, `(() => {
      const msg = [...document.querySelectorAll('#chatLog .chat-msg')].find(m => m.textContent.includes('承让承让'));
      return { found: Boolean(msg), mine: msg ? msg.classList.contains('mine') : null, name: msg ? msg.querySelector('.chat-name').textContent : '' };
    })()`);
    check(mineOnBlack.found && mineOnBlack.mine === false && mineOnBlack.name === '红方小明', '黑方应看到红方消息并正确署名');

    console.log('[10] 联网吃子特效');
    await clickCell(page1, 7, 4);
    await clickCell(page1, 3, 4);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.game.history.length === 3`, 8000);
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom.game.history.length === 3`, 8000);
    const onlineCapture = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const last = app.ui.onlineRoom.game.history[2];
      return {
        captured: last && last.captured,
        particles: app.renderer.particles.length,
        animation: Boolean(app.renderer.animation),
      };
    })()`);
    check(onlineCapture.captured && onlineCapture.captured.type === 'pawn', '联网吃子应记录被吃棋子');
    check(onlineCapture.particles > 0 || onlineCapture.animation, '联网吃子应触发动画或粒子');
    const blackParticles = await evaluate(page2, `window.XiangqiApp.renderer.particles.length > 0`);
    check(blackParticles, '黑方也应看到吃子粒子');

    console.log('[11] 认输结算、彩带与再来一局');
    await clickSelector(page2, '#resign');
    await waitUntil(page1, `!document.getElementById('resultOverlay').hidden`, 8000);
    await waitUntil(page2, `!document.getElementById('resultOverlay').hidden`, 8000);
    const redResult = await evaluate(page1, `(() => ({
      title: document.getElementById('resultTitle').textContent,
      sub: document.getElementById('resultSub').textContent,
      kicker: document.getElementById('resultKicker').textContent,
      primary: document.getElementById('resultPrimary').textContent,
      particles: window.XiangqiApp.renderer.particles.length,
      status: document.getElementById('statusText').textContent,
    }))()`);
    const blackResult = await evaluate(page2, `(() => ({
      title: document.getElementById('resultTitle').textContent,
      kicker: document.getElementById('resultKicker').textContent,
      particles: window.XiangqiApp.renderer.particles.length,
    }))()`);
    check(redResult.title === '红方胜' && redResult.sub.includes('认输'), '结算面板应显示红方胜、黑方认输');
    check(redResult.kicker.includes('恭喜') && blackResult.kicker.includes('惜败'), '双方应看到各自胜负文案');
    check(redResult.particles > 0 && blackResult.particles > 0, '结算时应播放彩带粒子');
    check(redResult.status.includes('再来一局'), '结算后应提示再来一局');
    await screenshot(page1, '07-online-result.png');

    await clickSelector(page1, '#resultPrimary');
    await waitUntil(page1, `document.getElementById('resultOverlay').hidden === true`, 8000);
    await waitUntil(page2, `document.getElementById('resultOverlay').hidden === true`, 8000);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.game.history.length === 0`, 8000);
    const rematch = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        n: app.ui.onlineRoom.game.history.length,
        turn: app.ui.onlineRoom.game.turn,
        status: app.ui.onlineRoom.game.status,
        pieces: app.ui.onlineRoom.game.board.flat().filter(Boolean).length,
      };
    })()`);
    check(rematch.n === 0 && rematch.turn === 'red' && rematch.status === 'playing' && rematch.pieces === 32, '再来一局应重置棋盘');

    console.log('[12] 离开房间与座位释放');
    await clickSelector(page2, '#leaveRoom');
    await waitUntil(page2, `window.XiangqiApp.ui.mode === 'local'`, 8000);
    const leftBlack = await evaluate(page2, `(() => ({
      mode: window.XiangqiApp.ui.mode,
      roomHidden: document.getElementById('roomCard').hidden,
      url: location.search,
      room: window.XiangqiApp.ui.onlineRoom,
    }))()`);
    check(leftBlack.mode === 'local' && leftBlack.roomHidden && leftBlack.room === null, '黑方退出后应回到本地模式');
    check(!leftBlack.url.includes('room='), '退出后应清理邀请参数');
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.players.length === 1`, 8000);
    const seatOpen = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        started: app.ui.onlineRoom.started,
        waitingRow: document.querySelector('.player-row.black').classList.contains('waiting'),
        status: document.getElementById('statusText').textContent,
        resignHidden: document.getElementById('resign').hidden,
        rematchHidden: document.getElementById('rematch').hidden,
      };
    })()`);
    check(seatOpen.started === false && seatOpen.waitingRow, '黑方主动离开后应释放座位并显示等待对手');
    check(seatOpen.status.includes('等待对手') && seatOpen.resignHidden && seatOpen.rematchHidden, '等待新对手时不能认输或重开');
    await screenshot(page1, '08-online-seat-open.png');
    await clickSelector(page1, '#leaveRoom');
    await waitUntil(page1, `window.XiangqiApp.ui.mode === 'local'`, 8000);
    await sleep(2800);

    console.log('[13] 手机视口响应式');
    await evaluate(page1, `document.getElementById('newGame').click()`);
    await page1.send('Emulation.setDeviceMetricsOverride', {
      width: 430, height: 932, deviceScaleFactor: 2, mobile: true,
    });
    await sleep(350);
    const mobile = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const rect = app.renderer.canvas.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        canvasW: Math.round(rect.width),
        widest: Math.max(...[...document.querySelectorAll('.panel, .board-card')].map(e => Math.round(e.getBoundingClientRect().width))),
        tabsVisible: document.getElementById('tabs').getBoundingClientRect().height > 0,
      };
    })()`);
    check(mobile.overflow <= 0, `手机视口不应横向溢出，实际 ${mobile.overflow}px`);
    check(mobile.canvasW > 300 && mobile.canvasW <= 430, `手机端棋盘应自适应宽度，实际 ${mobile.canvasW}`);
    check(mobile.tabsVisible, '手机端应保留棋谱标签');
    await screenshot(page1, '09-mobile.png');

    console.log('[14] 特殊模式：规则开关与专属特性');
    await clickSelector(page1, '#rulesSwitch button[data-variant="special"]');
    await sleep(320);
    const mobileSpecial = await evaluate(page1, `(() => {
      const guide = document.getElementById('traitGuide');
      return {
        variant: window.XiangqiApp.localGame.variant,
        guideHidden: guide.hidden,
        guideWidth: Math.round(guide.getBoundingClientRect().width),
        panelWidth: Math.round(document.querySelector('.panel').getBoundingClientRect().width),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        viewportWidth: document.documentElement.clientWidth,
      };
    })()`);
    check(mobileSpecial.variant === 'special' && !mobileSpecial.guideHidden && mobileSpecial.guideWidth <= mobileSpecial.panelWidth, '430px 手机视口下特殊图鉴完整显示在面板内');
    check(mobileSpecial.overflow <= 0, `手机端特殊模式不应横向溢出，实际 ${mobileSpecial.overflow}px`);
    await screenshot(page1, '13-special-mobile.png');
    await page1.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false,
    });
    await sleep(300);
    await clickSelector(page1, '#newGame');
    await clickSelector(page1, '#rulesSwitch button[data-variant="special"]');
    const specialUi = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        variant: app.localGame.variant,
        active: document.querySelector('#rulesSwitch button.active').dataset.variant,
        pressed: document.querySelector('#rulesSwitch button[data-variant="special"]').getAttribute('aria-pressed'),
        boardVariant: document.getElementById('boardCard').dataset.variant,
        guideHidden: document.getElementById('traitGuide').hidden,
        guideOpen: document.getElementById('traitGuide').open,
        traitCount: document.querySelectorAll('#traitList .trait-item').length,
        traitNames: [...document.querySelectorAll('#traitList .trait-item b')].map(n => n.textContent),
        traitRules: document.querySelectorAll('#traitList .trait-rule').length,
        desc: document.getElementById('rulesDesc').textContent,
        hint: document.getElementById('hint').textContent,
        calloutHidden: document.getElementById('skillCallout').hidden,
        normalGameMoves: app.renderer._game.variant,
        overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    check(specialUi.variant === 'special' && specialUi.active === 'special' && specialUi.pressed === 'true', '点击“特殊模式”后规则状态切换为 special');
    check(specialUi.boardVariant === 'special' && specialUi.normalGameMoves === 'special', '棋盘进入星穹觉醒外观');
    check(specialUi.guideHidden === false && specialUi.guideOpen, '特殊模式下“神兵觉醒图鉴”自动展开');
    check(specialUi.traitCount === 7 && specialUi.traitRules === 7 && specialUi.traitNames.join(',') === '破阵斩,天马行空,火力全开,飞象过河,金钟护卫,帝王之怒,狂战之兵', '图鉴列出七类棋子的专属特性');
    check(specialUi.desc.includes('双方棋子') && specialUi.hint.includes('神兵觉醒') && !specialUi.calloutHidden, '特殊规则说明与提示同步更新');
    check(!specialUi.overflowing, '特殊模式侧栏不造成横向滚动');

    await clickCell(page1, 6, 0);
    const specialTargets = await evaluate(page1, `window.XiangqiApp.ui.targets.map(m => m.to.row + ':' + m.to.col)`);
    check(specialTargets.includes('6:1') && specialTargets.includes('5:0'), '特殊模式选兵可出现横走与前进目标');
    await clickCell(page1, 6, 1);
    const specialMoveUi = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const last = app.game.history[app.game.history.length - 1];
      const banner = document.getElementById('traitBanner');
      return {
        n: app.game.history.length,
        notation: last && last.notation,
        trait: last && last.trait,
        animation: Boolean(app.renderer.animation),
        particles: app.renderer.particles.length,
        fxKinds: [...new Set(app.renderer.fx.map(e => e.kind))],
        bannerShown: banner.classList.contains('show'),
        bannerTriggered: banner.dataset.triggered,
        bannerType: banner.dataset.type,
        bannerText: banner.textContent,
        bannerOpacity: getComputedStyle(banner).opacity,
        callout: document.getElementById('skillCallout').textContent,
        lastTrait: app.ui.lastTrait && app.ui.lastTrait.name,
        pawnAtOld: app.game.board[6][0],
        pawnAtNew: app.game.board[6][1] && app.game.board[6][1].type,
      };
    })()`);
    check(specialMoveUi.n === 1 && specialMoveUi.pawnAtNew === 'pawn' && !specialMoveUi.pawnAtOld, '浏览器中特殊模式下未过河兵成功横走');
    check(specialMoveUi.trait && specialMoveUi.trait.name === '狂战之兵' && specialMoveUi.trait.triggered === true, '特殊走法返回并记录狂战之兵特性');
    check(specialMoveUi.particles > 0 && specialMoveUi.fxKinds.includes('slash') && specialMoveUi.animation, '狂战之兵触发专属斩击、粒子与滑行动画');
    check(specialMoveUi.bannerShown && specialMoveUi.bannerTriggered === 'true' && specialMoveUi.bannerType === 'pawn'
      && specialMoveUi.bannerText.includes('狂战之兵'), '觉醒横幅展示特性名称与触发状态');
    check(specialMoveUi.callout.includes('狂战之兵') && specialMoveUi.lastTrait === '狂战之兵', '侧栏显示最近触发的棋子特性');
    await sleep(40);
    await screenshot(page1, '10-special-awakening.png');
    await sleep(1400);

    console.log('[15] 特殊模式：直击爆炸与悔棋');
    await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const g = app.localGame;
      const X = window.Xiangqi;
      g.reset();
      const board = Array.from({ length: 10 }, () => Array(9).fill(null));
      board[0][4] = { type: 'general', side: 'black' };
      board[9][4] = { type: 'general', side: 'red' };
      board[4][4] = { type: 'pawn', side: 'black' };
      board[7][4] = { type: 'cannon', side: 'red' };
      g.board = board;
      g.turn = 'red';
      g.status = 'playing';
      g.winner = null;
      g.endReason = null;
      g.history = [];
      g.lastMove = null;
      g.inCheck = X.Rules.isInCheck(board, 'red', g.variant);
      app.ui.selected = null;
      app.ui.targets = [];
      app.ui.lastTrait = null;
      app.renderer.clearEffects();
      return true;
    })()`);
    await clickCell(page1, 7, 4);
    const cannonTargets = await evaluate(page1, `window.XiangqiApp.ui.targets.map(m => m.to.row + ':' + m.to.col)`);
    check(cannonTargets.includes('4:4') && cannonTargets.includes('0:4'), '特殊模式的炮无需炮架即可瞄准首敌与后方目标');
    await clickCell(page1, 4, 4);
    const boomState = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const last = app.game.history[app.game.history.length - 1];
      return {
        trait: last && last.trait,
        captured: last && last.captured && last.captured.type,
        pieces: app.game.board.flat().filter(Boolean).length,
        inCheck: app.game.inCheck,
        fxKinds: [...new Set(app.renderer.fx.map(e => e.kind))],
        particles: app.renderer.particles.length,
        flashes: app.renderer.fx.filter(e => e.kind === 'flash').length,
        rings: app.renderer.fx.filter(e => e.kind === 'ring').length,
        bannerText: document.getElementById('traitBanner').textContent,
        quake: document.getElementById('boardCard').classList.contains('quake-special'),
        status: document.getElementById('statusText').textContent,
        callout: document.getElementById('skillCallout').textContent,
      };
    })()`);
    check(boomState.trait && boomState.trait.name === '火力全开' && boomState.trait.triggered === true && boomState.captured === 'pawn', '无炮架直击黑卒被接受并触发火力全开');
    check(boomState.pieces === 3 && boomState.inCheck === true && boomState.status.includes('将军'), '直击吃掉黑卒并依特殊炮规将黑将一军');
    check(boomState.particles > 60 && boomState.fxKinds.includes('flash') && boomState.fxKinds.includes('ring') && boomState.flashes >= 1 && boomState.rings >= 3, '吃子产生多层冲击波、闪光与大量粒子');
    check(boomState.quake && boomState.bannerText.includes('火力全开') && boomState.callout.includes('火力全开'), '吃子大爆炸伴随震屏、专属横幅与侧栏觉醒记录');
    await sleep(150);
    await screenshot(page1, '11-special-explosion.png');
    await sleep(1200);
    await clickSelector(page1, '#undo');
    const afterSpecialUndo = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        n: app.game.history.length,
        turn: app.game.turn,
        variant: app.game.variant,
        piece: app.game.board[4][4] && app.game.board[4][4].type,
        lastTrait: app.ui.lastTrait,
      };
    })()`);
    check(afterSpecialUndo.n === 0 && afterSpecialUndo.variant === 'special' && afterSpecialUndo.piece === 'pawn', '悔棋恢复被吃棋子且保留特殊规则');
    await clickSelector(page1, '#newGame');
    const retainedSpecial = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return { variant: app.localGame.variant, pieces: app.localGame.board.flat().filter(Boolean).length, guide: !document.getElementById('traitGuide').hidden };
    })()`);
    check(retainedSpecial.variant === 'special' && retainedSpecial.pieces === 32 && retainedSpecial.guide, '特殊模式下新对局保留特殊规则与图鉴');
    const traitFxCoverage = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const X = window.Xiangqi;
      const r = app.renderer;
      const move = { from: { row: 9, col: 4 }, to: { row: 8, col: 3 }, piece: { type: 'general', side: 'red' }, captured: null };
      const result = {};
      for (const type of X.TRAIT_ORDER) {
        const info = X.TRAITS[type];
        r.fx = [];
        r.particles = [];
        r.playMove(move, { variant: 'special', trait: { type, name: info.name, rule: info.rule, triggered: true } });
        r.renderFrame(performance.now());
        result[type] = {
          kinds: [...new Set(r.fx.map(e => e.kind))],
          rings: r.fx.filter(e => e.kind === 'ring').length,
          particles: r.particles.length,
          animation: Boolean(r.animation),
        };
      }
      r.clearEffects();
      return result;
    })()`);
    const expectedFx = {
      rook: 'slash', horse: 'bolt', cannon: 'beam', elephant: 'ring',
      advisor: 'shield', general: 'bolt', pawn: 'slash',
    };
    check(Object.keys(traitFxCoverage).length === 7 && Object.keys(expectedFx).every((type) =>
      traitFxCoverage[type].particles > 0 && traitFxCoverage[type].kinds.includes('flash')
      && traitFxCoverage[type].kinds.includes(expectedFx[type]) && traitFxCoverage[type].animation), '七类棋子的觉醒特效均能生成对应配色、粒子与专属形态');
    check(traitFxCoverage.elephant.rings >= 3 && traitFxCoverage.advisor.kinds.includes('shield'), '飞象过河叠加水波环，金钟护卫绘制金色护盾');
    await clickSelector(page1, '#rulesSwitch button[data-variant="normal"]');
    const backToNormal = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        variant: app.localGame.variant,
        active: document.querySelector('#rulesSwitch button.active').dataset.variant,
        guideHidden: document.getElementById('traitGuide').hidden,
        boardVariant: document.getElementById('boardCard').dataset.variant,
        pieces: app.localGame.board.flat().filter(Boolean).length,
      };
    })()`);
    check(backToNormal.variant === 'normal' && backToNormal.active === 'normal' && backToNormal.guideHidden && backToNormal.boardVariant === 'normal' && backToNormal.pieces === 32, '切回正常模式隐藏图鉴并重置为经典开局');

    console.log('[16] 联网特殊模式：创建、加入与同步');
    await clickSelector(page1, '#modeSwitch button[data-mode="online"]');
    await waitUntil(page1, `!document.getElementById('lobby').hidden`);
    await clickSelector(page1, '#lobbyRules button[data-variant="special"]');
    const lobbyChoice = await evaluate(page1, `(() => ({
      active: document.querySelector('#lobbyRules button.active').dataset.variant,
      pressed: document.querySelector('#lobbyRules button[data-variant="special"]').getAttribute('aria-pressed'),
      hint: document.getElementById('lobbyRuleHint').textContent,
      uiVariant: window.XiangqiApp.onlineUI.getVariant(),
    }))()`);
    check(lobbyChoice.active === 'special' && lobbyChoice.pressed === 'true' && lobbyChoice.uiVariant === 'special' && lobbyChoice.hint.includes('神兵觉醒'), '联网大厅可选择神兵觉醒规则');
    await setValue(page1, '#nickname', '神兵房主');
    await clickSelector(page1, '#createRoom');
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom !== null`, 10000);
    const specialOnline = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      return {
        code: app.ui.onlineRoom.id,
        variant: app.ui.onlineRoom.game.variant,
        badgeVariant: document.getElementById('roomRule').dataset.variant,
        badgeText: document.getElementById('roomRuleText').textContent,
        rulesHidden: document.getElementById('rulesBar').hidden,
        buttonsDisabled: [...document.querySelectorAll('#rulesSwitch button')].every(b => b.disabled),
        guideHidden: document.getElementById('traitGuide').hidden,
        guideCount: document.querySelectorAll('#traitList .trait-item').length,
        desc: document.getElementById('rulesDesc').textContent,
      };
    })()`);
    const specialOnlineCode = specialOnline.code;
    check(specialOnline.variant === 'special' && specialOnline.badgeVariant === 'special' && specialOnline.badgeText.includes('神兵觉醒'), '联网创建房间后显示特殊规则徽章');
    check(!specialOnline.rulesHidden && specialOnline.buttonsDisabled && !specialOnline.guideHidden && specialOnline.guideCount === 7, '联网特殊房间展示图鉴并锁定规则，不可中途切换');
    check(specialOnline.desc.includes('本房间已锁定'), '联网房间的规则说明明确提示已锁定');
    await waitUntil(page1, `document.getElementById('connDot').dataset.status === 'connected'`, 8000);

    await navigate(page2, `${baseUrl}?room=${specialOnlineCode}`);
    await waitUntil(page2, `!document.getElementById('lobby').hidden`);
    await setValue(page2, '#nickname', '神兵黑方');
    await clickSelector(page2, '#joinRoom');
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom !== null`, 10000);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom && window.XiangqiApp.ui.onlineRoom.players.length === 2`, 8000);
    await waitUntil(page2, `document.getElementById('connDot').dataset.status === 'connected'`, 8000);
    const joinedSpecial = await evaluate(page2, `(() => {
      const app = window.XiangqiApp;
      return {
        color: app.online.you.color,
        flipped: app.renderer.flipped,
        variant: app.ui.onlineRoom.game.variant,
        badgeVariant: document.getElementById('roomRule').dataset.variant,
        badgeText: document.getElementById('roomRuleText').textContent,
        guideHidden: document.getElementById('traitGuide').hidden,
        buttonsDisabled: [...document.querySelectorAll('#rulesSwitch button')].every(b => b.disabled),
        rendererVariant: app.renderer.variant,
      };
    })()`);
    check(joinedSpecial.color === 'black' && joinedSpecial.flipped && joinedSpecial.variant === 'special' && joinedSpecial.rendererVariant === 'special', '加入方沿用特殊规则与星穹棋盘，黑方视角已翻转');
    check(joinedSpecial.badgeVariant === 'special' && joinedSpecial.badgeText.includes('神兵觉醒') && !joinedSpecial.guideHidden && joinedSpecial.buttonsDisabled, '加入方的房间徽章与图鉴同步，规则只读');

    await clickCell(page1, 6, 0);
    await clickCell(page1, 6, 1);
    await waitUntil(page1, `window.XiangqiApp.ui.onlineRoom.game.history.length === 1`, 8000);
    await waitUntil(page2, `window.XiangqiApp.ui.onlineRoom.game.history.length === 1`, 8000);
    const onlineSpecialRed = await evaluate(page1, `(() => {
      const app = window.XiangqiApp;
      const last = app.ui.onlineRoom.game.history[0];
      return {
        notation: last.notation,
        trait: last.trait,
        fxKinds: [...new Set(app.renderer.fx.map(e => e.kind))],
        banner: document.getElementById('traitBanner').classList.contains('show'),
        bannerText: document.getElementById('traitBanner').textContent,
      };
    })()`);
    const onlineSpecialBlack = await evaluate(page2, `(() => {
      const app = window.XiangqiApp;
      const last = app.ui.onlineRoom.game.history[0];
      return {
        trait: last && last.trait,
        animation: Boolean(app.renderer.animation),
        effects: app.renderer.fx.length + app.renderer.particles.length,
        banner: document.getElementById('traitBanner').classList.contains('show'),
        bannerText: document.getElementById('traitBanner').textContent,
        callout: document.getElementById('skillCallout').textContent,
      };
    })()`);
    check(onlineSpecialRed.trait && onlineSpecialRed.trait.name === '狂战之兵' && onlineSpecialRed.trait.triggered && onlineSpecialRed.fxKinds.includes('slash'), '联网特殊走法在发起方产生专属斩击特效');
    check(onlineSpecialBlack.trait && onlineSpecialBlack.trait.name === '狂战之兵' && onlineSpecialBlack.effects > 0 && onlineSpecialBlack.banner && onlineSpecialBlack.bannerText.includes('狂战之兵'), '联网对手收到特性并在棋盘播放觉醒特效');
    check(onlineSpecialBlack.callout.includes('狂战之兵'), '联网对手侧栏同步显示最近觉醒');
    await sleep(60);
    await screenshot(page1, '12-online-special.png');

    console.log('\n浏览器控制台异常:');
    let exceptionCount = 0;
    for (const page of pages) {
      exceptionCount += page.exceptions.length;
      for (const ex of page.exceptions) console.log('  ', ex.slice(0, 500));
    }
    check(exceptionCount === 0, `页面运行期间不应有未捕获异常（${exceptionCount} 个）`);

    console.log(`\nUI 检查通过 ${passed} 项，失败 ${failures.length} 项。截图已保存到 ${SHOTS}`);
    if (failures.length > 0) {
      console.error('失败列表：\n - ' + failures.join('\n - '));
      process.exitCode = 1;
    }
  } finally {
    try {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      } else {
        chrome.kill('SIGKILL');
      }
    } catch { /* 已退出 */ }
    if (gameServer.manager && gameServer.manager.cleanupTimer) clearInterval(gameServer.manager.cleanupTimer);
    await new Promise((resolve) => gameServer.close(resolve));
    if (typeof gameServer.closeAllConnections === 'function') gameServer.closeAllConnections();
    await sleep(400);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 清理失败无碍 */ }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
