// 站内消息页（既有功能）：加载消息列表、点击未读标记已读。
const { fetchMessages, markMessageRead } = require('../../services/messages.js');

Page({
  data: {
    items: [],
    unread: 0,
    loading: true,
    error: ''
  },

  onLoad() {
    return this.load();
  },

  load() {
    this.setData({ loading: true, error: '' });
    return fetchMessages()
      .then((res) => {
        this.setData({
          items: res.items || [],
          unread: res.unread || 0,
          loading: false
        });
        return res;
      })
      .catch((e) => {
        this.setData({ loading: false, error: (e && e.message) || '加载失败' });
      });
  },

  onItemTap(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.items.find((x) => x.id === id);
    if (!item || item.read) return;
    return markMessageRead(id)
      .then((res) => {
        const items = this.data.items.map((x) => (x.id === id ? Object.assign({}, x, { read: true }) : x));
        this.setData({
          items,
          unread: typeof res.unread === 'number' ? res.unread : Math.max(0, this.data.unread - 1)
        });
      })
      .catch((err) => {
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      });
  }
});
