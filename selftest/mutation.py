# -*- coding: utf-8 -*-
"""自测：空提交 / 参考解 / 逐项回退变异 / 第二实现，输出 reward 对照表。"""
import json, os, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.join(ROOT, "environment", "workspace")
SOLVE = os.path.join(ROOT, "solution", "solve.sh")
TEST = os.path.join(ROOT, "tests", "test.sh")
TMP = tempfile.mkdtemp(prefix="wxchange_")

DETAIL = "pages/detail/index.js"
FAVP = "pages/favorites/index.js"
OFFP = "pages/offers/index.js"
LISTP = "pages/list/index.js"

def run_suite(workspace):
    rf = os.path.join(TMP, "reward.txt")
    if os.path.exists(rf):
        os.remove(rf)
    env = dict(os.environ, WORKSPACE=workspace, REWARD_FILE=rf)
    t0 = time.time()
    p = subprocess.run(["bash", TEST], env=env, capture_output=True, text=True)
    dt = round(time.time() - t0, 1)
    reward = int(open(rf).read().strip()) if os.path.exists(rf) else None
    out = p.stdout + p.stderr
    m = {}
    for l in out.splitlines():
        ls = l.strip()
        if ls.startswith("ℹ tests"): m["tests"] = int(ls.split()[-1])
        if ls.startswith("ℹ pass"): m["pass"] = int(ls.split()[-1])
        if ls.startswith("ℹ fail"): m["fail"] = int(ls.split()[-1])
    return reward, dt, m, out

def fresh_copy(name):
    d = os.path.join(TMP, name)
    shutil.copytree(WS, d)
    return d

def apply_solution(d):
    subprocess.run(["bash", SOLVE], env=dict(os.environ, WORKSPACE=d), check=True, capture_output=True)

MUTANTS = [
    # ---------- 收藏（详情页 + 列表页） ----------
    ("M1 收藏只改本地不调接口", DETAIL,
     "    const task = wasFavorited ? removeFavorite(goodsId) : addFavorite(goodsId);",
     "    const task = Promise.resolve({ favorited: !wasFavorited, favoriteCount: wasFavorited ? Math.max(0, this.data.favoriteCount - 1) : this.data.favoriteCount + 1 });"),
    ("M2 收藏不防重复提交", DETAIL,
     "    if (this.__favBusy || !this.data.goods) return;",
     "    if (!this.data.goods) return;"),
    ("M3 未登录不拦截收藏", DETAIL,
     "    if (!session.isLoggedIn()) {\n      this.requireLogin('登录后才能收藏商品');\n      return;\n    }\n    if (this.__favBusy || !this.data.goods) return;",
     "    if (this.__favBusy || !this.data.goods) return;"),
    ("M4 列表 onShow 不同步收藏", LISTP,
     "  onShow() {\n    if (!this.data.items.length) return undefined;\n    return this.syncFavorites();\n  },",
     "  onShow() {},"),
    ("M5 列表同步不更新 items", LISTP,
     "        this.setData({ items });\n        return res;",
     "        this.setData({ total: this.data.total });\n        return res;"),
    # ---------- 我的收藏页 ----------
    ("M6 收藏页取消收藏不调接口", FAVP,
     "    return removeFavorite(id)\n      .then(() => {",
     "    return Promise.resolve()\n      .then(() => {"),
    ("M7 收藏页取消收藏不从列表移除", FAVP,
     "        const items = this.data.items.filter((it) => it.id !== id);\n        this.setData({ items: items, total: Math.max(0, this.data.total - 1) });",
     "        this.setData({ total: Math.max(0, this.data.total - 1) });"),
    ("M8 收藏页空态不置 finished", FAVP,
     "          finished: dedup.length >= total || incoming.length < PAGE_SIZE,",
     "          finished: dedup.length >= total && total > 0,"),
    ("M9 收藏页 onRetry 空实现", FAVP,
     "  onRetry() {\n    if (this.data.loading) return;\n    this.setData({ error: '' });\n    return this.loadPage(1);\n  },",
     "  onRetry() {},"),
    ("M10 收藏页价格未格式化", FAVP,
     "        const incoming = (res.items || []).map((it) => Object.assign({}, it, {\n          priceYuan: centsToYuan(it.priceCents),\n          favorited: true\n        }));",
     "        const incoming = (res.items || []).map((it) => Object.assign({}, it, { favorited: true }));"),
    ("M11 收藏页未登录不拦截", FAVP,
     "    if (!session.isLoggedIn()) {\n      this.setData({ items: [], page: 1, total: 0, loading: false, finished: true, error: '' });\n      wx.showModal({\n        title: '请先登录',\n        content: '登录后查看我的收藏',\n        confirmText: '去登录',\n        success: (res) => {\n          if (res && res.confirm) wx.navigateTo({ url: LOGIN_URL });\n        }\n      });\n      return;\n    }\n    return this.loadPage(1);",
     "    return this.loadPage(1);"),
    # ---------- 详情页出价 ----------
    ("M12 不拦截对自己的商品出价", DETAIL,
     "    if (g && user && g.sellerId === user.id) {\n      wx.showToast({ title: '不能对自己的商品出价', icon: 'none' });\n      this.setData({ offerPanelVisible: false, offerError: '' });\n      return;\n    }\n    this.setData({ offerPanelVisible: true, offerPriceYuan: '', offerError: '' });",
     "    this.setData({ offerPanelVisible: true, offerPriceYuan: '', offerError: '' });"),
    ("M13 不校验正整数元", DETAIL,
     "    if (!/^[1-9]\\d*$/.test(raw)) {\n      this.setData({ offerError: '请输入正整数出价（单位：元）' });\n      return;\n    }",
     "    if (!raw) {\n      this.setData({ offerError: '请输入正整数出价（单位：元）' });\n      return;\n    }"),
    ("M14 不校验高于当前价", DETAIL,
     "    if (cents <= g.priceCents) {\n      this.setData({ offerError: '出价必须高于当前价' });\n      return;\n    }\n    this.__offerBusy = true;",
     "    if (cents <= 0) {\n      this.setData({ offerError: '出价必须高于当前价' });\n      return;\n    }\n    this.__offerBusy = true;"),
    ("M15 出价失败不复位 submittingOffer", DETAIL,
     "        this.setData({ submittingOffer: false, offerError: msg });",
     "        this.setData({ offerError: msg });"),
    ("M16 出价成功不写 myOffer", DETAIL,
     "          myOffer: shapeOffer({ id: offer.id, priceCents: offer.priceCents, status: offer.status || 'pending' })",
     "          myOffer: null"),
    ("M17 未登录不拦截出价", DETAIL,
     "    if (!session.isLoggedIn()) {\n      this.requireLogin('登录后才能出价');\n      return;\n    }\n    const user = session.getCurrentUser();",
     "    const user = session.getCurrentUser();"),
    # ---------- 我的出价页 ----------
    ("M18 状态文案映射错误", OFFP,
     "const STATUS_TEXT = { pending: '待回应', accepted: '已接受', rejected: '已拒绝' };",
     "const STATUS_TEXT = { pending: '待回应', accepted: '待回应', rejected: '已拒绝' };"),
    ("M19 我的出价 onShow 不重新加载", OFFP,
     "    return this.loadPage(1);\n  },\n\n  onTabTap(e) {",
     "    return undefined;\n  },\n\n  onTabTap(e) {"),
    ("M20 tab 切换不按分类请求", OFFP,
     "    return fetchMyOffers({ status: this.data.activeTab, page: page, pageSize: PAGE_SIZE })",
     "    return fetchMyOffers({ status: 'all', page: page, pageSize: PAGE_SIZE })"),
]

def main():
    rows = []
    d = fresh_copy("empty"); r = run_suite(d)
    rows.append(("E0 空提交（未实现骨架）", r[0], "0", r[1], r[2]))
    d = fresh_copy("oracle"); apply_solution(d); r = run_suite(d)
    rows.append(("ORACLE 参考解", r[0], "1", r[1], r[2]))
    for i, (name, rel, old, new) in enumerate(MUTANTS, 1):
        d = fresh_copy("mut%d" % i); apply_solution(d)
        fp = os.path.join(d, rel)
        s = open(fp, encoding="utf-8").read()
        if old not in s:
            print("!! mutant pattern not found:", name); continue
        open(fp, "w", encoding="utf-8").write(s.replace(old, new, 1))
        r = run_suite(d)
        rows.append((name, r[0], "0", r[1], r[2]))
    alt = os.path.join(ROOT, "alternate")
    d = fresh_copy("alt")
    for fn in ("services/favorites.js", "services/offers.js", "pages/list/index.js",
               "pages/detail/index.js", "pages/favorites/index.js", "pages/offers/index.js"):
        shutil.copyfile(os.path.join(alt, fn), os.path.join(d, fn))
    r = run_suite(d)
    rows.append(("ALT 第二实现（独立写法）", r[0], "1", r[1], r[2]))

    print("\n=== SELFTEST SUMMARY ===")
    ok = True
    for name, rw, exp, dt, m in rows:
        good = str(rw) == exp
        ok = ok and good
        print("%-40s reward=%-4s %s  %5ss  %s" % (name, rw, "PASS" if good else "MISMATCH", dt, m))
    json.dump([{"name": n, "reward": rw, "expect": e, "seconds": dt, "counts": m} for n, rw, e, dt, m in rows],
              open(os.path.join(HERE, "selftest_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("ALL_OK=" + str(ok), "TMP=" + TMP)
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
