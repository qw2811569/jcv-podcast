SUBJECT_SHA256=5b86189aeeb4abe5f46a3b6209c7a2f9cfbbf2f8caed31ce7a739f9da835b8cb
（開頭、結尾各實算一次，都跟指定值相同。共用環境 rev5 check PASS，host 是 jcv-code-dev。全程只讀，沒有改任何檔。）

VERDICT=REVISE
BLOCKERS=1

## 本輪修訂逐項核對

- **Codex P1-CODEX-R4-01（builder 讀 job 來源）：已解。** §12.1 新增 `--job-manifest` 入口，只讀 job root、不回頭讀 root 舊來源，舊入口 `--audio` 只收 ep 目錄的限制照舊（builder 41–45），缺 metadata 就 REPAIR_REQUIRED。§9 第 11 條也補了 Codex 要的三種負例，不再有異議。
- **Claude P2-2（續接前先存參數）：已解。** 中斷補完時，authority 會逐項比對 path、SHA、`reason.trim()`、selected_by、review_evidence（authority 254–256）。§12.1 要求呼叫 CLI 前先把這組參數存進 journal，剛好對上。
- **Claude P2-3（下集 brief 每次重驗）：已解。** 實際消費者是 `build-cowork-brief` 的 `episodeActualTranscript`（710–715），它只呼叫 `readTranscriptAuthority`，不重驗收據。所以收據的守門必須接在這裡，這輪規格有寫。
- **root receipt 跟舊 authority 不衝突。** authority 只認收據的 schema、episode、asr_draft，以及 outputs 的 path 加 SHA（authority 62–78），不檢查來源路徑。所以來源寫成 job 路徑也不會被判錯。

## P1-CLAUDE-R5-01：job 的來源檔沒交給 root 的舊讀者

照現在的規格，首次升格只放五個檔到 ep 目錄（§12.1 第 284 行）。`published-audio-source.json`，也就是記錄廣告位置的那個檔，只留在 job 裡。但目前還有三個地方只看 ep 目錄：

1. `voice-lexicon-candidates.py`（81–89、107–112）：ep 目錄有這個檔，就把整集排除，理由是「上架音檔可能含廣告」。檔不在，整集就會被拿去分析主持人用詞。§12.1 又安排 voice 在 COMMITTED 後自動跑。EP61 上架檔開頭就有 27.44 秒的台灣運彩廣告，這類廣告詞會被悄悄算成奎叔的用詞候選。
2. `build-transcript-reading-projection.mjs`（144–145）：讀不到這個檔，就把來源標成「來源音檔身分未確認」。
3. builder 第 379 行把 `見 ${ep}/published-audio-source.json` 寫死在 md 開頭。首次安裝後，這個指向會落空。

**最小修文**，接在 §12.1 第 284 行後面：

> 首次升格若root無published-audio-source，以exclusive create安裝job綁定的同bytes副本（同journal驗hash）；root已有不同版本即停止對帳。或改由voice／reading projection經job manifest讀來源。不論哪條，root舊讀者不得因來源只在job而失去廣告排除或來源標示；§9第11條加「首次無root source後跑voice，必須仍被排除」。

## 殘餘 P2（會改字，改了要重簽）

- 「歷史無 newjob journal」不能當作判斷舊集的依據。job root 如果在搬遷或還原時遺失，新集會被當成舊集，守門就直接放行。建議改用 host config 的 cutover 集數，或在 selected_by 加固定前綴並帶 build-id 來判斷；判定是新集但 job 不見了，就 REPAIR_REQUIRED。

## MCP

- 用的是 native codebase-memory-mcp，不是 cli。project podcast-runtime-review，generation 2026-10-07T14:05:35Z，fast 模式，188 檔沒有索引。
- 實際跑了：`index_status`；`check_index_coverage` 查 11 個路徑；`search_graph` 兩次；`trace_path(readTranscriptAuthority, inbound, depth2)`，得到 5 個 caller。第一次用 `readAuthority` 這個名字查，找不到。
- coverage 結果：builder、authority、selection、tiers、voice、projection、post-voice 都是 metadata_match。build-cowork-brief 是 metadata_changed，所以改讀當版 source。author 和 delivery 也是 changed，但這輪結論沒用到它們，所以沒讀。build-research-brief 是 missing。
- 188 檔沒索引，不能拿來證明全 repo 沒有其他讀者。

所有功能都還沒實作、沒部署。這份只代表 Claude 的設計判定，不代 Codex 或 Pi 簽。
