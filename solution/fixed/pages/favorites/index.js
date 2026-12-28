const { fetchFavorites, removeFavorite } = require('../../services/favorites.js');
const { centsToYuan } = require('../../utils/format.js');
const session = require('../../utils/session.js');

const PAGE_SIZE = 10;
const LOGIN_URL = '/pages/login/index';

Page({
  data: {
    items: [],
    page: 1,
    total: 0,
    loading: false,
    finished: false,
    error: ''
  },

  onShow() {
    if (!session.isLoggedIn()) {
      this.setData({ items: [], page: 1, total: 0, loading: false, finished: true, error: '' });
      wx.showModal({
        title: '请先登录',
        content: '登录后查看我的收藏',
        confirmText: '去登录',
        success: (res) => {
          if (res && res.confirm) wx.navigateTo({ url: LOGIN_URL });
        }
      });
      return;
    }
    return this.loadPage(1);
  },

  loadPage(page) {
    this.setData({ loading: true, error: '' });
    const seq = (this.__seq || 0) + 1;
    this.__seq = seq;
    return fetchFavorites(page, PAGE_SIZE)
      .then((res) => {
        if (seq !== this.__seq) return res;
        const incoming = (res.items || []).map((it) => Object.assign({}, it, {
          priceYuan: centsToYuan(it.priceCents),
          favorited: true
        }));
        const total = res.total || 0;
        const merged = page === 1 ? incoming : this.data.items.concat(incoming);
        const seen = {};
        const dedup = [];
        merged.forEach((it) => {
          if (!seen[it.id]) { seen[it.id] = true; dedup.push(it); }
        });
        this.setData({
          items: dedup,
          page: page,
          total: total,
          finished: dedup.length >= total || incoming.length < PAGE_SIZE,
          loading: false,
          error: ''
        });
        return res;
      })
      .catch((e) => {
        if (seq !== this.__seq) return;
        this.setData({ loading: false, error: (e && e.message) || '加载失败，请稍后重试' });
      });
  },

  onPullDownRefresh() {
    return this.loadPage(1).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    return this.loadPage(this.data.page + 1);
  },

  onRetry() {
    if (this.data.loading) return;
    this.setData({ error: '' });
    return this.loadPage(1);
  },

  onRemoveFavorite(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (!id || this.__removing) return;
    this.__removing = id;
    return removeFavorite(id)
      .then(() => {
        this.__removing = null;
        const items = this.data.items.filter((it) => it.id !== id);
        this.setData({ items: items, total: Math.max(0, this.data.total - 1) });
        wx.showToast({ title: '已取消收藏', icon: 'none' });
      })
      .catch((err) => {
        this.__removing = null;
        wx.showToast({ title: (err && err.message) || '操作失败，请稍后重试', icon: 'none' });
      });
  },

  goDetail(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/detail/index?id=' + id });
  }
});
