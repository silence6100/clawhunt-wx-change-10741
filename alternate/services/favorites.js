// 第二实现：收藏接口（模板字符串拼 URL，风格与参考解不同）
const { request } = require('../utils/request.js');

module.exports = {
  addFavorite: (goodsId) => request({ url: `/api/goods/${encodeURIComponent(goodsId)}/favorite`, method: 'POST', data: {} }),
  removeFavorite: (goodsId) => request({ url: `/api/goods/${encodeURIComponent(goodsId)}/favorite`, method: 'DELETE' }),
  fetchFavorites: (page, pageSize) => request({ url: `/api/favorites?page=${page}&pageSize=${pageSize}` }),
  fetchFavoriteIds: () => request({ url: '/api/favorites/ids' })
};
