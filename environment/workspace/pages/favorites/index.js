// 「我的收藏」页（需求变更新增，待实现）。
// 公开契约见 instruction.md：data 字段与事件/方法名不得改动。
const PAGE_SIZE = 10;

Page({
  data: {
    items: [],
    page: 1,
    total: 0,
    loading: false,
    finished: false,
    error: ''
  },

  onShow() {
    // TODO: 未登录时引导登录（不请求接口）；已登录加载第 1 页收藏
  },

  onPullDownRefresh() {
    // TODO: 重新加载第 1 页，完成后调用 wx.stopPullDownRefresh()
  },

  onReachBottom() {
    // TODO: 加载下一页（去重追加；到底置 finished=true）
  },

  onRetry() {
    // TODO: 失败后重试第 1 页
  },

  onRemoveFavorite(e) {
    // TODO: 取消收藏（dataset.id）并从列表移除
  },

  goDetail(e) {
    // TODO: 跳转详情页（dataset.id）
  }
});
