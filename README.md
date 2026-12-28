# wx-change-10741 — 微信小程序「需求变更（中等档）」Harbor 题包（收藏夹 + 详情页出价议价）

对应 ClawHunt 任务 `[客户代发] B5 需求变更·微信小程序·中等·#10741（平台托管 $95）`。
一单交一件完整、可复现、可判分的题目：任务说明 + 初始 workspace（既有工程 + 待实现骨架）+ 参考解 + 黑盒 verifier + 自测记录。

## 目录结构

```
task.toml                任务元数据（task_id = clawhunt-B5-change-10741，difficulty = medium）
instruction.md           任务说明（接口契约、10 条变更行为要求、对外契约、回归要求）
environment/
  Dockerfile             node:20-alpine，COPY workspace 到 /workspace
  workspace/             初始工程（既有可运行工程 + 需求变更待实现骨架）
    app.js / app.json / sitemap.json / config.js（globalData.user；页面 7 个：list/detail/publish/messages/favorites/offers/login）
    utils/               request.js、format.js、validators.js、session.js（登录态读取）
    services/            goods.js、messages.js（既有）；favorites.js、offers.js（空占位，待实现）
    pages/list           既有列表页（分页、触底加载、下拉刷新；收藏态跨页同步待实现）
    pages/detail         既有详情页（按 id 加载、价格格式化、缺 id 错误态；收藏与出价待实现）
    pages/publish        既有发布页（校验、元转分、POST /api/goods、成功后返回）
    pages/messages       既有站内消息页（加载、点击未读标记已读）
    pages/login          既有登录页（写回 user 并返回）
    pages/favorites      「我的收藏」骨架（data 字段与事件名已定，函数体为空）
    pages/offers         「我的出价」骨架（tabs 已给出，函数体为空）
    mocks/server.js      本地 mock 后端：12 件合成商品（g_004/g_008/g_012 属于当前用户）、3 条预置收藏、
                         3 条预置出价 + 1 条他人出价、6 条站内消息；新增收藏/出价接口与业务错误码
                         （4040/4201/4202/4203/4204）；测试控制项 favoriteToggleDelay / failNextFavoriteToggle /
                         failNextFavorites / emptyNextFavorites / failNextOfferCreate / failNextOffers / emptyNextOffers
solution/
  solve.sh               参考解：覆盖 services/favorites.js、services/offers.js、pages/list、pages/detail、
                         pages/favorites、pages/offers
  fixed/                 参考实现（6 个文件）
tests/
  test.sh / run.js       入口：node --test 跑 cases，写 /logs/verifier/reward.txt（1/0）
  harness/mini.js        小程序运行时复刻（Page 注册、setData 点路径/下标路径、wx.* 桩、getApp()/user 可切换、
                         wx.request 真实打本地 mock 随机端口）
  harness/mock_server.js 评测侧独立 mock 副本（与工作区 mocks/server.js 隔离）
  cases/favorite.test.js       9 条（详情收藏状态/取消/收藏/失败不变更/防重复/未登录引导/列表初始标记/跨页同步）
  cases/favorites-page.test.js 8 条（加载与格式化/取消收藏/分页/空态/失败重试/未登录/跳详情/下拉刷新）
  cases/offer.test.js          10 条（面板/非正整数/高于当前价但非整数/低于或等于当前价/提交成功/自己的商品/
                                     服务端 4204 冲突/500 失败/进入我的出价/未登录）
  cases/offers-page.test.js    8 条（加载与文案/tab 过滤/状态机同步（onShow+下拉刷新）/分页/失败重试/未登录/空态/跳详情）
  cases/regression.test.js     5 条既有页面回归（列表分页 1、详情 1、发布 2、消息 1）
alternate/               第二实现（独立写法：async/await、模板字符串 URL、Map 去重、查表状态文案、布尔守卫）
selftest/mutation.py     自测矩阵：空提交 / 参考解 / 20 项单点回退变异 / 第二实现
REVIEW.md                verifier 独立复核清单（行为→用例映射、反例、反规避、稳定性）
SELFTEST.md              实测记录（命令、环境、40 条用例矩阵原始结果）
```

## 怎么跑

```bash
REWARD_FILE=/tmp/r.txt bash tests/test.sh                       # 空提交 -> 0
cp -r environment/workspace /tmp/ws && WORKSPACE=/tmp/ws bash solution/solve.sh
WORKSPACE=/tmp/ws REWARD_FILE=/tmp/r.txt bash tests/test.sh     # 参考解 -> 1
python selftest/mutation.py                                     # 完整矩阵（实测 ALL_OK=True）
```

容器内：`docker build -t wxchange10741 environment/` 后 `docker run --rm wxchange10741 bash tests/test.sh`（镜像把 workspace 放到 `/workspace`，verifier 默认读 `/workspace` 并写 `/logs/verifier/reward.txt`）。

## 设计要点（需求变更·中等档）

- **需求变更的真实形态**：既有工程 4 个页面可运行且带回归用例；本次改动分三类——① 新增两个页面（我的收藏、我的出价）；② 改造既有详情页（收藏/出价）与列表页（onShow 同步收藏态）；③ 接口契约在向后兼容前提下新增字段（`favorited`/`favoriteCount`/`offerCount`/`highestOfferCents`/`myOffer`）与新业务错误码（4201–4204）。
- **黑盒**：只驱动 `instruction.md` 声明的公开契约（data 字段、事件名、wx 交互、HTTP 请求、mock 服务状态），不读内部函数名与文件结构；`setData` 同时支持点路径与数组下标路径。
- **跨页同步**：列表页 `onShow` 断言「调用了 `/api/favorites/ids`、更新了 `items[*].favorited`、未重发 `/api/goods`、未清空已加载条目」；出价后新开「我的出价」页实例断言新出价在首位。
- **状态机同步**：直接修改 mock `state.offers[i].status`（pending→accepted、rejected→pending），断言 `onShow` 与下拉刷新后 `status` 与 `statusText` 同步。
- **未登录引导**：`mini.setUser(null)` 后断言「不发请求 + 有 `showModal` + 跳 `/pages/login/index`」，登录后重新 `onShow` 正常加载。
- **校验边界**：客户端校验 `abc / 12.5 / 25.5（>当前价但非整数）/ 0 / -5 / 空` 均不发请求；`15` 与 `10`（低于当前价）报「出价必须高于当前价」；自己的商品（`sellerId === u_1001`）不打开面板且 `submitOffer` 也不发请求。
- **服务端为准**：预置 `o_101`（g_002 pending）触发 4204，断言面板保持打开、`offerError === '你已有一个待回应的出价'`、不产生重复出价；`failNextOfferCreate` 触发 500，断言 `submittingOffer` 复位。
- **反规避**：verifier 自带 mock 副本；断言基于 mock 服务真实状态（favorites/offers 数组、收藏计数、重复出价检查）、wx 桩记录的真实请求次数/方法/路径/body、页面 `data` 最终值。
- **判别力**：20 项单点回退变异（收藏 5、收藏页 6、出价 5、我的出价 4）全部 reward=0；第二实现（async/await + Map + 查表）reward=1（40/40）。

## 来源与授权

代码为本单独立原创（MIT，见 LICENSE）；数据全部程序合成（12 件商品、3 条收藏、4 条出价、6 条消息），不含真实用户数据、商品、订单、AppID、凭证或个人信息；无第三方代码/素材；基础镜像为官方 `node:20-alpine`。
