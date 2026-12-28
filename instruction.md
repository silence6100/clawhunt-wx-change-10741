# 校园二手交易小程序「需求变更」：新增收藏夹与详情页出价议价（中等档）

## 背景

`/workspace` 是校园二手交易小程序工程（原生小程序写法，Node 20 可运行页面逻辑）。既有页面列表（`pages/list`）、详情（`pages/detail`）、发布（`pages/publish`）、站内消息（`pages/messages`）与登录（`pages/login`）均已可用，后端接口见 `mocks/server.js`。

本次迭代是一次**需求变更**：在既有工程上新增「商品收藏」与「详情页出价议价」两个能力，并新增「我的收藏」「我的出价」两个页面，同时保证既有页面与接口行为不回归。

当前工程状态：

- `services/favorites.js`、`services/offers.js` 是空占位（注释里写了需要封装的接口）；
- `pages/favorites/`、`pages/offers/` 只有骨架（`data` 字段与事件函数名已定，函数体为空）；
- `pages/detail/index.js`、`pages/list/index.js` 是既有实现，需要按新需求改造；
- 后端 mock（`mocks/server.js`）已完成接口扩展与契约变更，**不要修改该文件**。

## 运行方式

```bash
node mocks/server.js     # 本地 mock 后端，默认 127.0.0.1:3000
```

页面是标准 CommonJS 模块，由全局 `Page({...})` 注册；评测时在 Node 中注入 `wx` 桩（`request` 直接打到 mock 服务；`showToast`/`showModal`/`navigateTo`/`navigateBack`/`stopPullDownRefresh` 记录调用）与 `getApp()`（返回 `{ globalData: { user } }`，未登录时 `user` 为 `null`）后加载页面。

### 接口契约（已实现于 `mocks/server.js`，向后兼容：只新增接口与字段）

| 方法 | 路径 | 返回 |
| --- | --- | --- |
| GET | `/api/goods?page=&pageSize=`、`/api/goods/:id` | 既有返回**新增字段**：列表项含 `favorited`、`favoriteCount`；详情额外含 `offerCount`、`highestOfferCents`（无出价时为 `null`）、`myOffer`（当前用户最新一条出价 `{ id, priceCents, status }` 或 `null`） |
| GET | `/api/favorites/ids` | `{ code:0, data:{ ids:[...] } }`：当前用户全部收藏商品 id |
| GET | `/api/favorites?page=&pageSize=` | `{ code:0, data:{ items,total,page,pageSize } }`：`items` 为收藏的商品（含 `priceCents`/`title`/`favorited:true`/`favoritedAt`），按 `favoritedAt` 倒序 |
| POST | `/api/goods/:id/favorite` | `{ code:0, data:{ goodsId, favorited:true, favoriteCount } }`（幂等） |
| DELETE | `/api/goods/:id/favorite` | `{ code:0, data:{ goodsId, favorited:false, favoriteCount } }` |
| POST | `/api/goods/:id/offers` | body `{ priceCents }` → `{ code:0, data:{ offer:{ id,goodsId,goodsTitle,buyerId,priceCents,status,createdAt }, highestOfferCents } }` |
| GET | `/api/offers/mine?status=all\|pending\|accepted\|rejected&page=&pageSize=` | `{ code:0, data:{ items,total,page,pageSize } }`：`items` 为当前用户的出价，按 `createdAt` 倒序 |

出价业务错误码（HTTP 4xx，body `{ code, message }`）：

| code | message | 触发条件 |
| --- | --- | --- |
| 4040 | 商品不存在 | 商品 id 不存在 |
| 4201 | 出价必须高于当前价 | `priceCents <= 商品 priceCents` |
| 4202 | 出价金额必须为正整数元 | `priceCents` 不是正整数（分） |
| 4203 | 不能对自己的商品出价 | `goods.sellerId === 当前用户 id` |
| 4204 | 你已有一个待回应的出价 | 当前用户对该商品已有 `pending` 出价（HTTP 409） |

出价状态机：`pending`（待回应）→ `accepted`（已接受）或 `rejected`（已拒绝）。

**种子数据**：12 件商品 `g_001`~`g_012`，单价 `1000 + i*537` 分（`g_001`=15.37 元 … `g_012`=74.44 元），其中 `g_004`/`g_008`/`g_012` 的 `sellerId` 为当前用户 `u_1001`；当前用户预置 3 条收藏 `g_003`/`g_005`/`g_009`（按收藏时间倒序为 `g_009`→`g_005`→`g_003`）与 3 条出价：`o_101`（`g_002`，pending，2300 分）、`o_102`（`g_006`，accepted，4500 分）、`o_103`（`g_007`，rejected，4800 分）；另有他人对 `g_003` 的出价 `o_201`（2800 分）。6 条站内消息中 `m_003`、`m_006` 未读。

**测试控制项**（`mocks/server.js` 的 `state`，仅本地自测用）：`favoriteToggleDelay`（收藏/取消收藏接口延迟毫秒）、`failNextFavoriteToggle`、`failNextFavorites`、`emptyNextFavorites`、`failNextOfferCreate`、`failNextOffers`、`emptyNextOffers`；`state.offers[i].status` 可直接修改以模拟服务端状态机变化。

### 已提供的工具

- `utils/session.js`：`getCurrentUser()` / `isLoggedIn()`（读取 `getApp().globalData.user`）。
- `utils/format.js`（`centsToYuan` / `yuanToCents`）、`utils/request.js`、`utils/validators.js`。
- `pages/login/index`：登录页（路径 `/pages/login/index`），点击登录后写回 `user` 并返回上一页。
- `app.json` 的 `tabBar`：首页(0) / 发布(1) / 消息(2)。

## 需要实现的行为

### A. 收藏（详情页 + 列表页 + 我的收藏页）

1. **详情页加载**：`onLoad` 加载详情后，把接口返回的新字段写入 `data`：`favorited`（布尔）、`favoriteCount`（数字）、`myOffer`（对象或 `null`）、`highestOfferYuan`（字符串；`highestOfferCents` 为 `null` 时为空串 `''`）。既有 `goods.priceYuan` 等行为不变。
2. **详情页收藏/取消收藏 `onToggleFavorite()`**：
   - 未登录：**不得调用收藏接口**；调用 `wx.showModal` 引导登录，确认后 `wx.navigateTo('/pages/login/index')`。
   - 已登录：当前未收藏 → `POST /api/goods/:id/favorite`；当前已收藏 → `DELETE /api/goods/:id/favorite`。
   - 成功：用接口返回的 `favorited` / `favoriteCount` 更新 `data`（`favorited`、`favoriteCount`），并 `wx.showToast` 提示。
   - 失败：本地 `favorited` / `favoriteCount` **不得改变**，`wx.showToast` 给出提示。
   - 防重复提交：请求在途时再次点击不得再发请求。
3. **列表页收藏状态跨页同步**：既有列表请求的 `items` 已带 `favorited`。列表页 `onShow()` 时若已有数据，必须调用 `GET /api/favorites/ids`，把已加载 `items` 的 `favorited` 更新为服务端值（**不得清空/重排 `items`，不得重新请求 `/api/goods`**）；`items` 为空时 `onShow` 不发请求。
4. **我的收藏页 `pages/favorites/index.js`**：
   - `data`：`items`、`page`、`total`、`loading`、`finished`、`error`。
   - `onShow()`：未登录 → 不请求接口，`wx.showModal` 引导登录（确认后跳 `/pages/login/index`），`items=[]`、`loading=false`；已登录 → 请求第 1 页（`GET /api/favorites?page=1&pageSize=10`）。
   - `items` 每项须带 `priceYuan`（分转元，两位小数字符串）；`total` 取接口值；`finished` 规则：已加载条数 `>= total` 或本页返回条数 `< 10`；`loading` 在请求结束后复位；成功时 `error=''`。
   - `onReachBottom()`：`loading` 或 `finished` 时忽略；否则请求下一页并按 id 去重追加；到底置 `finished=true`，之后触底不再发请求。
   - `onPullDownRefresh()`：重新请求第 1 页，完成后调用 `wx.stopPullDownRefresh()`。
   - `onRemoveFavorite(e)`（`e.currentTarget.dataset.id`）：调用 `DELETE /api/goods/:id/favorite`；成功后从 `items` 移除该条、`total` 减 1、`wx.showToast`；失败保留条目并提示。
   - `onRetry()`：`loading` 时忽略；清空 `error` 并重新请求第 1 页。
   - 失败：`loading=false`、`error` 为非空文案；空结果：`items=[]`、`total=0`、`finished=true`、`error=''`、`loading=false`。
   - `goDetail(e)`（`dataset.id`）：`wx.navigateTo('/pages/detail/index?id=' + id)`。

### B. 出价（详情页 + 我的出价页）

5. **详情页 data 新增**：`offerPanelVisible`（布尔）、`offerPriceYuan`（字符串）、`offerError`（字符串）、`submittingOffer`（布尔）、`myOffer`（对象或 `null`，含 `id`/`priceCents`/`status`）。
6. **`openOfferPanel()`**：未登录 → 登录引导（`wx.showModal` + 确认后跳 `/pages/login/index`），不打开面板、不请求；自己的商品（`goods.sellerId ===` 当前用户 id）→ `wx.showToast` 提示「不能对自己的商品出价」、`offerPanelVisible=false`、不请求；否则 `offerPanelVisible=true`、`offerPriceYuan=''`、`offerError=''`，不发请求。
7. **`onOfferInput(e)`**：把 `e.detail.value` 写入 `offerPriceYuan` 并清空 `offerError`；**`closeOfferPanel()`**：`offerPanelVisible=false` 并清空 `offerError`。
8. **`submitOffer()`（提交出价）**：
   - 未登录 → 登录引导，不请求；自己的商品 → `offerError='不能对自己的商品出价'`，不请求。
   - `offerPriceYuan` 必须为正整数元（如 `'20'`）：`'abc'`、`'12.5'`、`'25.5'`、`'0'`、`'-5'`、`''` 等一律拒绝——写入非空 `offerError`、**不发请求**。
   - 出价（元→分）必须严格大于当前价 `goods.priceCents`：低于或等于 → `offerError='出价必须高于当前价'`、不发请求。
   - 校验通过 → `POST /api/goods/:id/offers`，body `{ priceCents }`（整数分）；请求期间 `submittingOffer=true`，并防重复提交。
   - 成功：`offerPanelVisible=false`、`offerPriceYuan=''`、`offerError=''`、`submittingOffer=false`、`myOffer={ id, priceCents, status:'pending' }`、`highestOfferYuan` 更新为接口返回的 `highestOfferCents`（分转元字符串）、`wx.showToast`。
   - 失败（含服务端业务错误 4204 等）：`submittingOffer=false`、`offerPanelVisible` **保持打开**、`offerError` 为服务端 `message`（无 message 时给兜底文案）、`wx.showToast`；不得改动 `myOffer`。
9. **我的出价页 `pages/offers/index.js`**：
   - `data`：`tabs`（骨架已给出：all/pending/accepted/rejected）、`activeTab`、`items`、`page`、`total`、`loading`、`finished`、`error`。
   - `onShow()`：未登录 → 不请求 + 登录引导（同收藏页）；已登录 → 按 `activeTab` 请求第 1 页 `GET /api/offers/mine?status=<activeTab>&page=1&pageSize=10`；**每次 `onShow` 都重新请求**，使服务端状态机变化（pending → accepted/rejected）能在页面同步。
   - `items` 每项须带 `priceYuan`（分转元字符串）与 `statusText`（`pending`→`待回应`、`accepted`→`已接受`、`rejected`→`已拒绝`）。
   - `onTabTap(e)`（`dataset.key`）：key 与当前 `activeTab` 不同时切换 `activeTab`，重置 `items=[]`、`page=1`、`total=0`、`finished=false`、`error=''` 并请求第 1 页（带对应 `status`）；相同则忽略。
   - `onReachBottom` / `onPullDownRefresh` / `onRetry` / 失败 / 空态规则同收藏页。
   - `goDetail(e)`（`dataset.goodsId`）：`wx.navigateTo('/pages/detail/index?id=' + goodsId)`。

### C. 兼容与回归（不得破坏）

10. 既有行为保持：列表页分页（每页 10 条、触底加载、到底停止、下拉刷新回第 1 页并 `stopPullDownRefresh`）；详情页按 id 加载并格式化价格、缺 id 时错误态且不发请求；发布页校验（空标题 / 非数字价格不发请求并提示）与合法提交（元转分后 `POST /api/goods`、成功后 `navigateBack`）；消息页加载列表与点击未读标记已读（`POST /api/messages/:id/read`，已读再点不再请求）。

## 对外契约（评测脚本按此驱动页面，请不要改名）

- 页面路径：`pages/detail/index.js`、`pages/list/index.js`、`pages/favorites/index.js`、`pages/offers/index.js`（可自行新增/修改 `services/` 与 `utils/` 下文件；不要修改 `mocks/server.js`）。
- 页面 `data` 字段与事件/方法名见上（详情页：`favorited`、`favoriteCount`、`offerPanelVisible`、`offerPriceYuan`、`offerError`、`submittingOffer`、`myOffer`、`highestOfferYuan`、`onToggleFavorite`、`openOfferPanel`、`closeOfferPanel`、`onOfferInput`、`submitOffer`；列表页：`onShow`；收藏页与出价页方法见骨架）。
- 所有数据通过 `utils/request.js` 发出真实 HTTP 请求（不要写死数据）；登录态判断使用 `utils/session.js`。

## 约束

- Node 20（容器 `node:20-alpine`），**零第三方 npm 依赖**，不访问外网；不得修改 `mocks/server.js`，不得破坏既有页面行为。
- 允许使用 `setData` 的点路径或数组下标路径（如 `'items[1].favorited'`）写法，亦可整数组更新。

## 交付要求

- 完成的 `pages/detail/index.js`、`pages/list/index.js`、`pages/favorites/index.js`、`pages/offers/index.js` 与 `services/favorites.js`、`services/offers.js`（其余可改动文件一并交付）。
- 简短说明：实现了哪些变更、如何自测。

## 评分

- 全部行为用例通过记 1 分，任一失败记 0 分（黑盒断言：页面 `data`、`wx.*` 桩调用、真实 HTTP 请求与服务端状态；不检查内部函数名与代码写法）。
