SUBJECT_SHA256=cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2（開工和交稿前各算一次，兩次相同。全程只讀）
VERDICT=ACCEPT
BLOCKERS=0
P2=0

**我在 r7 留的那條 P2（ep52 等沒有收據）已關。**

- **實查結果和父層一致。** 有 `published-audio-source.json` 的是 ep52、53、57、60、61。有 transcript receipt 的只有 ep59 和 ep61。ep59 的收據綁的是 `ep59/ep59.mp3`（cli_audio），不是公開來源。所以光靠收據，本來就認不出 ep52 是公開集。
- **現行 voice 只看檔案在不在。** `voice-lexicon-candidates.py:88` 只檢查 metadata 檔存不存在。r8 新增 inventory，就是一份釘進 release 的「集數＋SHA」清單。這樣 metadata 被漏搬時，ep52 仍算公開集，會被排除。
- **三層保護各管一段：**
  - inventory 管 cutover 前的歷史集。
  - `build-transcript.mjs:379` 在有 metadata 時會寫 md 引用行，五集實檔都有這一行。
  - cutover 後的新集走 stamp 加 pinned 集數的 guard。
- **最關鍵的反例也接得住。** metadata 遺失後，如果有人用舊 builder 重跑，md 引用行和 ep61 收據裡的公開綁定會一起消失，只剩 inventory 能擋。這正是它必須釘進 release、不能留在可改 root 的原因。

**對 Codex r7 的反證：** Codex 說「既有 public binding 可識別公開集」，實檔只有 ep61 成立。r8 改用 inventory，不再依賴這個前提，算閉合。

**實作提醒（不計 P2）：** 新的公開集本來就會被排除，所以 voice 對目標集固定回 status GAP。實作時要用不同 reason 分開「正常公開排除」和「metadata 缺件／drift 異常」，不然每週都會誤報。

**MCP：** 用 native codebase-memory-mcp，project `podcast-runtime-review`，generation `2026-10-07T14:05:35Z`。索引是 fast 模式，188 檔沒進索引，所以不能拿來證明全 repo 沒有其他讀者。

- 實跑順序：`index_status` → `search_graph` → `trace_path`（`collect` 有 2 個 caller）→ `check_index_coverage`（5 個 path 都是 metadata_match）→ 定點讀原件。
- CLI 只確認 `~/.local/bin/codebase-memory-mcp` 存在，沒驗證它和 MCP 是同一個服務。

這份只代表 Claude 的設計簽字。還沒實作、沒部署，inventory 也還沒真的建出來，零新增帳單同樣沒驗證。
