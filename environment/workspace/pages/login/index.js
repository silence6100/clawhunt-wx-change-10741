// 登录页（既有功能）：点击登录后写入 app.globalData.user 并返回上一页。
const DEFAULT_USER = { id: 'u_1001', nickname: '校园用户' };

Page({
  data: {
    redirectTo: ''
  },

  onLoad(options) {
    this.setData({ redirectTo: (options && options.redirect) || '' });
  },

  onLogin() {
    const app = getApp();
    if (app && app.globalData) {
      app.globalData.user = Object.assign({}, DEFAULT_USER);
    }
    wx.showToast({ title: '登录成功', icon: 'success' });
    wx.navigateBack();
  }
});
