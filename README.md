# 中国象棋 · 楚河汉界

一个**零第三方依赖**的网页版中国象棋：本地双人对弈、人机对战、联网双人对弈与观战，带实时聊天和现场合成音效。支持 **正常模式**、只改视觉不改棋规的 **特殊模式 · 神兵觉醒**，以及 **翻棋玩法**（4×8 密排暗棋、标准盘洗牌揭棋两种）。联网房间可由任一方发起、**双方同意后更换玩法**。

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
| **人机** | 玩家执红先行，电脑执黑；可选 **简单 / 普通 / 困难** 强度（默认普通）；电脑思考约 0.45 秒后自动应手；悔棋会回退到玩家回合 |
| **联网** | 创建房间后把邀请链接发给朋友；双方通过服务器同步棋局，可聊天、观战、再来一局 |

> 直接双击 [index.html](index.html) 仍可离线游玩**本地双人**和**人机**；联网模式必须经 `node server.js` 打开页面，不能从 `file://` 使用。

端口被占用时可指定端口：`node server.js 8080`，或设置环境变量 `PORT=8080`。`npm start` 等价于 `node server.js`。

### 人机强度：简单 / 普通 / 困难

切到 **人机** 后，侧栏顶部会出现「人机强度」三档按钮，**默认普通**。强度只在本次页面会话内保留，刷新后回到普通；对局中随时可切换，若电脑正在等待/思考会按新强度重新规划这一回合。

| 强度 | 策略 | 适合 |
| --- | --- | --- |
| **简单** | 在所有合法着法中均匀随机选一步（仍保证合法） | 熟悉走法、轻松试玩 |
| **普通**（默认） | 贪心看一步：按公开信息算吃子价值、中路位置与兵推进，加入少量随机变化 | 日常对弈 |
| **困难** | 标准象棋使用 **Negamax + Alpha-Beta**：迭代加深到最多 3 层、900ms 时间预算、吃子优先的着法排序、将死/困毙识别；会算到对手的反吃并避开简单陷阱。翻棋模式使用公开信息的加强启发式（会比较对手下一手能白吃的明子），不偷看暗子真实身份 | 想认真挑战 |

困难搜索的迭代加深保证即使时间预算耗尽，也会沿用上一轮完整深度的结果；简单/普通/困难三种强度都只返回当前合法着法。`X.AI.LEVEL_ORDER` 为 `easy, normal, hard`，`X.AI.DEFAULT_LEVEL === 'normal'`，`X.AI.chooseMove(game, side, level)` 是调用入口。

## 四种玩法：正常 / 纯特效 / 翻棋两种

棋盘右侧的 **玩法模式** 可在四种玩法之间切换：本地双人和人机模式点击即生效（棋局进行中会先确认，然后按新玩法重新开局）；联网房间内需 **双方同意**（见下文）。

| 玩法模式 | 规则与视觉 |
| --- | --- |
| **正常模式** | 标准中国象棋走法与胜负规则。吃子触发夸张爆炸（闪光、冲击波、浓烟、木屑、火星与震屏），适合想看爽快特效又不想改规则的对局。 |
| **特殊模式 · 神兵觉醒** | **棋规与正常模式完全相同**，没有任何新走法。仅增加纯视觉特效：星穹主题棋盘、七类棋子的专属技能特效、觉醒横幅、专属配色粒子与合成音效。原版加走法的车斜吃、马忽略蹩腿、炮无架直击、象过河等都不再存在，图鉴文案也全部改成特效说明。 |
| **翻棋 · 密排暗棋** | 翻棋玩法之一，“棋子挤在一起”：4×8 半盘 32 格摆满 32 枚全暗棋子；翻子或移动一格，按等级吃子，炮隔子翻山。 |
| **翻棋 · 洗牌揭棋** | 翻棋玩法之二，“正常模式棋子打乱翻过来，除了主帅外”：标准 9×10 棋盘，将/帅明着，其余每方 15 枚原位洗牌暗置；暗子按所在起始格的棋型走，走完翻开。 |

### 特殊模式 · 神兵觉醒（纯视觉，不改棋规）

七类棋子特效（红黑通用，每一步都会播放；吃子时粒子/光束与横幅效果加强，但合法着法、将军判断与胜负完全按正常象棋）：

| 棋子 | 特效名 | 纯视觉触发 |
| --- | --- | --- |
| 车 | **破阵斩** | 走子留下橙色疾光，吃子时劈出橙金交叉斩光与爆裂火星 |
| 马 | **天马行空** | 每步腾跃划出青蓝电弧与星屑 |
| 炮 | **火力全开** | 走子留下炽热炮线，吃子时烈焰与爆炸加强 |
| 相 / 象 | **飞象过河** | 展翅时荡起碧水风环与水珠（不会真的过河） |
| 仕 / 士 | **金钟护卫** | 移步展开金色护盾光轮（仍只能九宫斜走） |
| 帅 / 将 | **帝王之怒** | 走动时引落紫金天雷（仍限九宫） |
| 兵 / 卒 | **狂战之兵** | 推进迸发玫红战意斩与星火（过河前后走法不变） |

- `describeTrait(..., 'special')` 只返回特效信息；`triggered` 只表示这步是否吃子（用于加强画面），不再是“用了规则外的能力”。视觉触发字段还带 `visualOnly: true`。
- 正常与特殊模式的初始合法着法都严格是 44 手，所有局面着法、将军判定、合法着法过滤逐项一致；perft(3) 仍为 79666。
- `new Xiangqi.Game({ variant: 'special' })` 仍是标准象棋状态机；`Game.setVariant` 可在正常/特殊之间切换并重开。测试中有专门用例验证旧版七种超规走法在特殊模式下全部非法。

| 神兵觉醒：正常兵前进一步的特效 | 特殊模式：标准炮架吃子的夸张爆炸 |
| --- | --- |
| ![神兵觉醒横幅与图鉴](docs/screenshots/10-special-awakening.png) | ![火力全开与多层爆炸](docs/screenshots/11-special-explosion.png) |

| 联网特殊房间：双方同步纯特效 | 手机视口：特殊图鉴 |
| --- | --- |
| ![联网特殊模式](docs/screenshots/12-online-special.png) | ![手机端特殊模式](docs/screenshots/13-special-mobile.png) |

### 翻棋一：密排暗棋（棋子挤在一起）

4×8 共 32 个格位；红黑 32 枚棋子随机密排、全部背面朝上，红方先行。完整规则也内嵌在游戏侧栏的 **翻棋 · 密排暗棋规则** 图鉴里：

1. 每回合二选一：**翻开任意一枚暗子**（本回合不移动，翻出什么颜色就归那个颜色）；或移动一枚己方明子到上下左右相邻一格（空格或可吃的敌明子）。
2. 所有明子（含车、马、相、士、将）通常都只走上下左右**一格**；吃相邻敌明子时按等级判断。
3. 等级：**将/帅 > 士 > 相/象 > 车 > 马 > 炮 > 兵/卒**。同级可互吃；**兵/卒可吃将/帅**，将/帅不可吃兵/卒；兵/卒不可吃炮。
4. **炮**走空格同样只走一格；炮吃子必须沿直线**隔一枚棋子（炮台，可明可暗、不论阵营）翻山**，吃掉下一枚敌方明子，可吃任意等级；不能直接吃相邻子。
5. 只能直接吃敌方的**明子**，暗子不能被吃；吃光对方全部棋子，或令对方没有合法行动（无子可翻、无子可走）即获胜。

| 翻棋 · 密排暗棋初始局面 |
| --- |
| ![密排暗棋](docs/screenshots/14-packed.png) |

### 翻棋二：洗牌揭棋（正常盘，除主帅外打乱翻面）

使用标准 9×10 棋盘；红黑双方的帅/将明着放在原位，其余每方 15 枚棋子只在己方开局位置内随机打乱并全部暗置。规则图鉴（侧栏）也完整列出：

1. 每回合只能按正常象棋规则移动己方一枚棋子，不能单独“翻牌跳过回合”。红方先行。
2. **暗子按其所在起始格的原位棋型走**（兵位上的暗子按兵走、车位上的暗子按车走…），仍受原位棋型的九宫、河界、蹩马腿、塞象眼限制；移动或吃子后**在那一步翻开**，露出真实棋种。暗子也可以被吃，被吃的暗子不公开身份。
3. **翻开后的明子按真实棋型走**；揭棋平衡规则：明着的仕/士可以出九宫、明着的相/象可以过河，其余同正常象棋。
4. 将死、困毙、白脸将、不能送将、认输判负均与正常象棋相同；暗子也按其原位棋型参与将军判断和合法着法过滤。
5. 记谱：暗子移动后用坐标记谱并带 `揭·` 前缀和翻开后的真实身份，例如 `揭·马 7,1→6,1`；翻开后的明子沿用普通中文记谱。
6. 联网快照中，暗子的真实 `type` 对双方和观战者都不发送；密排的暗子连 `side` 也不发送（密排快照脱敏为 `{hidden:true,type:null,side:null}`）；揭棋暗子只保留 `side` 与原位棋型 `moveAs`。被吃掉的暗子也不泄露身份。

| 翻棋 · 洗牌揭棋（已翻开一个暗子） |
| --- |
| ![洗牌揭棋](docs/screenshots/15-jieqi.png) |

## 联网怎么玩

1. 点击右侧 **联网**，填写昵称（最多 12 字）。在 **创建房间的玩法** 里选择“正常模式 / 特殊模式 / 翻棋·密排暗棋 / 翻棋·洗牌揭棋”之一，再点击 **创建房间**。创建者执红先行。
2. 点击房间卡片里的 **复制邀请**，把包含 `?room=房间号` 的链接发给朋友。
3. 朋友打开链接（或手动输入 5 位房间号并填写昵称加入）后执黑。双方都就位后即可开始；执黑一方的棋盘会自动翻转。
4. 再有人加入时自动成为**观战者**：可以看棋、在聊天里发言，但不能走子、认输或重开。
5. 对局中可以 **认输**；局势结束后弹出结算，任一玩家点 **再来一局** 即按当前玩法重新开始（新对局红方先行，**保留当前玩法**；翻棋会重新洗牌）。
6. **退出** 会离开房间并释放座位，空出的红/黑座位可由新玩家补上；对局尚未结束时，剩余一方会显示“等待对手加入”。

### 联网期间更换玩法：必须双方同意

进入房间后，玩法**不再只读**，但也不会单方面切换：

1. 任一棋手点击侧栏里另一种玩法（例如从“特殊模式”点到“翻棋 · 密排暗棋”）只是**发出申请**；服务器只广播一份待处理申请，棋局、玩法和棋谱都不变，申请人侧看到“等待对手同意”和 **撤回申请**。
2. 对手侧会出现申请卡片与 **同意更换 / 拒绝** 按钮。观战者只能看到“等待双方同意”，不能申请或同意；申请人也不能自己同意自己；过期或他人的申请 ID 会被拒绝。
3. 只有对手点击 **同意** 后，服务器才一次性切换 `variant`，用新模式创建全新对局，清空棋谱与走子幂等记录（立刻重开，红方先行），并在聊天里留下系统消息；双方与观战者收到同一份新快照。
4. **拒绝** 或 **撤回** 只清除申请，当前玩法与棋谱原样保留，可以重新发起。联网过程中可以反复在四种玩法之间按此流程切换（正常 ↔ 特殊 ↔ 翻棋·密排 ↔ 翻棋·洗牌）；**再来一局** 保留届时使用的玩法；玩家退出会清除尚未回应的申请。
5. 双方上桌后才可申请（等待对手时按钮禁用）；申请待回应期间玩法按钮暂时禁用，防止覆盖未决申请。

> 加入房间时仍自动沿用房主创建时选择的玩法；加入方无需重新选择。房间卡片与侧栏图鉴始终显示服务器当前玩法。

| 对手收到更换玩法申请（同意 / 拒绝） | 同意后切换到翻棋 · 洗牌揭棋 |
| --- | --- |
| ![在线更换玩法申请](docs/screenshots/16-online-proposal.png) | ![在线揭棋](docs/screenshots/18-online-jieqi.png) |

![联网密排暗棋](docs/screenshots/17-online-packed.png)

连接与身份规则：

- 棋局由**服务端权威裁决**：每一步都经服务端规则引擎校验，浏览器只发送坐标，不能通过修改本地状态走出非法着法。
- 服务端按房间的 `variant` 选用对应状态机：`normal`/`special` 共用标准象棋规则（`special` 只多纯视觉特效，不改变任何合法着法），`packed`/`jieqi` 使用 `FlipGame`。走子记录中的 `trait` 只用于特效，不是规则。联网暗子快照脱敏，避免通过查看网络响应提前知道暗子身份。
- 通信使用 **SSE 全量快照**（`/stream`）+ JSON POST 上行操作；客户端用 `version` 丢弃乱序或过期快照，重试走子带 `clientMoveId`，服务端幂等去重。
- 加入房间后，身份凭证（`playerId` 与随机 `token`）保存在本机 `localStorage` 的 `xq.room.<房间号>` 中。**刷新页面或短暂断线**会自动重连并保留座位；EventSource 自动重连期间客户端还会定时探测房间状态。
- **邀请链接**通常基于当前页面地址生成。若你用 `http://localhost:3000` 打开页面，点击“复制邀请”时会自动改用服务器返回的局域网地址（例如 `http://192.168.x.x:3000/?room=...`），同一局域网内的朋友可直接打开；如果机器有多块网卡/虚拟网卡，请确认链接里的 IP 是对方实际可达的局域网地址，否则让朋友用终端打印的局域网地址打开并手动输入房间号即可。
- **主动点击退出**才会清除本机凭证并释放座位。房间失效（过期或服务重启）时会回到大厅并提示。
- 对局中**没有悔棋**，只有认输；需要重开请等本局结束或直接退出。
- 房间保存在服务器内存中：**服务重启后所有房间都会消失**；6 小时无活动，或房间无人连接且闲置 1 小时，会被自动清理。
- 聊天消息上限 300 字，服务端按成员限频约 0.35 秒一条，房间保留最近 150 条消息与系统提示；全部用 `textContent` 渲染，不解析 HTML。
- 每个房间最多两名棋手，观战者数量不限（同样需要凭证，凭证只保存在各自浏览器）。房主与加入者没有额外权限差别。

> **公网使用提示**：默认服务是明文 HTTP，没有账号体系，只有房间码和随机令牌做访问控制。适合在家庭局域网或通过可信隧道/带 HTTPS 的反向代理与朋友对战；不要把未加密端口直接暴露给不可信网络。本机防火墙放行 3000 端口后，同一局域网的设备才能通过终端打印的局域网地址访问。

### 纯静态托管 + 外部 Node 后端（如 GitHub Pages）

GitHub Pages 只托管静态文件、跑不了 `server.js`，页面上的 `/api` 请求会没有后端。要让它也能联网对战，把后端放到任意能运行 Node 的地方即可：

1. 后端照常启动：`node server.js`（或托管平台自动执行 `npm start`，监听注入的 `PORT`、绑定 `0.0.0.0`）。服务端已内置跨域 CORS 响应头与 `OPTIONS` 预检，任意来源的静态页面都能调用 `/api` 与 SSE 订阅。
2. 在前端指定后端地址（`index.html` 头部配置脚本）：
   - `window.XQ_API_BASE`：后端地址前缀，例如 `https://my-xiangqi.onrender.com`；留空或未设置 = 与页面同源。
   - `window.XQ_API_SHARE_CODE`：仅当后端是带分享码的托管（如 WorkBuddy 分享域名）时填写，会自动附带到所有接口请求和 SSE 订阅。
   当前 `index.html` 已内置：当页面托管在 `*.github.io` / `*.pages.dev` / `*.gitlab.io` 时，自动指向 `https://xiangqi-online-new.app.workbuddy.host` 并附带分享码；换后端只需改那两行。
3. 邀请链接仍基于当前页面地址生成（`?room=房间号`），朋友打开静态页面后，接口请求自动发往外部后端。
4. **状态轮询兜底**：有些静态托管/分享网关会缓冲 SSE，浏览器只收到第一条事件。`OnlineClient` 在 SSE 连接成功后同时每约 1 秒查询一次 `/state`，只有 `version` 更新才应用快照；它不会重复触发同一事件，退出/重连时自动停止。原生 SSE 能正常推送时两者也能共存。

### 公网访问

- GitHub Pages 公开站点：<https://wodezuopin.github.io/xiangqi-online/>（`main` 根目录，静态前端 + 上述外部后端；联网房间、SSE、跨域已配置）。
- 站点带 `robots.txt`、`sitemap.xml`、`canonical`、`description`、JSON-LD；支持 HTTP 与手机访问。
- 公网后端使用带分享码的托管地址；端口、域名或部署环境变化时，修改 `index.html` 头部 `XQ_API_BASE` / `XQ_API_SHARE_CODE` 并重新发布即可。

### 界面预览

| 联网等待与房间卡片 | 聊天与棋盘同步 |
| --- | --- |
| ![联网等待](docs/screenshots/05-online-waiting.png) | ![联网聊天](docs/screenshots/06-online-chat.png) |

| 结算遮罩与彩带 | 黑方离开后释放座位 |
| --- | --- |
| ![联网结算](docs/screenshots/07-online-result.png) | ![等待新对手](docs/screenshots/08-online-seat-open.png) |

## 特效与音效

- **夸张吃子爆炸**：正常模式吃子就会在落点炸开——白热闪光、多层扩散冲击波、浓烟、火球核心、木屑碎片、高速火星、漫画式放射速度线、带分叉的空间裂纹与“轰 / 轰隆！！”浮字，并触发棋盘震屏和低频爆响。特殊模式的爆炸更大，还叠加旋转符文环、能量光柱与更多粒子（只是视觉加强，棋规不变）。
- **走子与觉醒**：普通走子约 300ms 平滑滑行并带残影，特殊模式为 360ms。特殊模式每一步都有棋子专属视觉：车是交叉斩光、马是青蓝雷电、炮是炽热炮线、相是碧水风环、仕是金钟护盾、将是紫金天雷、兵是玫红战意斩。**每一手还会出现把技能名绕成一圈的旋转符文字环和放射速度线**；车斩裂棋盘并留下分叉裂纹，炮吃子升起炽热光柱并带路径中点闪光，飞象在河面荡起三层正弦水波光带，仕展开更大的护盾，将落下紫金光柱与多道天雷，兵的多重斩击更宽（`trait.triggered=true` 仅表示吃子加强，不表示新增走法）。
- **觉醒提示**：棋盘中央的 `神兵觉醒` 横幅显示特效名与是否吃子加强，侧栏在相应位置更新 `最近觉醒`；特殊模式下打开“神兵觉醒图鉴”可随时查看七条**纯视觉特效说明**。图鉴、横幅与技能特效也适用于联网房间和对手收到的走子；翻棋模式下不显示这些特效图鉴，而显示对应翻棋规则图鉴。
- **星穹棋盘**：正常模式保留暖木棋盘；特殊模式切换为深蓝星云、星点、霓虹棋格、发光觉醒棋子和属性宝石标记，棋子配色/极光轮廓也随特性变化。
- **最后一步高亮**：起止格始终标记，动画期间也不丢失。
- **将军反馈**：棋盘震动、屏幕中央“将军”闪屏，并在回合卡片上以警示色显示；被将军方的回合提示同步变红。
- **胜利结算**：本地/人机弹出“新对局 / 关闭”，联网弹出“再来一局 / 关闭”（观战者不显示重开按钮）；同时棋盘粒子区持续飘落胜利彩带。
- **联网状态**：房间卡片显示连接状态灯、在线/离线/等待；手机端在 430px 视口下自动改为棋盘在上、面板在下的单列布局。
- **音效**：[src/sound.js](src/sound.js) 用 WebAudio 现场合成选子、落子、吃子、将军、胜利、失败、联网提示、聊天“啵”声，不依赖任何音频文件。新增低频爆响 `boom(power)`、特殊模式七类棋子不同的 `trait(type, triggered)` 特效音色与切换玩法的上行星光音。首次点击后才初始化，遵守浏览器自动播放策略；右上角 **♪ 音效** 可随时静音，开关保存在 `localStorage` 的 `xq.muted`。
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

> 特殊模式仍使用这同一套标准规则——[神兵觉醒特效](#特殊模式--神兵觉醒纯视觉不改棋规)只是视觉覆盖层，**不新增、不删除任何合法着法**。翻棋两种玩法使用自己的状态机、棋盘与结算规则（见上文）。

## 目录结构

```text
我的小象棋/
├─ index.html              页面骨架：三模式面板、房间卡片、棋谱/聊天标签、大厅、结算遮罩
├─ server.js               启动入口：读取 PORT / 端口参数，监听 0.0.0.0，打印本机与局域网 URL
├─ server/
│  ├─ index.js             HTTP API、SSE 推送、静态资源接入
│  ├─ rooms.js             RoomManager / Room：座位、身份令牌、走子/翻棋校验、暗子脱敏、双方同意换模式、聊天、认输、再来一局、清理
│  ├─ engine.js            在 Node 中加载浏览器规则引擎，复用同一套 Xiangqi 核心
│  └─ static.js            静态文件服务、MIME、路径穿越与敏感目录拦截
├─ src/
│  ├─ constants.js         棋盘尺寸、棋子类型、初始布局、中文标签、四种玩法与七类纯特效元数据、翻棋图鉴文案
│  ├─ board.js             棋盘数据模型：创建 / 克隆 / 查找将帅
│  ├─ rules.js             标准象棋规则引擎：走法生成、将军判定、合法着法过滤、特殊模式纯视觉描述
│  ├─ notation.js          中文记谱（纯函数）
│  ├─ game.js              标准/特殊模式对局状态机：回合、棋谱、悔棋、胜负与视觉特性
│  ├─ flip.js              翻棋引擎：FlipGame、4×8 密排暗棋、9×10 揭棋、暗子脱敏与 createGame 工厂
│  ├─ ai.js                三档人机强度：随机/贪心/Alpha-Beta 与翻棋加强启发式
│  ├─ sound.js             WebAudio 合成音效（含爆响与觉醒音色）与静音持久化
│  ├─ renderer.js          Canvas 绘制、特殊模式星穹主题、爆炸/符文环/速度线/裂纹/光柱/水波/专属技能特效
│  ├─ online.js            OnlineClient：创建/加入/重连、SSE、版本守卫、身份存储
│  ├─ online-ui.js         大厅、房间卡片、玩家/观战渲染、聊天、未读角标、toast
│  └─ main.js              入口：模式/玩法切换、联网共识申请、本地/人机/联网事件、特效音效编排
├─ styles/
│  └─ main.css             木质/星穹/翻棋主题、玩法开关与两套图鉴、申请卡、觉醒横幅、震屏、聊天、响应式
├─ tests/
│  ├─ smoke.js             标准规则 / 特殊纯视觉一致性 / 翻棋规范与脱敏 / 状态机 / 记谱 / AI 冒烟测试
│  ├─ server-test.js       联网 API、玩法、双方同意换模式、暗子快照脱敏、SSE、权限、幂等、聊天、重开等测试
│  └─ ui-check.js          无头 Chrome 端到端测试（场景、四玩法、联网共识切换），并重拍截图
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

- **规则只写一份**：`board / rules / notation / game / flip / ai` 不依赖 DOM；[server/engine.js](server/engine.js) 把 `window` 指向 `globalThis` 后加载同一批经典脚本，服务端直接复用 `X.Game`、`X.FlipGame`、`X.Rules` 与记谱。
- **纯函数规则层**：`Rules.applyMove(board, move)` 返回新棋盘而不是就地修改，便于搜索、悔棋快照与测试。
- **快照式悔棋**：本地/人机模式每步在 `history` 保存走前棋盘快照、着法与记谱，`undo()` 直接恢复；联网快照只向客户端发送着法、记谱与吃子信息，不暴露内部快照。
- **经典脚本 + 命名空间**：浏览器模块都挂在 `window.Xiangqi` 下，无需打包；服务端通过 CommonJS 加载。
- **服务端权威 + 幂等**：`Room.applyMove` 校验身份、轮次、开局状态与合法性；同一 `clientMoveId` 的重复请求返回当前快照而不是重复走子；`version` 单调递增并随每次广播发送。
- **SSE 连接管理**：每条 SSE 连接登记在 `Room.clients`，通过 `res` 的 `close / error` 事件清理；成员有至少一条活连接即在线，全部断开才标记离线并保留座位。服务端每 15 秒发送注释心跳，客户端 `EventSource` 自带指数级重连。
- **视图状态只在客户端**：选中棋子、合法落点、动画进度、未读消息数都是前端状态；服务器只保存棋局、成员和聊天。在线走子选中基于当前快照棋盘用 `X.legalMovesFromGame(game,row,col)` 计算（标准/特殊用 `Rules`，密排/揭棋用翻棋引擎，脱敏快照也能算）。
- **暗子信息脱敏**：联网快照经 `FlipRules.publicBoard/publicMove` 处理——密排的暗子连颜色都不知，揭棋的暗子不知真实棋种但保留原位 `moveAs` 用于算走法；被吃的暗子同样不公开。只有服务器和本地对局状态机持有完整棋种。
- **共识换玩法**：`Room.modeProposal` 保存发起者、目标模式和提案 ID；只有另一名棋手的 `respondMode(...,true)` 才会用 `X.createGame({variant})` 换取全新对局。`variant` 与 `modeProposal` 随每次快照广播，非法/过期/自同意/观战者操作全部拒绝。

### 数据约定

```js
// 坐标：标准盘 row 0 为黑方底线（上方），row 9 为红方底线（下方），col 0..8。
// 密排暗棋棋盘是 4 行 × 8 列，坐标仍从 0 开始。
board[row][col] = { type: 'rook' | 'horse' | 'elephant' | 'advisor' | 'general' | 'cannon' | 'pawn',
                    side: 'red' | 'black',
                    hidden?: true,      // 翻棋暗子；本地/服务器完整状态才有真实 type/side
                    moveAs?: type } | null // 揭棋暗子在起始格的棋型（如兵位上的暗子 moveAs='pawn'）

// 标准着法（普通 Game）
move = {
  from: { row, col },
  to:   { row, col },
  piece,            // 移动的棋子 { type, side }
  captured: null,   // 或被吃棋子 { type, side }
}

// 翻棋动作（FlipGame）：密排翻子时 from 与 to 相同
flipMove = { from, to, piece, captured: null, action: 'flip' | 'move',
             flip?: true, revealed?: true, wasHidden?: true }

// 联网快照中的暗子（不泄露真实棋种）
packedHidden  = { hidden: true, type: null, side: null }
jieqiHidden   = { hidden: true, type: null, side: 'red' | 'black', moveAs: 'pawn' | 'rook' | ... }

// 服务端房间快照（GET /api/rooms/:id/state 与 SSE room 事件；不含任何 token）
room = {
  id: 'ABCDE', version: 7, createdAt, updatedAt,
  variant: 'normal' | 'special' | 'packed' | 'jieqi', // 当前玩法；可经双方同意更换；rematch 保留
  started: true,                         // 红黑两名棋手都已就位
  players:   [{ id, name, color, role: 'player',    online, joinedAt }],
  spectators:[{ id, name, color: null, role: 'spectator', online, joinedAt }],
  modeProposal: null | { id, by, byName, variant, createdAt }, // 待对手同意的换玩法申请
  game: {
    variant: 'normal' | 'special' | 'packed' | 'jieqi',
    board, turn: 'red' | 'black', status: 'playing' | 'over',
    winner: 'red' | 'black' | null, endReason: 'checkmate' | 'stalemate' | 'all-captured' | 'resign' | null,
    inCheck, lastMove,
    history: [{ move, notation, side, captured, trait }],
  },
  chat: [
    { id, system: false, playerId, name, color, role, text, at },
    { id, system: true,  name: '系统', color: null, text, at },
  ],
}
// 加入/创建响应额外包含：playerId、token、name、color、role

// 标准规则引擎（special 与 normal 的走法完全相同；variant 参数只为兼容保留）
Rules.pieceMoves(board, row, col, variant)
Rules.isInCheck(board, side, variant)
Rules.legalMovesFrom(board, row, col, variant)
Rules.describeTrait(board, move, variant)

// 统一工厂与翻棋引擎
const game = Xiangqi.createGame({ variant: 'jieqi' }); // normal/special → Game；packed/jieqi → FlipGame
Xiangqi.legalMovesFromGame(game, row, col)
Xiangqi.FlipRules.createPackedBoard(random), Xiangqi.FlipRules.createJieqiBoard(random)
Xiangqi.FlipRules.packedLegalMoves(board, side), Xiangqi.FlipRules.jieqiLegalMoves(board, side)
Xiangqi.FlipRules.isJieqiInCheck(board, side)
Xiangqi.FlipRules.publicBoard(board, variant), Xiangqi.FlipRules.publicMove(move, variant)
Xiangqi.FlipGame // 翻棋：rows/cols 可为 4×8 或 10×9；reset() 重新洗牌；getLegalMoves/getLegalMovesFrom/play/undo 同接口

// 特殊模式的纯视觉描述（normal 或翻棋为 null；triggered 只表示这步是吃子、特效加强）
trait = {
  type: 'rook' | 'horse' | 'cannon' | 'elephant' | 'advisor' | 'general' | 'pawn',
  name: '破阵斩',              // 七类名称见 X.TRAITS
  rule: '吃子时劈出交叉斩光',
  triggered: true,
  visualOnly: true,
}
```

### HTTP 接口

| 方法与路径 | 用途 | 身份 |
| --- | --- | --- |
| `POST /api/rooms` | 创建房间；`{ name, variant? }`，`variant` 为 `'normal'`（默认）/`'special'`/`'packed'`/`'jieqi'`，其他值安全回退 normal；创建者执红 | 无 |
| `POST /api/rooms/:id/join` | 加入房间；`{ name }`，按空位分配红/黑，否则观战；自动沿用房间规则 | 无 |
| `POST /api/rooms/:id/rejoin` | 用已保存凭证恢复身份 | `playerId` + `token` |
| `GET /api/rooms/:id/state` | 查询当前完整快照 | 查询参数 `playerId` + `token` |
| `GET /api/rooms/:id/stream` | SSE 事件流：`room`（全量快照）与注释心跳 | 查询参数 `playerId` + `token` |
| `POST /api/rooms/:id/move` | 走子/翻棋动作；`{ playerId, token, from, to, clientMoveId }`。密排翻子时 `from` 与 `to` 相同；揭棋暗子的 `from→to` 按其原位棋型校验并在落点翻开 | 棋手且轮到己方 |
| `POST /api/rooms/:id/propose-mode` | 发起更换玩法申请；`{ playerId, token, variant }`，只记录 `modeProposal`，**不立即改变棋局** | 对局双方就位的棋手 |
| `POST /api/rooms/:id/respond-mode` | 回应申请；`{ playerId, token, proposalId, accept }`，仅**非发起方**棋手可调用；`accept:true` 才换模式并重开 | 棋手（非申请人） |
| `POST /api/rooms/:id/cancel-mode` | 撤回自己的未决申请；`{ playerId, token, proposalId }` | 申请人 |
| `POST /api/rooms/:id/chat` | 发言；`{ playerId, token, text }` | 成员 |
| `POST /api/rooms/:id/resign` | 认输；`{ playerId, token }` | 对局中的棋手 |
| `POST /api/rooms/:id/rematch` | 对局结束后重置棋盘；`{ playerId, token }` | 棋手 |
| `POST /api/rooms/:id/leave` | 主动退出并释放成员/座位；`{ playerId, token }` | 成员 |

请求体上限 64KB，错误统一返回 `{ ok: false, error, code }`，`error` 为中文说明。走子、状态、SSE 广播都会带 `game.variant`、脱敏后的棋盘/着法与历史 `trait`；`/rematch` 不改变当前玩法。`variant` 只能由持凭证的另一名棋手同意 `propose-mode` 的申请后更换；错误码包括 `spectator`、`bad-variant`、`same-mode`、`no-proposal`、`stale-proposal`、`self-respond`、`not-proposer`。静态服务只开放项目根目录下的页面、样式、前端脚本与截图，屏蔽 `server/`、`tests/`、`node_modules/`、`.git/`、`package*.json` 等路径，并拦截目录穿越。

## 测试

```powershell
node tests/smoke.js        # 规则 / 状态机 / 记谱 / AI 冒烟测试
node tests/server-test.js  # 联网服务端集成测试
node tests/ui-check.js     # 无头 Chrome 端到端测试，并重写 docs/screenshots 截图
```

- `tests/smoke.js`：**234 项断言通过**；正常规则仍用 perft 对拍初始局面合法着法数 `44 / 1920 / 79666`，特殊模式初始/黑方着法集合与正常逐项一致、旧七种超规走法全部非法、将军过滤一致、走法/记谱相同且 `trait` 只标记视觉效果；翻棋测试覆盖 4×8 密排 32 暗子、翻子/相邻走子/等级吃子、炮隔子翻山、吃光获胜；揭棋原位洗牌（30 暗子、将帅明着）、暗子按 `moveAs` 棋型、明仕/明相过河、暗子参与将军与合法着法过滤、走完翻开、悔棋盖回；两种翻棋的 AI 合法性与脱敏快照；以及人机三档的默认值/名称/合法着法、普通贪心落入陷阱而困难 Alpha-Beta 成功避开、翻棋各级 AI 合法性与困难搜索耗时。
- `tests/server-test.js`：**93 项通过，0 项失败**；覆盖原联网测试及新增：特殊模式采用标准走法、标准着法的视觉 `trait` 经 SSE 同步；观战/非法/自同意/过期申请被拒；拒绝后玩法与棋谱不变；双方同意后从特殊切到密排、密排再切揭棋并立即重开；密排快照对暗子的棋种与阵营脱敏、翻子后只公开该格；揭棋快照隐藏真实棋种保留 `moveAs`、服务端验证暗子原位走法并在落点翻开；揭棋重开保留玩法并重新洗牌。
- `tests/ui-check.js`：**160 项通过，0 项失败**；在真实无头 Chrome 中覆盖原有正常/联网流程，以及：人机模式显示三档强度、默认普通、切换困难/简单更新说明与状态，电脑思考期间切换强度会按新强度重新规划且不打断棋局；特殊模式不再出现额外兵横走目标、标准炮吃子纯特效、七类特效形态与图鉴（新增旋转字环、速度线、光柱、裂纹、水波层、粒子的数量门槛）；密排暗棋 4×8 画布、点击暗子翻牌、明车吃同级/低等级明子且不能吃暗子、翻子后换手与悔棋；揭棋移动的暗兵位目标、走完翻开真实棋种与 `揭·` 坐标记谱、悔棋盖回；联网创建特殊房间→双方就位→标准炮/兵同步→页1 申请密排→页2 拒绝→页1 再申请→页2 同意→同步 4×8 新局→翻子同步；再由黑方申请揭棋、红方同意后验证 30 暗子与将帅明着、双方收到同一暗子翻开结果；430px 手机视口检查正常/特殊/密排无横向溢出，全程无未捕获异常。测试结束自动重拍 [docs/screenshots](docs/screenshots) 中的 18 张截图。

UI 测试默认调用 `C:\Program Files\Google\Chrome\Application\chrome.exe`，可用环境变量 `CHROME_PATH` 指向其他 Chrome / Chromium。测试使用独立临时用户目录与临时端口，不触碰日常浏览器配置；如果运行环境禁止本地 IPC，无头 Chrome 可能无法启动，这属于环境限制而非游戏问题。

也可以用 `npm test` 执行前两项 Node 测试；`npm run test:ui` 执行浏览器测试（npm 在部分 Windows PowerShell 执行策略下不可用，此时直接运行上面的 `node` 命令即可）。

## 常用扩展入口

| 想做的事 | 改哪里 |
| --- | --- |
| 调整/替换 AI | [src/ai.js](src/ai.js) 的 `AI.chooseMove(game, side, level)`：自定义三档策略、搜索深度 `MAX_SEARCH_DEPTH` 与 `SEARCH_BUDGET_MS`；仍应只返回合法 `move`，并用公开信息处理翻棋暗子 |
| 加局面评估 / 搜索 | 复用 `rules.js` 的纯函数，可在 Node 里跑对局与测试；无需触碰界面 |
| 新开局、让子、残局 | 替换 `Board.createInitial()` 的布局，或给 `Game` 增加 `loadPosition(board, turn)`；服务端 `Room` 直接复用 |
| 改动画或特效 | 在 [src/renderer.js](src/renderer.js) 调整 `playMove`（滑行/调度）、`spawnExplosion`（爆炸/速度线/裂纹）、`spawnTrait`（七类特效）、`addRuneRing`/`addCracks`/`addWave`/`addPillar`/`addSpeedLines`、`drawBackFx`/`drawFrontFx`、`celebrate` 与 `renderFrame` |
| 改特殊模式特效或玩法文案 | 文案与配色在 [src/constants.js](src/constants.js) 的 `TRAITS`、`VARIANT_META`、`FLIP_GUIDES`；特效在 [src/renderer.js](src/renderer.js) 的 `spawnTrait`（不涉及 `rules.js` 走法） |
| 改翻棋规则 | [src/flip.js](src/flip.js) 的 `packedMovesFrom` / `jieqiPseudoMoves` / `FlipGame`；新玩法工厂在 `X.createGame`，并在 `index.html`、`server/engine.js`、测试加载列表登记 |
| 改联网换玩法流程 | [server/rooms.js](server/rooms.js) 的 `proposeMode / respondMode / cancelModeProposal`，[server/index.js](server/index.js) 的三个端点，客户端 [src/online.js](src/online.js) 与 [src/main.js](src/main.js) 的申请卡 |
| 新增音效 | 在 [src/sound.js](src/sound.js) 用 WebAudio 合成并暴露方法，在 [src/main.js](src/main.js) 的对应事件中调用 |
| 改联网协议或房间功能 | 服务端 [server/rooms.js](server/rooms.js) + [server/index.js](server/index.js)；客户端 [src/online.js](src/online.js) + [src/online-ui.js](src/online-ui.js) |
| 改 UI 主题 | 调整 [styles/main.css](styles/main.css) 与 [src/renderer.js](src/renderer.js) 中的配色常量 |
| 浏览器控制台调试 | 页面暴露 `window.XiangqiApp = { game, localGame, renderer, ui, online, onlineUI, sound, startNewGame, setLocalVariant }`；`localGame` 是 getter，切换翻棋后会变成新的 `FlipGame` |

## 已知边界与下一步

- 尚未实现竞赛规则中的 **长将 / 长捉判负**、自然限着与子力不足和棋；重复局面不会自动判和。
- **特殊模式只是纯视觉特效层**，不会改变任何合法着法、将军或胜负；它和正常模式是两套显示与音效，规则引擎相同。玩法共四种：正常 / 特殊纯特效 / 翻棋·密排暗棋 / 翻棋·洗牌揭棋；联网更换必须双方同意并重开。
- 翻棋是娱乐变体，不是正式竞赛规则：密排暗棋采用本说明中的“同级/低等级互吃、兵吃将、炮隔子翻山、将不吃兵、兵不吃炮、明子只能走一格”规则（与某些地区暗棋的炮/移动细则不同）；揭棋采用“暗子按原位棋型走、明仕出九宫、明相过河”的规则，暂未实现长将/长捉判负。随机翻棋的洗牌使用 `Math.random`，不提供可复现种子/残局导入。
- 联网提案按“发起方已同意，对手同意即通过”计数；没有多人投票、协商期限或自动同意。提案期间仍可正常走棋，但其他提案按钮会禁用；提案不过期直到有人拒绝/撤回/玩家退出。观战者不能参与投票。
- 人机固定玩家执红；简单/普通/困难三档分别对应随机/贪心/Alpha-Beta。困难 Alpha-Beta 为娱乐向的浅层搜索（最多 3 层、900ms 时间预算，无置换表），不是正式象棋引擎；翻棋 AI 只用公开信息做加强启发式，不进行完整暗棋信息集搜索。刷新页面后人机强度恢复默认普通。
- 房间与凭证都在单进程内存/本机 `localStorage` 中：**不支持多实例水平扩展、断点恢复、棋谱保存与导出**；服务器重启后旧房间链接会失效。
- 联网对局没有悔棋与和棋申请；认输立即结束；计时器“再来一局”由任一棋手发起后立即重置，不经过双方确认。
- 没有账号、昵称查重、屏蔽/举报或管理员功能；聊天限频与长度在服务端校验，但未做内容过滤。
- 传输为明文 HTTP + 随机令牌；面向公网时请放在 HTTPS 反向代理之后。
- 适合作为继续迭代的底座：可做更强/带置换表的搜索 AI、长将判负、双方确认的重赛/和棋、房间持久化与账户体系；也可继续给 `X.TRAITS` 与 `spawnTrait` 增加新的特性配色、粒子形态与音色。
