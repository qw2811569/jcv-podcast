#!/usr/bin/env bash
# 把資料誠實 preamble 黏在 brief 最前面。四條派工路徑共用：
#   launch-codex.sh / launch-qwen.sh / launch-gemini.sh / bridge-remote-dispatch.sh
#
# 為何存在：AGENTS.md 只有 Codex CLI 會自動載入；Qwen 與 Gemini 的派工路徑
# 純粹只 cat brief，那五條規則從來到不了它們眼前。2026-07-27 之前 AGENTS.md
# 與 agent-data-integrity-preamble.md 兩處都宣稱「launch script 會自動注入」，
# 但四條路徑都沒有任何 prepend 的 code —— 宣稱有硬 gate 實際沒有，比沒寫更危險
# （memory feedback_gate_without_teeth_stays_toothless /
#   feedback_fake_honesty_signal_worse_than_none）。
#
# 全文：docs/decisions/2026-07-27-agent-brief-preamble-injection.md

# preamble 首行的識別字串。用來擋重複注入（brief 已自帶 preamble 時不再疊一份）。
AGENT_BRIEF_PREAMBLE_MARKER='全 agent 資料誠實鐵律'

_agent_brief_preamble_path() {
  local lib_dir
  lib_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  printf '%s/agent-data-integrity-preamble.md' "$lib_dir"
}

# stdout: preamble 全文。
# 找不到／讀不到 preamble 檔 = fail-closed（return 3），不靜默略過。
# 靜默略過會退回 2026-07-27 之前的狀態：文件說有 gate、實際沒注入。
emit_agent_brief_preamble() {
  local preamble
  preamble="$(_agent_brief_preamble_path)"
  if [[ ! -r "$preamble" ]]; then
    echo "compose-agent-brief: 讀不到 $preamble" >&2
    echo "compose-agent-brief: 資料誠實 preamble 缺檔，拒絕派工（fail-closed）" >&2
    return 3
  fi
  cat "$preamble"
}

# compose_agent_brief_text <brief 內文> → stdout
compose_agent_brief_text() {
  local body="${1-}"
  local preamble shared_root loader
  preamble="$(emit_agent_brief_preamble)" || return $?
  shared_root="${JCV_SHARED_CONTEXT_ROOT:-${HOME}/.config/jcv-development}"
  if [[ -e "$shared_root" || -n "${JCV_SHARED_CONTEXT_ROOT:-}" || -f "${HOME}/.config/jcv-shared-context-required" ]]; then
    loader="$shared_root/shared-context.py"
    if [[ ! -r "$loader" ]]; then
      echo 'compose-agent-brief: shared context loader 缺檔；fail-closed，provider 不啟動' >&2
      return 3
    fi
    printf '%s' "$body" | python3 "$loader" --root "$shared_root" compose --preamble "$(_agent_brief_preamble_path)"
    return ${PIPESTATUS[1]}
  fi
  # 未安裝共用 profile 的 portable clone 保留原入口；其 repo 規則要求 VM 操作前先配置共用資料。
  if [[ "$body" == "$preamble" || "$body" == "$preamble"$'\n'* ]]; then
    printf '%s' "$body"
    return 0
  fi
  printf '%s\n' "$preamble"
  printf '%s' "$body"
}

# compose_agent_brief_file <brief 檔路徑> → stdout
compose_agent_brief_file() {
  local file="${1-}"
  local body
  body="$(cat "$file")" || return $?
  compose_agent_brief_text "$body"
}
