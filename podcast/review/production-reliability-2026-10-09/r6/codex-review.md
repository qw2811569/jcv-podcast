SUBJECT_SHA256=f2825531381e697402ff7e6062d6c3f8eedbf749b7d2d7c61e28490110e38b5b
VERDICT=ACCEPT
BLOCKERS=0

已完整讀取本版 subject，前後實算 SHA 一致，並互讀 R5 Claude／Codex 原文。本輪接受修訂，只代表 Codex 的設計簽字，不代對方共同簽收。

- **P1-CLAUDE-R5-01 關閉。** 原碼確認 voice 依 root metadata 排除整集，reading projection 也從 root 讀來源，builder 的 MD 引用同一路徑。§12.1 將 metadata 納為第六件必要產物，以 exclusive create 安裝同 bytes／SHA，既存不同版停止；§9 補廣告排除、來源標示與引用負例。這直接閉合 Claude 最強反證，公開音檔仍保留非母帶身分。
- **新 job 分類疑點關閉。** reserved selected_by 前綴保存於既有 v1 selection，不再依 journal 是否存在判斷。合法或畸形前綴均走嚴格檢查，缺 job 證據不得降級 legacy；人工 fallback 同樣標記。前綴只作路由，實際身分仍由 launcher／人工證據確認，沒有把字串當獨立審閱證明。
- **bootstrap 循環關閉。** 現行 selector 的 orphan 續接需要 core readback；本版保留此內部路徑，parent 補齊 sidecar、標 READY 後，再經 consumer helper 最終確認。brief／實錄 resolver／自動公開同步改走 helper，且禁止退回 core 放行，兼顧續接與下游守門。
- **聽校真值成立。** 機器 exact journal 固定 null，不觸發 human_reviewed；真正人工聽校保存實際 evidence path／SHA，符合現有人工參數與同 SHA 證據契約。

殘餘 P2＝0，無最小修文要求。未實作本身不構成本輪設計 blocker。

實跑 native MCP：index_status→search_graph／trace_path→check_index_coverage→定點 source，另用 get_code_snippet；project＝podcast-runtime-review，generation＝2026-10-07T14:05:35Z。brief 為 metadata_changed，已讀 current 原碼；其餘實際依據路徑 metadata_match。fast 排除 188 檔，不據此作全 repo 否定；未以 CLI 冒充 MCP 證據。

全程只讀，未改檔、部署、製作、讀憑證、刷新 index 或再派模型；本簽字不代表正式可運行或零新增帳單已驗。

