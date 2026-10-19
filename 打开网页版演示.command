#!/bin/zsh
set -e
project_dir="$(cd "$(dirname "$0")" && pwd -P)/小咪约妆-网页端"
cd "$project_dir"
node_bin="/Users/brickchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
if [[ ! -x "$node_bin" ]]; then node_bin="$(command -v node)"; fi
printf '正在打开校园试点版的本机演示；终止预览请在本窗口按 Control-C。\n'
(sleep 1; open 'http://127.0.0.1:8791/') &
exec "$node_bin" scripts/preview-web.mjs --demo
