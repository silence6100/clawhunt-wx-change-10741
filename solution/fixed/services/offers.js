// 出价相关接口调用。
const { request } = require('../utils/request.js');

function createOffer(goodsId, payload) {
  return request({ url: '/api/goods/' + encodeURIComponent(goodsId) + '/offers', method: 'POST', data: payload });
}

function fetchMyOffers(params) {
  const p = params || {};
  const status = p.status || 'all';
  const page = p.page || 1;
  const pageSize = p.pageSize || 10;
  return request({
    url: '/api/offers/mine?status=' + encodeURIComponent(status) + '&page=' + page + '&pageSize=' + pageSize
  });
}

module.exports = { createOffer, fetchMyOffers };
