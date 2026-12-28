const { fetchMyOffers } = require('../../services/offers.js');
const { centsToYuan } = require('../../utils/format.js');
const session = require('../../utils/session.js');

const PAGE_SIZE = 10;
const LOGIN_URL = '/pages/login/index';
const STATUS_TEXT = { pending: '待回应', accepted: '已接受', rejected: '已拒绝' };
const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待回应' },
  { key: 'accepted', label: '已接受' },
  { key: 'rejected', label: '已拒绝' }
];

function shapeOffer(o) {
  return Object.assign({}, o, {
    priceYuan: centsToYuan(o.priceCents),
    statusText: STATUS_TEXT[o.status] || o.status
  });
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'all',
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
        content: '登录后查看我的出价',
        confirmText: '去登录',
        success: (res) => {
          if (res && res.confirm) wx.navigateTo({ url: LOGIN_URL });
        }
      });
      return;
    }
    return this.loadPage(1);
  },

  onTabTap(e) {
    const key = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key, items: [], page: 1, total: 0, finished: false, error: '' });
    return this.loadPage(1);
  },

  loadPage(page) {
    this.setData({ loading: true, error: '' });
    const seq = (this.__seq || 0) + 1;
    this.__seq = seq;
    return fetchMyOffers({ status: this.data.activeTab, page: page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (seq !== this.__seq) return res;
        const incoming = (res.items || []).map(shapeOffer);
        const total = res.total || 0;
        const merged = page === 1 ? incoming : this.data.items.concat(incoming);
        const seen = {};
        const dedup = [];
        merged.forEach((o) => {
          if (!seen[o.id]) { seen[o.id] = true; dedup.push(o); }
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

  goDetail(e) {
    const goodsId = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.goodsId;
    if (goodsId) wx.navigateTo({ url: '/pages/detail/index?id=' + goodsId });
  }
});
