// 「我的出价」页（需求变更新增，待实现）。
// 公开契约见 instruction.md：data 字段与事件/方法名不得改动。
const PAGE_SIZE = 10;

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待回应' },
  { key: 'accepted', label: '已接受' },
  { key: 'rejected', label: '已拒绝' }
];

Page({
  data: {
    tabs: TABS,
    activeTab: 'all',
    items: [],
    page: 1,
    total: 0,
    loading: false,
    finished: false,
    error: ''
  },

  onShow() {
    // TODO: 未登录时引导登录（不请求接口）；已登录按 activeTab 加载第 1 页
  },

  onTabTap(e) {
    // TODO: 切换分类（dataset.key），重置分页并加载第 1 页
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

  goDetail(e) {
    // TODO: 跳转商品详情页（dataset.goodsId）
  }
});
