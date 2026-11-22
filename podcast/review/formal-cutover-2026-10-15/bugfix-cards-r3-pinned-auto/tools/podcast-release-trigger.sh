#!/bin/bash
set -uo pipefail
PODCAST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib/platform-runtime.sh
. "$PODCAST_DIR/tools/lib/platform-runtime.sh" || exit 2
LOCK="$PODCAST_DIR/.tmp/post-close/producer.lock"
mkdir -p "$PODCAST_DIR/.tmp/post-close"
if [ -L "$LOCK" ] || { [ -e "$LOCK" ] && [ ! -f "$LOCK" ]; }; then exit 2; fi
exec 9>> "$LOCK" || exit 2
if podcast_is_darwin; then /usr/bin/lockf -s -t 0 9; else /usr/bin/flock -n 9; fi
LOCK_RC=$?
if [ "$LOCK_RC" -ne 0 ]; then echo 'RELEASE_PRODUCER_BUSY'; exit "$LOCK_RC"; fi
NODE_BIN="$(podcast_resolve_node_bin "${PODCAST_NODE_BIN:-}" /Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node)" || exit 127
podcast_export_runtime_path "$NODE_BIN" "$(dirname "$NODE_BIN"):/opt/homebrew/bin:/Users/chenkuichen/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
"$NODE_BIN" "$PODCAST_DIR/tools/run-podcast-release-job.mjs"
RC=$?
if [ "$RC" -ne 0 ]; then
  podcast_desktop_alert -e 'display notification "週五 release 原料補跑失敗；請看 podcast/.tmp/post-close/release.err.log 與 release.out.log。" with title "韭菜之聲｜圖卡上游待修"'
  # Mac 只有桌面通知（原行為）；Linux 沒有桌面，改鏡像到 Telegram，送不到會在 stderr 留一行。
  if ! podcast_is_darwin; then
    podcast_ops_alert "$NODE_BIN" "$PODCAST_DIR" "韭菜之聲｜圖卡上游待修" "週五 release 原料補跑失敗（結束碼 ${RC}）；請看 podcast/.tmp/post-close/release.err.log 與 release.out.log。"
  fi
fi
exit "$RC"
