'use strict';
// 详情页收藏与跨页同步用例（需求变更：收藏功能）。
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
function favRequests(method) {
  return reqs().filter((r) => r.method === method && /^\/api\/goods\/[^/]+\/favorite$/.test(r.path));
}

async function openDetail(id) {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id });
  await mini.waitFor(() => page.data.goods !== null, { label: '详情加载 ' + id });
  return page;
}

test('详情加载：收藏状态、收藏数、最高出价与我的出价来自接口', async () => {
  const p3 = await openDetail('g_003');
  assert.equal(p3.data.favorited, true, 'g_003 初始已收藏');
  assert.equal(p3.data.favoriteCount, 1);
  assert.equal(p3.data.goods.priceYuan, '26.11');
  assert.equal(p3.data.highestOfferYuan, '28.00', 'g_003 最高出价 2800 分');
  assert.equal(p3.data.myOffer, null, 'g_003 我没有出价');
  assert.equal(p3.data.offerPanelVisible, false);

  const p1 = await openDetail('g_001');
  assert.equal(p1.data.favorited, false, 'g_001 初始未收藏');
  assert.equal(p1.data.favoriteCount, 0);
  assert.equal(p1.data.highestOfferYuan, '', '无出价时最高出价为空串');
});

test('取消收藏：调用 DELETE，服务端与本地状态同步', async () => {
  const p = await openDetail('g_003');
  p.onToggleFavorite();
  await mini.waitFor(() => p.data.favorited === false, { label: '取消收藏生效' });
  const del = favRequests('DELETE');
  assert.equal(del.length, 1);
  assert.equal(del[0].path, '/api/goods/g_003/favorite');
  assert.equal(p.data.favoriteCount, 0);
  assert.equal(env.app.state.favorites.some((f) => f.userId === 'u_1001' && f.goodsId === 'g_003'), false, '服务端收藏已移除');
  assert.ok(env.wx.__rec.toasts.length >= 1, '应有操作提示');
});

test('收藏：调用 POST，本地与全局计数正确', async () => {
  // 先让服务端已有另一用户收藏 g_001（favoriteCount 初始为 1）
  env.app.state.favorites.push({ userId: 'u_2002', goodsId: 'g_001', favoritedAt: 1766900400000 });
  const p = await openDetail('g_001');
  assert.equal(p.data.favoriteCount, 1);
  p.onToggleFavorite();
  await mini.waitFor(() => p.data.favorited === true, { label: '收藏生效' });
  const post = favRequests('POST');
  assert.equal(post.length, 1);
  assert.equal(post[0].path, '/api/goods/g_001/favorite');
  assert.equal(p.data.favoriteCount, 2, '收藏数取服务端返回的 favoriteCount');
  assert.equal(env.app.state.favorites.some((f) => f.userId === 'u_1001' && f.goodsId === 'g_001'), true);
});

test('收藏失败：本地状态不变并给出提示', async () => {
  const p = await openDetail('g_001');
  env.wx.__reset();
  env.app.state.failNextFavoriteToggle = 1;
  p.onToggleFavorite();
  await mini.waitFor(() => env.wx.__rec.toasts.length >= 1, { label: '失败提示' });
  assert.equal(p.data.favorited, false, '失败不得把未收藏改成已收藏');
  assert.equal(p.data.favoriteCount, 0);
  assert.equal(env.app.state.favorites.some((f) => f.userId === 'u_1001' && f.goodsId === 'g_001'), false);
  assert.equal(favRequests('POST').length, 1);
});

test('取消收藏失败：保持已收藏状态并提示', async () => {
  const p = await openDetail('g_003');
  env.wx.__reset();
  env.app.state.failNextFavoriteToggle = 1;
  p.onToggleFavorite();
  await mini.waitFor(() => env.wx.__rec.toasts.length >= 1, { label: '失败提示' });
  assert.equal(p.data.favorited, true, '失败不得把已收藏改成未收藏');
  assert.equal(p.data.favoriteCount, 1);
  assert.equal(env.app.state.favorites.some((f) => f.userId === 'u_1001' && f.goodsId === 'g_003'), true);
});

test('收藏防重复提交：请求在途时再次点击只发一次请求', async () => {
  const p = await openDetail('g_001');
  env.wx.__reset();
  env.app.state.favoriteToggleDelay = 150;
  p.onToggleFavorite();
  p.onToggleFavorite();
  await mini.waitFor(() => p.data.favorited === true, { label: '收藏生效' });
  assert.equal(favRequests('POST').length, 1, '在途重复点击不得重复请求');
  assert.equal(p.data.favoriteCount, 1);
});

test('未登录点收藏：不调收藏接口，弹窗引导并跳转登录页', async () => {
  mini.setUser(null);
  const p = await openDetail('g_001');
  env.wx.__reset();
  p.onToggleFavorite();
  await mini.sleep(60);
  assert.equal(favRequests('POST').length + favRequests('DELETE').length, 0, '未登录不得请求收藏接口');
  assert.ok(env.wx.__rec.modals.length >= 1, '应弹窗引导登录');
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/login/index'), '确认后跳登录页');
  assert.equal(p.data.favorited, false);
});

test('列表页初始收藏标记与接口一致', async () => {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => page.data.items.length === 10, { label: '列表首屏' });
  assert.equal(page.data.items[0].id, 'g_012');
  assert.equal(page.data.items[0].favorited, false);
  assert.equal(page.data.items[3].id, 'g_009');
  assert.equal(page.data.items[3].favorited, true);
  assert.equal(page.data.items[7].id, 'g_005');
  assert.equal(page.data.items[7].favorited, true);
  assert.equal(page.data.items[9].id, 'g_003');
  assert.equal(page.data.items[9].favorited, true);
});

test('跨页同步：详情页收藏/取消后列表 onShow 只同步收藏状态，不重发列表请求', async () => {
  const list = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => list.data.items.length === 10, { label: '列表首屏' });
  assert.equal(list.data.items[0].favorited, false);

  const d12 = await openDetail('g_012');
  d12.onToggleFavorite();
  await mini.waitFor(() => d12.data.favorited === true, { label: '详情收藏 g_012' });

  env.wx.__reset();
  await list.onShow();
  assert.equal(list.data.items[0].id, 'g_012');
  assert.equal(list.data.items[0].favorited, true, '列表应同步到已收藏');
  assert.equal(list.data.items.length, 10, '同步不得清空已加载条目');
  assert.equal(reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/favorites/ids') === 0).length, 1, '应调用收藏 id 同步接口');
  assert.equal(reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/goods') === 0).length, 0, '不得重发列表请求');

  const d9 = await openDetail('g_009');
  d9.onToggleFavorite();
  await mini.waitFor(() => d9.data.favorited === false, { label: '详情取消收藏 g_009' });
  await list.onShow();
  assert.equal(list.data.items[3].id, 'g_009');
  assert.equal(list.data.items[3].favorited, false, '列表应同步到已取消收藏');
  assert.equal(list.data.items[7].favorited, true, '其他条目收藏状态不受影响');
});
