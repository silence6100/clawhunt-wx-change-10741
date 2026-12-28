// 登录态读取：统一从 app.globalData.user 获取当前用户（未登录时为 null）。
function getAppSafe() {
  try {
    return typeof getApp === 'function' ? getApp() : null;
  } catch (e) {
    return null;
  }
}

function getCurrentUser() {
  const app = getAppSafe();
  return (app && app.globalData && app.globalData.user) || null;
}

function isLoggedIn() {
  return !!getCurrentUser();
}

module.exports = { getCurrentUser, isLoggedIn };
