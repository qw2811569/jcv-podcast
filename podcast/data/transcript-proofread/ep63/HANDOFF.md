# EP63 ASR 錯字提案交接

- 任務：EP63（2026-10-14(Wed)，已上架）ASR 文字錯字提案及隔離驗證，比照 EP62；只寫本目錄。
- 最終提案：`proposed-fixes.json`，49 條／72 次原 SRT 字面命中；78 項 `needs_listening`、30 項 `kept_as_spoken`。逐句證據與專名參照在 `fix-evidence.json`。
- 出處：`ep63/published-audio/asr-large-v3/ep63-firstory.srt`、`ep63/published-audio-source.json`、現行正式逐字稿與 timing、`ep63/draft.md`、`data/stock-names.json`。稿只辨識專名，不覆寫實錄；來源 SHA 在收據／保護清冊。
- 隔離驗證 PASS：`validation-receipt.json`；真建置器及閱讀投影各 write／check 通過，574 → 574 句、68 句局部替換，時間碼、cue 身分、阿拉伯數字及正負號／百分號不變，737 個受保護檔案 SHA 與正式 EP63／tools 檔案清冊不變。全文差異見 `applied-diff.json`；副本在 `sandbox/ep63/`。
- 本人界線：數字、買賣方向、口誤、語序、贅詞與自我更正不改。[25:46]–[26:17] 的緯創慢慢買進、聯茂本來第一而這週改看法全部保留，僅聯貿→聯茂；收據含該窗口逐句驗證。加碼光寶科等臨場交易披露保留。
- Pi 唯讀複核：threadId `6957fb1f-a044-4fe1-a8a6-7b2a13bc6875`，原回應在 `pi-review-initial.json`／`pi-review-final.json`。採納「本月→本業」可能改期間口徑的反證，撤出 fixes 改待回聽；補列 1336億待回聽。最終回應「採納最終提案；前次兩點風險已解決」，未見新增實質越界缺口。同模型補充複核，不算獨立跨模型簽字或主責驗收。
- 限制：未播放／人工聽校音檔，PASS 只指隔離建置與投影，不是逐字稿定稿。正式 md 的 header 尚有廣告待辨識字樣，current sidecar 已寫無插播；sandbox header 依 current sidecar 產生，正文 baseline 與正式稿一致，差異在收據，未修改正式稿。副本附帶詞庫候選因缺歷史成對稿件為 GAP，與本次建置／投影驗證分開。
- 未完／下一步：由整合主責審查提案，回聽 78 項疑點。正式套用、重建或同步另需明確授權；本輪未寫正式檔、Notion、registry 或 git，未刪鎖。重跑入口為本目錄 `verify-proposal.py`；`prepare-proposal.py` 建立副本時拒絕覆寫既有 sandbox。
