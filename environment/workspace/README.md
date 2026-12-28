# 校园二手交易小程序（教学 / 评测样例工程，合成数据）

原生微信小程序写法（CommonJS 页面模块 + `Page({...})`），可在 Node 20 下直接加载页面逻辑做黑盒测试。

## 目录

- `app.js`：应用入口，`globalData.user` 保存当前登录用户（默认 `{ id: 'u_1001', nickname: '校园用户' }`，未登录为 `null`）。
- `app.json`：页面路由（list / detail / publish / messages / favorites / offers / login）。
- `utils/request.js`：Promise 化请求封装（`wx.request` → `{ code: 0, data }` 成功，其余 reject）。
- `utils/format.js`：`centsToYuan` / `yuanToCents`。
- `utils/validators.js`：发布表单校验（既有）。
- `utils/session.js`：`getCurrentUser()` / `isLoggedIn()`（读 `app.globalData.user`）。
- `services/goods.js`、`services/messages.js`：既有接口封装。
- `services/favorites.js`、`services/offers.js`：本次需求变更新增接口的占位（待实现）。
- `pages/list|detail|publish|messages|login`：既有页面（已实现）。
- `pages/favorites|offers`：本次需求变更新增页面（骨架，待实现）。
- `mocks/server.js`：本地 mock 后端，`node mocks/server.js` 启动（默认 127.0.0.1:3000）。

## 本地运行

```bash
node mocks/server.js
node -e "console.log(require('./mocks/server.js').seedGoods().length)"
```

页面在测试时由测试框架注入全局 `wx` 桩与 `getApp()`（返回 `{ globalData: { user } }`）后加载。
