# Verifier 独立复核清单（REVIEW.md）

复核对象：`tests/cases/favorite.test.js`（9 条）、`tests/cases/favorites-page.test.js`（8 条）、`tests/cases/offer.test.js`（10 条）、`tests/cases/offers-page.test.js`（8 条）、`tests/cases/regression.test.js`（5 条），共 **40 条黑盒用例**。
复核方式：不引用 `solution/fixed` 任何代码，仅按 `instruction.md` 的 10 条行为与对外契约逐条对照。

## 1. 行为 → 用例映射

| instruction 行为 | 对应用例 |
| --- | --- |
| 1 详情页加载新字段（favorited/favoriteCount/myOffer/highestOfferYuan） | 收藏 1「详情加载」 |
| 2 详情页收藏/取消/失败不变更/防重复/未登录引导 | 收藏 2「取消收藏」、收藏 3「收藏」、收藏 4「收藏失败」、收藏 5「取消收藏失败」、收藏 6「防重复提交」、收藏 7「未登录引导」 |
| 3 列表页初始收藏标记 + onShow 跨页同步 | 收藏 8「列表页初始收藏标记」、收藏 9「跨页同步」 |
| 4 我的收藏页：加载/取消/分页/空态/失败重试/未登录/跳详情/下拉刷新 | 收藏页 1~8 |
| 5–7 详情页出价 data、打开/关闭面板、输入 | 出价 1「打开发出价面板」、出价 2/3「客户端校验」 |
| 8 submitOffer：客户端校验、成功、自己的商品、服务端 4204、500 失败、未登录 | 出价 2、3、4、5、6、7、8、9、10 |
| 9 我的出价页：加载与文案映射、tab 过滤、状态机同步、分页、失败重试、未登录、空态、跳详情 | 出价页 1~8 |
| 10 既有页面回归（列表/详情/发布/消息） | 回归 1~5 |

## 2. 反例与判别力（每项能力至少一项回退变异）

- **收藏接口调用**（收藏 2/3）：断言方法（POST/DELETE）与路径 `/api/goods/:id/favorite` 精确匹配，并核对 mock `state.favorites` 真实变化与返回的 `favoriteCount`（g_001 场景先给他人预置 1 条收藏，收藏后计数应为 2）。只改本地不调接口（M1）reward=0。
- **失败不变更本地状态**（收藏 4/5）：`failNextFavoriteToggle=1` 后断言 `favorited/favoriteCount` 保持原值、服务端未变、有 toast；分别覆盖「收藏失败」与「取消收藏失败」两个方向。
- **防重复提交**（收藏 6）：`favoriteToggleDelay=150` 下同步调用两次 `onToggleFavorite`，断言 POST 恰好 1 次（M2 去掉守卫后为 2 次，reward=0）。
- **未登录引导**（收藏 7、出价 10、收藏页 6、出价页 6）：`setUser(null)` 后断言「无收藏/出价/列表请求 + `showModal` 至少 1 次 + 确认后 `navigateTo('/pages/login/index')`」，并在返回后断言本地状态未变（M3/M11/M17 去掉登录判断后 reward=0）。
- **列表跨页同步**（收藏 9）：详情页收藏 `g_012` 后，重置请求记录再 `list.onShow()`，断言 `items[0].favorited === true`、`items.length === 10`、仅 1 次 `/api/favorites/ids`、0 次 `/api/goods`；再取消收藏 `g_009` 后同步为 false 且 `g_005` 仍为 true。M4（onShow 空实现）与 M5（同步不更新 items）均 reward=0。
- **收藏页**：断言 3 条按收藏时间倒序（`g_009,g_005,g_003`）且 `priceYuan` 为 `58.33/36.85/26.11`；`onRemoveFavorite` 发 DELETE 并从 items 移除、total 减 1（M6 不调接口、M7 不移除，reward=0）；超 10 条时分页、去重、到底不再请求；`emptyNextFavorites=1` 时空态 `finished=true`（M8 不置 finished reward=0）；`failNextFavorites=1` 写 error 后 `onRetry` 恢复（M9 空实现 reward=0）；价格未格式化（M10）reward=0；下拉刷新后新收藏 `g_011` 出现在首位且调用 `stopPullDownRefresh`。
- **出价客户端校验**：`abc / 12.5 / 0 / -5 / 空` 逐个断言 `offerError` 非空且 0 次 `POST .../offers`；`25.5`（2500+ 分高于 g_002 当前价 2074 但非整数元）必须被客户端拒绝（M13 放宽正则后发请求，reward=0）；`15` 与 `10`（低于 g_001 当前价 1537）报「出价必须高于当前价」且不发请求（M14 去掉阈值判断后发请求并被服务端 4201 拒绝，请求数 1，reward=0）。
- **出价成功**（出价 5）：断言 POST body `{priceCents:2000}`、面板关闭、`myOffer.priceCents===2000/status==='pending'`、`highestOfferYuan==='20.00'`、`submittingOffer===false`、mock 服务端新增出价；M16 不写 myOffer reward=0。
- **自己的商品**（出价 6）：`g_004` 打开面板返回 `offerPanelVisible=false`、toast 含「不能对自己的商品出价」、0 次请求；再直接调 `submitOffer()` 仍 0 次请求且 `offerError` 非空。M12 去掉拦截后 reward=0。
- **服务端业务错误 / 失败**（出价 7/8）：`g_002`（预置 `o_101` pending）提交 25 元，断言 `offerError==='你已有一个待回应的出价'`、面板仍打开、`submittingOffer===false`、不产生第 2 条出价；`failNextOfferCreate=1` 时断言 `offerError` 非空、`submittingOffer===false`、`myOffer` 保持 null、服务端无新出价（M15 不复位 submittingOffer reward=0）。
- **提交后进入我的出价**（出价 9）：g_010 出价 70 元后新开「我的出价」页实例，断言 `items[0]` 为 `g_010`、`status==='pending'`、`statusText==='待回应'`、`priceYuan==='70.00'`、空态以外的 total=4。
- **我的出价页**：断言倒序 `o_103,o_102,o_101`、文案 `已拒绝/已接受/待回应`（M18 映射错误 reward=0）；tab 切换请求带 `status=pending|accepted|rejected` 且结果各 1 条（M20 固定 all reward=0）；修改 mock `state.offers` 中 `o_101→accepted` 后 `onShow()` 同步、`o_103→pending` 后下拉刷新同步（M19 onShow 不加载 reward=0）；分页 10→12 去重；`failNextOffers=1` 写 error 后 `onRetry` 恢复；`emptyNextOffers=1` 空态；未登录引导；`goDetail` 跳 `/pages/detail/index?id=g_006`。
- **回归**（5 条）：列表 10→12 条、到底停止、下拉刷新；详情 `g_001` 价格 `15.37`、缺 id 错误态且 0 请求；发布页空标题/非法价格不提交、合法表单 `priceCents=1250` 入库并 `navigateBack`；消息页 6 条未读 2，点击 `m_006` 后 `unread=1`、服务端 `read=true`、已读再点不再 POST。

## 3. 为什么不绑实现

- 只驱动 `instruction.md` 列出的公开契约（data 字段、事件名、wx 交互、HTTP 契约、mock 服务状态）。
- 不检查函数名、变量名、文件划分与写法；`setData` 点路径、下标路径、整数组更新均可；不要求使用 `services/` 中某个特定函数名（只要请求经 `wx.request` 发出且路径/方法/body 正确）。
- 提示文案只要求「存在 toast / modal」，不限定 toast 文案；仅两处按 instruction 明确写出的文案作精确断言：`出价必须高于当前价` 与 `你已有一个待回应的出价`（后者即服务端 `message`，透传即可）。
- 未登录引导只断言「无网络请求 + 有 `wx.showModal` + 确认后跳转 `/pages/login/index`」，不限定标题/内容文案。
- 实证：`alternate/` 用 async/await + 模板字符串 URL + Map 去重 + 查表状态文案 + 布尔守卫，与参考解写法完全不同，reward=1（40/40）。

## 4. 反规避

- verifier 自带 `tests/harness/mock_server.js`（与工作区 `mocks/server.js` 隔离），改工作区 mock 不影响判分。
- 断言基于 mock 真实状态（`state.favorites` / `state.offers` 数组、`favoriteCount`、重复出价检查、消息 `read` 字段）与 wx 桩记录的真实 HTTP 方法/路径/body，写死数据或绕过 `utils/request.js` 无法通过。
- 跨页同步断言「不重发 `/api/goods` 且必须有 `/api/favorites/ids` 请求」，用整页刷新冒充增量同步会被发现。
- 出价校验用例同时检查「`offerError` 非空」与「0 次 POST」，仅靠服务端拒绝而不做客户端校验会被发现（M13/M14）。
- 回归用例覆盖既有列表/详情/发布/消息四页，改坏既有页面会被发现。

## 5. 稳定性

- 用例串行运行；每个用例前 `app.reset()` 重置全部种子数据与测试控制项、`wx.__reset()` 清空记录与本地存储、`mini.setUser(DEFAULT_USER)` 复位登录态。
- 每个异步断言均用 `waitFor` 轮询 `data` 或 mock 状态变化，不依赖固定 `sleep` 时长；唯一的固定等待（`sleep(60/80)`）只用于断言「不应发生某事」（无请求/无 toast）。
- 全部数据在内存、端口随机、无外网、无第三方依赖；参考解实测 40/40 用时约 1.4–2.2s。
