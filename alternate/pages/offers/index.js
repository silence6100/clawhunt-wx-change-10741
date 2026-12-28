// 第二实现：「我的出价」页（async/await；状态文案映射表；Map 去重）
const offerApi = require('../../services/offers.js');
const { centsToYuan } = require('../../utils/format.js');
const session = require('../../utils/session.js');

const PAGE_SIZE = 10;
const LABELS = { pending: '待回应', accepted: '已接受', rejected: '已拒绝' };
const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待回应' },
  { key: 'accepted', label: '已接受' },
  { key: 'rejected', label: '已拒绝' }
];

Page({
  data: { tabs: TABS, activeTab: 'all', items: [], page: 1, total: 0, loading: false, finished: false, error: '' },

  async onShow() {
    if (!session.isLoggedIn()) {
      this.setData({ items: [], page: 1, total: 0, loading: false, finished: true, error: '' });
      wx.showModal({
        title: '请先登录',
        content: '登录后查看我的出价',
        confirmText: '去登录',
        success: (r) => {
          if (r && r.confirm) wx.navigateTo({ url: '/pages/login/index' });
        }
      });
      return;
    }
    await this.fetchPage(1);
  },

  onTabTap(e) {
    const key = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return undefined;
    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '' });
    return this.fetchPage(1);
  },

  async fetchPage(page) {
    this.setData({ loading: true, error: '' });
    const ticket = (this.ticket || 0) + 1;
    this.ticket = ticket;
    const status = this.data.activeTab;
    try {
      const res = await offerApi.fetchMyOffers({ status, page, pageSize: PAGE_SIZE });
      if (ticket !== this.ticket) return;
      const rows = (res.items || []).map((o) => Object.assign({}, o, {
        priceYuan: centsToYuan(o.priceCents),
        statusText: LABELS[o.status] || o.status
      }));
      const total = res.total || 0;
      const bag = new Map();
      (page === 1 ? rows : this.data.items.concat(rows)).forEach((o) => {
        if (!bag.has(o.id)) bag.set(o.id, o);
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

  goDetail(e) {
    const goodsId = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.goodsId;
    if (goodsId) wx.navigateTo({ url: '/pages/detail/index?id=' + goodsId });
  }
});
