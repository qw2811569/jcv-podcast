SUBJECT_SHA256=2e33523da24dec3250527d170c955a98d63110d07b102ed4df0f410f3033cc7f（開工和交稿前各算一次，兩次相同；全程只讀）
VERDICT=ACCEPT
BLOCKERS=0
P2=1

**三項 closure**

- **P2-a 已關。** 實際檢查 receipt 的程式（`transcriptReceiptFor`，transcript-authority.mjs:57-67）只驗 `schema_version`、`episode`、`review_status` 和 `outputs`，不會拒絕多出來的欄位。所以新增 `producer_job` 不會讓舊讀者壞掉。
  - 選定的時候，收據 SHA 會凍結進 `provenance`，事後仍查得到 stamp。
  - 如果 stamp 連同收據一起被刪，pin 的 cutover 集數還能接住。
  - brief 第 720-721 行目前確實叫人直接跑 bare CLI。規格已明寫要改指 parent。
  - bare CLI 誤選之後只能停下、交給 rebind 另案處理。結果是擋住而不是誤放行，所以不算缺口。
- **P2-b 已關。** 第 301、305、311 行和 §9 #13 的寫法現在一致：pending 跟 repair 都會擋下，deadline 也照常提醒。
- **core bootstrap 成立。** 現有 orphan 續接只比對 evidence path，機器審閱固定填 null，不會衝突。核心讀回不回傳 `selected_by`，consumer helper 要在同一個 lib 另外讀 selection，做得到。

**殘餘 P2（不擋簽收）：ep52 被刪來源檔後會重新算進語料**

- 規格說用「既有 transcript receipt 的 public binding」來認出公開集，但實際只有 ep61 有收據。ep52／53／57／60 有 `published-audio-source.json`，卻沒有收據。
- 其中 ep52 有 `draft.md` 加逐字稿，本來就在 voice 預設語料裡，現在只靠那個來源檔把它排除。
- **影響：** 這個來源檔一旦遺失（例如正式 release 打包時漏帶），ep52 的上架廣告詞就會被算進主持人用詞候選。
- **最小修文：** R03／cutover 把「已知公開集」清單（ep 加 metadata SHA）凍結進 release 釘住的設定。清單上的集數缺件或內容漂移，就 EXCLUDED 加 GAP。逐字稿 md 裡有 `published-audio-source.json` 引用行的，也當公開標記。

**MCP：** 用 native codebase-memory-mcp，沒有可同服務的 CLI。project `podcast-runtime-review`，generation `2026-10-07T14:05:35Z`，fast 模式，188 檔沒有索引，所以不能拿來證明全 repo 沒有其他讀者。

- 實跑順序：`index_status` → `search_graph` → `trace_path`（`readTranscriptAuthority` 有 5 個 caller，`transcriptReceiptFor` 有 6 個 caller）→ `check_index_coverage`。
- brief 是 metadata_changed，所以改讀當版 source。另外查了 voice 和 builder 的原檔，以及真實的 ep 收據。我猜的 `lib/transcript-receipt.mjs` 這個路徑不存在。

這份只代表 Claude 的設計判定，不代 Codex 或 Pi 簽。還沒實作、沒部署，零新增帳單也還沒驗證。
