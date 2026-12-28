'use strict';
// 详情页出价流程用例（需求变更：新增出价议价）。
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
function offerPosts() {
  return reqs().filter((r) => r.method === 'POST' && /^\/api\/goods\/[^/]+\/offers$/.test(r.path));
}

async function openDetail(id) {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id });
  await mini.waitFor(() => page.data.goods !== null, { label: '详情加载 ' + id });
  return page;
}

async function tryOffer(page, value) {
  page.onOfferInput(mini.inputEvent('offerPriceYuan', value));
  page.submitOffer();
  await mini.sleep(50);
}

test('打开发出价面板：非自己的商品可见、输入框与错误清空', async () => {
  const p = await openDetail('g_001');
  p.openOfferPanel();
  assert.equal(p.data.offerPanelVisible, true);
  assert.equal(p.data.offerPriceYuan, '');
  assert.equal(p.data.offerError, '');
  assert.equal(offerPosts().length, 0, '打开面板不得发出价请求');
});

test('客户端校验：非正整数元（abc / 12.5 / 0 / -5 / 空）不发请求并给出 offerError', async () => {
  const p = await openDetail('g_001');
  p.openOfferPanel();
  for (const v of ['abc', '12.5', '0', '-5', '']) {
    await tryOffer(p, v);
    assert.ok(p.data.offerError, '出价 ' + JSON.stringify(v) + ' 应给出错误文案');
    assert.equal(offerPosts().length, 0, '校验不通过不得发请求: ' + JSON.stringify(v));
    assert.equal(p.data.offerPanelVisible, true);
  }
});

test('客户端校验：高于当前价但不是整数元（25.5）也不发请求', async () => {
  const p = await openDetail('g_002'); // 当前价 2074 分，25.5 元 = 2550 分高于当前价，但非整数元
  p.openOfferPanel();
  await tryOffer(p, '25.5');
  assert.ok(p.data.offerError, '非整数元应给出错误文案');
  assert.equal(offerPosts().length, 0, '非整数元不得发请求');
  assert.equal(p.data.offerPanelVisible, true);
});

test('客户端校验：出价必须高于当前价（低于或等于均拒绝）', async () => {
  const p = await openDetail('g_001'); // 当前价 1537 分
  p.openOfferPanel();
  await tryOffer(p, '15');
  assert.equal(p.data.offerError, '出价必须高于当前价');
  assert.equal(offerPosts().length, 0);
  await tryOffer(p, '10');
  assert.equal(p.data.offerError, '出价必须高于当前价');
  assert.equal(offerPosts().length, 0);
});

test('提交出价成功：POST priceCents，关闭面板并更新 myOffer / highestOfferYuan', async () => {
  const p = await openDetail('g_001');
  p.openOfferPanel();
  await tryOffer(p, '20');
  await mini.waitFor(() => p.data.myOffer !== null, { label: '出价成功写入 myOffer' });
  const posts = offerPosts();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, '/api/goods/g_001/offers');
  assert.deepEqual(posts[0].body, { priceCents: 2000 }, '20 元应转为 2000 分');
  assert.equal(p.data.offerPanelVisible, false);
  assert.equal(p.data.offerPriceYuan, '');
  assert.equal(p.data.offerError, '');
  assert.equal(p.data.submittingOffer, false);
  assert.equal(p.data.myOffer.priceCents, 2000);
  assert.equal(p.data.myOffer.status, 'pending');
  assert.equal(p.data.highestOfferYuan, '20.00');
  const saved = env.app.state.offers.find((o) => o.goodsId === 'g_001' && o.buyerId === 'u_1001');
  assert.ok(saved, '服务端应新增出价');
  assert.equal(saved.priceCents, 2000);
  assert.equal(saved.status, 'pending');
  assert.ok(env.wx.__rec.toasts.length >= 1);
});

test('不能对自己的商品出价：面板不打开、submitOffer 也不发请求', async () => {
  const p = await openDetail('g_004'); // g_004 的 sellerId 为当前用户 u_1001
  p.openOfferPanel();
  assert.equal(p.data.offerPanelVisible, false, '自己的商品不得打开发出价面板');
  assert.ok(env.wx.__rec.toasts.some((t) => String(t.title || '').indexOf('不能对自己的商品出价') >= 0), '应提示不能对自己的商品出价');
  assert.equal(offerPosts().length, 0);
  p.submitOffer();
  await mini.sleep(50);
  assert.ok(p.data.offerError, '直接调用 submitOffer 也应给出错误');
  assert.equal(offerPosts().length, 0, '自己的商品不得发出价请求');
});

test('服务端业务错误：已有待处理出价（4204）时保持面板打开并展示服务端文案', async () => {
  const p = await openDetail('g_002'); // 预置 o_101：u_1001 对 g_002 的 pending 出价 2300 分
  assert.equal(p.data.myOffer.status, 'pending');
  assert.equal(p.data.myOffer.priceCents, 2300);
  p.openOfferPanel();
  await tryOffer(p, '25');
  await mini.waitFor(() => p.data.offerError !== '', { label: '展示服务端错误文案' });
  assert.equal(p.data.offerError, '你已有一个待回应的出价');
  assert.equal(p.data.offerPanelVisible, true, '失败时面板保持打开');
  assert.equal(p.data.submittingOffer, false);
  assert.equal(offerPosts().length, 1);
  assert.equal(env.app.state.offers.filter((o) => o.goodsId === 'g_002' && o.buyerId === 'u_1001').length, 1, '不得产生重复出价');
});

test('出价请求失败（500）：写 offerError、复位 submittingOffer、面板保持打开', async () => {
  env.app.state.failNextOfferCreate = 1;
  const p = await openDetail('g_001');
  p.openOfferPanel();
  await tryOffer(p, '20');
  await mini.waitFor(() => p.data.offerError !== '', { label: '失败写出 offerError' });
  assert.equal(p.data.submittingOffer, false);
  assert.equal(p.data.offerPanelVisible, true);
  assert.equal(p.data.myOffer, null);
  assert.ok(env.wx.__rec.toasts.length >= 1);
  assert.equal(env.app.state.offers.some((o) => o.goodsId === 'g_001'), false, '失败不得写入出价');
});

test('出价后进入「我的出价」列表：新出价出现在首位且状态为待回应', async () => {
  const p = await openDetail('g_010');
  p.openOfferPanel();
  await tryOffer(p, '70');
  await mini.waitFor(() => p.data.myOffer !== null, { label: '出价成功' });

  const offers = mini.loadPage(WS, 'pages/offers/index.js');
  offers.onShow();
  await mini.waitFor(() => offers.data.items.length === 4, { label: '我的出价 4 条' });
  const first = offers.data.items[0];
  assert.equal(first.goodsId, 'g_010');
  assert.equal(first.priceCents, 7000);
  assert.equal(first.status, 'pending');
  assert.equal(first.statusText, '待回应');
  assert.equal(first.priceYuan, '70.00');
  assert.equal(offers.data.total, 4);
});

test('未登录点出价：不打开面板、不请求、弹窗引导登录', async () => {
  mini.setUser(null);
  const p = await openDetail('g_001');
  env.wx.__reset();
  p.openOfferPanel();
  await mini.sleep(60);
  assert.equal(p.data.offerPanelVisible, false);
  assert.equal(offerPosts().length, 0);
  assert.ok(env.wx.__rec.modals.length >= 1);
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateTo' && n.url === '/pages/login/index'));
  p.submitOffer();
  await mini.sleep(50);
  assert.equal(offerPosts().length, 0, '未登录 submitOffer 也不得请求');
});
