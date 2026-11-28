#!/usr/bin/env bash
# 本地发布脚本
#   1. 用 Hugo 构建（baseURL 指向 https://yxxbc.bid/）
#   2. 用 wrangler 发布到 Cloudflare Workers（yxxbc.bid）
#   3. 提交并推送到 GitHub，触发 GitHub Pages 部署
#
# 用法：./deploy.sh ["提交说明"]
set -euo pipefail
cd "$(dirname "$0")"

msg="${1:-更新网站}"

command -v hugo >/dev/null || { echo "缺少 hugo，请先安装"; exit 1; }
command -v wrangler >/dev/null || { echo "缺少 wrangler，请先 npm i -g wrangler"; exit 1; }

echo "==> 构建站点"
hugo --minify --cleanDestinationDir --baseURL https://yxxbc.bid/

echo "==> 发布到 Cloudflare Workers"
wrangler deploy

if [[ -n "$(git status --porcelain)" ]]; then
  echo "==> 提交并推送到 GitHub"
  git add -A
  git commit -m "$msg"
  git push origin main
else
  echo "==> 工作区干净，跳过提交"
fi

echo "==> 完成：https://yxxbc.bid/"
