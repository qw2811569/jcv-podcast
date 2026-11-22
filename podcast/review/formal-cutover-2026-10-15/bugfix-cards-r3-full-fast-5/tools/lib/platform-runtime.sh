# shellcheck shell=bash
# trigger 共用的平台差異（source 進來用，不單獨執行）。
# Mac（launchd）一律走呼叫端給的原本寫死 PATH／Node，行為不變；
# Linux 暫時運行時：Node 用絕對路徑、PATH＝Node 目錄＋$HOME/.local/bin＋主機原本 PATH，
# 桌面通知（osascript）略過，但 Telegram 鏡像送不到時要在 stderr 留一行，不能靜默。

podcast_is_darwin() { [ "${PODCAST_PLATFORM_OVERRIDE:-$(uname -s)}" = Darwin ]; }

# 用法：podcast_resolve_node_bin <明確參數或空字串> <Mac 預設 Node>
# 印出絕對且可執行的 Node；找不到就印 PODCAST_NODE_MISSING 到 stderr 並回 127。
podcast_resolve_node_bin() {
  local explicit="$1" darwin_default="$2" candidate
  if [ -n "$explicit" ]; then candidate="$explicit"
  elif podcast_is_darwin; then candidate="$darwin_default"
  elif [ -n "${PODCAST_NODE_BIN:-}" ]; then candidate="$PODCAST_NODE_BIN"
  else candidate="$(PATH="${HOME}/.local/bin:${PATH}" command -v node 2>/dev/null || true)"
  fi
  # Mac 照舊：不在 trigger 層先擋（原本就是直接執行，缺 Node 時由後續的通知路徑處理）。
  if podcast_is_darwin; then printf '%s\n' "$candidate"; return 0; fi
  case "$candidate" in /*) ;; *) echo "PODCAST_NODE_MISSING 找不到絕對路徑的 node（設 PODCAST_NODE_BIN 或在 PATH 放 node）" >&2; return 127 ;; esac
  if [ ! -x "$candidate" ]; then echo "PODCAST_NODE_MISSING ${candidate} 不存在或不可執行" >&2; return 127; fi
  printf '%s\n' "$candidate"
}

# 用法：podcast_export_runtime_path <Node 絕對路徑> <Mac 原本寫死的 PATH>
podcast_export_runtime_path() {
  local node_bin="$1" darwin_path="$2"
  if podcast_is_darwin; then export PATH="$darwin_path"; return 0; fi
  export PATH="$(dirname "$node_bin"):${HOME}/.local/bin:${PATH:-/usr/local/bin:/usr/bin:/bin}"
}

# 用法：podcast_desktop_alert <osascript 參數…>；只有 Mac 且沒停用才送。
podcast_desktop_alert() {
  [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != 1 ] || return 0
  podcast_is_darwin || return 0
  /usr/bin/osascript "$@" >/dev/null 2>&1 || true
}

# 用法：podcast_ops_alert <Node> <PODCAST_DIR> <標題> <內文>
# 永遠回 0（不改 trigger 結束碼）。Linux 沒有桌面通知，Telegram 是唯一通道：
# 沒送出（停用、沒設通道、設定壞、送失敗、node 崩）都在 stderr 留 OPS_ALERT_NOT_DELIVERED。
podcast_ops_alert() {
  local node_bin="$1" podcast_dir="$2" title="$3" body="$4" out rc
  if podcast_is_darwin; then
    "$node_bin" "$podcast_dir/tools/send-ops-alert.mjs" "$title" "$body" >/dev/null || true
    return 0
  fi
  out="$("$node_bin" "$podcast_dir/tools/send-ops-alert.mjs" "$title" "$body")"
  rc=$?
  case "$out" in
    *'"action":"notified"'*|*'"action":"deduped"'*|*'"action":"claimed_elsewhere"'*) [ "$rc" -eq 0 ] && return 0 ;;
  esac
  local action
  action="$(printf '%s' "$out" | sed -n 's/.*"action":"\([a-z_]*\)".*/\1/p' | head -n 1)"
  echo "OPS_ALERT_NOT_DELIVERED action=${action:-none} rc=${rc}" >&2
  return 0
}
