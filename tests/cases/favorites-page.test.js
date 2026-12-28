'use strict';
// 「我的收藏」页用例（需求变更：新增页面）。
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
let env;

before(async () => { env = await mini.createEnv(); });
after(async () => { await env.app.close(); });
beforeEach(() => {
  env.app.reset();
  env.wx.__reset();
  mini.setUser(mini.DEFAULT_USER);
});

function reqs() {
  return env.wx.__rec.requests;
}
function favListRequests() {
  return reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/favorites?') === 0);
}
function openFavPage() {
  return mini.loadPage(WS, 'pages/favorites/index.js');
}

test('加载我的收藏：按收藏时间倒序、价格格式化为元、分页状态正确', async () => {
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '收藏页加载 3 条' });
  assert.deepEqual(page.data.items.map((x) => x.id), ['g_009', 'g_005', 'g_003']);
  assert.equal(page.data.items[0].priceYuan, '58.33');
  assert.equal(page.data.items[1].priceYuan, '36.85');
  assert.equal(page.data.items[2].priceYuan, '26.11');
  assert.equal(page.data.total, 3);
  assert.equal(page.data.finished, true);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  assert.equal(page.data.page, 1);
  const listReq = favListRequests();
  assert.equal(listReq.length, 1);
  assert.ok(/[?&]page=1(&|$)/.test(listReq[0].path) && /[?&]pageSize=10(&|$)/.test(listReq[0].path), '请求应带 page=1&pageSize=10');
});

test('取消收藏：调用 DELETE，列表移除条目并更新 total', async () => {
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '收藏页加载' });
  env.wx.__reset();
  page.onRemoveFavorite(mini.datasetEvent({ id: 'g_005' }));
  await mini.waitFor(() => page.data.items.length === 2, { label: '移除条目' });
  const del = reqs().filter((r) => r.method === 'DELETE' && r.path === '/api/goods/g_005/favorite');
  assert.equal(del.length, 1);
  assert.deepEqual(page.data.items.map((x) => x.id), ['g_009', 'g_003']);
  assert.equal(page.data.total, 2);
  assert.equal(env.app.state.favorites.some((f) => f.userId === 'u_1001' && f.goodsId === 'g_005'), false);
  assert.ok(env.wx.__rec.toasts.length >= 1);
});

test('分页：超过 10 条时首屏 10 条、触底加载剩余、到底后不再请求', async () => {
  const extra = ['g_001', 'g_002', 'g_004', 'g_006', 'g_007', 'g_010', 'g_011', 'g_012'];
  extra.forEach((gid, i) => {
    env.app.state.favorites.push({ userId: 'u_1001', goodsId: gid, favoritedAt: 1766900400000 + i * 1000 });
  });
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏 10 条' });
  assert.equal(page.data.total, 11);
  assert.equal(page.data.finished, false);
  assert.equal(page.data.page, 1);

  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 11, { label: '加载剩余 1 条' });
  assert.equal(page.data.finished, true);
  assert.equal(page.data.page, 2);
  const ids = page.data.items.map((x) => x.id);
  assert.equal(new Set(ids).size, 11, '不得重复');
  const before = reqs().length;
  page.onReachBottom();
  await mini.sleep(60);
  assert.equal(reqs().length, before, '已到底不得再发请求');
});

test('空态：接口返回空列表时 items 为空、finished=true、error 为空', async () => {
  env.app.state.emptyNextFavorites = 1;
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.loading === false && page.data.finished === true, { label: '空态就绪' });
  assert.deepEqual(page.data.items, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.error, '');
});

test('失败与重试：列表 500 写出 error，onRetry 后恢复', async () => {
  env.app.state.failNextFavorites = 1;
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.error !== '', { label: '失败写出 error' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.items.length, 0);
  page.onRetry();
  await mini.waitFor(() => page.data.items.length === 3, { label: '重试成功' });
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
});

test('未登录：不请求接口、弹窗引导登录；登录后 onShow 正常加载', async () => {
  mini.setUser(null);
  const page = openFavPage();
  page.onShow();
  await mini.sleep(80);
  assert.equal(favListRequests().length, 0, '未登录不得请求收藏列表');
  assert.ok(env.wx.__rec.modals.length >= 1, '应弹窗引导登录');
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/login/index'));
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.loading, false);

  mini.setUser(mini.DEFAULT_USER);
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '登录后加载' });
});

test('点击条目跳转详情页', async () => {
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '收藏页加载' });
  page.goDetail(mini.datasetEvent({ id: 'g_009' }));
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/detail/index?id=g_009'));
});

test('下拉刷新：重新拉取第 1 页并调用 stopPullDownRefresh', async () => {
  const page = openFavPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '收藏页加载' });
  env.wx.__reset();
  page.onRemoveFavorite(mini.datasetEvent({ id: 'g_005' }));
  await mini.waitFor(() => page.data.items.length === 2, { label: '移除 g_005' });

  env.app.state.favorites.push({ userId: 'u_1001', goodsId: 'g_011', favoritedAt: 1766910000000 });
  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 3 && page.data.items[0].id === 'g_011', { label: '下拉刷新后 3 条' });
  assert.equal(page.data.total, 3);
  assert.equal(page.data.page, 1);
  assert.ok(reqs().some((r) => r.method === 'GET' && r.path.indexOf('/api/favorites?') === 0 && /[?&]page=1(&|$)/.test(r.path)));
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});
