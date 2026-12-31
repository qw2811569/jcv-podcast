#!/bin/bash
# 盤後自動觸發監護薄殼：保留 OS advisory lock（fd 9）、整輪彙總警報 EXIT trap、
# Node >=22 執行環境檢查與自報警，排程 plist／systemd timer 不用改。
# 不 exec：留在前景監護 post-close-trigger.mjs，確保 SIGTERM/EXIT 時仍會 flush spool，
# 且 Node 通過 --version 卻在啟動 JS 時立刻死亡也能由殼補寫 BLOCKED 收據與警報。
set -uo pipefail

PODCAST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PODCAST_DIR/.tmp/post-close"
RUNS_DIR="$LOG_DIR/runs"
ALERTS_DIR="$LOG_DIR/alerts"
mkdir -p "$RUNS_DIR" "$ALERTS_DIR"

PRODUCER_LOCK="$LOG_DIR/producer.lock"
if [ -L "$PRODUCER_LOCK" ] || { [ -e "$PRODUCER_LOCK" ] && [ ! -f "$PRODUCER_LOCK" ]; }; then
  echo "POST_CLOSE_LOCK_BLOCKED 鎖路徑不是一般檔案" >&2
  exit 2
fi
exec 9>> "$PRODUCER_LOCK" || exit 2
if [ "$(uname -s)" = "Darwin" ]; then
  /usr/bin/lockf -s -t 0 9
else
  /usr/bin/flock -n 9
fi
PRODUCER_LOCK_RC=$?
if [ "$PRODUCER_LOCK_RC" -ne 0 ]; then
  echo "POST_CLOSE_BUSY 或系統鎖取得失敗：本輪未抓料、未改 witness（exit ${PRODUCER_LOCK_RC}）" >&2
  exit "$PRODUCER_LOCK_RC"
fi

# 取得鎖後清空上一輪遺留的 step 結果檔，與 log 同目錄、同一顆碟。
STEPS_DIR="$LOG_DIR/steps"
rm -rf "$STEPS_DIR" || true
mkdir -p "$STEPS_DIR" || true

STAMP="$(date +%Y-%m-%d)"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
LOG="$LOG_DIR/$STAMP.log"
RUN_RECEIPT="$RUNS_DIR/$RUN_ID.json"
LATEST_RECEIPT="$LOG_DIR/latest.json"
ALERT_RECEIPT="$ALERTS_DIR/$RUN_ID.json"
NODE_BIN="${1:-/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node}"
if [ "$(uname -s)" != Darwin ]; then
  if [ -z "${1:-}" ]; then
    NODE_BIN="${PODCAST_NODE_BIN:-$(PATH="${HOME}/.local/bin:${PATH}" command -v node 2>/dev/null || printf '%s' "$NODE_BIN")}"
  fi
  export PATH="$(dirname "$NODE_BIN"):${HOME}/.local/bin:${PATH:-/usr/local/bin:/usr/bin:/bin}"
fi
# M8（JP-37）：同一次盤後執行最多發一則「跳過異常項目」通知。各步驟（對帳單、開獎行情、
# 策略評估、RSS 對帳）只把摘要記進本輪 spool，整輪結束時合併送出一則；沒有跳過就不發。
# spool 由 mktemp 新建（一般檔、本輪獨占）；上次沒送成的內容留在 pending，下一輪一起送。
# flush 先把內容存進 pending 再送；它自己 45 秒收工，卡在同步 I/O（鎖檔、log）時由外層 60 秒 SIGALRM 結束，
# 不會拖住排程。flush 沒跑完而留下的 spool 併進 pending，不刪掉。原 exit code 保留。
ROUND_ALERT_FLUSH_SECONDS=60
JCV_ROUND_ALERT_SPOOL="$(mktemp "$LOG_DIR/round-alerts-$RUN_ID.XXXXXX")" || JCV_ROUND_ALERT_SPOOL="$LOG_DIR/round-alerts-$RUN_ID.jsonl"
ROUND_ALERT_PENDING="$LOG_DIR/round-alerts-pending.jsonl"
ROUND_ALERTS_FLUSHED=0
export JCV_ROUND_ALERT_SPOOL
flush_round_alerts() {
  local rc=$?
  if [ "${ROUND_ALERTS_FLUSHED:-0}" -eq 1 ]; then
    return "$rc"
  fi
  ROUND_ALERTS_FLUSHED=1
  local spool="$JCV_ROUND_ALERT_SPOOL"
  if [ -n "$spool" ] && { [ -s "$spool" ] || [ -s "$ROUND_ALERT_PENDING" ]; }; then
    /usr/bin/perl -e 'alarm shift @ARGV; exec @ARGV or exit 127' "$ROUND_ALERT_FLUSH_SECONDS" \
      "$NODE_BIN" "$PODCAST_DIR/tools/flush-round-alerts.mjs" --spool "$spool" --pending "$ROUND_ALERT_PENDING" \
      --label postclose --podcast-dir "$PODCAST_DIR" >> "$LOG" 2>&1 || true
  fi
  if [ -n "$spool" ] && [ -f "$spool" ] && [ -s "$spool" ]; then
    if [ ! -L "$ROUND_ALERT_PENDING" ] && { [ ! -e "$ROUND_ALERT_PENDING" ] || [ -f "$ROUND_ALERT_PENDING" ]; } \
      && (umask 077; cat "$spool" >> "$ROUND_ALERT_PENDING") 2>> "$LOG"; then
      rm -f "$spool"
    else
      echo "ROUND_ALERT_SPOOL_KEPT $spool" >> "$LOG"
    fi
  elif [ -n "$spool" ]; then
    rm -f "$spool"
  fi
  return "$rc"
}
trap flush_round_alerts EXIT

NODE_VERSION="unavailable"

log_stamp() {
  date '+%Y-%m-%d(%a) %H:%M:%S %Z'
}

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\r'/\\r}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

write_shell_witness_atomic() {
  local target="$1"
  local content="$2"
  local tmp="${target}.tmp-$$"
  printf '%s\n' "$content" > "$tmp" && mv -f "$tmp" "$target"
}

shell_node_runtime_block() {
  local phase="$1"
  local exit_code="$2"
  local message="$3"
  local updated_at desktop_message json
  updated_at="$(/usr/bin/python3 -c 'from datetime import datetime, timezone; print(datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"))' 2>/dev/null || true)"
  case "$updated_at" in
    [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z) ;;
    *)
      updated_at="$(date -u +%Y-%m-%dT%H:%M:%S.%6NZ 2>/dev/null || true)"
      case "$updated_at" in
        [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9][0-9][0-9][0-9]Z) ;;
        *) updated_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)" ;;
      esac
      ;;
  esac
  desktop_message="盤後流程需要檢查，請看本輪執行紀錄"
  json="$(printf '{\n  "schema_version": "post-close-operational-witness/v1",\n  "run_id": "%s",\n  "started_at": "%s",\n  "updated_at": "%s",\n  "status": "BLOCKED",\n  "phase": "%s",\n  "exit_code": %d,\n  "episode": "auto",\n  "node_path": "%s",\n  "node_version": "%s",\n  "recording_lane_exit_code": -1,\n  "release_lane_exit_code": -1,\n  "strategy_evaluation_exit_code": -1,\n  "message": "%s",\n  "log_path": "%s"\n}' \
    "$(json_escape "$RUN_ID")" \
    "$(json_escape "$STARTED_AT")" \
    "$(json_escape "$updated_at")" \
    "$(json_escape "$phase")" \
    "$exit_code" \
    "$(json_escape "$NODE_BIN")" \
    "$(json_escape "$NODE_VERSION")" \
    "$(json_escape "$message")" \
    "$(json_escape "$LOG")")"
  write_shell_witness_atomic "$RUN_RECEIPT" "$json" || true
  write_shell_witness_atomic "$LATEST_RECEIPT" "$json" || true
  write_shell_witness_atomic "$ALERT_RECEIPT" "$json" || true
  echo "$(log_stamp) ALERT $message" >> "$LOG"
  if [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != "1" ]; then
    /usr/bin/logger -t jiucai-podcast-postclose "$message"
    if [ "$(uname -s)" = Darwin ] || [ -n "${PODCAST_OSASCRIPT_BIN:-}" ]; then
      "${PODCAST_OSASCRIPT_BIN:-/usr/bin/osascript}" -e 'on run argv' -e 'display notification (item 1 of argv) with title "韭菜之聲 production alert"' -e 'end run' "$desktop_message" >/dev/null 2>&1 || true
    fi
  fi
  exit "$exit_code"
}

{
  echo "=============================================="
  echo "$(log_stamp) post-close trigger 啟動 run_id=$RUN_ID"
} >> "$LOG"

# 純 shell 檢查 Node 能不能用（舊檔 951–968 行）：Node 壞掉時 JavaScript 無法替自己報錯。
if [ ! -x "$NODE_BIN" ]; then
  shell_node_runtime_block "node-runtime" 127 "NODE_RUNTIME_MISSING: $NODE_BIN 不存在或不可執行"
fi
NODE_VERSION="$("$NODE_BIN" --version 2>&1)"
NODE_RC=$?
if [ "$NODE_RC" -ne 0 ]; then
  shell_node_runtime_block "node-runtime" 2 "NODE_RUNTIME_INVALID: $NODE_BIN --version exit $NODE_RC"
fi
NODE_MAJOR="${NODE_VERSION#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
case "$NODE_MAJOR" in
  ''|*[!0-9]*) shell_node_runtime_block "node-runtime" 2 "NODE_RUNTIME_INVALID: 無法解析 ${NODE_VERSION}（需要 Node >=22）" ;;
esac
if [ "$NODE_MAJOR" -lt 22 ]; then
  shell_node_runtime_block "node-runtime" 2 "NODE_RUNTIME_INVALID: ${NODE_VERSION}（需要 Node >=22）"
fi

# 宿主 Node 必須是真的 node (>=22)。若呼叫端傳入測試替身（例如 fake-node.sh／fake-node.mjs），
# 宿主改用真實 Node，並把原 $NODE_BIN 傳給 post-close-trigger.mjs 叫用子程序。
is_real_node_v22() {
  local cand="$1" ver major
  [ -x "$cand" ] && [ "$(basename "$cand")" = "node" ] || return 1
  ver="$("$cand" --version 2>/dev/null)" || return 1
  major="${ver#v}"
  major="${major%%.*}"
  case "$major" in ''|*[!0-9]*) return 1 ;; esac
  [ "$major" -ge 22 ]
}

HOST_NODE=""
if [ "$(basename "$NODE_BIN")" = "node" ]; then
  HOST_NODE="$NODE_BIN"
else
  for cand in "${PODCAST_NODE_BIN:-}" "/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node" "$(command -v node 2>/dev/null || true)"; do
    if [ -n "$cand" ] && is_real_node_v22 "$cand"; then
      HOST_NODE="$cand"
      break
    fi
  done
fi
if [ -z "$HOST_NODE" ]; then
  shell_node_runtime_block "node-runtime" 127 "NODE_RUNTIME_MISSING: 找不到可用來啟動 post-close-trigger.mjs 的 Node >=22"
fi

# M1：正式啟動前先跑 --self-check（不寫檔、不進當天 log、不碰網路），確認全部模組載入正常。
# 過了以後就不再覆寫 JS 回傳碼或收據。
SELF_CHECK_OUT="$("$HOST_NODE" "$PODCAST_DIR/tools/post-close-trigger.mjs" --self-check 2>/dev/null)"
SELF_CHECK_RC=$?
if [ "$SELF_CHECK_RC" -ne 0 ] || [ "$SELF_CHECK_OUT" != "POSTCLOSE_JS_OK" ]; then
  shell_node_runtime_block "date-window" 2 "NODE_RUNTIME_JS_FAILED: ${NODE_BIN} 啟動 post-close-trigger.mjs 自檢失敗（exit ${SELF_CHECK_RC}）"
fi

export JCV_POSTCLOSE_RUN_ID="$RUN_ID"
export JCV_POSTCLOSE_STARTED_AT="$STARTED_AT"
export JCV_POSTCLOSE_STAMP="$STAMP"
export JCV_POSTCLOSE_NODE_VERSION="$NODE_VERSION"
export JCV_POSTCLOSE_BANNER_WRITTEN=1
export JCV_POSTCLOSE_PARENT_PID="$$"
export JCV_POSTCLOSE_SHELL_SECONDS="$SECONDS"

CAUGHT_SIG=""
JS_PID=""
handle_term_int() {
  CAUGHT_SIG="$1"
  if [ -n "$JS_PID" ]; then
    kill -"$CAUGHT_SIG" "$JS_PID" 2>/dev/null || true
  fi
}
trap 'handle_term_int TERM' TERM
trap 'handle_term_int INT' INT
"$HOST_NODE" "$PODCAST_DIR/tools/post-close-trigger.mjs" "$NODE_BIN" &
JS_PID=$!
if [ -n "$CAUGHT_SIG" ]; then
  kill -"$CAUGHT_SIG" "$JS_PID" 2>/dev/null || true
fi
wait "$JS_PID"
JS_RC=$?
trap - TERM INT
if [ -n "$CAUGHT_SIG" ]; then
  if [ -n "$JS_PID" ]; then
    kill -"$CAUGHT_SIG" "$JS_PID" 2>/dev/null || true
    wait "$JS_PID" 2>/dev/null || true
  fi
  flush_round_alerts || true
  trap - EXIT "$CAUGHT_SIG"
  kill -"$CAUGHT_SIG" $$
fi
exit "$JS_RC"
