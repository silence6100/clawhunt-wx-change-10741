'use strict';
// 回归用例：既有列表页 / 详情页 / 发布页 / 消息页必须保持原有行为（需求变更不得破坏旧功能）。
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

test('列表页：首屏 10 条、触底加载剩余 2 条、到底后不再请求、下拉刷新回到第一页', async () => {
  const page = mini.loadPage(WS, 'pages/list/index.js', {});
  await mini.waitFor(() => page.data.items.length === 10, { label: '首屏加载 10 条' });
  assert.equal(page.data.total, 12);
  assert.equal(page.data.finished, false);

  page.onReachBottom();
  await mini.waitFor(() => page.data.items.length === 12, { label: '加载剩余 2 条' });
  assert.equal(page.data.finished, true);
  assert.equal(page.data.page, 2);
  const afterSecond = reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/goods?') === 0).length;
  page.onReachBottom();
  await mini.sleep(50);
  const afterAgain = reqs().filter((r) => r.method === 'GET' && r.path.indexOf('/api/goods?') === 0).length;
  assert.equal(afterAgain, afterSecond, '已到底不应再发请求');

  page.onPullDownRefresh();
  await mini.waitFor(() => page.data.items.length === 10 && page.data.page === 1, { label: '下拉刷新回到第一页' });
  await mini.waitFor(() => page.data.loading === false, { label: 'loading 复位' });
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});

test('详情页：按 id 加载并格式化价格；缺少 id 时错误态且不发请求', async () => {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_001' });
  await mini.waitFor(() => page.data.goods !== null, { label: '详情加载' });
  assert.equal(page.data.loading, false);
  assert.equal(page.data.goods.title, '示例商品 1');
  assert.equal(page.data.goods.priceYuan, '15.37');
  assert.equal(page.data.goods.id, 'g_001');

  env.wx.__reset();
  const noId = mini.loadPage(WS, 'pages/detail/index.js', {});
  assert.ok(noId.data.error);
  assert.equal(noId.data.loading, false);
  assert.equal(reqs().length, 0, '缺 id 不得发请求');
});

test('发布页：标题为空 / 价格非法不提交并提示', async () => {
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('priceYuan', '9.9'));
  page.submit();
  await mini.sleep(60);
  assert.equal(page.data.errors, '请填写商品标题');
  assert.equal(page.data.submitting, false);
  assert.equal(reqs().filter((r) => r.method === 'POST' && r.path === '/api/goods').length, 0, '校验不通过不得提交');

  page.onInput(mini.inputEvent('title', '二手高数教材'));
  page.onInput(mini.inputEvent('priceYuan', 'abc'));
  page.submit();
  await mini.sleep(60);
  assert.equal(page.data.errors, '请输入正确的价格');
  assert.equal(reqs().filter((r) => r.method === 'POST' && r.path === '/api/goods').length, 0);
});

test('发布页：合法表单提交后 POST /api/goods（价格转分），成功后返回上一页', async () => {
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('title', '九成新高数教材'));
  page.onInput(mini.inputEvent('description', '图书馆面交'));
  page.onInput(mini.inputEvent('priceYuan', '12.5'));
  page.onCategoryTap(mini.datasetEvent({ key: 'book' }));
  const before = env.app.state.goods.length;
  page.submit();
  await mini.waitFor(() => env.app.state.goods.length === before + 1, { label: '新商品入库' });
  const post = reqs().find((r) => r.method === 'POST' && r.path === '/api/goods');
  assert.ok(post, '应发出 POST /api/goods');
  assert.equal(post.body.title, '九成新高数教材');
  assert.equal(post.body.priceCents, 1250, '12.5 元应转为 1250 分');
  assert.equal(post.body.category, 'book');
  await mini.waitFor(() => page.data.submitting === false, { label: 'submitting 复位' });
  assert.equal(page.data.errors, '');
  assert.ok(env.wx.__rec.navigations.some((n) => n.type === 'navigateBack'));
});

test('消息页：加载 6 条、未读 2 条；点击未读标记已读并减未读；点击已读不再请求', async () => {
  const page = mini.loadPage(WS, 'pages/messages/index.js', {});
  await mini.waitFor(() => page.data.items.length === 6, { label: '消息加载 6 条' });
  assert.equal(page.data.unread, 2);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.items[0].id, 'm_006');
  assert.equal(page.data.items[0].read, false);

  page.onItemTap(mini.datasetEvent({ id: 'm_006' }));
  await mini.waitFor(() => page.data.unread === 1, { label: '未读减为 1' });
  const reads = reqs().filter((r) => r.method === 'POST' && r.path === '/api/messages/m_006/read');
  assert.equal(reads.length, 1);
  assert.equal(page.data.items.find((m) => m.id === 'm_006').read, true);
  assert.equal(env.app.state.messages.find((m) => m.id === 'm_006').read, true);

  env.wx.__reset();
  page.onItemTap(mini.datasetEvent({ id: 'm_006' }));
  await mini.sleep(60);
  assert.equal(reqs().filter((r) => r.method === 'POST' && r.path.indexOf('/api/messages/') === 0).length, 0, '已读消息不得再发已读请求');
});
