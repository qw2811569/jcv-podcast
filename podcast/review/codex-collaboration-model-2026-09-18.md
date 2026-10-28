# 2026-09-18 協作模型指定

本人指定：明天需要 Codex 啟動協作／sub-agent 時，明確使用

- model: `gpt-5.6-luna`
- reasoning effort: `xhigh`（介面對應「極高」）

這個指定適用於 Codex 的協作呼叫；`collaboration.spawn_agent` 會顯式傳入，且本機 Codex CLI 的預設 `~/.codex/config.toml` 也已同步為 `model = "gpt-5.6-luna"`、`model_reasoning_effort = "xhigh"`，不依賴當前對話模型的記憶。

週五 Podcast 主筆是另一條流程，仍由本機 Claude Code CLI 使用 `CLAUDE_MODEL=claude-opus-5`。Codex 的 `gpt-5.6-luna/xhigh` 只用於跨模型反證、整合與必要的 bounded review，不取代 Claude 主筆，也不改 Cowork 的週三分工。

明天每次建立協作 agent 前，先在 commentary 回報「gpt-5.6-luna / xhigh」，並在交付收據記錄實際 agent model／reasoning effort；若平台不接受該 override，立即如實回報，不假稱已使用。若環境變數 `CODEX_MODEL` 額外覆蓋預設，先檢查並以明確的 `gpt-5.6-luna` 覆蓋。
