# 中国象棋 · 楚河汉界

一个**零第三方依赖**的网页版中国象棋：本地双人对弈、人机对战、联网双人对弈与观战，带实时聊天、走子滑行动画、吃子粒子、将军闪屏、胜利彩带和现场合成音效。

服务端、通信和界面全部使用原生 JavaScript / Node.js 标准库；`package.json` 没有 `dependencies`，也不需要构建步骤或执行安装脚本。

![初始界面](docs/screenshots/01-start.png)

## 立即开始

环境：Node.js 18+（开发时使用 v24）与现代浏览器（Chrome / Edge / Firefox）。

```powershell
cd 我的小象棋
node server.js
```

启动后终端会打印访问地址：

```text
  本机访问:   http://localhost:3000
  局域网访问: http://192.168.x.x:3000
```

用浏览器打开本机地址，在右侧选择模式即可：

| 模式 | 说明 |
| --- | --- |
| **本地双人** | 同一台设备轮流走棋，可悔棋、重开新局 |
| **人机** | 玩家执红先行，电脑执黑；电脑思考约 0.45 秒后自动应手；悔棋会回退到玩家回合 |
| **联网** | 创建房间后把邀请链接发给朋友；双方通过服务器同步棋局，可聊天、观战、再来一局 |

> 直接双击 [index.html](index.html) 仍可离线游玩**本地双人**和**人机**；联网模式必须经 `node server.js` 打开页面，不能从 `file://` 使用。

端口被占用时可指定端口：`node server.js 8080`，或设置环境变量 `PORT=8080`。`npm start` 等价于 `node server.js`。

## 联网怎么玩

1. 点击右侧 **联网**，填写昵称（最多 12 字），选择 **创建房间**。创建者执红先行。
2. 点击房间卡片里的 **复制邀请**，把包含 `?room=房间号` 的链接发给朋友。
3. 朋友打开链接（或手动输入 5 位房间号并填写昵称加入）后执黑。双方都就位后即可开始；执黑一方的棋盘会自动翻转。
4. 再有人加入时自动成为**观战者**：可以看棋、在聊天里发言，但不能走子、认输或重开。
5. 对局中可以 **认输**；局势结束后弹出结算，任一玩家点 **再来一局** 即重置棋盘重新开始（新对局红方先行）。
6. **退出** 会离开房间并释放座位，空出的红/黑座位可由新玩家补上；对局尚未结束时，剩余一方会显示“等待对手加入”。

连接与身份规则：

- 棋局由**服务端权威裁决**：每一步都经服务端规则引擎校验，浏览器只发送坐标，不能通过修改本地状态走出非法着法。
- 通信使用 **SSE 全量快照**（`/stream`）+ JSON POST 上行操作；客户端用 `version` 丢弃乱序或过期快照，重试走子带 `clientMoveId`，服务端幂等去重。
- 加入房间后，身份凭证（`playerId` 与随机 `token`）保存在本机 `localStorage` 的 `xq.room.<房间号>` 中。**刷新页面或短暂断线**会自动重连并保留座位；EventSource 自动重连期间客户端还会定时探测房间状态。
- **邀请链接**通常基于当前页面地址生成。若你用 `http://localhost:3000` 打开页面，点击“复制邀请”时会自动改用服务器返回的局域网地址（例如 `http://192.168.x.x:3000/?room=...`），同一局域网内的朋友可直接打开；如果机器有多块网卡/虚拟网卡，请确认链接里的 IP 是对方实际可达的局域网地址，否则让朋友用终端打印的局域网地址打开并手动输入房间号即可。
- **主动点击退出**才会清除本机凭证并释放座位。房间失效（过期或服务重启）时会回到大厅并提示。
- 对局中**没有悔棋**，只有认输；需要重开请等本局结束或直接退出。
- 房间保存在服务器内存中：**服务重启后所有房间都会消失**；6 小时无活动，或房间无人连接且闲置 1 小时，会被自动清理。
- 聊天消息上限 300 字，服务端按成员限频约 0.35 秒一条，房间保留最近 150 条消息与系统提示；全部用 `textContent` 渲染，不解析 HTML。
- 每个房间最多两名棋手，观战者数量不限（同样需要凭证，凭证只保存在各自浏览器）。房主与加入者没有额外权限差别。

> **公网使用提示**：默认服务是明文 HTTP，没有账号体系，只有房间码和随机令牌做访问控制。适合在家庭局域网或通过可信隧道/带 HTTPS 的反向代理与朋友对战；不要把未加密端口直接暴露给不可信网络。本机防火墙放行 3000 端口后，同一局域网的设备才能通过终端打印的局域网地址访问。

### 界面预览

| 联网等待与房间卡片 | 聊天与棋盘同步 |
| --- | --- |
| ![联网等待](docs/screenshots/05-online-waiting.png) | ![联网聊天](docs/screenshots/06-online-chat.png) |

| 结算遮罩与彩带 | 黑方离开后释放座位 |
| --- | --- |
| ![联网结算](docs/screenshots/07-online-result.png) | ![等待新对手](docs/screenshots/08-online-seat-open.png) |

## 特效与音效

- **走子滑行**：棋子约 300ms 平滑移动到目标格，带轻微残影；被吃的棋子淡出，同时在落点迸发金红色粒子。
- **最后一步高亮**：起止格始终标记，动画期间也不丢失。
- **将军反馈**：棋盘震动、屏幕中央“将军”闪屏，并在回合卡片上以警示色显示；被将军方的回合提示同步变红。
- **胜利结算**：本地/人机弹出“新对局 / 关闭”，联网弹出“再来一局 / 关闭”（观战者不显示重开按钮）；同时棋盘粒子区持续飘落胜利彩带。
- **联网状态**：房间卡片显示连接状态灯、在线/离线/等待；手机端在 430px 视口下自动改为棋盘在上、面板在下的单列布局。
- **音效**：[src/sound.js](src/sound.js) 用 WebAudio 现场合成选子、落子、吃子、将军、胜利、失败、联网提示、聊天“啵”声，不依赖任何音频文件。首次点击后才初始化，遵守浏览器自动播放策略；右上角 **♪ 音效** 可随时静音，开关保存在 `localStorage` 的 `xq.muted`。

| 中局高亮 | 将军特效 |
| --- | --- |
| ![中局界面](docs/screenshots/02-midgame.png) | ![将军特效](docs/screenshots/03-check.png) |

| 人机对战 | 手机视口 |
| --- | --- |
| ![人机对战](docs/screenshots/04-pve.png) | ![手机视口](docs/screenshots/09-mobile.png) |

## 已实现的规则

| 棋子 | 规则 |
| --- | --- |
| 车 | 横竖直线任意距离，不能越子 |
| 马 | 走“日”字，蹩马腿时不可走 |
| 炮 | 移动同车；吃子必须隔且只隔一枚棋子（炮架） |
| 相 / 象 | 走“田”字，塞象眼不可走，不能过河 |
| 仕 / 士 | 斜走一格，限九宫内 |
| 帅 / 将 | 直走一格，限九宫内；将帅不可照面（白脸将） |
| 兵 / 卒 | 过河前只能向前一格；过河后可向前或左右横走，不可后退 |

此外：

- 任何走法都不能让己方将帅处于被将军状态（走后自将非法）
- 将军判定包含将帅照面
- 将死判负；困毙（未被将军但无合法着法）同样判负
- 对局中可认输；联网断线/退出不会修改棋盘状态
- 棋谱使用传统中文记谱：红方用汉字数字，黑方用阿拉伯数字；同列同种棋子用 `前 / 后` 区分，超过两枚时退回坐标记法

## 目录结构

```text
我的小象棋/
├─ index.html              页面骨架：三模式面板、房间卡片、棋谱/聊天标签、大厅、结算遮罩
├─ server.js               启动入口：读取 PORT / 端口参数，监听 0.0.0.0，打印本机与局域网 URL
├─ server/
│  ├─ index.js             HTTP API、SSE 推送、静态资源接入
│  ├─ rooms.js             RoomManager / Room：座位、身份令牌、走子校验、聊天、认输、再来一局、清理
│  ├─ engine.js            在 Node 中加载浏览器规则引擎，复用同一套 Xiangqi 核心
│  └─ static.js            静态文件服务、MIME、路径穿越与敏感目录拦截
├─ src/
│  ├─ constants.js         棋盘尺寸、棋子类型、初始布局、中文标签
│  ├─ board.js             棋盘数据模型：创建 / 克隆 / 查找将帅
│  ├─ rules.js             规则引擎：着法生成、将军判定、合法着法过滤
│  ├─ notation.js          中文记谱（纯函数）
│  ├─ game.js              本地对局状态机：回合、棋谱、悔棋、胜负
│  ├─ ai.js                AI 接口与入门级贪心实现
│  ├─ sound.js             WebAudio 合成音效与静音持久化
│  ├─ renderer.js          Canvas 绘制、翻转视角、滑行动画、粒子、彩带
│  ├─ online.js            OnlineClient：创建/加入/重连、SSE、版本守卫、身份存储
│  ├─ online-ui.js         大厅、房间卡片、玩家/观战渲染、聊天、未读角标、toast
│  └─ main.js              入口：模式切换、本地/人机/联网事件、特效与音效编排
├─ styles/
│  └─ main.css             木质深色与金色主题、面板、聊天、遮罩、响应式
├─ tests/
│  ├─ smoke.js             规则 / 状态机 / 记谱 / AI 冒烟测试
│  ├─ server-test.js       联网 API、SSE、权限、幂等、聊天、重开、离线与畸形请求测试
│  └─ ui-check.js          无头 Chrome 端到端测试（双标签页联网），并重拍截图
├─ docs/screenshots/       测试生成的界面截图
├─ package.json            仅脚本与元数据，零依赖
└─ README.md
```

## 架构

```text
浏览器 A（红）                          Node 服务                浏览器 B（黑）/ 观战
┌───────────────────────────┐      ┌──────────────────────┐     ┌───────────────────────────┐
│ main.js 交互与流程编排      │      │ server/index.js 路由  │     │ main.js                   │
│  ├─ localGame (game.js)   │ POST │  ├─ /api/rooms       │     │  ├─ online (online.js)    │
│  ├─ AI (人机)              │─────▶│  ├─ /move /chat ...  │     │  ├─ onlineUI              │
│  ├─ online (SSE + POST)   │      │  └─ SSE /stream      │     │  └─ renderer / sound      │
│  ├─ onlineUI / sound      │◀─────│ rooms.js             │────▶│                           │
│  └─ renderer (Canvas)     │ SSE  │  Room + 规则校验      │ SSE │                           │
└───────────────────────────┘      │  engine.js/rules.js  │     └───────────────────────────┘
                                   └──────────────────────┘
```

设计要点：

- **规则只写一份**：`board / rules / notation / game / ai` 不依赖 DOM；[server/engine.js](server/engine.js) 把 `window` 指向 `globalThis` 后加载同一批经典脚本，服务端直接复用 `X.Game`、`X.Rules` 与记谱。
- **纯函数规则层**：`Rules.applyMove(board, move)` 返回新棋盘而不是就地修改，便于搜索、悔棋快照与测试。
- **快照式悔棋**：本地/人机模式每步在 `history` 保存走前棋盘快照、着法与记谱，`undo()` 直接恢复；联网快照只向客户端发送着法、记谱与吃子信息，不暴露内部快照。
- **经典脚本 + 命名空间**：浏览器模块都挂在 `window.Xiangqi` 下，无需打包；服务端通过 CommonJS 加载。
- **服务端权威 + 幂等**：`Room.applyMove` 校验身份、轮次、开局状态与合法性；同一 `clientMoveId` 的重复请求返回当前快照而不是重复走子；`version` 单调递增并随每次广播发送。
- **SSE 连接管理**：每条 SSE 连接登记在 `Room.clients`，通过 `res` 的 `close / error` 事件清理；成员有至少一条活连接即在线，全部断开才标记离线并保留座位。服务端每 15 秒发送注释心跳，客户端 `EventSource` 自带指数级重连。
- **视图状态只在客户端**：选中棋子、合法落点、动画进度、未读消息数都是前端状态；服务器只保存棋局、成员和聊天。在线走子选中基于当前快照棋盘用 `Rules.legalMovesFrom` 计算。

### 数据约定

```js
// 坐标：row 0 为黑方底线（上方），row 9 为红方底线（下方）；col 0..8 从左到右
board[row][col] = { type: 'rook' | 'horse' | 'elephant' | 'advisor' | 'general' | 'cannon' | 'pawn',
                    side: 'red' | 'black' } | null

// 着法
move = {
  from: { row, col },
  to:   { row, col },
  piece,            // 移动的棋子 { type, side }
  captured: null,   // 或被吃棋子 { type, side }
}

// 服务端房间快照（GET /api/rooms/:id/state 与 SSE room 事件；不含任何 token）
room = {
  id: 'ABCDE', version: 7, createdAt, updatedAt,
  started: true,                         // 红黑两名棋手都已就位
  players:   [{ id, name, color, role: 'player',    online, joinedAt }],
  spectators:[{ id, name, color: null, role: 'spectator', online, joinedAt }],
  game: {
    board, turn: 'red' | 'black', status: 'playing' | 'over',
    winner: 'red' | 'black' | null, endReason: 'checkmate' | 'stalemate' | 'resign' | null,
    inCheck, lastMove,
    history: [{ move, notation, side, captured }],
  },
  chat: [
    { id, system: false, playerId, name, color, role, text, at },
    { id, system: true,  name: '系统', color: null, text, at },
  ],
}
// 加入/创建响应额外包含：playerId、token、name、color、role
```

### HTTP 接口

| 方法与路径 | 用途 | 身份 |
| --- | --- | --- |
| `POST /api/rooms` | 创建房间；`{ name }`，创建者执红 | 无 |
| `POST /api/rooms/:id/join` | 加入房间；`{ name }`，按空位分配红/黑，否则观战 | 无 |
| `POST /api/rooms/:id/rejoin` | 用已保存凭证恢复身份 | `playerId` + `token` |
| `GET /api/rooms/:id/state` | 查询当前完整快照 | 查询参数 `playerId` + `token` |
| `GET /api/rooms/:id/stream` | SSE 事件流：`room`（全量快照）与注释心跳 | 查询参数 `playerId` + `token` |
| `POST /api/rooms/:id/move` | 走子；`{ playerId, token, from, to, clientMoveId }` | 棋手且轮到己方 |
| `POST /api/rooms/:id/chat` | 发言；`{ playerId, token, text }` | 成员 |
| `POST /api/rooms/:id/resign` | 认输；`{ playerId, token }` | 对局中的棋手 |
| `POST /api/rooms/:id/rematch` | 对局结束后重置棋盘；`{ playerId, token }` | 棋手 |
| `POST /api/rooms/:id/leave` | 主动退出并释放成员/座位；`{ playerId, token }` | 成员 |

请求体上限 64KB，错误统一返回 `{ ok: false, error, code }`，`error` 为中文说明。静态服务只开放项目根目录下的页面、样式、前端脚本与截图，屏蔽 `server/`、`tests/`、`node_modules/`、`.git/`、`package*.json` 等路径，并拦截目录穿越。

## 测试

```powershell
node tests/smoke.js        # 规则 / 状态机 / 记谱 / AI 冒烟测试
node tests/server-test.js  # 联网服务端集成测试
node tests/ui-check.js     # 无头 Chrome 端到端测试，并重写 docs/screenshots 截图
```

- `tests/smoke.js`：**103 项断言通过**；用 perft 对拍初始局面合法着法数 `44 / 1920 / 79666`，覆盖蹩马腿、塞象眼、炮架、白脸将、将死、困毙、记谱与 AI 合法性。
- `tests/server-test.js`：**64 项通过，0 项失败**；覆盖创建/加入/错误凭证/身份不泄露、红黑与观战座位、SSE 广播、非法与越权走子、重复 `clientMoveId` 幂等、聊天校验与限频、认输、再来一局、主动退出释放座位并由新玩家补位、断线保留座位后可重连、房间过期、畸形 JSON 与超大请求。
- `tests/ui-check.js`：**83 项通过，0 项失败**；在真实无头 Chrome 中验证初始渲染、选子/落子动画、吃子粒子、悔棋、新局清理特效、将军闪屏、人机延迟应手、音效开关、联网大厅、localhost 邀请链接自动转为局域网地址、第二标签页（独立浏览器上下文，模拟另一台设备/不同登录态）加入、黑方视角翻转、走子同步与最后一步高亮、聊天未读角标、联网吃子粒子、认输结算与彩带、再来一局、离开后释放座位、430px 手机视口无横向溢出，并确认页面无未捕获异常。测试结束自动重拍 [docs/screenshots](docs/screenshots) 中的 9 张截图。

UI 测试默认调用 `C:\Program Files\Google\Chrome\Application\chrome.exe`，可用环境变量 `CHROME_PATH` 指向其他 Chrome / Chromium。测试使用独立临时用户目录与临时端口，不触碰日常浏览器配置；如果运行环境禁止本地 IPC，无头 Chrome 可能无法启动，这属于环境限制而非游戏问题。

也可以用 `npm test` 执行前两项 Node 测试；`npm run test:ui` 执行浏览器测试（npm 在部分 Windows PowerShell 执行策略下不可用，此时直接运行上面的 `node` 命令即可）。

## 常用扩展入口

| 想做的事 | 改哪里 |
| --- | --- |
| 接入更强的 AI | 重写 [src/ai.js](src/ai.js) 的 `AI.chooseMove(game, side)`，返回一个合法 `move`；可用 `game.getLegalMoves(side)` 取全部合法着法，用 `Rules.applyMove` 推演，用 `Rules.isInCheck` 判断将军 |
| 加局面评估 / 搜索 | 复用 `rules.js` 的纯函数，可在 Node 里跑对局与测试；无需触碰界面 |
| 新开局、让子、残局 | 替换 `Board.createInitial()` 的布局，或给 `Game` 增加 `loadPosition(board, turn)`；服务端 `Room` 直接复用 |
| 改动画或特效 | 在 [src/renderer.js](src/renderer.js) 调整 `playMove`（滑行）、`spawnCaptureBurst`（粒子）、`celebrate`（彩带）与 `renderFrame` |
| 新增音效 | 在 [src/sound.js](src/sound.js) 用 WebAudio 合成并暴露方法，在 [src/main.js](src/main.js) 的对应事件中调用 |
| 改联网协议或房间功能 | 服务端 [server/rooms.js](server/rooms.js) + [server/index.js](server/index.js)；客户端 [src/online.js](src/online.js) + [src/online-ui.js](src/online-ui.js) |
| 改 UI 主题 | 调整 [styles/main.css](styles/main.css) 与 [src/renderer.js](src/renderer.js) 中的配色常量 |
| 浏览器控制台调试 | 页面暴露 `window.XiangqiApp = { game, localGame, renderer, ui, online, onlineUI, sound, startNewGame }` |

## 已知边界与下一步

- 尚未实现竞赛规则中的 **长将 / 长捉判负**、自然限着与子力不足和棋；重复局面不会自动判和。
- 人机对战为入门级“贪心”AI：优先吃高价值棋子并略偏好中路，**不含多层搜索**，固定玩家执红。
- 房间与凭证都在单进程内存/本机 `localStorage` 中：**不支持多实例水平扩展、断点恢复、棋谱保存与导出**；服务器重启后旧房间链接会失效。
- 联网对局没有悔棋与和棋申请；认输立即结束；计时器“再来一局”由任一棋手发起后立即重置，不经过双方确认。
- 没有账号、昵称查重、屏蔽/举报或管理员功能；聊天限频与长度在服务端校验，但未做内容过滤。
- 传输为明文 HTTP + 随机令牌；面向公网时请放在 HTTPS 反向代理之后。
- 适合作为继续迭代的底座：优先可做 Alpha-Beta / 置换表 AI、长将判负、双方确认的重赛/和棋、房间持久化与账户体系。
