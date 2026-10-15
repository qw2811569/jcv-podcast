SUBJECT_SHA256=f2825531381e697402ff7e6062d6c3f8eedbf749b7d2d7c61e28490110e38b5b
（開工和交稿前各算一次，兩次都相同。全程只讀，沒改任何檔。）

VERDICT=ACCEPT
BLOCKERS=0

**新條目逐項核對**
1. **上輪我提的 P1（root 沒有來源檔）：已解。** 現在只有三個工具讀 `published-audio-source.json`：builder、`voice-lexicon-candidates.py`、`build-transcript-reading-projection.mjs`。voice 看到這個檔就排除整集（88–89 行）；reading projection 只驗 episode 和 kind（56–59 行）；builder 第 379 行把它的路徑寫進 md。三個都只看 ep 目錄有沒有這個檔，不管檔裡的 `path` 指向 job 還是 ep。所以只要照規格把同 bytes 的副本放進 ep 目錄，三個讀者都會恢復正常。§9 第 12 條也補了負例。
2. **新集靠前綴辨認：成立。** `selectTranscript` 只要求 `selected_by` 非空（251、288 行），新前綴寫得進去。現有兩份歷史收據寫的是 `codex`、`Claude`，不會撞到。
3. **續接不會卡死：成立。** 呼叫 `readTranscriptAuthority` 的只有 5 處：`selectTranscript`、CLI，以及 brief 的 `episodeActualTranscript`（另外兩個 brief 函式也是經它呼叫）。所以 brief 只要換掉 710 行一處就全部涵蓋。選定工具繼續用原本的核心讀法，續接就不會被新檢查擋住。
4. **審閱證據欄位：一致。** 中斷續接時，現有程式只比對證據的 path（256 行）。journal 多存 SHA，比現有程式更嚴，不衝突。

**Codex 最強反證**：舊的 `readAuthority` 只驗選定的 bytes，不重驗收據。這輪新增的新集檢查、加上前綴辨認，正好補上這個缺口，所以這點已關閉。

**P2（不擋簽收；照改要重簽）**
- **P2-a：人可以直接跑 CLI 繞過前綴。** brief 在沒選定時的錯誤訊息（716–720 行），叫人直接執行 `select-prior-transcript.mjs --by <實際選擇者>`。工程 owner 收到 pending 通知後很可能照做，結果新集被選成沒有前綴的版本，之後一律被當成舊集，新集檢查等於沒開。最小修文：「新集 root receipt 在 COMMITTED 時要帶 build-id；consumer 只要看到 build-id 或前綴其中一個，就走嚴格檢查；兩者不一致就 REPAIR_REQUIRED。新集的錯誤訊息改指向 parent 的人工流程。」
- **P2-b：同一狀態有兩種說法。** 第 300 行說，正在選定中 brief 維持 pending；第 304 行說，缺 sidecar 就 REPAIR_REQUIRED。建議改成：journal 在 SELECTING 時回 PENDING（仍然擋下）；其他缺件才 REPAIR_REQUIRED。
- **P2-c：voice 每次會重跑歷史集。** 如果 commit 之後 root 的來源檔被刪，該集就會被重新納入，廣告詞又算進奎叔用詞。建議 §9 加一條負例：檔案被刪或內容漂移時，該集 EXCLUDED 並記 GAP。

**MCP**：用的是 native codebase-memory-mcp，不是 cli。project `podcast-runtime-review`，generation `2026-10-07T14:05:35Z`，fast 模式，188 檔沒有索引。實跑順序：`index_status` → `search_graph` → `trace_path(readTranscriptAuthority, inbound, 2)`（得到 5 個 caller）→ `check_index_coverage`（13 個路徑）。brief 是 metadata_changed，所以改讀當版 source。我另外對全 repo 用 grep 補查，沒有發現其他讀者；但 grep 不算完整證明。

這份只代表 Claude 的設計判定，不代 Codex 或 Pi 簽。還沒實作、沒部署，也不代表帳單零新增已驗證。
