# C03-R1 root 合版單一正向整合驗證

結果：`PASS_SYNTHETIC_POSITIVE`。這是 synthetic fixture，未簽 native／正式供料；原 N2 RED、8 refs／35 receipts 與封版獨立 review 均保留。

原 fixture 缺件：原 EP53 Wed 輕量 fixture 沒有 `data/sector-taxonomy.json`，沒有觸發正常 market-history producer；當時財務 I/O stub 也不落 material。新聞 producer 帶入的 ledger ref 因而尚未被 builder 收綁。正常橋接由 `candidateFinancialReceipts(..., market)` 讀真 producer 產出的 market-history `selection_source_refs` 完成。

本次只補正常 fixture 輸入：沿既有 build-cowork-brief constructor 保留相同 EP53、2026-09-09、ledger 與 3 份 N2 news pins；沿財務測試的 monthly/quarterly/MOPS raw schema 產 synthetic I/O 回應，沿 market-history 測試的 4 源日期 cache schema 填 10 weekdays。沒有手寫 material manifest 或 builder 允許結果。

真 tools/（含既有 schema）實體複製到 /tmp fixture，保持 source bytes，使 market-fetch 的 import.meta root 對齊；原碼已明示這是隔離 root 的既有使用方式。行情走既有 PODCAST_OFFICIAL_OFFLINE=1 cache，其他 I/O 在 fetch/socket/relay 子程序邊界回 synthetic fixture 或拒外連；未替換任何 producer、market 分支或 consumer。

前置 setup 曾因誤指不存在的 podcast/schemas 中止，當時尚未執行任何 CLI；完整 error/時刻/hash 保留在 JSON preparation_attempts。唯一正向 CLI 鏈見以下 steps。

命令：
- `actual_prepare_cli` exit 0；完整 argv/stdout/stderr 在 JSON `steps`。
- `actual_build_cowork_brief_cli` exit 0；完整 argv/stdout/stderr 在 JSON `steps`。
- `actual_author_context_consumer` exit 0；完整 argv/stdout/stderr 在 JSON `steps`。

具體斷言：
- source_copies_identical: `true`
- original_selection_all_8_refs: `true`
- selection_refs_all_bound: `true`
- ledger_bound_by_real_market_branch: `true`
- market_ledger_ref_present: `true`
- real_financial_all_3_complete: `true`
- real_market_no_gaps: `true`
- o2_v1_preserved: `true`
- pin_only_no_upstream: `true`
- original_pins_unchanged: `true`
- three_original_event_titles_reach_author: `true`
- supplemental_complete: `true`

保全：候選 10 檔未變 `true`；依賴未變 `true`；原 review/probe 未變 `true`。外部 requests=0、FinMind=0、blocked external attempts=0。

正向鏈已走通；本結果只釐清原 N2 fixture 缺件。既有七 prequery guards／N1 的 narrow acceptance 與 governed transport 限制仍按原 review 分列，不把 fixture 擴成來源已擴充或今日正式資料已備妥。

JSON 保留 exact source/dependency SHA、原 review 前後 SHA、完整 producer/brief/context、8 refs 的逐一綁定、raw/cache input hashes、I/O guard 與可重跑腳本。未 Git、未修改候選、未新增負例／修正／派工。

封版 N2 精確對照：3 份 news pins 的 raw SHA、全部 8 個 context ref path/SHA/bytes 與原 RED 完全一致；原 35 receipts 未覆寫。本次正常 producer 實際寫出後，brief 有 91 receipts，ledger 綁為 `research_market_context_2`，SHA `5ed4130fc1f21f91603bb20e16c6749994832a5c7e0b63906b0b21a66477275e`、179 bytes。對照只讀既存 JSON，沒有再執行一次驗證。這將原 context 斷點定位為輕量 fixture 漏正常 market 原料，沒有 source 修正。
