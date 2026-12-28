// 收藏相关接口调用。
const { request } = require('../utils/request.js');

function addFavorite(goodsId) {
  return request({ url: '/api/goods/' + encodeURIComponent(goodsId) + '/favorite', method: 'POST', data: {} });
}

function removeFavorite(goodsId) {
  return request({ url: '/api/goods/' + encodeURIComponent(goodsId) + '/favorite', method: 'DELETE' });
}

function fetchFavorites(page, pageSize) {
  return request({ url: '/api/favorites?page=' + page + '&pageSize=' + pageSize });
}

function fetchFavoriteIds() {
  return request({ url: '/api/favorites/ids' });
}

module.exports = { addFavorite, removeFavorite, fetchFavorites, fetchFavoriteIds };
