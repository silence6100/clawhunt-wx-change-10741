const { fetchGoodsDetail } = require('../../services/goods.js');
const { addFavorite, removeFavorite } = require('../../services/favorites.js');
const { createOffer } = require('../../services/offers.js');
const { centsToYuan, yuanToCents } = require('../../utils/format.js');
const session = require('../../utils/session.js');

const LOGIN_URL = '/pages/login/index';
const STATUS_TEXT = { pending: '待回应', accepted: '已接受', rejected: '已拒绝' };

function shapeOffer(o) {
  if (!o) return null;
  return {
    id: o.id,
    priceCents: o.priceCents,
    priceYuan: centsToYuan(o.priceCents),
    status: o.status,
    statusText: STATUS_TEXT[o.status] || o.status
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

  reload() {
    this.setData({ loading: true, error: '' });
    return fetchGoodsDetail(this.goodsId)
      .then((g) => {
        this.setData({
          loading: false,
          goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) }),
          favorited: !!g.favorited,
          favoriteCount: g.favoriteCount || 0,
          myOffer: shapeOffer(g.myOffer),
          highestOfferYuan: typeof g.highestOfferCents === 'number' ? centsToYuan(g.highestOfferCents) : ''
        });
      })
      .catch((e) => {
        this.setData({ loading: false, error: (e && e.message) || '加载失败' });
      });
  },

  goEdit(e) {
    const id = (e && e.currentTarget && e.currentTarget.dataset.id) || (this.data.goods && this.data.goods.id);
    wx.navigateTo({ url: '/pages/edit/index?id=' + id });
  },

  // 未登录统一引导：弹窗确认后跳转登录页
  requireLogin(content) {
    wx.showModal({
      title: '请先登录',
      content: content || '登录后才能使用该功能',
      confirmText: '去登录',
      success: (res) => {
        if (res && res.confirm) wx.navigateTo({ url: LOGIN_URL });
      }
    });
  },

  // 收藏 / 取消收藏
  onToggleFavorite() {
    if (!session.isLoggedIn()) {
      this.requireLogin('登录后才能收藏商品');
      return;
    }
    if (this.__favBusy || !this.data.goods) return;
    this.__favBusy = true;
    const goodsId = this.data.goods.id;
    const wasFavorited = this.data.favorited;
    const task = wasFavorited ? removeFavorite(goodsId) : addFavorite(goodsId);
    return task
      .then((res) => {
        this.__favBusy = false;
        const favorited = !!(res && typeof res.favorited === 'boolean' ? res.favorited : !wasFavorited);
        const count = res && typeof res.favoriteCount === 'number'
          ? res.favoriteCount
          : Math.max(0, this.data.favoriteCount + (favorited ? 1 : -1));
        this.setData({ favorited, favoriteCount: count });
        wx.showToast({ title: favorited ? '已收藏' : '已取消收藏', icon: 'none' });
        return res;
      })
      .catch((e) => {
        this.__favBusy = false;
        wx.showToast({ title: (e && e.message) || '操作失败，请稍后重试', icon: 'none' });
      });
  },

  // 打开发出价面板
  openOfferPanel() {
    if (!session.isLoggedIn()) {
      this.requireLogin('登录后才能出价');
      return;
    }
    const user = session.getCurrentUser();
    const g = this.data.goods;
    if (g && user && g.sellerId === user.id) {
      wx.showToast({ title: '不能对自己的商品出价', icon: 'none' });
      this.setData({ offerPanelVisible: false, offerError: '' });
      return;
    }
    this.setData({ offerPanelVisible: true, offerPriceYuan: '', offerError: '' });
  },

  closeOfferPanel() {
    this.setData({ offerPanelVisible: false, offerError: '' });
  },

  onOfferInput(e) {
    this.setData({ offerPriceYuan: (e && e.detail && e.detail.value) || '', offerError: '' });
  },

  // 提交出价：客户端先校验（未登录 / 自己的商品 / 正整数元 / 高于当前价），再请求服务端
  submitOffer() {
    if (this.__offerBusy) return;
    if (!session.isLoggedIn()) {
      this.requireLogin('登录后才能出价');
      return;
    }
    const user = session.getCurrentUser();
    const g = this.data.goods;
    if (!g) return;
    if (user && g.sellerId === user.id) {
      this.setData({ offerError: '不能对自己的商品出价' });
      wx.showToast({ title: '不能对自己的商品出价', icon: 'none' });
      return;
    }
    const raw = String(this.data.offerPriceYuan === undefined || this.data.offerPriceYuan === null ? '' : this.data.offerPriceYuan).trim();
    if (!/^[1-9]\d*$/.test(raw)) {
      this.setData({ offerError: '请输入正整数出价（单位：元）' });
      return;
    }
    const cents = yuanToCents(raw);
    if (!isFinite(cents) || cents <= 0) {
      this.setData({ offerError: '请输入正整数出价（单位：元）' });
      return;
    }
    if (cents <= g.priceCents) {
      this.setData({ offerError: '出价必须高于当前价' });
      return;
    }
    this.__offerBusy = true;
    this.setData({ submittingOffer: true, offerError: '' });
    return createOffer(g.id, { priceCents: cents })
      .then((res) => {
        this.__offerBusy = false;
        const offer = (res && res.offer) || { id: '', priceCents: cents, status: 'pending' };
        const patch = {
          submittingOffer: false,
          offerPanelVisible: false,
          offerPriceYuan: '',
          offerError: '',
          myOffer: shapeOffer({ id: offer.id, priceCents: offer.priceCents, status: offer.status || 'pending' })
        };
        if (res && typeof res.highestOfferCents === 'number') patch.highestOfferYuan = centsToYuan(res.highestOfferCents);
        this.setData(patch);
        wx.showToast({ title: '出价成功', icon: 'success' });
        return res;
      })
      .catch((e) => {
        this.__offerBusy = false;
        const msg = (e && e.message) || '出价失败，请稍后重试';
        this.setData({ submittingOffer: false, offerError: msg });
        wx.showToast({ title: msg, icon: 'none' });
      });
  }
});
