const { fetchGoodsDetail } = require('../../services/goods.js');
const { centsToYuan } = require('../../utils/format.js');

Page({
  data: {
    goods: null,
    loading: true,
    error: ''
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
          goods: Object.assign({}, g, { priceYuan: centsToYuan(g.priceCents) })
        });
      })
      .catch((e) => {
        this.setData({ loading: false, error: (e && e.message) || '加载失败' });
      });
  },

  goEdit(e) {
    const id = (e && e.currentTarget && e.currentTarget.dataset.id) || (this.data.goods && this.data.goods.id);
    wx.navigateTo({ url: '/pages/edit/index?id=' + id });
  }
});
