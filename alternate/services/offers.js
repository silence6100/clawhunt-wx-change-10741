// 第二实现：出价接口
const { request } = require('../utils/request.js');

module.exports = {
  createOffer: (goodsId, payload) => request({ url: `/api/goods/${encodeURIComponent(goodsId)}/offers`, method: 'POST', data: payload }),
  fetchMyOffers: (params) => {
    const { status = 'all', page = 1, pageSize = 10 } = params || {};
    return request({ url: `/api/offers/mine?status=${encodeURIComponent(status)}&page=${page}&pageSize=${pageSize}` });
  }
};
