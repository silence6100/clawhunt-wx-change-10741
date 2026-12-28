// 站内消息接口（既有功能）。
const { request } = require('../utils/request.js');

function fetchMessages() {
  return request({ url: '/api/messages' });
}

function markMessageRead(id) {
  return request({ url: '/api/messages/' + encodeURIComponent(id) + '/read', method: 'POST', data: {} });
}

module.exports = { fetchMessages, markMessageRead };
