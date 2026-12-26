#!/bin/bash
# 盤後自動觸發：Wednesday 15:01 起跑；Friday 15:30 先建立並檢查
# postclose editorial intake，通過後才跑 recording／release／evaluation 與發布
# READY witness。Friday 17:30 只重試 15:30 未建立成功的 new-only snapshot。
#
# EP53 起改走 raw-first（`raw_first_handoff`）：原料與 checker 跑完就寫一次 witness、
# 交接給 Cowork，release lane 與 HTML/JPG 出圖在交接前刻意不跑（release_lane_exit_code=-1）。
# 為什麼：`episode-types.json` 的 wed slot 四個 producer artifact 全部 `lane: "release"`，
# 而 release 是 best-effort——dry-run 紅就整條跳過，卻照樣 prepare_cowork。
# 也就是舊路徑可以在零 market pack／族群榜／對帳單的狀態下把 brief 交出去，而且不告警。
# raw-first 把這三個從 best-effort 升成必要條件；每週對帳單另於週二獨立出圖。
# EP52 及更早維持原本的 release-first 順序，不追溯重建。
#
# 為什麼要這支：EP42 在三方 R1 交回後空轉 1h37m 才有人發下一輪 brief——
# 因為 15:00 沒有任何東西會自己動，全靠人記得跑（`.claude/hooks/` 不存在、
# crontab/launchd 也沒有 podcast 項，2026-08-01 實查）。
# 這是「收盤→拿到錄音稿」這條 latency 上最便宜的一刀。
#
# 為什麼是 15:01 不是 14:30：`collect-market-pack.mjs:454` code 硬擋——
# 未到 15:00（Asia/Taipei）只能產 provisional，而 provisional 不進 canonical。
# PLAYBOOK §7.1 寫的 14:30 是過時的（規範與 code 打架，以 code 為準）。
#
# 安全性質：
#   - 只跑 producer（collect/check/promote），不 commit、不 push、不碰 live
#   - 非交易日／休市：collector 自己會回「非交易日」，這支只記錄不重試
#   - 已經有 canonical 產物就不重抓／不升格，但每一輪仍重驗它（存在不等於正確）
#   - 當集已經有當日有效 witness 時整輪降級成唯讀重試：不動 producer，也不寫 witness

set -uo pipefail

PODCAST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PODCAST_DIR/.tmp/post-close"
RUNS_DIR="$LOG_DIR/runs"
ALERTS_DIR="$LOG_DIR/alerts"
mkdir -p "$RUNS_DIR" "$ALERTS_DIR"
# 同一 LaunchAgent 不會重疊，但人工補跑可能撞上排程。整輪共用 OS advisory
# lock，程序退出即釋放；保留鎖檔 inode，不能以刪檔或判斷 PID 過期搶鎖。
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
STAMP="$(date +%Y-%m-%d)"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
LOG="$LOG_DIR/$STAMP.log"
COMMAND_LOG_START=1
INDEPENDENT_RAW=0
RECORDING_FALLBACK=0
MISSING_BODY=""
RUN_RECEIPT="$RUNS_DIR/$RUN_ID.json"
LATEST_RECEIPT="$LOG_DIR/latest.json"
NODE_BIN="${1:-/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node}"
# Linux 暫時運行：沒給參數時改用 PODCAST_NODE_BIN 或 PATH 上的絕對 node；找不到就留原值，
# 交給下面 NODE_RUNTIME_MISSING 寫終端回執（不在這裡提早離開，回執才會有）。
# PATH 在 Linux 補上 Node 目錄與 ~/.local/bin（codex／npx），主機原本 PATH 保留在後面。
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
export JCV_ROUND_ALERT_SPOOL
flush_round_alerts() {
  local rc=$?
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
RECORDING_RC=-1
RELEASE_RC=-1
EVALUATION_RC=-1
RELEASE_SKIPPED_AFTER_DRY_RUN_RC=-2
RECORDING_READY_MESSAGE="錄音資料已就緒"
# 本輪相對於「當集已成功交付」的位置。只有 first-delivery 准動 producer 與 witness。
# 值由 resolve_raw_first_mode 決定，EP52 及更早永遠停在 first-delivery（舊路徑零變動）。
RAW_FIRST_MODE="first-delivery"
RAW_FIRST_PARTIAL_RESEARCH=0

log_stamp() {
  date '+%Y-%m-%d(%a) %H:%M:%S %Z'
}

write_witness() {
  PODCAST_WITNESS_STATUS="$1" \
  PODCAST_WITNESS_PHASE="$2" \
  PODCAST_WITNESS_EXIT="$3" \
  PODCAST_WITNESS_MESSAGE="$4" \
  PODCAST_WITNESS_ALERT="$5" \
  PODCAST_WITNESS_RUN_ID="$RUN_ID" \
  PODCAST_WITNESS_STARTED_AT="$STARTED_AT" \
  PODCAST_WITNESS_NODE_BIN="$NODE_BIN" \
  PODCAST_WITNESS_NODE_VERSION="$NODE_VERSION" \
  PODCAST_WITNESS_RECORDING_EXIT="$RECORDING_RC" \
  PODCAST_WITNESS_RELEASE_EXIT="$RELEASE_RC" \
  PODCAST_WITNESS_EVALUATION_EXIT="$EVALUATION_RC" \
  PODCAST_WITNESS_LOG="$LOG" \
  /usr/bin/python3 - "$RUN_RECEIPT" "$LATEST_RECEIPT" "$ALERTS_DIR/$RUN_ID.json" <<'PY'
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

run_path, latest_path, alert_path = map(Path, sys.argv[1:4])
witness = {
    "schema_version": "post-close-operational-witness/v1",
    "run_id": os.environ["PODCAST_WITNESS_RUN_ID"],
    "started_at": os.environ["PODCAST_WITNESS_STARTED_AT"],
    "updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "status": os.environ["PODCAST_WITNESS_STATUS"],
    "phase": os.environ["PODCAST_WITNESS_PHASE"],
    "exit_code": int(os.environ["PODCAST_WITNESS_EXIT"]),
    "episode": "auto",
    "node_path": os.environ["PODCAST_WITNESS_NODE_BIN"],
    "node_version": os.environ["PODCAST_WITNESS_NODE_VERSION"],
    "recording_lane_exit_code": int(os.environ["PODCAST_WITNESS_RECORDING_EXIT"]),
    "release_lane_exit_code": int(os.environ["PODCAST_WITNESS_RELEASE_EXIT"]),
    "strategy_evaluation_exit_code": int(os.environ["PODCAST_WITNESS_EVALUATION_EXIT"]),
    "message": os.environ["PODCAST_WITNESS_MESSAGE"],
    "log_path": os.environ["PODCAST_WITNESS_LOG"],
}
if os.environ.get("PODCAST_WITNESS_PARTIAL"):
    witness["partial"] = json.loads(os.environ["PODCAST_WITNESS_PARTIAL"])

def atomic_write(target, payload):
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    os.replace(temporary, target)

atomic_write(run_path, witness)
atomic_write(latest_path, witness)
if os.environ["PODCAST_WITNESS_ALERT"] == "1":
    atomic_write(alert_path, witness)
PY
}

emit_alert() {
  local message="$1"
  local desktop_message="${2:-盤後流程需要檢查，請看本輪執行紀錄}"
  echo "$(log_stamp) ALERT $message" >> "$LOG"
  if [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != "1" ]; then
    /usr/bin/logger -t jiucai-podcast-postclose "$message"
    # 桌面通知只有 Mac 有；Linux 只留 logger（journald）與本輪 alert 回執。測試用 PODCAST_OSASCRIPT_BIN 明示時照跑。
    if [ "$(uname -s)" = Darwin ] || [ -n "${PODCAST_OSASCRIPT_BIN:-}" ]; then
      "${PODCAST_OSASCRIPT_BIN:-/usr/bin/osascript}" -e 'on run argv' -e 'display notification (item 1 of argv) with title "韭菜之聲 production alert"' -e 'end run' "$desktop_message" >/dev/null 2>&1 || true
    fi
  fi
}

prepare_weekly_scorecard() {
  "$NODE_BIN" tools/run-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --prepare >> "$LOG" 2>&1
  local card_rc=$?
  if [ "$card_rc" -ne 0 ]; then
    emit_alert "每週對帳單需處理：${ACTIVE_EPISODE} exit=${card_rc}；請看 每週對帳單.html 與 .tmp/weekly-scorecard/last-attempt.json"
  else
    echo "$(log_stamp) 每週對帳單完成：${ACTIVE_EPISODE}；固定入口 每週對帳單.html" >> "$LOG"
    if [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != "1" ] && [ "$(uname -s)" = Darwin ]; then
      /usr/bin/osascript -e 'display notification "每週對帳單圖片已備妥，請看 podcast／每週對帳單.html" with title "韭菜之聲"' >/dev/null 2>&1 || true
    fi
  fi
  return "$card_rc"
}

# 沿用這支既有盤後入口，不另建 timer。先有 READY witness，prepare 才能驗本輪來源。
# 研究交接獨立記帳；失敗不改寫錄音就緒狀態，也不冒充本機主筆已完成研究。
prepare_cowork() {
  # EP53 Wednesday 起交研究原料；Friday selection validation 仍由 handoff 的
  # EP54 門檻獨立管理，EP52 pilot 不由排程追溯重建。
  if [ "${ACTIVE_EPISODE#ep}" -lt 53 ]; then return 0; fi
  local prepare_rc check_rc prepare_start mops_ids imap_reject_reason
  prepare_start=$(( $(wc -l < "$LOG") + 1 ))
  # 絕對截止一路傳入 materials，handoff 前置步驟花掉的時間不能重新起算。
  # 向下取整並預留兩秒給 collector 落檔，保留 JP-72 的通知與 flush 預算。
  JCV_MOPS_RESUME_ON_DEADLINE="$MOPS_RESUME" \
  JCV_MOPS_DEADLINE_MS=$(( ($(date +%s) + RETRY_UNTIL - SECONDS - 2) * 1000 )) \
  "$NODE_BIN" tools/run-cowork-handoff.mjs --episode "$ACTIVE_EPISODE" --phase research --mode prepare >> "$LOG" 2>&1
  prepare_rc=$?
  imap_reject_reason="$(tail -n +"$prepare_start" "$LOG" | sed -nE "s/^IMAP_CANDIDATE_REJECTED episode=${ACTIVE_EPISODE} date=${TODAY} reason=([a-z0-9-]+)( .*)?$/\1/p" | tail -1)"
  if [ -n "$imap_reject_reason" ]; then
    echo "$(log_stamp) IMAP_CANDIDATE_REJECTED ${ACTIVE_EPISODE} reason=${imap_reject_reason}" >> "$LOG"
    missing_alert industry-map-rejected "$imap_reject_reason"
  fi
  if [ "$prepare_rc" -eq 75 ]; then
    if [ -n "$imap_reject_reason" ]; then
      echo "$(log_stamp) IMAP_NOT_YET ${ACTIVE_EPISODE} 當日產業地圖已發布但被退件（reason=${imap_reject_reason}）；下個 tick 重試" >> "$LOG"
    else
      echo "$(log_stamp) IMAP_NOT_YET ${ACTIVE_EPISODE}；下個 tick 重試" >> "$LOG"
    fi
    return 0
  fi
  check_rc=-1
  if [ "$prepare_rc" -eq 0 ]; then
    "$NODE_BIN" tools/check-cowork-brief.mjs --episode "$ACTIVE_EPISODE" --phase research --check >> "$LOG" 2>&1
    check_rc=$?
  fi
  # writer 拆到 tools/lib/write-cowork-handoff-receipt.py：它跟 reconcile 是同一個檔案的
  # 兩個真實 writer，共用 .cowork-handoff-receipt.lock，並在覆寫前把舊那份的原始 bytes
  # 存進 cowork-handoff-history/。拆出來才量得到 writer 對 writer 的交錯。
  /usr/bin/python3 "$PODCAST_DIR/tools/lib/write-cowork-handoff-receipt.py" \
    "$LOG_DIR/cowork-handoff-latest.json" "$ACTIVE_EPISODE" "$prepare_rc" "$check_rc" "$RUN_ID" >> "$LOG" 2>&1
  local receipt_rc=$?
  if [ "$receipt_rc" -ne 0 ]; then
    if [ "${POST_CLOSE_PARTIAL_RESEARCH:-0}" = "1" ]; then
      emit_alert "Cowork 交接收據寫入失敗：${ACTIVE_EPISODE} exit=${receipt_rc}；本輪是 PARTIAL_RESEARCH_ONLY，錄音／發布未就緒，PARTIAL witness 保留"
    else
      emit_alert "Cowork 交接收據寫入失敗：${ACTIVE_EPISODE} exit=${receipt_rc}；原錄音 witness 保留"
    fi
    return "$receipt_rc"
  fi
  if [ "$prepare_rc" -ne 0 ] || [ "$check_rc" -ne 0 ]; then
    if [ "$prepare_rc" -ne 0 ]; then
      # 只讀這次 prepare 的具名錯誤，不把舊輪或任意 stderr 貼到 Telegram。
      mops_ids="$(tail -n +"$prepare_start" "$LOG" | sed -nE 's/^COWORK_MATERIALS_BLOCKED MOPS_SYSTEMIC_UNAVAILABLE exhausted=[0-9]+ planned=[0-9]+ threshold=[0-9]+ stock_ids=([0-9]{4,6}[A-Z]?(,[0-9]{4,6}[A-Z]?)*)$/\1/p' | tail -1)"
      if [ -n "$mops_ids" ]; then
        missing_alert cowork-prepare MOPS_SYSTEMIC_UNAVAILABLE "$mops_ids"
      else
        missing_alert cowork-prepare "EXIT_$prepare_rc"
      fi
    else
      missing_alert cowork-check "EXIT_$check_rc"
    fi
    if [ "${POST_CLOSE_PARTIAL_RESEARCH:-0}" = "1" ]; then
      emit_alert "研究交接未完成：${ACTIVE_EPISODE} prepare=${prepare_rc} check=${check_rc}；本輪是 PARTIAL_RESEARCH_ONLY（只交研究），錄音／發布未就緒，請看 cowork-handoff-latest.json"
    else
      emit_alert "研究交接未完成：${ACTIVE_EPISODE} prepare=${prepare_rc} check=${check_rc}；錄音 READY 保留，請看 cowork-handoff-latest.json"
    fi
    if [ "$prepare_rc" -ne 0 ]; then return "$prepare_rc"; fi
    return "$check_rc"
  fi
  return 0
}

# JP-72 同輪含第一次共三次。只接受本次 collector 單一、具名的失敗訊號。
# 當日明確空表 → 等公布；TIMEOUT／HTTP_5XX → 等網路；其餘（含混合錯、
# 無日期 UNPAIRED、歷史缺口、checker、schema、凍結來源）→ 原碼停止。
collect_postclose() {
  local phase="$1" rc attempt delay remaining marker prev_kind=""
  local -x JCV_POSTCLOSE_DATE="$TODAY"
  shift
  for attempt in 1 2 3; do
    COMMAND_LOG_START=$(( $(wc -l < "$LOG") + 1 ))
    if [ "$attempt" -eq 1 ]; then
      JCV_POSTCLOSE_ATTEMPT=1 "$NODE_BIN" "$@" >> "$LOG" 2>&1
      rc=$?
    else
      # 重試可能再開 collector 子程序，超時整組停止，不能只殺最外層而留下 writer。
      remaining=$((RETRY_UNTIL - SECONDS))
      if [ "$remaining" -le 0 ]; then return "$rc"; fi
      JCV_POSTCLOSE_ATTEMPT="$attempt" /usr/bin/python3 - "$remaining" "$NODE_BIN" "$@" >> "$LOG" 2>&1 <<'RETRY_PY'
import os, signal, subprocess, sys
child = subprocess.Popen(sys.argv[2:], start_new_session=True, pass_fds=(9,))
try:
    rc = child.wait(timeout=int(sys.argv[1]))
except subprocess.TimeoutExpired:
    os.killpg(child.pid, signal.SIGKILL)
    child.wait()
    print("POSTCLOSE_DEADLINE_KILLED", flush=True)
    rc = 1
sys.exit(rc if rc >= 0 else 128 - rc)
RETRY_PY
      rc=$?
    fi
    if [ "$rc" -eq 0 ]; then return 0; fi
    if [ "$attempt" -gt 1 ] && [ "$rc" -eq 1 ] && tail -n +"$COMMAND_LOG_START" "$LOG" | grep -qx 'POSTCLOSE_DEADLINE_KILLED'; then
      case "$prev_kind" in
        TPEX_NOT_PUBLISHED|TWSE_NOT_PUBLISHED|QUOTES_NOT_PUBLISHED)
          COLLECT_KIND="$prev_kind"
          ;;
        *)
          COLLECT_KIND=TIMEOUT
          ;;
      esac
      echo "RETRY_BUDGET phase=$phase kind=$COLLECT_KIND attempt=$attempt killed=1" >> "$LOG"
      return "$rc"
    fi
    COLLECT_KIND="COLLECT_FAILED_EXIT_$rc"
    if [ "$rc" -ne 1 ]; then return "$rc"; fi
    marker="$(tail -n +"$COMMAND_LOG_START" "$LOG" | grep -E '^(MARKET_PACK_FAILURE|SECTOR_BOARD_FAILURE|POSTCLOSE_FAILURE) ' | sort -u)"
    case "$marker" in
      "MARKET_PACK_FAILURE T86_NOT_PUBLISHED $TODAY")
        COLLECT_KIND=T86_NOT_PUBLISHED; return "$rc" ;;
      "MARKET_PACK_FAILURE TPEX_NOT_PUBLISHED $TODAY")
        [ "$phase" != sector-board-collect ] || return "$rc"
        COLLECT_KIND=TPEX_NOT_PUBLISHED ;;
      "MARKET_PACK_FAILURE TWSE_NOT_PUBLISHED $TODAY") COLLECT_KIND=TWSE_NOT_PUBLISHED ;;
      "SECTOR_BOARD_FAILURE QUOTES_NOT_PUBLISHED $TODAY") COLLECT_KIND=QUOTES_NOT_PUBLISHED ;;
      "POSTCLOSE_FAILURE TIMEOUT"|"POSTCLOSE_FAILURE HTTP_5XX") COLLECT_KIND="${marker#* }" ;;
      "POSTCLOSE_FAILURE DATA_CONFLICT"|"POSTCLOSE_FAILURE SCHEMA"|"POSTCLOSE_FAILURE CHECK_FAILED")
        COLLECT_KIND="${marker#* }"; return "$rc" ;;
      *) return "$rc" ;;
    esac
    prev_kind="$COLLECT_KIND"
    if [ "$attempt" -eq 3 ]; then return "$rc"; fi
    if [ "$attempt" -eq 1 ]; then delay=60; else delay=120; fi
    if [ $((SECONDS + delay)) -ge "$RETRY_UNTIL" ]; then
      echo "RETRY_BUDGET phase=$phase kind=$COLLECT_KIND attempt=$attempt" >> "$LOG"
      return "$rc"
    fi
    echo "POSTCLOSE_RETRY phase=$phase kind=$COLLECT_KIND attempt=$attempt wait=$delay" >> "$LOG"
    if [ -n "${PODCAST_TEST_NOW:-}" ]; then
      RETRY_UNTIL=$((RETRY_UNTIL - delay))
    else
      sleep "$delay" || return "$rc"
    fi
  done
}

# 同日同集同一步同錯只送一次。送失敗不消耗下輪機會，不改 producer 的 exit。
missing_alert() {
  local phase="$1" kind="$2" file result
  case "$phase" in
    editorial-intake-postclose-*) file=editorial-intake.postclose-delta.json ;;
    editorial-intake-preclose-*) file=editorial-intake.preclose.json ;;
    editorial-intake-provenance-conflict) file=editorial-intake.late-start.json ;;
    editorial-intake-late-start-*) file=editorial-intake.late-start.json ;;
    market-pack-*) file="$(wed_market_pack_file)"
      if [ "$RECORDING_FALLBACK" = 1 ]; then file=recording-market-pack.json; fi ;;
    sector-board-*) file=sector-board.json ;;
    weekly-scorecard-*) file="weekly-scorecard-*-data.json" ;;
    friday-route-declare) file=friday-release-route.json ;;
    industry-map-rejected) file=cowork/industry-map-packet.json ;;
    cowork-brief-recheck) return ;; # JP-67 只通知當集名單漂移
    cowork-*|reveal-*|definition-lock-check|recording-*) file=cowork/brief.research.json ;;
    *) return ;;
  esac
  local body="$TODAY $ACTIVE_EPISODE ${phase}（${kind}）缺少或未通過驗證：$ACTIVE_EPISODE/$file"
  if [ "$kind" = MOPS_SYSTEMIC_UNAVAILABLE ] && [ -n "${3:-}" ]; then
    local count
    count="$(printf '%s\n' "$3" | awk -F, '{print NF}')"
    body="${body}；單季損益缺 $count 檔：$3"
  fi
  if [ "$phase" != industry-map-rejected ] && [ "$file" != cowork/brief.research.json ] && [ "${ACTIVE_EPISODE#ep}" -ge 53 ] && [ ! -f "$ACTIVE_EPISODE/cowork/brief.research.json" ]; then
    body="${body}、$ACTIVE_EPISODE/cowork/brief.research.json"
  fi
  MISSING_BODY="$body"
  echo "POSTCLOSE_MISSING $body" >> "$LOG"
  if [ "${PODCAST_DISABLE_TELEGRAM_ALERT:-0}" = 1 ]; then return; fi
  result="$("$NODE_BIN" tools/send-ops-alert.mjs --postclose-missing "$body" 2>> "$LOG")"
  echo "POSTCLOSE_NOTIFICATION $result" >> "$LOG"
  case "$result" in notified|deduped) acknowledge_alert ;; esac
}

# 只給啟動本輪的 wrapper 回報，舊 witness 不會抑制新故障的備援警示。
acknowledge_alert() {
  if [ "${JCV_POSTCLOSE_ALERT_FD:-}" = 3 ] && [ "$INDEPENDENT_RAW" = 0 ]; then printf 'handled\n' >&3; fi
}

block_run() {
  local phase="$1"
  local exit_code="$2"
  local message="$3"
  local status="BLOCKED"
  local kind="EXIT_$exit_code"
  if [ "$exit_code" -eq 3 ]; then status="REVIEW_REQUIRED"; fi
  # Only known official-data availability failures from this command are pending.
  # Schema/date/frozen-source checker failures remain BLOCKED, with their original exit.
  case "$phase" in
    editorial-intake-postclose-collect|market-pack-collect|sector-board-collect)
      kind="$COLLECT_KIND"
      if [[ "$kind" = *_NOT_PUBLISHED ]]; then
        status="PENDING_OFFICIAL_DATA"
        local retry_action
        retry_action="$(/usr/bin/python3 - "${PODCAST_TEST_NOW:-}" <<'RETRY_ACTION_PY'
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
now = datetime.fromisoformat(sys.argv[1]) if sys.argv[1] else datetime.now(ZoneInfo("Asia/Taipei"))
now = now.astimezone(ZoneInfo("Asia/Taipei"))
print("已到18:00末輪，請查本輪回執與官方資料" if (now.hour, now.minute) >= (18, 0) else "下個排程補跑（最晚18:00）")
RETRY_ACTION_PY
        )"
        message="${message}；官方原料待齊，${retry_action}，不放寬雙市場與日期驗證"
      fi
      ;;
  esac
  if [ "$INDEPENDENT_RAW" = 1 ]; then
    echo "INDEPENDENT_RAW_BLOCKED phase=$phase exit=$exit_code" >> "$LOG"
    missing_alert "$phase" "$kind"
    exit "$exit_code"
  fi
  if [ "${DOW:-}" = 3 ] && [[ "${ACTIVE_EPISODE:-}" =~ ^ep[0-9]+$ ]] && [ "${ACTIVE_EPISODE#ep}" -ge 53 ]; then
    case "$phase" in
      editorial-intake-postclose-*|market-pack-*|sector-board-*)
        # 子程序沿用原 checker、升格和不覆寫規則；不能改寫主錯誤、交接或碰 READY。
        # 同一個失敗來源不可透過另一條路徑再抓一次。
        local source=""
        if [ "$phase" = editorial-intake-postclose-collect ]; then
          source="$(tail -n +"$COMMAND_LOG_START" "$LOG" | grep '^POSTCLOSE_SOURCE ')"
        fi
        case "$source" in
          "POSTCLOSE_SOURCE MOPS") (INDEPENDENT_RAW=1; wednesday_market_and_sector); message="${message}；行情與族群獨立驗收 exit=$?" ;;
          "POSTCLOSE_SOURCE SECTOR") (INDEPENDENT_RAW=1; wednesday_market_and_sector market-only); message="${message}；行情獨立驗收 exit=$?" ;;
        esac
        (INDEPENDENT_RAW=1; wednesday_scorecard)
        message="${message}；對帳單獨立驗收 exit=$?"
        ;;
    esac
  fi
  missing_alert "$phase" "$kind"
  if [ -n "$MISSING_BODY" ]; then message="${message}；$MISSING_BODY"; fi
  write_witness "$status" "$phase" "$exit_code" "$message" 1 || true
  emit_alert "$message"
  exit "$exit_code"
}

defer_run() {
  local phase="$1"
  local message="$2"
  write_witness "DEFERRED" "$phase" 0 "$message" 0 || true
  echo "$(log_stamp) DEFERRED $message" >> "$LOG"
  exit 0
}

# T-1 lane 專用收據。**刻意不寫 `.tmp/post-close/latest.json`**：那份 witness 代表
# 「播出日盤後原料就緒」，T-1 還沒到那一天，寫進去就是拿前一天的東西冒充當天。
write_preclose_receipt() {
  /usr/bin/python3 - \
    "$LOG_DIR/preclose-latest.json" "$ACTIVE_EPISODE" "$1" "$2" "$RUN_ID" "$TODAY" "$3" <<'PRECLOSE_RECEIPT_PY'
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

target = Path(sys.argv[1])
collect_rc, check_rc = int(sys.argv[3]), int(sys.argv[4])
# 沒跑過的 collector 不給它一個 exit code。0 代表「跑了而且成功」，跳過就是 null，
# 兩件事分開記，讀收據的人才分得出「盤前底這輪是新建的」還是「沿用已凍結的」。
disposition = sys.argv[7]
skipped = disposition == "skipped-existing"
receipt = {
    "schema_version": "post-close-preclose-lane/v1",
    "episode": sys.argv[2], "run_id": sys.argv[5], "ran_on": sys.argv[6],
    "checked_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    "status": "PRECLOSE_READY" if (skipped or collect_rc == 0) and check_rc == 0 else "BLOCKED",
    "collect_disposition": disposition,
    "collect_exit_code": None if skipped else collect_rc, "check_exit_code": check_rc,
    "artifact_path": f"{sys.argv[2]}/editorial-intake.preclose.json",
    "post_close_witness_written": False,
}
temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
temporary.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
os.replace(temporary, target)
PRECLOSE_RECEIPT_PY
}

# 跑一個 producer／checker，非零就 block（寫 witness + alert + 用原 exit code 離開）。
# 前兩個參數是 witness phase 與人話說明，其餘原樣轉給 node。
run_or_block() {
  local phase="$1"
  local label="$2"
  shift 2
  case "$phase" in
    editorial-intake-postclose-collect|market-pack-collect|sector-board-collect)
      collect_postclose "$phase" "$@" ;;
    *) "$NODE_BIN" "$@" >> "$LOG" 2>&1 ;;
  esac
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    block_run "$phase" "$rc" "${label}（exit ${rc}）"
  fi
}

# 保留 witness bytes 的 BLOCK，只給重試路徑用。
# 為什麼不能沿用 block_run：它會 write_witness，而重試的整個重點就是不動 latest.json——
# 那份 bytes 正是已交接 brief 綁的 SHA，覆寫等於在 Cowork 背後把來源抽掉。
# 診斷寫進既有 log 的 RETRY_BLOCKED 行＋ emit_alert，不另開收據家族。
block_retry() {
  local phase="$1"
  local exit_code="$2"
  local message="$3"
  echo "$(log_stamp) RETRY_BLOCKED episode=${ACTIVE_EPISODE} mode=${RAW_FIRST_MODE} phase=${phase} exit=${exit_code} witness_preserved=true ${message}" >> "$LOG"
  missing_alert "$phase" "EXIT_$exit_code"
  emit_alert "$message"
  exit "$exit_code"
}

# run_or_block 的重試版：紅了走 block_retry，不寫 witness。
run_or_block_retry() {
  local phase="$1"
  local label="$2"
  shift 2
  local rc report decision
  if [ "$phase" = "cowork-brief-recheck" ] && [ "$DOW" -eq 5 ]; then
    # Only this invocation's current-episode issuance. A previous episode's
    # source_research_mainline_issuance or an unrelated drift must stay local.
    report="$("$NODE_BIN" "$@" 2>&1)"
    rc=$?
    printf '%s\n' "$report" >> "$LOG"
    if [ "$rc" -ne 0 ] && printf '%s\n' "$report" | grep -E \
        -e '^COWORK_BRIEF_BLOCKED (required input 缺|required_inputs 有未授權|(path|bytes|SHA) 漂移) role=current_research_mainline_issuance( |$)' \
        -e '^COWORK_BRIEF_BLOCKED current research issuance SHA 漂移$' >/dev/null; then
      decision="$("$NODE_BIN" tools/send-ops-alert.mjs --friday-mainline-drift "$TODAY" "$ACTIVE_EPISODE" 2>> "$LOG")"
      case "$decision" in notified|deduped|suppressed) acknowledge_alert ;; esac
    fi
  else
    "$NODE_BIN" "$@" >> "$LOG" 2>&1
    rc=$?
  fi
  if [ "$rc" -ne 0 ]; then
    block_retry "$phase" "$rc" "${label}（exit ${rc}）；已保留既有 post-close witness bytes"
  fi
}

# 週三 canonical 本體重驗。交接出去的是 canonical 不是 draft，所以每一輪都驗它一次，
# 不管這輪是新收的還是沿用既有的。舊寫法把 check 綁在「canonical 不存在」的 else 分支裡：
# 只要檔案在就連 checker 都不叫——故意壞掉的 market-pack／sector-board 可以一路走到
# 交接、exit 0，中間沒有任何一關看過它。
# 這裡刻意不加 -f 保護：canonical 該在而不在時，checker 自己以 exit 2 擋下（fail closed）。
#
# JP-30（2026-12-09 本人裁示）：個股法人 T86 當天約 18:00 才定稿，postclose 一律改用
# 上一個完整交易日的法人層、價格／廣度仍到播出日，不准再因當日 T86 擋 postclose、研究
# brief、sector-board、drive-feed（podcast/editorial-method.md「不等當日 T86」、
# podcast/ep-planning-checklist.md「T86…都不是錄音前置」）。沿用現成 recording pack：
# recording-market-pack.json 的 extensions.recording_freshness 分別標 price_as_of／
# institutional_as_of，checker 走 --profile recording。canonical market-pack.json 只收
# 完整法人日，標準 checker 的 all-or-nothing 一字不動。
# 週三市場錨：完整 market-pack.json 優先；它不在而 recording fallback 已升格時才用
# recording-market-pack.json。兩者都不在時仍回 market-pack.json，讓 checker 以缺檔 fail closed。
wed_market_pack_file() {
  if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/market-pack.json" ]; then
    echo "market-pack.json"
  elif [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/recording-market-pack.json" ]; then
    echo "recording-market-pack.json"
  else
    echo "market-pack.json"
  fi
}

# recording 錨只接受一種形狀：price_as_of＝今天（播出日）、is_fallback=true、法人停在更早的日子。
# 「institutional_as_of 必須是 price_as_of 前一交易日」與「較早日 T86 缺漏」由 checker／collector
# 擋；這裡補 checker 不知道的那一半——不准把昨天或舊週的 recording pack 當今天的錨。
wed_recording_fallback_ok() {
  /usr/bin/python3 - "$1" "$TODAY" <<'WED_RECORDING_FALLBACK_PY'
from datetime import date
import json
import re
import sys

path, today = sys.argv[1], sys.argv[2]
try:
    with open(path, encoding="utf-8") as handle:
        pack = json.load(handle)
except Exception as error:  # noqa: BLE001 - 讀不到就是不合格
    print(f"{path} 讀不到：{error}")
    sys.exit(1)
fresh = (pack.get("extensions") or {}).get("recording_freshness") or {}
problems = []
if pack.get("as_of") != today or fresh.get("price_as_of") != today:
    problems.append(f"price_as_of={fresh.get('price_as_of')} as_of={pack.get('as_of')} 不是今天 {today}")
if fresh.get("is_fallback") is not True:
    problems.append("recording_freshness.is_fallback 不是 true")
institutional = fresh.get("institutional_as_of")
iso_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
try:
    today_date = date.fromisoformat(today) if isinstance(today, str) and iso_re.fullmatch(today) else None
    inst_date = date.fromisoformat(institutional) if isinstance(institutional, str) and iso_re.fullmatch(institutional) else None
except ValueError:
    today_date = None
    inst_date = None
if today_date is None or inst_date is None or not (inst_date < today_date):
    problems.append(f"institutional_as_of={institutional} 不是早於 {today} 的有效 ISO 日期")
if problems:
    print("；".join(problems))
    sys.exit(1)
print(f"price_as_of={today} institutional_as_of={institutional}")
WED_RECORDING_FALLBACK_PY
}

recheck_wed_market_pack() {
  local runner="$1"
  local pack_file
  pack_file="$(wed_market_pack_file)"
  if [ "$pack_file" = "recording-market-pack.json" ]; then
    "$runner" "market-pack-check" "recording market pack canonical checker 未通過" \
      tools/check-market-pack.mjs --pack "${ACTIVE_EPISODE}/${pack_file}" --profile recording
    local fallback_note
    if ! fallback_note="$(wed_recording_fallback_ok "$PODCAST_DIR/$ACTIVE_EPISODE/$pack_file")"; then
      local message="recording market pack 不是今天的法人 fallback：${fallback_note}"
      if [ "$runner" = "run_or_block_retry" ]; then
        block_retry "market-pack-check" 2 "${message}；已保留既有 post-close witness bytes"
      fi
      block_run "market-pack-check" 2 "$message"
    fi
    echo "$(log_stamp) MARKET_PACK_INSTITUTIONAL_FALLBACK ${ACTIVE_EPISODE} ${fallback_note}；市場錨＝${pack_file}，稿內法人只能算到 institutional_as_of" >> "$LOG"
  else
    "$runner" "market-pack-check" "market pack canonical checker 未通過" \
      tools/check-market-pack.mjs --pack "${ACTIVE_EPISODE}/market-pack.json"
  fi
}

recheck_wed_sector_board() {
  local runner="$1"
  local pack_file
  pack_file="$(wed_market_pack_file)"
  "$runner" "sector-board-check" "族群榜 canonical checker 未通過" \
    tools/check-sector-board.mjs --scan "${ACTIVE_EPISODE}/sector-board.json" --market-pack "${ACTIVE_EPISODE}/${pack_file}"
}

recheck_wed_canonicals() {
  local runner="$1"
  recheck_wed_market_pack "$runner"
  recheck_wed_sector_board "$runner"
}

# 週三 canonical market pack 收集。先照舊收完整 pack；只有本輪單一 T86_NOT_PUBLISHED
# （今天的 T86 是唯一缺件）才改收 recording pack，並在升格前確認它就是今天的 fallback。
collect_wed_market_pack() {
  collect_postclose market-pack-collect tools/collect-market-pack.mjs --episode "$ACTIVE_EPISODE" --week "$MONDAY" --baseline "$LASTFRI"
  local rc=$?
  if [ "$rc" -eq 0 ]; then
    run_or_block "market-pack-draft-check" "market pack draft checker 未通過" \
      tools/check-market-pack.mjs --pack "$ACTIVE_EPISODE/market-pack.draft.json"
    run_or_block "market-pack-promote" "market pack 升格失敗" \
      tools/promote-draft.mjs "$ACTIVE_EPISODE" market-pack
    return 0
  fi
  if [ "$COLLECT_KIND" != T86_NOT_PUBLISHED ]; then
    block_run "market-pack-collect" "$rc" "market pack 收集失敗（exit ${rc}）"
  fi
  RECORDING_FALLBACK=1
  echo "$(log_stamp) MARKET_PACK_T86_FALLBACK ${ACTIVE_EPISODE}：canonical 唯一缺件是 ${TODAY} TWSE T86 個股法人尚未發布；依 2026-12-09 本人裁示改收 recording pack（價格／廣度到 ${TODAY}，法人停在前一完整交易日）" >> "$LOG"
  run_or_block "market-pack-collect" "recording market pack 收集失敗" \
    tools/collect-market-pack.mjs --episode "$ACTIVE_EPISODE" --week "$MONDAY" --baseline "$LASTFRI" --recording
  run_or_block "market-pack-draft-check" "recording market pack draft checker 未通過" \
    tools/check-market-pack.mjs --pack "$ACTIVE_EPISODE/recording-market-pack.draft.json" --profile recording
  local fallback_note
  if ! fallback_note="$(wed_recording_fallback_ok "$PODCAST_DIR/$ACTIVE_EPISODE/recording-market-pack.draft.json")"; then
    block_run "market-pack-draft-check" 2 "recording market pack 不是今天的法人 fallback，不升格：${fallback_note}"
  fi
  run_or_block "market-pack-promote" "recording market pack 升格失敗" \
    tools/promote-draft.mjs "$ACTIVE_EPISODE" recording-market-pack
}

# 重試分類。純唯讀，且必須跑在任何 witness 寫入與任何 collector 之前——
# latest.json 的 bytes 就是 Cowork brief 綁的來源，連 RUNNING 這種過場 witness
# 都會讓已交出去的 SHA 當場失效。
#   first-delivery = 沒有可用的當日 witness（缺檔／日期漂移／status 不合法都算），可覆寫
#   delivered      = 當日 witness 合法 ＋ brief 已存在；收據尚未 READY 也可能已被讀取
#   handoff-retry  = 當日 witness 合法、brief 與 staged 均不存在
#   consumed-drift = 當日 witness 合法、brief 不存在，但 staged 已存在
resolve_raw_first_mode() {
  local brief_path="$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json"
  # 異常路徑不是缺件，不能把 symlink（含 dangling）當成可覆寫的空位。
  if [ -L "$brief_path" ] || { [ -e "$brief_path" ] && [ ! -f "$brief_path" ]; }; then
    block_retry "cowork-brief-path" 4 "research brief 路徑不是一般檔案；保留現況，不補建或覆寫"
  fi
  if [ ! -f "$LATEST_RECEIPT" ]; then
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
      block_retry "cowork-witness-missing" 4 "已有 staged 但 witness 缺失；保留交付版本，先核對來源"
    fi
    if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ]; then
      block_retry "cowork-witness-missing" 4 "已存在 research brief 但 witness 缺失；保留交付版本，先核對來源"
    fi
    echo "$(log_stamp) RAW_FIRST_MODE=first-delivery reason=no-witness" >> "$LOG"
    return 0
  fi
  "$NODE_BIN" tools/check-post-close-witness.mjs --check --episode "$ACTIVE_EPISODE" >> "$LOG" 2>&1
  local witness_rc=$?
  if [ "$witness_rc" -ne 0 ]; then
    if [ -f "$brief_path" ]; then
      if "$NODE_BIN" tools/check-post-close-witness.mjs --check --allow-partial-research --episode "$ACTIVE_EPISODE" >> "$LOG" 2>&1; then
        RAW_FIRST_MODE="delivered"
        RAW_FIRST_PARTIAL_RESEARCH=1
        echo "$(log_stamp) RAW_FIRST_MODE=delivered episode=${ACTIVE_EPISODE} partial_research=1 reason=partial-research-witness-passed-checker（只交研究，非錄音／發布就緒）" >> "$LOG"
        return 0
      fi
    fi
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
      block_retry "cowork-witness-drift" "$witness_rc" "已有 staged 但 witness 不合法；不得改寫已交接來源"
    fi
    if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ]; then
      block_retry "cowork-witness-drift" "$witness_rc" "已存在 research brief 但 witness 不合法；不得改寫已交接來源"
    fi
    echo "$(log_stamp) RAW_FIRST_MODE=first-delivery reason=witness-checker-exit-${witness_rc}" >> "$LOG"
    return 0
  fi
  local resolved
  resolved="$(/usr/bin/python3 - \
    "$brief_path" \
    "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged/research-pack.md" <<'RAW_FIRST_MODE_PY'
import sys
from pathlib import Path

brief_path, staged_path = map(Path, sys.argv[1:3])

# brief 先寫、交接收據最後寫；有 brief 就沿用驗證，不能依缺收據重建。
if brief_path.is_file():
    mode = "delivered"
else:
    try:
        staged = staged_path.is_file() and staged_path.read_text().strip() != ""
    except Exception:
        staged = True
    mode = "consumed-drift" if staged else "handoff-retry"

print(mode)
RAW_FIRST_MODE_PY
)"
  local resolve_rc=$?
  if [ "$resolve_rc" -ne 0 ]; then
    block_retry "raw-first-mode" 2 "重試分類失敗：無法判讀 brief／staged 路徑；保留 witness 原 bytes"
  fi
  RAW_FIRST_MODE="$resolved"
  echo "$(log_stamp) RAW_FIRST_MODE=${RAW_FIRST_MODE} episode=${ACTIVE_EPISODE} reason=current-witness-passed-checker" >> "$LOG"
}

# 週三 EP53+：標準路徑先補 postclose delta；錯過盤前窗時則驗 late-start，兩種 provenance 互斥。
# canonical 已存在就跳過 collect／promote——不是為了省時間，是因為本輪 brief 綁了
# 那些 bytes 的 SHA，重抓會在沒人看見的情況下把已交接的來源換掉。
# 但「跳過重抓」不等於「跳過檢查」：canonical 本體無論如何都要在 recheck_wed_canonicals 走一次。
wednesday_intake_and_raw() {
  local preclose_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.preclose.json"
  local postclose_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.postclose-delta.json"
  local late_start_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"

  if [ -f "$late_start_path" ]; then
    if [ -e "$preclose_path" ] || [ -L "$preclose_path" ] \
      || [ -e "$postclose_path" ] || [ -L "$postclose_path" ]; then
      block_run \
        "editorial-intake-provenance-conflict" \
        2 \
        "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
    fi
    run_or_block "editorial-intake-late-start-check" \
      "late-start editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase late-start
    RECORDING_READY_MESSAGE="錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）"
    echo "$(log_stamp) SKIP preclose/postclose：${ACTIVE_EPISODE} 使用已驗 late-start 候選底；後續 canonical market／sector／scorecard 照常驗收" >> "$LOG"
  elif [ ! -f "$preclose_path" ]; then
    block_run \
      "editorial-intake-preclose-missing" \
      2 \
      "${ACTIVE_EPISODE} 缺 preclose 與 late-start 候選底；週三不得憑空建立 postclose delta"
  else
    run_or_block "editorial-intake-preclose-check" \
      "preclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase preclose
    run_or_block "editorial-intake-postclose-collect" \
      "postclose editorial intake 建立失敗；未宣稱 READY" \
      tools/collect-editorial-intake.mjs --episode auto --phase postclose --week "$MONDAY" --baseline "$LASTFRI"
    run_or_block "editorial-intake-postclose-check" \
      "postclose editorial intake checker 未通過；未宣稱 READY" \
      tools/check-editorial-intake.mjs auto --phase postclose
    RECORDING_READY_MESSAGE="錄音資料與 postclose editorial intake 已就緒"
  fi

  wednesday_market_and_sector
  wednesday_scorecard
}

wednesday_market_and_sector() {
  # SKIP 只跳過 collect／promote——那兩步才會覆寫已交接的 bytes。check 不在 SKIP 範圍內。
  if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/market-pack.json" ]; then
    echo "$(log_stamp) SKIP collect/promote market-pack：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗" >> "$LOG"
  elif [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/recording-market-pack.json" ]; then
    # T86 晚到（例如 18:00 那輪）也不補建 market-pack.json：族群榜與研究 brief 的 R059
    # 投影已綁這份 recording pack，另起完整 pack 會讓投影改選來源、已交接 SHA 失效。
    # 補當日法人層只能走受控修訂（brief／稿件／互審一起改），不在排程背後換。
    echo "$(log_stamp) SKIP collect/promote market-pack：本集已升格 recording-market-pack.json（法人層停在前一完整交易日）；T86 晚到也不補建 market-pack.json、不覆寫已交接的 bytes；下面仍重驗" >> "$LOG"
  else
    collect_wed_market_pack
  fi

  # 先驗市場錨（含 wed_recording_fallback_ok），通過才收集／升格族群榜，避免壞掉或非 fallback 的
  # recording-market-pack.json 先留下已升格的 sector-board.json 才被擋下。
  recheck_wed_market_pack run_or_block
  if [ "${1:-}" = market-only ]; then return; fi

  local market_pack_file
  market_pack_file="$(wed_market_pack_file)"
  if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/sector-board.json" ]; then
    echo "$(log_stamp) SKIP collect/promote sector-board：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗" >> "$LOG"
  else
    if [ "$market_pack_file" = "recording-market-pack.json" ]; then
      run_or_block "sector-board-collect" "族群榜收集失敗" \
        tools/collect-sector-board.mjs --episode "$ACTIVE_EPISODE" --baseline "$LASTFRI" --end "$TODAY" \
        --market-pack "$ACTIVE_EPISODE/$market_pack_file"
    else
      run_or_block "sector-board-collect" "族群榜收集失敗" \
        tools/collect-sector-board.mjs --episode "$ACTIVE_EPISODE" --baseline "$LASTFRI" --end "$TODAY"
    fi
    run_or_block "sector-board-draft-check" "族群榜 draft checker 未通過" \
      tools/check-sector-board.mjs --scan "$ACTIVE_EPISODE/sector-board.draft.json" --market-pack "$ACTIVE_EPISODE/$market_pack_file"
    run_or_block "sector-board-promote" "族群榜升格失敗" \
      tools/promote-draft.mjs "$ACTIVE_EPISODE" sector-board
  fi

  # 無條件驗族群榜 canonical 本體：新收也驗、沿用既有也驗。
  recheck_wed_sector_board run_or_block
}

wednesday_scorecard() {
  local scorecard_json
  scorecard_json="$(ls "$PODCAST_DIR/$ACTIVE_EPISODE"/weekly-scorecard-*-data.json 2>/dev/null | head -1)"
  if [ -n "$scorecard_json" ]; then
    echo "$(log_stamp) SKIP collect-weekly-scorecard：已有 $(basename "$scorecard_json")，只重驗不重建" >> "$LOG"
  else
    run_or_block "weekly-scorecard-collect" "每週對帳單資料收集失敗" \
      tools/collect-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE"
  fi
  # 只驗資料，不出圖：HTML/JPG 由後製線負責，這裡缺 HTML 不算失敗，但也不准印 full PASS。
  run_or_block "weekly-scorecard-data-only-verify" \
    "每週對帳單 --data-only 驗證未通過" \
    tools/verify-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --data-only
}

# EP78 HA 12/4：研究專用 PARTIAL。recording／release／evaluation 一律不跑；witness 標 PARTIAL_RESEARCH_ONLY，
# 帶 episode／air_date／run_id／具名 skip／缺段，明示不是 recording／release／publish 就緒；舊 run 的 witness 不動。
partial_research_handoff() {
  local skip_code="$1"
  RECORDING_RC=-1
  RELEASE_RC=-1
  EVALUATION_RC=-1
  local air_date
  air_date="$("$NODE_BIN" -e 'const r=JSON.parse(require("fs").readFileSync("episode-registry.json","utf8"));process.stdout.write(r.episodes[process.argv[1]].air_date)' "$ACTIVE_EPISODE")" \
    || block_run "partial-research" 1 "PARTIAL：讀不到 registry air_date"
  PODCAST_WITNESS_PARTIAL="$(PARTIAL_EP="$ACTIVE_EPISODE" PARTIAL_AIR="$air_date" PARTIAL_RUN="$RUN_ID" PARTIAL_SKIP="$skip_code" /usr/bin/python3 -c '
import json, os
print(json.dumps({"schema": "post-close-partial-research/v1", "episode": os.environ["PARTIAL_EP"], "air_date": os.environ["PARTIAL_AIR"],
  "run_id": os.environ["PARTIAL_RUN"], "skipped": [os.environ["PARTIAL_SKIP"]],
  "missing_sections": ["上集公開預告母體（previous-window published-calls）：上集開獎、計分、勝率與事件判定未執行", "研究財報輸入（候選財報）：若本輪未成檔，不得引用財報數字"],
  "recording_ready": False, "release_ready": False, "publish_ready": False}, ensure_ascii=False))')"
  export PODCAST_WITNESS_PARTIAL
  write_witness "PARTIAL_RESEARCH_ONLY" "research-only" 0 \
    "PARTIAL_RESEARCH_ONLY ${skip_code}：reveal／definition-lock／adjudication／recording／release／evaluation 未執行；只交研究，非錄音／發布就緒" 1
  unset PODCAST_WITNESS_PARTIAL
  echo "$(log_stamp) PARTIAL_RESEARCH_ONLY ${skip_code}：開始研究交接（recording／release 未跑）" >> "$LOG"
  POST_CLOSE_PARTIAL_RESEARCH=1
  prepare_cowork
  local handoff_rc=$?
  echo "$(log_stamp) post-close trigger 結束 exit=${handoff_rc}（PARTIAL 研究交接；錄音／發布未就緒）" >> "$LOG"
  exit "$handoff_rc"
}

declare_friday_route() {
  # Route is declared under this trigger's existing producer flock, before any scan.
  if [ "$DOW" -eq 5 ] && [[ "$TODAY" > "2026-11-05" ]]; then
    run_or_block "friday-route-declare" "週五 producer route 身分／事前宣告失敗" \
      tools/lib/friday-release-route.mjs --declare
  fi
}

# EP53+ 的完整盤後路徑：原料 -> recording lane -> evaluation -> 寫一次 witness -> 交接。
# witness 必須寫在 prepare_cowork **之前**、之後不再寫：brief 綁的是 latest.json 的 bytes，
# 交接後再寫一次就等於讓剛交出去的 SHA 當場失效。
raw_first_handoff() {
  if [ "$DOW" -ne 5 ]; then
    wednesday_intake_and_raw
  elif [ "${ACTIVE_EPISODE#ep}" -ge 54 ]; then
    local reveal_mode="--write"
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/definition-lock.json" ]; then reveal_mode="--check"; fi
    # EP78 HA 12/4 20:3x：只有「previous-window 恰好一集」找到 0 份（上集公開預告母體真缺件），且本集尚未有
    # definition-lock／reveal-adjudication 時，才改走研究專用 PARTIAL：具名 skip 整個 reveal／definition／
    # adjudication／recording／evaluation，不造空檔、不當 0 筆。其他錯（多份、錯集、來源不符…）照舊硬擋。
    if [ "$reveal_mode" = "--write" ] && [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/reveal-adjudication.json" ]; then
      local reveal_out reveal_rc
      reveal_out="$("$NODE_BIN" tools/prepare-reveal-inputs.mjs --episode "$ACTIVE_EPISODE" --source previous-window --price-start "$LASTFRI" "$reveal_mode" 2>&1)"
      reveal_rc=$?
      printf '%s\n' "$reveal_out" >> "$LOG"
      if [ "$reveal_rc" -ne 0 ] && printf '%s' "$reveal_out" | grep -q 'previous-window 必須exact一集，找到 0：'; then
        partial_research_handoff "REVEAL_PREVIOUS_WINDOW_SOURCE_MISSING"
      elif [ "$reveal_rc" -ne 0 ]; then
        block_run "reveal-inputs-prepare" "$reveal_rc" "上集開獎輸入初始化／來源核對失敗"
      fi
    else
      run_or_block "reveal-inputs-prepare" "上集開獎輸入初始化／來源核對失敗" \
        tools/prepare-reveal-inputs.mjs --episode "$ACTIVE_EPISODE" --source previous-window --price-start "$LASTFRI" "$reveal_mode"
    fi
    run_or_block "definition-lock-check" "上集計分母體／觀察窗驗證失敗" \
      tools/check-definition-lock.mjs "$ACTIVE_EPISODE"
    if [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/reveal-adjudication.json" ]; then
      run_or_block "reveal-adjudication-init" "上集開獎契約初始化失敗" \
        tools/init-reveal-adjudication.mjs "$ACTIVE_EPISODE"
    fi
  fi

  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  local dry_rc=$?
  if [ "$dry_rc" -ne 0 ]; then
    block_run "recording-dry-run" "$dry_rc" "run-slot recording dry-run 失敗（exit ${dry_rc}）"
  fi

  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  RECORDING_RC=$?
  # recording lane 仍然要真的跑過：`check-post-close-witness.mjs` 只收 0 或 3，
  # 而週三那條 lane 本來就是空的——空歸空，數字不准用填的。
  if [ "$RECORDING_RC" -ne 0 ] && [ "$RECORDING_RC" -ne 3 ]; then
    block_run "recording-producer" "$RECORDING_RC" "run-slot recording lane 未完成（exit ${RECORDING_RC}）；release/evaluation 未執行"
  fi

  "$NODE_BIN" tools/strategy-evaluation-loop.mjs --as-of "$TODAY" >> "$LOG" 2>&1
  EVALUATION_RC=$?

  RELEASE_RC=-1
  write_witness \
    "RECORDING_DATA_READY_RELEASE_BLOCKED" \
    "release-best-effort" \
    0 \
    "${RECORDING_READY_MESSAGE}；raw-first 交接：release lane 與 HTML/JPG 出圖刻意未執行（release_lane_exit_code=-1），strategy evaluation exit ${EVALUATION_RC}" \
    0
  echo "$(log_stamp) 原料驗證完成，開始 Cowork 交接（raw-first，release 未跑）" >> "$LOG"
  prepare_cowork
  local handoff_rc=$?
  echo "$(log_stamp) post-close trigger 結束 exit=${handoff_rc}（raw-first 交接，Cowork 稿件另驗）" >> "$LOG"
  exit "$handoff_rc"
}

{
  echo "=============================================="
  echo "$(log_stamp) post-close trigger 啟動 run_id=$RUN_ID"
} >> "$LOG"

# launchd 的 PATH 不能決定 Node。先驗 plist 傳入／本檔 fallback 的絕對 runtime，
# 再做任何 producer 動作；舊 /usr/local/bin/node v15 會在這裡留下 alert receipt。
if [ ! -x "$NODE_BIN" ]; then
  block_run "node-runtime" 127 "NODE_RUNTIME_MISSING: $NODE_BIN 不存在或不可執行"
fi
NODE_VERSION="$($NODE_BIN --version 2>&1)"
NODE_RC=$?
if [ "$NODE_RC" -ne 0 ]; then
  block_run "node-runtime" 2 "NODE_RUNTIME_INVALID: $NODE_BIN --version exit $NODE_RC"
fi
NODE_MAJOR="${NODE_VERSION#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
case "$NODE_MAJOR" in
  ''|*[!0-9]*) block_run "node-runtime" 2 "NODE_RUNTIME_INVALID: 無法解析 ${NODE_VERSION}（需要 Node >=22）" ;;
esac
if [ "$NODE_MAJOR" -lt 22 ]; then
  block_run "node-runtime" 2 "NODE_RUNTIME_INVALID: ${NODE_VERSION}（需要 Node >=22）"
fi

# 週末直接不跑（launchd 的 Weekday 已經濾過，這裡是雙保險）。測試可只覆寫星期，
# production 不設 PODCAST_TEST_DOW。
DOW="${PODCAST_TEST_DOW:-$(date +%u)}"   # 1=Mon … 7=Sun
if [ "$DOW" -gt 5 ]; then
  echo "$(log_stamp) 週末，不跑" >> "$LOG"
  write_witness "SKIPPED" "calendar" 0 "週末，不跑 producer" 0
  exit 0
fi

cd "$PODCAST_DIR" || block_run "working-directory" 1 "無法進入 $PODCAST_DIR"
echo "$(log_stamp) OFFICIAL_TRANSPORT=${PODCAST_OFFICIAL_TRANSPORT:-direct-first-with-vm-fallback}" >> "$LOG"
for source_file in tools/lib/market-fetch.mjs tools/lib/official-vm-transport.mjs tools/post-close-trigger.sh; do
  if [ -f "$source_file" ]; then
    /usr/bin/shasum -a 256 "$source_file" >> "$LOG"
  fi
done

# 窗參數：本週一 → 今天；報酬基準是上週五。只交 YYYY-MM-DD 給 datetime 算，
# 不手算 epoch，也不靠 BSD/GNU date 的相異語意。
TODAY="${PODCAST_TEST_TODAY:-$(date +%Y-%m-%d)}"

WINDOWS="$(/usr/bin/python3 - "$TODAY" <<'PY'
from datetime import date, timedelta
import sys

today = date.fromisoformat(sys.argv[1])
monday = today - timedelta(days=today.weekday())
last_friday = monday - timedelta(days=3)
print(monday.isoformat(), last_friday.isoformat())
PY
)"
WINDOW_RC=$?
if [ "$WINDOW_RC" -ne 0 ]; then
  block_run "date-window" 2 "日期窗計算失敗：TODAY=$TODAY"
fi
MONDAY="${WINDOWS%% *}"
LASTFRI="${WINDOWS##* }"

# 星期五是日曆候選，不一定是實際收盤日。只用雙市場已核實的休市對照改正，
# 不用「抓不到行情」猜休市；解析失敗時停止，不能把休市日當基期交給下游。
RESOLVED_BASELINE="$("$NODE_BIN" tools/resolve-market-baseline.mjs "$LASTFRI" 2>>"$LOG")"
BASELINE_RC=$?
if [ "$BASELINE_RC" -ne 0 ] || [ -z "$RESOLVED_BASELINE" ]; then
  block_run "date-window" 2 "無法由雙市場休市表解析行情基期：候選=$LASTFRI"
fi
LASTFRI="$RESOLVED_BASELINE"

# 排程先以 Firstory 公開 RSS 對帳已上架集數；未上架的不猜，證據不足就保留原狀。
# 對帳失敗只告警、照常收料：registry 不動時，接班只會引用更舊但確實 published 的集，
# 而真正需要「上一集已上架」的地方（週五事件來源、產業地圖 finalize）各自 fail closed 並點名缺件。
# PODCAST_TEST_TODAY 的 fixture 不碰真實網路，需測此接線時可給 fixture RSS 檔。
if [ -z "${PODCAST_TEST_TODAY:-}" ] || [ -n "${PODCAST_FIRSTORY_RSS_FILE:-}" ]; then
  RSS_SYNC_ARGS=(--write)
  if [ -n "${PODCAST_FIRSTORY_RSS_FILE:-}" ]; then
    RSS_SYNC_ARGS+=(--rss-file "$PODCAST_FIRSTORY_RSS_FILE")
  fi
  RSS_SYNC_OUTPUT="$(/usr/bin/python3 tools/sync-published-registry.py "${RSS_SYNC_ARGS[@]}" 2>&1)"
  RSS_SYNC_RC=$?
  echo "$(log_stamp) PUBLISHED_REGISTRY_SYNC rc=${RSS_SYNC_RC} ${RSS_SYNC_OUTPUT}" >> "$LOG"
  if [ "$RSS_SYNC_RC" -ne 0 ]; then
    emit_alert "Firstory RSS 上架對帳失敗（rc=${RSS_SYNC_RC}）；registry 未改、照常收料。週五若卡在「上一個 Friday 尚未證明已上架」，先重跑 tools/sync-published-registry.py --write。${RSS_SYNC_OUTPUT:0:200}"
  fi
  if [[ "$RSS_SYNC_OUTPUT" == *'PUBLISHED_REGISTRY_LAST_GOOD_WARN'* ]]; then
    RSS_LAST_GOOD_WARN="$(printf '%s\n' "$RSS_SYNC_OUTPUT" | grep -m1 'PUBLISHED_REGISTRY_LAST_GOOD_WARN')"
    RSS_LAST_GOOD_MARKER="$LOG_DIR/rss-last-good-warn-${TODAY}.notified"
    if [ ! -e "$RSS_LAST_GOOD_MARKER" ] && [ ! -L "$RSS_LAST_GOOD_MARKER" ]; then
      RSS_LAST_GOOD_MSG="Firstory RSS 存檔失敗（${TODAY}）；不影響本輪對帳，請檢查磁碟或權限。${RSS_LAST_GOOD_WARN:0:180}"
      emit_alert "$RSS_LAST_GOOD_MSG"
      if [ -n "${JCV_ROUND_ALERT_SPOOL:-}" ]; then
        /usr/bin/python3 - "$JCV_ROUND_ALERT_SPOOL" "$RSS_LAST_GOOD_MARKER" "$RSS_LAST_GOOD_MSG" <<'RSS_WARN_SPOOL_PY' >> "$LOG" 2>&1 || true
import json
import os
import stat
import sys

spool_path, marker_path, message = sys.argv[1:4]
entry = {
    "path_label": "postclose rss-last-good",
    "episode": "",
    "items": [],
    "title": "韭菜之聲｜postclose RSS 存檔失敗",
    "body": message,
}
fd = os.open(spool_path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
try:
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        raise OSError("SPOOL_NOT_REGULAR_FILE")
    os.write(fd, (json.dumps(entry, ensure_ascii=False) + "\n").encode("utf-8"))
finally:
    os.close(fd)
try:
    mfd = os.open(marker_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    os.close(mfd)
except FileExistsError:
    pass
RSS_WARN_SPOOL_PY
      fi
    fi
  fi
fi

# 正常週三／五逐集接班，在本輪 OS producer lock 內執行；不假造前集發布。
INITIALIZE_OUTPUT="$("$NODE_BIN" tools/ensure-production-episode.mjs --today "$TODAY" --write 2>&1)"
INITIALIZE_RC=$?
echo "$INITIALIZE_OUTPUT" >> "$LOG"
if [ "$INITIALIZE_RC" -ne 0 ]; then
  block_run "episode-initialization" "$INITIALIZE_RC" "下一集初始化失敗；未啟動 collector，請核對集數／日期"
fi
if [[ "$INITIALIZE_OUTPUT" == *'INITIALIZED_PREVIOUS_UNFINISHED'* ]]; then
  emit_alert "已初始化下一集；前集仍未確認發布，原狀態保留。請核對前集發布與後製，不阻擋本次收料。"
fi

# T-1 lane（週二／週四）：明天才是 active 的 air_date 時，只收盤前底並檢查，然後離開。
# 必須擋在 same-day gate 之前——`check-active-episode-date.mjs` 硬要求 air_date == TODAY，
# 先跑那支的話 T-1 永遠是 BLOCKED。
# 這條不寫 T 日 witness、不碰 recording/release；preclose collector 本身 immutable
# （已存在就印 ALREADY_EXISTS 回 0），所以同一天重跑不會換掉已凍結的盤前底。
if [ "$DOW" -eq 2 ] || [ "$DOW" -eq 4 ]; then
  PRECLOSE_LANE_OUTPUT="$(/usr/bin/python3 - "$PODCAST_DIR/episode-registry.json" "$TODAY" <<'PRECLOSE_LANE_PY'
import json
import sys
from datetime import date, timedelta
from pathlib import Path

registry = json.loads(Path(sys.argv[1]).read_text())
episode_arg = registry["active_episode"]
entry = registry["episodes"][episode_arg]
air_date = date.fromisoformat(entry["air_date"])
tomorrow = date.fromisoformat(sys.argv[2]) + timedelta(days=1)
number = int(episode_arg.removeprefix("ep"))
applicable = air_date == tomorrow and number >= 53
print(
    f"{'T_MINUS_1_PRECLOSE' if applicable else 'T_MINUS_1_NOT_APPLICABLE'}"
    f" episode={episode_arg} air_date={air_date.isoformat()} tomorrow={tomorrow.isoformat()}"
)
PRECLOSE_LANE_PY
  )"
  PRECLOSE_LANE_RC=$?
  echo "$PRECLOSE_LANE_OUTPUT" >> "$LOG"
  if [ "$PRECLOSE_LANE_RC" -ne 0 ]; then
    block_run "preclose-lane-window" 2 "T-1 preclose lane 判定失敗：TODAY=${TODAY}"
  fi
  if [ "${PRECLOSE_LANE_OUTPUT%% *}" = "T_MINUS_1_PRECLOSE" ]; then
    ACTIVE_EPISODE="${PRECLOSE_LANE_OUTPUT#*episode=}"
    ACTIVE_EPISODE="${ACTIVE_EPISODE%% *}"
    # 到期研究獨立於盤前底：即使 TPEx 收料又失敗，也要在週二點名 W04 未重排。
    # 判準由 brief builder 匯出；提醒不凍結 brief、不寫 T 日 witness，也不阻斷出卡／收料。
    if [ "$DOW" -eq 2 ] && [ "${ACTIVE_EPISODE#ep}" -ge 59 ]; then
      "$NODE_BIN" tools/check-industry-q4-due.mjs --episode "$ACTIVE_EPISODE" --today "$TODAY" >> "$LOG" 2>&1
      Q4_DUE_RC=$?
      if [ "$Q4_DUE_RC" -ne 0 ]; then
        emit_alert "T-1 產業地圖 W04 到期未完成：${ACTIVE_EPISODE} check=${Q4_DUE_RC}；請看本輪 log 的 W04_RECHECK_BLOCKED；出卡與盤前收料照常" "W04 到期未完成：${ACTIVE_EPISODE}，請看本輪盤後紀錄"
      fi
    fi
    SCORECARD_RC=0
    # 卡片先獨立處理；preclose 失敗仍保留已完成的卡，出卡失敗也繼續備料。
    if [ "$DOW" -eq 2 ]; then
      prepare_weekly_scorecard
      SCORECARD_RC=$?
    fi
    # 凍結原件不重收。collector 自己雖然會回 ALREADY_EXISTS，但「不覆寫盤前底」這件事
    # 不該只靠下游守；而且既有盤前底每一輪都要重驗——存在不等於正確。
    PRECLOSE_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.preclose.json"
    PRECLOSE_COLLECT_DISPOSITION="ran"
    PRECLOSE_COLLECT_RC=0
    if [ -f "$PRECLOSE_PATH" ]; then
      PRECLOSE_COLLECT_DISPOSITION="skipped-existing"
      echo "$(log_stamp) SKIP collect preclose：${ACTIVE_EPISODE} 盤前底已凍結，只重驗不重收" >> "$LOG"
    else
      "$NODE_BIN" tools/collect-editorial-intake.mjs --episode auto --phase preclose --week "$MONDAY" --baseline "$LASTFRI" >> "$LOG" 2>&1
      PRECLOSE_COLLECT_RC=$?
    fi
    PRECLOSE_CHECK_RC=-1
    if [ "$PRECLOSE_COLLECT_RC" -eq 0 ]; then
      "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase preclose >> "$LOG" 2>&1
      PRECLOSE_CHECK_RC=$?
    fi
    write_preclose_receipt "$PRECLOSE_COLLECT_RC" "$PRECLOSE_CHECK_RC" "$PRECLOSE_COLLECT_DISPOSITION"
    if [ "$PRECLOSE_COLLECT_RC" -ne 0 ]; then
      emit_alert "T-1 preclose lane 未完成：${ACTIVE_EPISODE} collect=${PRECLOSE_COLLECT_RC}；未寫 T 日 witness"
      exit "$PRECLOSE_COLLECT_RC"
    fi
    if [ "$PRECLOSE_CHECK_RC" -ne 0 ]; then
      emit_alert "T-1 preclose lane 未完成：${ACTIVE_EPISODE} check=${PRECLOSE_CHECK_RC}；未寫 T 日 witness"
      exit "$PRECLOSE_CHECK_RC"
    fi
    echo "$(log_stamp) T-1 preclose lane 完成：${ACTIVE_EPISODE}；未跑 recording/release，未寫 T 日 witness" >> "$LOG"
    exit "$SCORECARD_RC"
  fi
fi

# `--episode auto` 只會照 episode-registry.active_episode 跑，並不會從日期或
# Ledger 猜下一集。active 若忘了 rollover，最危險的不是明顯報錯，而是安靜地把
# 舊集 producer 再跑一次；所以日期／slot contract 必須在任何 producer 前 fail closed。
"$NODE_BIN" tools/check-active-episode-date.mjs --today "$TODAY" >> "$LOG" 2>&1
ACTIVE_EPISODE_RC=$?
if [ "$ACTIVE_EPISODE_RC" -ne 0 ]; then
  block_run \
    "episode-registry" \
    "$ACTIVE_EPISODE_RC" \
    "active episode 與 TODAY=${TODAY} 不一致；拒絕用 --episode auto 重跑舊集"
fi
ACTIVE_EPISODE="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["active_episode"])' "$PODCAST_DIR/episode-registry.json")"

# 採兩套排程較早的下一格（正式 timer 每十分鐘，15:01 首輪只有九分鐘）。
# producer.lock 隨程序釋放；全輪共用同一截止，預留 60 秒 flush 及 30 秒通知、收尾。
BUDGET="$(/usr/bin/python3 - "${PODCAST_TEST_NOW:-$STARTED_AT}" <<'BUDGET_PY'
import sys
from datetime import datetime
start = datetime.fromisoformat(sys.argv[1].replace("Z", "+00:00")).timestamp()
from zoneinfo import ZoneInfo
# 沿用同一個台北時間 18:00 末輪界線，不增加排程。
print(600 - int(start % 600) - 90, int(datetime.fromtimestamp(start, ZoneInfo("Asia/Taipei")).hour < 18))
BUDGET_PY
)" || BUDGET="0 0"
read -r RETRY_UNTIL MOPS_RESUME <<< "$BUDGET"

# 分類必須在 Friday intake、任何 collector 與任何 write_witness 之前跑完。
if [ "${ACTIVE_EPISODE#ep}" -ge 53 ]; then
  resolve_raw_first_mode
fi

# 當集已經有當日有效 witness＝這一輪是重試，不是首次交付。
# 重試一律唯讀：不重抓、不重跑 recording、不寫 witness（連 RUNNING 過場都不寫）。
# 只有 first-delivery 會掉下去走完整 raw-first 或 EP52 及更早的舊路徑。
if [ "$RAW_FIRST_MODE" != "first-delivery" ]; then
  if [ "$RAW_FIRST_MODE" = "consumed-drift" ]; then
    # staged 產出已經在了，代表 current 來源可能已被消費過。重跑 prepare 會在
    # 消費者背後把 brief 換掉，所以停在這裡等人對帳，而不是自己決定重建。
    block_retry "cowork-staged-consumed" 4 \
      "${ACTIVE_EPISODE} 已有主筆 staged 產出但 research brief 缺失；重跑 prepare 會換掉已使用的來源。已保留 witness 原 bytes，請核對 brief 與 staged 產出"
  fi

  # 重試與週三首次交付走同一個 provenance 分支（EP59 2026-09-30 事故）：首次交付已改用
  # 已驗 late-start 候選底，重試卻仍硬驗 preclose，17:00／17:30／18:00 三格都 ENOENT 停在這裡；
  # 上游 W04 解除後沒有任何排程接手建 brief，只能人工。late-start 集只驗 late-start，兩種底並存就停。
  LATE_START_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"
  # EP62 2026-10-09：週五同樣只驗 late-start（首次交付與重試走同一個 provenance 分支）。
  if [ -f "$LATE_START_PATH" ]; then
    for provenance in editorial-intake.preclose.json editorial-intake.postclose-delta.json; do
      if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ]; then
        block_retry "editorial-intake-provenance-conflict" 2 \
          "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
      fi
    done
    run_or_block_retry "editorial-intake-late-start-check" "late-start editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase late-start
  else
    run_or_block_retry "editorial-intake-preclose-check" "preclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase preclose
    run_or_block_retry "editorial-intake-postclose-check" "postclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase postclose
  fi
  if [ "$DOW" -ne 5 ]; then
    recheck_wed_canonicals run_or_block_retry
    run_or_block_retry "weekly-scorecard-data-only-verify" "每週對帳單 --data-only 驗證未通過" \
      tools/verify-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --data-only
  fi

  if [ "$RAW_FIRST_MODE" = "delivered" ]; then
    # brief 已落地（不論 receipt 是否回報 READY）：只比 brief 與 current 來源的
    # path／bytes／SHA。漂移就 BLOCK，不靜默重 prepare——重建 brief 等於把已經可能
    # 被讀過的來源作廢，receipt 沒 READY 不是「可以安全重跑 prepare」的許可證。
    run_or_block_retry "cowork-brief-recheck" \
      "已存在的 research brief 與 current 來源漂移；未重建 brief、未改 witness" \
      tools/check-cowork-brief.mjs --episode "$ACTIVE_EPISODE" --phase research --check --allow-late-preview
    if [ "$RAW_FIRST_PARTIAL_RESEARCH" = "1" ]; then
      echo "$(log_stamp) RETRY_NOOP ${ACTIVE_EPISODE}：PARTIAL_RESEARCH_ONLY（只交研究，非錄音／發布就緒）唯讀重驗全過；未重抓、未改 witness、未重跑 prepare" >> "$LOG"
    else
      echo "$(log_stamp) RETRY_NOOP ${ACTIVE_EPISODE}：唯讀重驗全過；未重抓、未改 witness、未重跑 prepare" >> "$LOG"
    fi
  else
    # handoff-retry：brief 與 staged 均不存在，才補跑交接；保留原料與 witness。
    echo "$(log_stamp) RETRY_HANDOFF ${ACTIVE_EPISODE}：原料唯讀重驗通過，補跑 Cowork 交接；未重抓、未改 witness" >> "$LOG"
    prepare_cowork
    exit "$?"
  fi
  exit 0
fi

# Friday 首次 freeze 是 new-only。先驗 preclose，交易日未到 15:30 不宣告 route；
# 未到只留 DEFERRED witness，任何 producer 都不跑。15:30 快照只代表當時已取到的
# 官方兩市場收盤資料與 MOPS/IR as-of，不會因同日較晚、但與候選主線無關的法說拖延。
# snapshot as-of 後的 IR 不在 canonical 內；episode research 必須依 delta 的
# pending_after_snapshot／required_rechecks 人工重驗。17:30 只重試 15:30 建立失敗，
# 不補寫已成功凍結的 canonical，只有未成功凍結的暫時性失敗才在本輪等待。
# EP62 2026-10-09（國慶補假週五）：T−1 沒建 preclose 時，週五同樣只認已驗 late-start 候選底，
# 與週三同一個互斥規則；late-start 由 check-editorial-intake 依雙市場休市表驗收。
FRIDAY_LATE_START_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"
if [ "$DOW" -eq 5 ] && [ -f "$FRIDAY_LATE_START_PATH" ]; then
  for provenance in editorial-intake.preclose.json editorial-intake.postclose-delta.json; do
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ]; then
      block_run "editorial-intake-provenance-conflict" 2 \
        "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
    fi
  done
  declare_friday_route
  run_or_block "editorial-intake-late-start-check" "late-start editorial intake checker 未通過" \
    tools/check-editorial-intake.mjs auto --phase late-start
  RECORDING_READY_MESSAGE="錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）"
  echo "$(log_stamp) SKIP preclose/postclose：${ACTIVE_EPISODE} 週五使用已驗 late-start 候選底" >> "$LOG"
elif [ "$DOW" -eq 5 ]; then
  # 保留盤前底預檢；到點後先宣告圖卡路由，再處理預檢失敗，不讓收料缺件吃掉宣告。
  "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase preclose >> "$LOG" 2>&1
  PRECLOSE_RC=$?

  # 與行情基期共用同一張休市表。查表失敗不可當成開市。
  RESOLVED_TODAY="$("$NODE_BIN" tools/resolve-market-baseline.mjs "$TODAY" 2>>"$LOG")"
  if [ "$?" -ne 0 ] || [ -z "$RESOLVED_TODAY" ]; then
    block_run "date-window" 2 "無法由休市表解析週五交易日：$TODAY"
  fi
  CLOSURE_LAST_COMPLETE=""
  if [ "$RESOLVED_TODAY" != "$TODAY" ]; then
    CLOSURE_LAST_COMPLETE="$RESOLVED_TODAY"
  fi
  POSTCLOSE_WINDOW_OUTPUT="$(/usr/bin/python3 - \
    "$PODCAST_DIR/episode-registry.json" \
    "$PODCAST_DIR" \
    "${PODCAST_TEST_NOW:-}" \
    "$CLOSURE_LAST_COMPLETE" <<'PY'
import json
import sys
from datetime import date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

registry_path = Path(sys.argv[1])
podcast_dir = Path(sys.argv[2])
test_now = sys.argv[3]
last_complete_session = sys.argv[4]
taipei = ZoneInfo("Asia/Taipei")

try:
    registry = json.loads(registry_path.read_text())
    episode_arg = registry["active_episode"]
    entry = registry["episodes"][episode_arg]
    air_date = date.fromisoformat(entry["air_date"])
    if entry["slot_type"] != "fri":
        raise ValueError(f"active episode slot 必須是 fri，收到 {entry['slot_type']}")
    now = datetime.fromisoformat(test_now) if test_now else datetime.now(taipei)
    if now.tzinfo is None:
        raise ValueError("now 必須含時區")
    now = now.astimezone(taipei)
    if now.date() != air_date:
        raise ValueError(f"now Asia/Taipei 日期 {now.date().isoformat()} 與 air_date {air_date.isoformat()} 不一致")

    if last_complete_session:
        last_complete = date.fromisoformat(last_complete_session)
        if last_complete >= air_date:
            raise ValueError("休市日最後完整交易日必須早於 air_date")
    not_before = datetime.combine(air_date, time(0, 0) if last_complete_session else time(15, 30), taipei)
    now_text = now.isoformat(timespec="seconds")
    not_before_text = not_before.isoformat(timespec="seconds")
    if now < not_before:
        print(
            f"POST_CLOSE_INTAKE_DEFERRED episode={episode_arg} now={now_text}"
            f" not_before={not_before_text} reason={'confirmed_market_closure' if last_complete_session else 'friday_floor_15:30'}"
        )
        sys.exit(3)
    retry = now >= datetime.combine(air_date, time(17, 30), taipei)
    canonical = podcast_dir / episode_arg / "editorial-intake.postclose-delta.json"
    print(
        f"POST_CLOSE_INTAKE_WINDOW_READY episode={episode_arg} now={now_text}"
        f" not_before={not_before_text} attempt={'retry' if retry else 'first'}"
        f" canonical_exists={'true' if canonical.is_file() else 'false'}"
    )
except Exception as error:
    print(f"POST_CLOSE_INTAKE_WINDOW_BLOCKED {error}", file=sys.stderr)
    sys.exit(2)
PY
  )"
  POSTCLOSE_WINDOW_RC=$?
  echo "$POSTCLOSE_WINDOW_OUTPUT" >> "$LOG"
  if [ "$POSTCLOSE_WINDOW_RC" -eq 0 ]; then
    declare_friday_route
  fi
  if [ "$PRECLOSE_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-preclose-check" \
      "$PRECLOSE_RC" \
      "preclose editorial intake checker 未通過（exit ${PRECLOSE_RC}）；不得建立 new-only postclose snapshot"
  fi
  if [ "$POSTCLOSE_WINDOW_RC" -eq 3 ]; then
    defer_run "editorial-intake-postclose-not-before" "$POSTCLOSE_WINDOW_OUTPUT"
  fi
  if [ "$POSTCLOSE_WINDOW_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-window" \
      "$POSTCLOSE_WINDOW_RC" \
      "$POSTCLOSE_WINDOW_OUTPUT"
  fi

  # 已凍結原料一律重驗、不重收；EP53+ 若在交接前的 recording/config 步驟
  # 失敗，可續做剩下工序。不能把「原料存在」誤認成「整條產線已完成」。
  if [[ "$POSTCLOSE_WINDOW_OUTPUT" == *"canonical_exists=true"* ]]; then
    ACTIVE_EPISODE="${POSTCLOSE_WINDOW_OUTPUT#*episode=}"
    ACTIVE_EPISODE="${ACTIVE_EPISODE%% *}"
    "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase postclose >> "$LOG" 2>&1
    POSTCLOSE_CHECK_RC=$?
    if [ "$POSTCLOSE_CHECK_RC" -ne 0 ]; then
      block_run \
        "editorial-intake-postclose-check" \
        "$POSTCLOSE_CHECK_RC" \
        "已凍結 postclose editorial intake checker 未通過（exit ${POSTCLOSE_CHECK_RC}）；未宣稱 READY"
    fi
    "$NODE_BIN" tools/check-post-close-witness.mjs --check --episode "$ACTIVE_EPISODE" >> "$LOG" 2>&1
    POSTCLOSE_WITNESS_RC=$?
    if [ "$POSTCLOSE_WITNESS_RC" -ne 0 ]; then
      if [ "${ACTIVE_EPISODE#ep}" -ge 53 ] \
        && [ "$RAW_FIRST_MODE" = "first-delivery" ] \
        && [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ] \
        && [ ! -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ] \
        && [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] \
        && [ ! -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
        echo "$(log_stamp) RESUME_AFTER_RAW ${ACTIVE_EPISODE}：原料已驗、不重收；續跑 recording/evaluation/交接，未宣稱 READY" >> "$LOG"
        RECORDING_READY_MESSAGE="錄音資料與已凍結 postclose editorial intake 已就緒"
        raw_first_handoff
      fi
      block_run \
        "post-close-ready-witness" \
        "$POSTCLOSE_WITNESS_RC" \
        "15:30 canonical 已存在，但錄音 READY witness 缺失或不合法（exit ${POSTCLOSE_WITNESS_RC}）；17:30 不得靜默跳過"
    fi
    echo "$(log_stamp) 17:30 retry SKIP：15:30 canonical 與 READY witness 已通過 checker；保留 witness bytes，不補寫 as-of 後 IR" >> "$LOG"
    prepare_cowork
    exit "$?"
  fi

  # research authoring 與 recording 都會消費 postclose delta，所以 Friday 必須先
  # collect → check，再允許任何 recording producer。TWSE／TPEx freshness 或 MOPS
  # source coverage 任一不足都由 collector/checker 非零擋下，不拿半套資料宣稱 READY。
  collect_postclose editorial-intake-postclose-collect tools/collect-editorial-intake.mjs \
    --episode auto \
    --phase postclose \
    --week "$MONDAY" \
    --baseline "$LASTFRI"
  POSTCLOSE_COLLECT_RC=$?
  if [ "$POSTCLOSE_COLLECT_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-collect" \
      "$POSTCLOSE_COLLECT_RC" \
      "postclose editorial intake 建立失敗（exit ${POSTCLOSE_COLLECT_RC}）；未宣稱 READY"
  fi

  "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase postclose >> "$LOG" 2>&1
  POSTCLOSE_CHECK_RC=$?
  if [ "$POSTCLOSE_CHECK_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-check" \
      "$POSTCLOSE_CHECK_RC" \
      "postclose editorial intake checker 未通過（exit ${POSTCLOSE_CHECK_RC}）；未宣稱 READY"
  fi
  RECORDING_READY_MESSAGE="錄音資料與 postclose editorial intake 已就緒"
fi

write_witness "RUNNING" "preflight" 0 "Node runtime、active episode 與 Friday intake window 驗證完成" 0

# EP53 起走 raw-first：原料齊了就寫 witness 交接；release／出圖另線平行，不擋研究。
# `raw_first_handoff` 一定會自己 exit，不會掉回下面的舊順序。
# EP52 及更早保留原本的 release-first 路徑（pilot 不由排程追溯重建）。
if [ "${ACTIVE_EPISODE#ep}" -ge 53 ]; then
  raw_first_handoff
fi

# Wednesday 沿用既有錄音順序；Friday 只有在 postclose collect/check 都通過後才到這裡。
# release 線的圖卡／排行／完整資料即使紅，也不能再延後錄音。
# slot 只由 episode-registry.json 決定，不由 launcher 猜。
"$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
DRY=$?
if [ "$DRY" -ne 0 ]; then
  block_run "recording-dry-run" "$DRY" "run-slot recording dry-run 失敗（exit ${DRY}）"
fi

"$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
RECORDING_RC=$?

# recording 真正 BLOCKED／CLI error 時立刻停止；不能先花時間跑 release 才告警。
# REVIEW_REQUIRED=3 是既有「資料已產、等人審稿」語意，可以繼續 best-effort release。
if [ "$RECORDING_RC" -ne 0 ] && [ "$RECORDING_RC" -ne 3 ]; then
  block_run "recording-producer" "$RECORDING_RC" "run-slot recording lane 未完成（exit ${RECORDING_RC}）；release/evaluation 未執行"
fi

# Release 是 best-effort。plan/config/producer 紅只留 witness，不通知、不讓 launcher 非零。
"$NODE_BIN" tools/run-slot.mjs --episode auto --lane release --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
RELEASE_DRY_RC=$?
if [ "$RELEASE_DRY_RC" -eq 0 ]; then
  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane release --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  RELEASE_RC=$?
else
  RELEASE_RC=$RELEASE_SKIPPED_AFTER_DRY_RUN_RC
  echo "$(log_stamp) release actual 已跳過：dry-run exit=${RELEASE_DRY_RC} sentinel=${RELEASE_RC}" >> "$LOG"
fi

# Evaluation 獨立 discover canonical finalizations，不能被任一 producer lane 吃掉。
# 同一固定入口自動 discover→collect→settle→report→check。
# 路徑全部由 tool 決定，scheduler 不接受人工 envelope 或任意 artifact path。
"$NODE_BIN" tools/strategy-evaluation-loop.mjs --as-of "$TODAY" >> "$LOG" 2>&1
EVALUATION_RC=$?

echo "$(log_stamp) post-close trigger 結束 exit=0" >> "$LOG"
if [ "$RELEASE_DRY_RC" -ne 0 ] || { [ "$RELEASE_RC" -ne 0 ] && [ "$RELEASE_RC" -ne 3 ]; } || [ "$EVALUATION_RC" -ne 0 ]; then
  write_witness \
    "RECORDING_DATA_READY_RELEASE_BLOCKED" \
    "release-best-effort" \
    0 \
    "${RECORDING_READY_MESSAGE}；release dry-run exit ${RELEASE_DRY_RC}、release actual exit ${RELEASE_RC}（${RELEASE_RC}=${RELEASE_SKIPPED_AFTER_DRY_RUN_RC} 時代表 dry-run 紅後未執行）、strategy evaluation exit ${EVALUATION_RC}" \
    0
else
  write_witness "READY" "complete" 0 "${RECORDING_READY_MESSAGE}；release producer 完成，strategy evaluation exit 0" 0
fi
prepare_cowork
exit "$?"
