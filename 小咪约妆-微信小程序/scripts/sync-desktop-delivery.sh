#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
delivery_dir="/Users/brickchen/Desktop/小咪约妆小程序&网页/小咪约妆-微信小程序"
if [[ "$project_dir" != "$delivery_dir" ]]; then
  printf '请在本轮桌面交付目录中核对，拒绝跨目录覆盖。\n' >&2
  exit 1
fi
for required_file in package.json pnpm-lock.yaml AGENTS.md apps/miniapp/src/pages.json apps/miniapp/src/pages/campus/index.vue; do
  test -f "$project_dir/$required_file" || { printf '缺少文件：%s\n' "$required_file" >&2; exit 1; }
done
# 只在当前目录核对，无复制/删除，私有配置和真实上传保持原位。
# --include='.env.example' --exclude='.env' --exclude='.env.*' --exclude='server/uploads/'
printf '桌面校园试点版目录核对通过：%s\n' "$delivery_dir"
