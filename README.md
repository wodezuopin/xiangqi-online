# 中国象棋 · 楚河汉界

一个**零第三方依赖**的网页版中国象棋：本地双人对弈、人机对战、联网双人对弈与观战，带实时聊天和现场合成音效。支持 **正常模式** 与 **特殊模式 · 神兵觉醒**：吃子直接大爆炸，七类棋子各有专属走法、专属技能特效和觉醒横幅。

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

## 两种规则模式：正常 / 神兵觉醒

棋盘右侧的 **对弈规则** 可在两种模式之间切换（适用于本地双人和人机；对战中途切换会先确认，然后重新开局）。

| 规则模式 | 玩法与视觉 |
| --- | --- |
| **正常模式** | 标准中国象棋走法与胜负规则。吃子触发夸张爆炸（闪光、冲击波、浓烟、木屑、火星与震屏），适合想看爽快特效又不想改规则的对局。 |
| **特殊模式 · 神兵觉醒** | 双方同时获得七类棋子的专属觉醒能力、星穹玄铁棋盘、每步觉醒横幅、专属配色粒子与合成音效。规则比正常模式多出合法走法，但仍是“走一步、吃一子”的象棋。 |

特殊模式的七类棋子特性（红黑双方通用）：

| 棋子 | 专属特性 | 特殊模式新增走法 | 专属特效 |
| --- | --- | --- | --- |
| 车 | **破阵斩** | 除直线外，可斜向一格**吃子**（不能斜走空格） | 橙金交叉斩光与爆裂火星 |
| 马 | **天马行空** | 无视蹩马腿；所有“日”字步均可跳 | 青蓝闪电跨越起止点与星屑 |
| 炮 | **火力全开** | 无需炮架即可直击直线上遇到的首枚敌子；仍保留隔一子轰击（首枚敌子也可当炮架继续向后轰击） | 赤红炮线、烈焰与增强爆炸 |
| 相 / 象 | **飞象过河** | 可飞越楚河汉界到对方半场，仍受塞象眼限制 | 碧水风环、水珠与水波光环 |
| 仕 / 士 | **金钟护卫** | 九宫内除斜走外，可直走一格（上下左右） | 金色护盾光轮与光点 |
| 帅 / 将 | **帝王之怒** | 九宫内除直走外，可斜走一格；仍不能将帅照面、不能走进被攻击格 | 紫金天雷与帝王光环 |
| 兵 / 卒 | **狂战之兵** | 未过河可前进或左右横走；过河后可前进、左右或后退一格 | 玫红战意斩击与星火 |

规则细节：

- 每次走棋都会在图鉴下方的 `最近觉醒` 和棋盘上方横幅里显示棋子特性；真正用到新增走法时标记为“觉醒触发”，粒子数量、斩光/闪电/护盾和音效更夸张，并触发更强的震屏。
- 特殊模式只扩展合法走法：没有额外移除棋子、多次吃子或连环爆炸攻击；被吃的棋子仍然只走普通落子流程。
- 将军、将帅照面、将死/困毙与“不能送将”的过滤全部按当前模式重新计算。例如特殊模式的斜线车、过河相、直击炮都会参与将军判断；走一步普通棋时也会检查这些新威胁。
- 正常模式保持原有行为与性能对拍（perft 44 / 1920 / 79666），特殊规则通过可选参数开启。`new Xiangqi.Game({ variant: 'special' })` 创建特殊房间/对局，`reset()` 保留模式，`setVariant(next)` 切换并重开。
- 切换模式、开始新对局、悔棋或联网重开后，规则与棋谱保持一致；人机模式也会按当前规则生成与校验走法。

| 神兵觉醒：第一步横兵触发 | 特殊模式：无炮架直击大爆炸 |
| --- | --- |
| ![神兵觉醒横幅与图鉴](docs/screenshots/10-special-awakening.png) | ![火力全开与多层爆炸](docs/screenshots/11-special-explosion.png) |

| 联网特殊房间：双方同步 | 手机视口：特殊图鉴 |
| --- | --- |
| ![联网特殊模式](docs/screenshots/12-online-special.png) | ![手机端特殊模式](docs/screenshots/13-special-mobile.png) |

## 联网怎么玩

1. 点击右侧 **联网**，填写昵称（最多 12 字）。在 **创建房间的规则** 里选择“正常模式”或“特殊模式 · 神兵觉醒”，再点击 **创建房间**。创建者执红先行。
2. 点击房间卡片里的 **复制邀请**，把包含 `?room=房间号` 的链接发给朋友。
3. 朋友打开链接（或手动输入 5 位房间号并填写昵称加入）后执黑。双方都就位后即可开始；执黑一方的棋盘会自动翻转。
4. 再有人加入时自动成为**观战者**：可以看棋、在聊天里发言，但不能走子、认输或重开。
5. 对局中可以 **认输**；局势结束后弹出结算，任一玩家点 **再来一局** 即重置棋盘重新开始（新对局红方先行，**房间规则保持不变**）。
6. **退出** 会离开房间并释放座位，空出的红/黑座位可由新玩家补上；对局尚未结束时，剩余一方会显示“等待对手加入”。

> 跳转进入房间时自动沿用房主的规则，加入方无需再次选择；房间卡片与侧栏图鉴都会显示“正常模式”或“神兵觉醒”。进入房间后规则**只读**，不会出现一方看到正常模式、另一方看到特殊模式的情况。

连接与身份规则：

- 棋局由**服务端权威裁决**：每一步都经服务端规则引擎校验，浏览器只发送坐标，不能通过修改本地状态走出非法着法。
- 服务端按房间的 `variant` 校验走子；特殊模式走法生成、将军判断、合法着法过滤、走子记录中的 `trait` 都由同一套规则引擎生成，正常房间仍拒绝所有特殊走法。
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

- **夸张吃子爆炸**：正常模式吃子就会在落点炸开——白热闪光、多层扩散冲击波、浓烟、火球核心、木屑碎片、高速火星与“轰 / 轰隆！！”浮字，并触发棋盘震屏和低频爆响。特殊模式的爆炸更大、配色跟随被吃棋子的特性，真正触发觉醒时粒子数量与冲击波层数进一步提升。
- **走子与觉醒**：普通走子约 300ms 平滑滑行并带残影，特殊模式为 360ms。特殊模式每一步都有棋子专属视觉：车是交叉斩光、马是青蓝雷电、炮是炽热炮线、相是碧水风环、仕是金钟护盾、将是紫金天雷、兵是玫红战意斩；未触发觉醒时是轻量光环，新增走法真正生效时出现更长的刀光/电弧、盾环与更多粒子。
- **觉醒提示**：棋盘中央的 `神兵觉醒` 横幅显示特性名与触发状态，侧栏在相应位置更新 `最近觉醒`；特殊模式下打开“神兵觉醒图鉴”可随时查看七条规则。图鉴、横幅与技能特效也适用于联网房间和对手收到的走子。
- **星穹棋盘**：正常模式保留暖木棋盘；特殊模式切换为深蓝星云、星点、霓虹棋格、发光觉醒棋子和属性宝石标记，棋子配色/极光轮廓也随特性变化。
- **最后一步高亮**：起止格始终标记，动画期间也不丢失。
- **将军反馈**：棋盘震动、屏幕中央“将军”闪屏，并在回合卡片上以警示色显示；被将军方的回合提示同步变红。
- **胜利结算**：本地/人机弹出“新对局 / 关闭”，联网弹出“再来一局 / 关闭”（观战者不显示重开按钮）；同时棋盘粒子区持续飘落胜利彩带。
- **联网状态**：房间卡片显示连接状态灯、在线/离线/等待；手机端在 430px 视口下自动改为棋盘在上、面板在下的单列布局。
- **音效**：[src/sound.js](src/sound.js) 用 WebAudio 现场合成选子、落子、吃子、将军、胜利、失败、联网提示、聊天“啵”声，不依赖任何音频文件。新增低频爆响 `boom(power)`、七类棋子不同的 `trait(type, triggered)` 觉醒音色与切换规则的上行星光音。首次点击后才初始化，遵守浏览器自动播放策略；右上角 **♪ 音效** 可随时静音，开关保存在 `localStorage` 的 `xq.muted`。
- **可访问性**：规则按钮使用 `aria-pressed`，图鉴用原生 `<details>`，觉醒横幅设置 `aria-hidden` 以免打断读屏；开启“减少动态效果”的系统偏好会压缩震屏与横幅动画时长，但画布内的粒子特效仍会播放。

| 中局高亮 | 将军特效 |
| --- | --- |
| ![中局界面](docs/screenshots/02-midgame.png) | ![将军特效](docs/screenshots/03-check.png) |

| 人机对战 | 手机视口 |
| --- | --- |
| ![人机对战](docs/screenshots/04-pve.png) | ![手机视口](docs/screenshots/09-mobile.png) |

## 正常模式的规则（默认）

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

> 特殊模式在同一套规则之上叠加 [七类棋子的觉醒走法](#两种规则模式正常--神兵觉醒)，不会削弱任何正常合法着法。标准规则与正常模式 API 完全向后兼容。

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
│  ├─ constants.js         棋盘尺寸、棋子类型、初始布局、中文标签、规则模式与七类特性元数据
│  ├─ board.js             棋盘数据模型：创建 / 克隆 / 查找将帅
│  ├─ rules.js             规则引擎：走法生成、将军判定、合法着法过滤、可选特殊模式与特性描述
│  ├─ notation.js          中文记谱（纯函数）
│  ├─ game.js              对局状态机：回合、棋谱、悔棋、胜负、规则模式与历史特性
│  ├─ ai.js                AI 接口与入门级贪心实现
│  ├─ sound.js             WebAudio 合成音效（含爆响与觉醒音色）与静音持久化
│  ├─ renderer.js          Canvas 绘制、特殊模式星穹主题、爆炸/冲击波/粒子/专属技能特效
│  ├─ online.js            OnlineClient：创建/加入/重连、SSE、版本守卫、身份存储
│  ├─ online-ui.js         大厅、房间卡片、玩家/观战渲染、聊天、未读角标、toast
│  └─ main.js              入口：模式/规则切换、本地/人机/联网事件、觉醒横幅与特效音效编排
├─ styles/
│  └─ main.css             木质/星穹双主题、规则开关与图鉴、觉醒横幅、震屏、聊天、响应式
├─ tests/
│  ├─ smoke.js             正常规则 / 七类特殊规则 / 状态机 / 记谱 / AI 冒烟测试
│  ├─ server-test.js       联网 API、规则变体、SSE 特性同步、权限、幂等、聊天、重开等测试
│  └─ ui-check.js          无头 Chrome 端到端测试（特殊模式 + 双标签页联网），并重拍截图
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
  variant: 'normal' | 'special',        // 房间规则，创建后锁定；rematch 保留
  started: true,                         // 红黑两名棋手都已就位
  players:   [{ id, name, color, role: 'player',    online, joinedAt }],
  spectators:[{ id, name, color: null, role: 'spectator', online, joinedAt }],
  game: {
    variant: 'normal' | 'special',
    board, turn: 'red' | 'black', status: 'playing' | 'over',
    winner: 'red' | 'black' | null, endReason: 'checkmate' | 'stalemate' | 'resign' | null,
    inCheck, lastMove,
    history: [{ move, notation, side, captured, trait }],
  },
  chat: [
    { id, system: false, playerId, name, color, role, text, at },
    { id, system: true,  name: '系统', color: null, text, at },
  ],
}
// 加入/创建响应额外包含：playerId、token、name、color、role

// 规则引擎的变体参数（均默认 'normal'，现有调用无需修改）
Rules.pieceMoves(board, row, col, variant)
Rules.isInCheck(board, side, variant)
Rules.legalMovesFrom(board, row, col, variant)
Rules.describeTrait(board, move, variant)

// 特性描述（正常模式或未生成时为 null；triggered 表示这步真正用了新增能力）
trait = {
  type: 'rook' | 'horse' | 'cannon' | 'elephant' | 'advisor' | 'general' | 'pawn',
  name: '破阵斩',              // 七类名称见 X.TRAITS
  rule: '斜向一格可吃子',
  triggered: true,
}
```

### HTTP 接口

| 方法与路径 | 用途 | 身份 |
| --- | --- | --- |
| `POST /api/rooms` | 创建房间；`{ name, variant? }`，`variant` 为 `'normal'`（默认）或 `'special'`，其他值安全回退 normal；创建者执红 | 无 |
| `POST /api/rooms/:id/join` | 加入房间；`{ name }`，按空位分配红/黑，否则观战；自动沿用房间规则 | 无 |
| `POST /api/rooms/:id/rejoin` | 用已保存凭证恢复身份 | `playerId` + `token` |
| `GET /api/rooms/:id/state` | 查询当前完整快照 | 查询参数 `playerId` + `token` |
| `GET /api/rooms/:id/stream` | SSE 事件流：`room`（全量快照）与注释心跳 | 查询参数 `playerId` + `token` |
| `POST /api/rooms/:id/move` | 走子；`{ playerId, token, from, to, clientMoveId }` | 棋手且轮到己方 |
| `POST /api/rooms/:id/chat` | 发言；`{ playerId, token, text }` | 成员 |
| `POST /api/rooms/:id/resign` | 认输；`{ playerId, token }` | 对局中的棋手 |
| `POST /api/rooms/:id/rematch` | 对局结束后重置棋盘；`{ playerId, token }` | 棋手 |
| `POST /api/rooms/:id/leave` | 主动退出并释放成员/座位；`{ playerId, token }` | 成员 |

请求体上限 64KB，错误统一返回 `{ ok: false, error, code }`，`error` 为中文说明。走子、状态、SSE 广播都会带 `game.variant` 与历史 `trait`；房间级 `variant` 只读，`/rematch` 不会重置它。静态服务只开放项目根目录下的页面、样式、前端脚本与截图，屏蔽 `server/`、`tests/`、`node_modules/`、`.git/`、`package*.json` 等路径，并拦截目录穿越。

## 测试

```powershell
node tests/smoke.js        # 规则 / 状态机 / 记谱 / AI 冒烟测试
node tests/server-test.js  # 联网服务端集成测试
node tests/ui-check.js     # 无头 Chrome 端到端测试，并重写 docs/screenshots 截图
```

- `tests/smoke.js`：**170 项断言通过**；正常规则仍用 perft 对拍初始局面合法着法数 `44 / 1920 / 79666`，额外逐项验证七类特殊走法及其边界（车只能斜吃、马解除蹩腿、炮直击/隔子/友子炮架、象过河与塞眼、士与将宫内外走法、兵横走与后退）、`describeTrait` 的触发判断、特殊走法参与将军/合法着法过滤、`Game` 变体与悔棋保留规则，以及人机 AI 从特殊合法着法集合中选步。
- `tests/server-test.js`：**78 项通过，0 项失败**；原有 64 项之外新增特殊房间创建、加入方沿用规则、非法变体回退 normal、正常房间仍拒绝横向兵、特殊走法及其 `trait` 经响应与 SSE 广播到对手、认输后重开保留特殊规则、状态接口保留 `variant`/`trait`；同时继续覆盖凭证不泄露、红黑与观战座位、非法与越权走子、重复 `clientMoveId` 幂等、聊天校验与限频、断线重连、房间过期与畸形请求。
- `tests/ui-check.js`：**116 项通过，0 项失败**；在真实无头 Chrome 中验证初始渲染、选子/落子动画、吃子粒子、悔棋、新局清理特效、将军闪屏、人机延迟应手、音效开关、联网大厅、localhost 邀请链接自动转为局域网地址、第二标签页（独立浏览器上下文，模拟另一台设备/不同登录态）加入、黑方视角翻转、走子同步与最后一步高亮、聊天未读角标、联网吃子粒子、认输结算与彩带、再来一局、离开后释放座位。新增验证规则开关、七类图鉴、特殊兵横走、火力全开直击与多层爆炸、震屏/横幅/音效状态、悔棋保留规则、七类专属特效的绘制形态、联网大厅选择特殊规则、房间徽章与只读锁定、双方同步觉醒特效，以及 430px 手机端正常/特殊模式的横向溢出。测试结束自动重拍 [docs/screenshots](docs/screenshots) 中的 13 张截图。

UI 测试默认调用 `C:\Program Files\Google\Chrome\Application\chrome.exe`，可用环境变量 `CHROME_PATH` 指向其他 Chrome / Chromium。测试使用独立临时用户目录与临时端口，不触碰日常浏览器配置；如果运行环境禁止本地 IPC，无头 Chrome 可能无法启动，这属于环境限制而非游戏问题。

也可以用 `npm test` 执行前两项 Node 测试；`npm run test:ui` 执行浏览器测试（npm 在部分 Windows PowerShell 执行策略下不可用，此时直接运行上面的 `node` 命令即可）。

## 常用扩展入口

| 想做的事 | 改哪里 |
| --- | --- |
| 接入更强的 AI | 重写 [src/ai.js](src/ai.js) 的 `AI.chooseMove(game, side)`，返回一个合法 `move`；可用 `game.getLegalMoves(side)` 取全部合法着法，用 `Rules.applyMove` 推演，用 `Rules.isInCheck` 判断将军 |
| 加局面评估 / 搜索 | 复用 `rules.js` 的纯函数，可在 Node 里跑对局与测试；无需触碰界面 |
| 新开局、让子、残局 | 替换 `Board.createInitial()` 的布局，或给 `Game` 增加 `loadPosition(board, turn)`；服务端 `Room` 直接复用 |
| 改动画或特效 | 在 [src/renderer.js](src/renderer.js) 调整 `playMove`（滑行/调度）、`spawnExplosion`（爆炸、冲击波、烟尘与粒子）、`spawnTrait`（七类觉醒特效）、`celebrate`（彩带）与 `renderFrame` |
| 改规则模式或特性 | 规则文案与配色在 [src/constants.js](src/constants.js) 的 `TRAITS`；走法在 [src/rules.js](src/rules.js) 的 `pieceMoves` 与 `describeTrait`；星穹主题在 renderer 的 `drawSurface / drawGrid / drawPieceAt` |
| 新增音效 | 在 [src/sound.js](src/sound.js) 用 WebAudio 合成并暴露方法，在 [src/main.js](src/main.js) 的对应事件中调用 |
| 改联网协议或房间功能 | 服务端 [server/rooms.js](server/rooms.js) + [server/index.js](server/index.js)；客户端 [src/online.js](src/online.js) + [src/online-ui.js](src/online-ui.js) |
| 改 UI 主题 | 调整 [styles/main.css](styles/main.css) 与 [src/renderer.js](src/renderer.js) 中的配色常量 |
| 浏览器控制台调试 | 页面暴露 `window.XiangqiApp = { game, localGame, renderer, ui, online, onlineUI, sound, startNewGame, setLocalVariant }` |

## 已知边界与下一步

- 尚未实现竞赛规则中的 **长将 / 长捉判负**、自然限着与子力不足和棋；重复局面不会自动判和。
- 神兵觉醒是娱乐变体规则，不是正式竞赛规则；目前只有“正常 / 神兵觉醒”两套，联网房间的规则在创建时锁定、过程中不可修改；正常模式的 perft 性能不受特殊规则影响。
- 人机对战为入门级“贪心”AI：优先吃高价值棋子并略偏好中路，**不含多层搜索**，固定玩家执红。
- 房间与凭证都在单进程内存/本机 `localStorage` 中：**不支持多实例水平扩展、断点恢复、棋谱保存与导出**；服务器重启后旧房间链接会失效。
- 联网对局没有悔棋与和棋申请；认输立即结束；计时器“再来一局”由任一棋手发起后立即重置，不经过双方确认。
- 没有账号、昵称查重、屏蔽/举报或管理员功能；聊天限频与长度在服务端校验，但未做内容过滤。
- 传输为明文 HTTP + 随机令牌；面向公网时请放在 HTTPS 反向代理之后。
- 适合作为继续迭代的底座：优先可做 Alpha-Beta / 置换表 AI、长将判负、双方确认的重赛/和棋、房间持久化与账户体系；也可继续给 `X.TRAITS` 与 `spawnTrait` 增加新的特性配色、粒子形态与音色。
