// 本地 mock 后端（仅用于评测/联调）：内存数据 + REST 接口，零第三方依赖。
// 既有接口：商品 GET/POST /api/goods、GET/PUT /api/goods/:id；站内消息 GET /api/messages、POST /api/messages/:id/read
// 需求变更新增接口：
//   收藏：GET /api/favorites?page=&pageSize=  -> { items,total,page,pageSize }（按收藏时间倒序）
//         GET /api/favorites/ids              -> { ids: [...] }（当前用户全部收藏商品 id）
//         POST /api/goods/:id/favorite        -> { goodsId,favorited:true,favoriteCount }
//         DELETE /api/goods/:id/favorite      -> { goodsId,favorited:false,favoriteCount }
//   出价：POST /api/goods/:id/offers   body { priceCents } -> { offer, highestOfferCents }
//         业务错误码：4040 商品不存在 / 4201 出价必须高于当前价 / 4202 出价金额必须为正整数元 /
//                     4203 不能对自己的商品出价 / 4204 你已有一个待回应的出价
//         GET /api/offers/mine?status=all|pending|accepted|rejected&page=&pageSize= -> { items,total,page,pageSize }
// 接口约定变更（向后兼容，仅新增字段）：
//   商品列表项新增 favorited、favoriteCount；商品详情新增 favorited、favoriteCount、offerCount、
//   highestOfferCents（无出价时为 null）、myOffer（当前用户最新出价 { id, priceCents, status } 或 null）。
'use strict';
const http = require('http');

const CURRENT_USER_ID = 'u_1001';
const CURRENT_USER_NAME = '校园用户';

function seedGoods() {
  const cats = ['book', 'digital', 'sport', 'life'];
  const items = [];
  for (let i = 1; i <= 12; i++) {
    const own = i % 4 === 0; // g_004 / g_008 / g_012 是当前用户自己的商品
    const sellerNo = 2000 + (i % 5);
    items.push({
      id: 'g_' + String(i).padStart(3, '0'),
      title: '示例商品 ' + i,
      description: '九成新，功能正常，凭学生证可当面交易。编号 ' + i,
      priceCents: 1000 + i * 537,
      images: ['https://cdn.local/goods/' + i + '-1.jpg'],
      category: cats[i % cats.length],
      sellerId: own ? CURRENT_USER_ID : 'u_' + sellerNo,
      sellerName: own ? CURRENT_USER_NAME : '同学' + sellerNo,
      createdAt: 1766900000000 + i * 1000
    });
  }
  return items;
}

// 当前用户预置 3 条收藏：g_003、g_005、g_009（按 favoritedAt 倒序为 g_009、g_005、g_003）
function seedFavorites() {
  return [
    { userId: CURRENT_USER_ID, goodsId: 'g_003', favoritedAt: 1766900100000 },
    { userId: CURRENT_USER_ID, goodsId: 'g_005', favoritedAt: 1766900200000 },
    { userId: CURRENT_USER_ID, goodsId: 'g_009', favoritedAt: 1766900300000 }
  ];
}

// 当前用户预置 3 条出价（按 createdAt 倒序：o_103 rejected、o_102 accepted、o_101 pending）
// 另有他人一条出价 o_201（g_003，2800 分）用于最高出价展示
function seedOffers() {
  return [
    { id: 'o_101', goodsId: 'g_002', goodsTitle: '示例商品 2', buyerId: CURRENT_USER_ID, priceCents: 2300, status: 'pending', createdAt: 1766901000000 },
    { id: 'o_102', goodsId: 'g_006', goodsTitle: '示例商品 6', buyerId: CURRENT_USER_ID, priceCents: 4500, status: 'accepted', createdAt: 1766902000000 },
    { id: 'o_103', goodsId: 'g_007', goodsTitle: '示例商品 7', buyerId: CURRENT_USER_ID, priceCents: 4800, status: 'rejected', createdAt: 1766903000000 },
    { id: 'o_201', goodsId: 'g_003', goodsTitle: '示例商品 3', buyerId: 'u_2002', priceCents: 2800, status: 'pending', createdAt: 1766904000000 }
  ];
}

// 6 条站内消息：m_003、m_006 未读（共 2 条未读）
function seedMessages() {
  const list = [];
  for (let i = 1; i <= 6; i++) {
    list.push({
      id: 'm_' + String(i).padStart(3, '0'),
      title: '系统消息 ' + i,
      body: '这是一条合成的站内消息，用于评测消息页行为。编号 ' + i,
      read: i % 3 !== 0,
      createdAt: 1766900000000 + i * 60000
    });
  }
  return list;
}

function createServer() {
  const state = {
    goods: seedGoods(),
    nextGoodsId: 100,
    messages: seedMessages(),
    favorites: seedFavorites(),
    offers: seedOffers(),
    nextOfferId: 300,
    nextFavoriteTs: 1766910000000,
    nextOfferTs: 1766910000000,
    // 测试控制项（仅本地自测用）
    favoriteToggleDelay: 0,   // 收藏/取消收藏接口延迟毫秒
    failNextFavoriteToggle: 0,// 接下来 N 次收藏/取消收藏返回 500
    failNextFavorites: 0,     // 接下来 N 次收藏列表请求返回 500
    emptyNextFavorites: 0,    // 接下来 N 次收藏列表请求返回空列表
    failNextOfferCreate: 0,   // 接下来 N 次出价提交返回 500
    failNextOffers: 0,        // 接下来 N 次我的出价请求返回 500
    emptyNextOffers: 0        // 接下来 N 次我的出价请求返回空列表
  };

  function send(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({ __invalid: true, raw }); }
      });
    });
  }

  function isFavorited(userId, goodsId) {
    return state.favorites.some((f) => f.userId === userId && f.goodsId === goodsId);
  }

  function favoriteCountOf(goodsId) {
    return state.favorites.filter((f) => f.goodsId === goodsId).length;
  }

  function offersOfGoods(goodsId) {
    return state.offers.filter((o) => o.goodsId === goodsId);
  }

  function highestOfferCentsOf(goodsId) {
    const list = offersOfGoods(goodsId);
    if (!list.length) return null;
    return list.reduce((m, o) => Math.max(m, o.priceCents), 0);
  }

  function withUserFields(g) {
    return Object.assign({}, g, {
      favorited: isFavorited(CURRENT_USER_ID, g.id),
      favoriteCount: favoriteCountOf(g.id)
    });
  }

  function unreadMessages() {
    return state.messages.filter((m) => !m.read).length;
  }

  function pageParams(url, defSize) {
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.max(1, Math.min(50, parseInt(url.searchParams.get('pageSize') || String(defSize || 10), 10) || defSize || 10));
    return { page, pageSize };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'GET' && path === '/api/health') return send(res, 200, { code: 0, data: { ok: true } });

    // ---------- 商品（既有） ----------
    if (method === 'GET' && path === '/api/goods') {
      const { page, pageSize } = pageParams(url, 10);
      const all = state.goods.slice().reverse();
      const start = (page - 1) * pageSize;
      const items = all.slice(start, start + pageSize).map(withUserFields);
      return send(res, 200, { code: 0, data: { items, total: all.length, page, pageSize } });
    }
    let m = path.match(/^\/api\/goods\/([^/]+)$/);
    if (m && method === 'GET') {
      const g = state.goods.find((x) => x.id === decodeURIComponent(m[1]));
      if (!g) return send(res, 404, { code: 4040, message: '商品不存在' });
      const mineOffers = offersOfGoods(g.id)
        .filter((o) => o.buyerId === CURRENT_USER_ID)
        .sort((a, b) => b.createdAt - a.createdAt);
      const latest = mineOffers[0];
      const data = Object.assign(withUserFields(g), {
        offerCount: offersOfGoods(g.id).length,
        highestOfferCents: highestOfferCentsOf(g.id),
        myOffer: latest ? { id: latest.id, priceCents: latest.priceCents, status: latest.status } : null
      });
      return send(res, 200, { code: 0, data });
    }
    if (method === 'POST' && path === '/api/goods') {
      const body = await readBody(req);
      const g = Object.assign({}, body, {
        id: 'g_' + (state.nextGoodsId++),
        sellerId: CURRENT_USER_ID,
        sellerName: CURRENT_USER_NAME,
        createdAt: Date.now()
      });
      state.goods.push(g);
      return send(res, 200, { code: 0, data: { id: g.id } });
    }
    if (m && method === 'PUT') {
      const body = await readBody(req);
      const id = decodeURIComponent(m[1]);
      const idx = state.goods.findIndex((x) => x.id === id);
      if (idx < 0) return send(res, 404, { code: 4040, message: '商品不存在' });
      state.goods[idx] = Object.assign({}, state.goods[idx], body);
      return send(res, 200, { code: 0, data: { id } });
    }

    // ---------- 站内消息（既有） ----------
    if (method === 'GET' && path === '/api/messages') {
      const items = state.messages.slice().sort((a, b) => b.createdAt - a.createdAt).map((x) => Object.assign({}, x));
      return send(res, 200, { code: 0, data: { items, total: items.length, unread: unreadMessages() } });
    }
    m = path.match(/^\/api\/messages\/([^/]+)\/read$/);
    if (m && method === 'POST') {
      const id = decodeURIComponent(m[1]);
      const msg = state.messages.find((x) => x.id === id);
      if (!msg) return send(res, 404, { code: 404, message: '消息不存在' });
      msg.read = true;
      return send(res, 200, { code: 0, data: { id, read: true, unread: unreadMessages() } });
    }

    // ---------- 收藏 ----------
    if (method === 'GET' && path === '/api/favorites/ids') {
      const ids = [];
      state.favorites
        .filter((f) => f.userId === CURRENT_USER_ID)
        .sort((a, b) => b.favoritedAt - a.favoritedAt)
        .forEach((f) => { if (ids.indexOf(f.goodsId) < 0) ids.push(f.goodsId); });
      return send(res, 200, { code: 0, data: { ids } });
    }
    if (method === 'GET' && path === '/api/favorites') {
      if (state.failNextFavorites > 0) {
        state.failNextFavorites -= 1;
        return send(res, 500, { code: 500, message: '收藏服务繁忙，请稍后重试' });
      }
      if (state.emptyNextFavorites > 0) {
        state.emptyNextFavorites -= 1;
        return send(res, 200, { code: 0, data: { items: [], total: 0, page: 1, pageSize: 10 } });
      }
      const { page, pageSize } = pageParams(url, 10);
      const favs = state.favorites
        .filter((f) => f.userId === CURRENT_USER_ID)
        .sort((a, b) => b.favoritedAt - a.favoritedAt);
      const start = (page - 1) * pageSize;
      const items = favs.slice(start, start + pageSize).map((f) => {
        const g = state.goods.find((x) => x.id === f.goodsId);
        if (!g) return null;
        return Object.assign(withUserFields(g), { favorited: true, favoritedAt: f.favoritedAt });
      }).filter(Boolean);
      return send(res, 200, { code: 0, data: { items, total: favs.length, page, pageSize } });
    }
    m = path.match(/^\/api\/goods\/([^/]+)\/favorite$/);
    if (m && (method === 'POST' || method === 'DELETE')) {
      if (state.favoriteToggleDelay > 0) {
        await new Promise((r) => setTimeout(r, state.favoriteToggleDelay));
      }
      const goodsId = decodeURIComponent(m[1]);
      const g = state.goods.find((x) => x.id === goodsId);
      if (!g) return send(res, 404, { code: 4040, message: '商品不存在' });
      if (state.failNextFavoriteToggle > 0) {
        state.failNextFavoriteToggle -= 1;
        return send(res, 500, { code: 500, message: '收藏操作失败，请稍后重试' });
      }
      if (method === 'POST') {
        if (!isFavorited(CURRENT_USER_ID, goodsId)) {
          state.favorites.push({ userId: CURRENT_USER_ID, goodsId, favoritedAt: state.nextFavoriteTs++ });
        }
        return send(res, 200, { code: 0, data: { goodsId, favorited: true, favoriteCount: favoriteCountOf(goodsId) } });
      }
      state.favorites = state.favorites.filter((f) => !(f.userId === CURRENT_USER_ID && f.goodsId === goodsId));
      return send(res, 200, { code: 0, data: { goodsId, favorited: false, favoriteCount: favoriteCountOf(goodsId) } });
    }

    // ---------- 出价 ----------
    m = path.match(/^\/api\/goods\/([^/]+)\/offers$/);
    if (m && method === 'POST') {
      const goodsId = decodeURIComponent(m[1]);
      const body = await readBody(req);
      if (state.failNextOfferCreate > 0) {
        state.failNextOfferCreate -= 1;
        return send(res, 500, { code: 500, message: '出价服务繁忙，请稍后重试' });
      }
      const g = state.goods.find((x) => x.id === goodsId);
      if (!g) return send(res, 404, { code: 4040, message: '商品不存在' });
      if (g.sellerId === CURRENT_USER_ID) {
        return send(res, 400, { code: 4203, message: '不能对自己的商品出价' });
      }
      const cents = body.priceCents;
      if (typeof cents !== 'number' || !isFinite(cents) || Math.floor(cents) !== cents || cents <= 0) {
        return send(res, 400, { code: 4202, message: '出价金额必须为正整数元' });
      }
      if (cents <= g.priceCents) {
        return send(res, 400, { code: 4201, message: '出价必须高于当前价' });
      }
      const dup = state.offers.some((o) => o.goodsId === goodsId && o.buyerId === CURRENT_USER_ID && o.status === 'pending');
      if (dup) return send(res, 409, { code: 4204, message: '你已有一个待回应的出价' });
      const offer = {
        id: 'o_' + (state.nextOfferId++),
        goodsId,
        goodsTitle: g.title,
        buyerId: CURRENT_USER_ID,
        priceCents: cents,
        status: 'pending',
        createdAt: state.nextOfferTs++
      };
      state.offers.push(offer);
      return send(res, 200, { code: 0, data: { offer: Object.assign({}, offer), highestOfferCents: highestOfferCentsOf(goodsId) } });
    }

    if (method === 'GET' && path === '/api/offers/mine') {
      if (state.failNextOffers > 0) {
        state.failNextOffers -= 1;
        return send(res, 500, { code: 500, message: '出价服务繁忙，请稍后重试' });
      }
      if (state.emptyNextOffers > 0) {
        state.emptyNextOffers -= 1;
        return send(res, 200, { code: 0, data: { items: [], total: 0, page: 1, pageSize: 10 } });
      }
      const { page, pageSize } = pageParams(url, 10);
      const status = url.searchParams.get('status') || 'all';
      const filtered = state.offers
        .filter((o) => o.buyerId === CURRENT_USER_ID)
        .filter((o) => status === 'all' || o.status === status)
        .sort((a, b) => b.createdAt - a.createdAt);
      const start = (page - 1) * pageSize;
      const items = filtered.slice(start, start + pageSize).map((o) => Object.assign({}, o));
      return send(res, 200, { code: 0, data: { items, total: filtered.length, page, pageSize } });
    }

    return send(res, 404, { code: 404, message: 'not found' });
  });

  return {
    server,
    state,
    start(port) {
      return new Promise((resolve) => server.listen(port || 0, '127.0.0.1', () => resolve(server.address().port)));
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
    reset() {
      state.goods = seedGoods();
      state.nextGoodsId = 100;
      state.messages = seedMessages();
      state.favorites = seedFavorites();
      state.offers = seedOffers();
      state.nextOfferId = 300;
      state.nextFavoriteTs = 1766910000000;
      state.nextOfferTs = 1766910000000;
      state.favoriteToggleDelay = 0;
      state.failNextFavoriteToggle = 0;
      state.failNextFavorites = 0;
      state.emptyNextFavorites = 0;
      state.failNextOfferCreate = 0;
      state.failNextOffers = 0;
      state.emptyNextOffers = 0;
    }
  };
}

module.exports = { createServer, seedGoods, seedFavorites, seedOffers, seedMessages, CURRENT_USER_ID };

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createServer();
  app.start(port).then((p) => {
    console.log('mock server listening on http://127.0.0.1:' + p);
  });
}
