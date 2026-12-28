// 第二实现：详情页（async/await 写法；状态文案用查表函数；守卫用布尔属性名不同）
const goodsApi = require('../../services/goods.js');
const favApi = require('../../services/favorites.js');
const offerApi = require('../../services/offers.js');
const { centsToYuan, yuanToCents } = require('../../utils/format.js');
const session = require('../../utils/session.js');

function statusLabel(s) {
  if (s === 'pending') return '待回应';
  if (s === 'accepted') return '已接受';
  if (s === 'rejected') return '已拒绝';
  return s;
}

function toOfferView(offer) {
  if (!offer) return null;
  return {
    id: offer.id,
    priceCents: offer.priceCents,
    priceYuan: centsToYuan(offer.priceCents),
    status: offer.status,
    statusText: statusLabel(offer.status)
  };
}

Page({
  data: {
    goods: null,
    loading: true,
    error: '',
    favorited: false,
    favoriteCount: 0,
    offerPanelVisible: false,
    offerPriceYuan: '',
    offerError: '',
    submittingOffer: false,
    myOffer: null,
    highestOfferYuan: ''
  },

  onLoad(options) {
    const id = options && options.id;
    if (!id) {
      this.setData({ loading: false, error: '缺少商品编号' });
      return;
    }
    this.goodsId = id;
    return this.reload();
  },

  async reload() {
    this.setData({ loading: true, error: '' });
    try {
      const g = await goodsApi.fetchGoodsDetail(this.goodsId);
      this.setData({
        loading: false,
        goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) }),
        favorited: !!g.favorited,
        favoriteCount: g.favoriteCount || 0,
        myOffer: toOfferView(g.myOffer),
        highestOfferYuan: typeof g.highestOfferCents === 'number' ? centsToYuan(g.highestOfferCents) : ''
      });
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '加载失败' });
    }
  },

  goEdit(e) {
    const id = (e && e.currentTarget && e.currentTarget.dataset.id) || (this.data.goods && this.data.goods.id);
    wx.navigateTo({ url: '/pages/edit/index?id=' + id });
  },

  guideLogin() {
    wx.showModal({
      title: '请先登录',
      content: '登录后才能使用该功能',
      confirmText: '去登录',
      success: (r) => {
        if (r && r.confirm) wx.navigateTo({ url: '/pages/login/index' });
      }
    });
  },

  async onToggleFavorite() {
    if (!session.isLoggedIn()) return this.guideLogin();
    if (this.toggling || !this.data.goods) return undefined;
    this.toggling = true;
    const gid = this.data.goods.id;
    const before = this.data.favorited;
    try {
      const res = before ? await favApi.removeFavorite(gid) : await favApi.addFavorite(gid);
      const nowFav = res && typeof res.favorited === 'boolean' ? res.favorited : !before;
      const fc = res && typeof res.favoriteCount === 'number'
        ? res.favoriteCount
        : this.data.favoriteCount + (nowFav ? 1 : -1);
      this.setData({ favorited: nowFav, favoriteCount: Math.max(0, fc) });
      wx.showToast({ title: nowFav ? '已收藏' : '已取消收藏', icon: 'none' });
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '操作失败，请稍后重试', icon: 'none' });
    } finally {
      this.toggling = false;
    }
    return undefined;
  },

  openOfferPanel() {
    if (!session.isLoggedIn()) return this.guideLogin();
    const me = session.getCurrentUser();
    const g = this.data.goods;
    if (g && me && g.sellerId === me.id) {
      wx.showToast({ title: '不能对自己的商品出价', icon: 'none' });
      this.setData({ offerPanelVisible: false });
      return undefined;
    }
    this.setData({ offerPanelVisible: true, offerPriceYuan: '', offerError: '' });
    return undefined;
  },

  closeOfferPanel() {
    this.setData({ offerPanelVisible: false, offerError: '' });
  },

  onOfferInput(e) {
    this.setData({ offerPriceYuan: (e && e.detail && e.detail.value) || '', offerError: '' });
  },

  async submitOffer() {
    if (this.offering) return;
    if (!session.isLoggedIn()) return this.guideLogin();
    const me = session.getCurrentUser();
    const g = this.data.goods;
    if (!g) return undefined;
    if (me && g.sellerId === me.id) {
      this.setData({ offerError: '不能对自己的商品出价' });
      wx.showToast({ title: '不能对自己的商品出价', icon: 'none' });
      return undefined;
    }
    const text = String(this.data.offerPriceYuan == null ? '' : this.data.offerPriceYuan).trim();
    const isPositiveInt = /^[1-9]\d*$/.test(text);
    if (!isPositiveInt) {
      this.setData({ offerError: '请输入正整数出价（单位：元）' });
      return undefined;
    }
    const cents = yuanToCents(text);
    if (!isFinite(cents) || cents <= g.priceCents) {
      this.setData({ offerError: '出价必须高于当前价' });
      return undefined;
    }
    this.offering = true;
    this.setData({ submittingOffer: true, offerError: '' });
    try {
      const res = await offerApi.createOffer(g.id, { priceCents: cents });
      const offer = (res && res.offer) || { id: '', priceCents: cents, status: 'pending' };
      const patch = {
        submittingOffer: false,
        offerPanelVisible: false,
        offerPriceYuan: '',
        offerError: '',
        myOffer: toOfferView({ id: offer.id, priceCents: offer.priceCents, status: offer.status || 'pending' })
      };
      if (res && typeof res.highestOfferCents === 'number') {
        patch.highestOfferYuan = centsToYuan(res.highestOfferCents);
      }
      this.setData(patch);
      wx.showToast({ title: '出价成功', icon: 'success' });
    } catch (e) {
      const msg = (e && e.message) || '出价失败，请稍后重试';
      this.setData({ submittingOffer: false, offerError: msg });
      wx.showToast({ title: msg, icon: 'none' });
    } finally {
      this.offering = false;
    }
    return undefined;
  }
});
