#!/usr/bin/env bash
# 参考解：把实现后的收藏/出价接口封装、列表页、详情页与两个新增页面覆盖到工作区（WORKSPACE 默认 /workspace）。
set -euo pipefail
SOL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WS="${WORKSPACE:-/workspace}"

cp "$SOL/fixed/services/favorites.js" "$WS/services/favorites.js"
cp "$SOL/fixed/services/offers.js" "$WS/services/offers.js"
cp "$SOL/fixed/pages/list/index.js" "$WS/pages/list/index.js"
cp "$SOL/fixed/pages/detail/index.js" "$WS/pages/detail/index.js"
cp "$SOL/fixed/pages/favorites/index.js" "$WS/pages/favorites/index.js"
cp "$SOL/fixed/pages/offers/index.js" "$WS/pages/offers/index.js"
echo "[solve] reference solution applied to $WS"
