// 第二实现：「我的收藏」页（async/await + Map 去重）
const favApi = require('../../services/favorites.js');
const { centsToYuan } = require('../../utils/format.js');
const session = require('../../utils/session.js');

const PAGE_SIZE = 10;

Page({
  data: { items: [], page: 1, total: 0, loading: false, finished: false, error: '' },

  async onShow() {
    if (!session.isLoggedIn()) {
      this.setData({ items: [], page: 1, total: 0, loading: false, finished: true, error: '' });
      wx.showModal({
        title: '请先登录',
        content: '登录后查看我的收藏',
        confirmText: '去登录',
        success: (r) => {
          if (r && r.confirm) wx.navigateTo({ url: '/pages/login/index' });
        }
      });
      return;
    }
    await this.fetchPage(1);
  },

  async fetchPage(page) {
    this.setData({ loading: true, error: '' });
    const ticket = (this.ticket || 0) + 1;
    this.ticket = ticket;
    try {
      const res = await favApi.fetchFavorites(page, PAGE_SIZE);
      if (ticket !== this.ticket) return;
      const rows = (res.items || []).map((it) => Object.assign({}, it, { priceYuan: centsToYuan(it.priceCents), favorited: true }));
      const total = res.total || 0;
      const bag = new Map();
      (page === 1 ? rows : this.data.items.concat(rows)).forEach((it) => {
        if (!bag.has(it.id)) bag.set(it.id, it);
      });
      const list = Array.from(bag.values());
      this.setData({
        items: list,
        page,
        total,
        finished: list.length >= total || rows.length < PAGE_SIZE,
        loading: false,
        error: ''
      });
    } catch (e) {
      if (ticket !== this.ticket) return;
      this.setData({ loading: false, error: (e && e.message) || '加载失败，请稍后重试' });
    }
  },

  onPullDownRefresh() {
    return this.fetchPage(1).then(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    return this.fetchPage(this.data.page + 1);
  },

  onRetry() {
    if (this.data.loading) return;
    this.setData({ error: '' });
    return this.fetchPage(1);
  },

  async onRemoveFavorite(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (!id || this.removing) return;
    this.removing = true;
    try {
      await favApi.removeFavorite(id);
      this.setData({
        items: this.data.items.filter((it) => it.id !== id),
        total: Math.max(0, this.data.total - 1)
      });
      wx.showToast({ title: '已取消收藏', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败，请稍后重试', icon: 'none' });
    } finally {
      this.removing = false;
    }
  },

  goDetail(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/detail/index?id=' + id });
  }
});
