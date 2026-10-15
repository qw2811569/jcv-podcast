你是 Codex。任務：替 EP63（2026-10-14 週三，已上架）逐字稿 ASR 初稿產「錯字提案」與隔離驗證，做法完全比照 EP62：/home/chenkuichen/app/jcv-podcast/podcast/data/transcript-proofread/ep62/（先讀 HANDOFF.md、prepare-proposal.py、verify-proposal.py、proposed-fixes.json 的格式）。工作目錄 /home/chenkuichen/app/jcv-podcast/podcast。

來源：
- ASR：ep63/published-audio/asr-large-v3/ep63-firstory.srt（large-v3，Firstory 上架音檔，見 ep63/published-audio-source.json）
- 現行逐字稿：ep63/ep63-逐字稿.md（tools/build-transcript.mjs 產，套 tools/asr-fixes.json global）
- 專名參照：ep63/draft.md（錄音版口播稿，只用來辨識專有名詞）、data/stock-names.json
- 已知明顯誤聽例：「聯貿」→聯茂、「業大」→英業達（請逐句核上下文，不要全域盲換）

規則（本人界線，照 EP62）：
1. 只修 ASR 誤聽（專有名詞、股名、術語）。口誤、數字、買賣方向、語序、贅詞一律保留原樣，不照稿改寫；稿與實錄不同的地方是實錄為準。
2. 不確定的列 needs_listening，不猜；主持人臨場說法跟稿不同但聽得清楚的列 kept_as_spoken。特別注意 [25:46]–[26:17] 主持人說「緯創可以慢慢放進去慢慢買進去」「本來聯貿會第一…這週稍微改變一下看法」：這是實錄判斷，只修股名誤聽，不改語意。
3. 每條提案要有逐句來源命中（fix-evidence.json）。
4. 在 data/transcript-proofread/ep63/ 下建隔離 sandbox（比照 ep62/sandbox）跑建置器與閱讀投影驗證：句數不變、時間碼與阿拉伯數字不變、受保護檔案 SHA 不變；寫 validation-receipt.json、applied-diff.json。

只寫 data/transcript-proofread/ep63/ 底下的檔案。不要改 tools/asr-fixes.json、ep63/ 底下任何正式檔、Notion、registry、git；不要刪鎖。交付：proposed-fixes.json（episode/fixes/needs_listening/kept_as_spoken/notes）、fix-evidence.json、validation-receipt.json、applied-diff.json、HANDOFF.md（精簡交接）。
