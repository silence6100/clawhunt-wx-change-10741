// 第二实现：列表页（onShow 用 Set 同步收藏态）
const goodsApi = require('../../services/goods.js');
const favApi = require('../../services/favorites.js');

const PAGE_SIZE = 10;

Page({
  data: { items: [], page: 1, total: 0, loading: false, finished: false },

  onLoad() {
    this.loadPage(1);
  },

  async onShow() {
    if (!this.data.items.length) return;
    try {
      const res = await favApi.fetchFavoriteIds();
      const ids = new Set((res && res.ids) || []);
      const next = this.data.items.map((row) => Object.assign({}, row, { favorited: ids.has(row.id) }));
      this.setData({ items: next });
    } catch (e) {
      // 同步失败保持原状
    }
  },

  onPullDownRefresh() {
    this.loadPage(1).then(() => {
      if (wx.stopPullDownRefresh) wx.stopPullDownRefresh();
    });
  },

  onReachBottom() {
    if (this.data.loading || this.data.finished) return;
    this.loadPage(this.data.page + 1);
  },

  loadPage(page) {
    this.setData({ loading: true });
    return goodsApi.fetchGoodsList(page, PAGE_SIZE)
      .then((res) => {
        const items = res.items || [];
        const merged = page === 1 ? items : this.data.items.concat(items);
        this.setData({
          items: merged,
          page: page,
          total: res.total || 0,
          finished: merged.length >= (res.total || 0) || items.length < PAGE_SIZE,
          loading: false
        });
        return res;
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/index?id=' + id });
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/index' });
  }
});
