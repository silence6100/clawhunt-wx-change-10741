'use strict';
// 「我的出价」页用例（需求变更：新增页面 + 状态机同步）。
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
function offerListRequests() {
  return reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/offers/mine') === 0);
}
function openOffersPage() {
  return mini.loadPage(WS, 'pages/offers/index.js');
}

test('加载我的出价：按时间倒序、状态文案与金额格式化正确', async () => {
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '我的出价加载 3 条' });
  assert.deepEqual(page.data.items.map((x) => x.id), ['o_103', 'o_102', 'o_101']);
  assert.equal(page.data.items[0].statusText, '已拒绝');
  assert.equal(page.data.items[1].statusText, '已接受');
  assert.equal(page.data.items[2].statusText, '待回应');
  assert.equal(page.data.items[2].priceYuan, '23.00');
  assert.equal(page.data.items[0].priceYuan, '48.00');
  assert.equal(page.data.total, 3);
  assert.equal(page.data.activeTab, 'all');
  assert.equal(page.data.finished, true);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '');
  const listReq = offerListRequests();
  assert.equal(listReq.length, 1);
  assert.ok(/[?&]status=all(&|$)/.test(listReq[0].path), '应带 status=all');
  assert.ok(/[?&]page=1(&|$)/.test(listReq[0].path) && /[?&]pageSize=10(&|$)/.test(listReq[0].path));
});

test('tab 切换：按 pending / accepted / rejected 过滤并重置分页', async () => {
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '初始加载' });

  page.onTabTap(mini.datasetEvent({ key: 'pending' }));
  await mini.waitFor(() => page.data.activeTab === 'pending' && page.data.items.length === 1, { label: 'pending 1 条' });
  assert.equal(page.data.items[0].id, 'o_101');
  assert.equal(page.data.total, 1);
  assert.equal(page.data.page, 1);
  assert.ok(/[?&]status=pending(&|$)/.test(offerListRequests().slice(-1)[0].path));

  page.onTabTap(mini.datasetEvent({ key: 'accepted' }));
  await mini.waitFor(() => page.data.activeTab === 'accepted' && page.data.items.length === 1, { label: 'accepted 1 条' });
  assert.equal(page.data.items[0].id, 'o_102');
  assert.ok(/[?&]status=accepted(&|$)/.test(offerListRequests().slice(-1)[0].path));

  page.onTabTap(mini.datasetEvent({ key: 'rejected' }));
  await mini.waitFor(() => page.data.activeTab === 'rejected' && page.data.items.length === 1, { label: 'rejected 1 条' });
  assert.equal(page.data.items[0].id, 'o_103');
  assert.ok(/[?&]status=rejected(&|$)/.test(offerListRequests().slice(-1)[0].path));
});

test('状态机同步：服务端状态变化后 onShow / 下拉刷新 反映最新状态与文案', async () => {
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '初始加载' });

  env.app.state.offers.find((o) => o.id === 'o_101').status = 'accepted';
  await page.onShow();
  await mini.waitFor(() => page.data.items.some((o) => o.id === 'o_101' && o.status === 'accepted'), { label: 'onShow 同步 accepted' });
  const o101 = page.data.items.find((o) => o.id === 'o_101');
  assert.equal(o101.statusText, '已接受');

  env.app.state.offers.find((o) => o.id === 'o_103').status = 'pending';
  env.wx.__reset();
  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.some((o) => o.id === 'o_103' && o.statusText === '待回应'), { label: '下拉刷新同步' });
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});

test('分页：超过 10 条时触底加载剩余并去重', async () => {
  for (let i = 0; i < 9; i++) {
    const gid = 'g_' + String(i + 1).padStart(3, '0');
    env.app.state.offers.push({
      id: 'o_' + (400 + i),
      goodsId: gid,
      goodsTitle: '示例商品 ' + (i + 1),
      buyerId: 'u_1001',
      priceCents: 2000 + i * 100,
      status: i % 3 === 0 ? 'accepted' : (i % 3 === 1 ? 'rejected' : 'pending'),
      createdAt: 1766905000000 + i * 1000
    });
  }
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏 10 条' });
  assert.equal(page.data.total, 12);
  assert.equal(page.data.finished, false);
  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 12, { label: '加载剩余 2 条' });
  assert.equal(page.data.finished, true);
  assert.equal(page.data.page, 2);
  assert.equal(new Set(page.data.items.map((x) => x.id)).size, 12, '不得重复');
  const before = reqs().length;
  page.onReachBottom();
  await mini.sleep(60);
  assert.equal(reqs().length, before, '已到底不得再发请求');
});

test('失败与重试：列表 500 写出 error，onRetry 后恢复', async () => {
  env.app.state.failNextOffers = 1;
  const page = openOffersPage();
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
  const page = openOffersPage();
  page.onShow();
  await mini.sleep(80);
  assert.equal(offerListRequests().length, 0, '未登录不得请求我的出价');
  assert.ok(env.wx.__rec.modals.length >= 1);
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/login/index'));
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.loading, false);

  mini.setUser(mini.DEFAULT_USER);
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '登录后加载' });
});

test('空态：接口返回空列表时 items 为空、finished=true、error 为空', async () => {
  env.app.state.emptyNextOffers = 1;
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.loading === false && page.data.finished === true, { label: '空态就绪' });
  assert.deepEqual(page.data.items, []);
  assert.equal(page.data.total, 0);
  assert.equal(page.data.error, '');
});

test('点击条目跳转对应商品详情页', async () => {
  const page = openOffersPage();
  page.onShow();
  await mini.waitFor(() => page.data.items.length === 3, { label: '初始加载' });
  page.goDetail(mini.datasetEvent({ goodsId: 'g_006' }));
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/detail/index?id=g_006'));
});
