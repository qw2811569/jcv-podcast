# 10/13 早版預演計畫（P3）

時點：P4 16:50 寫 `/home/chenkuichen/.local/share/jcv-imap-monitor/early-20261013.json` 後（或 15:15 後自行 latest）。

1. 讀 P4 檔的 releaseId／packetSha256／marketTradeDate；marketTradeDate≠2026-10-13 即四時段都失敗，記錄並停。
2. 真 reader 唯讀 prefetch（不 freeze 真集）：
   `node podcast/tools/prepare-industry-map.mjs --episode ep00-imap-dryrun --mode prefetch --expected-date 2026-10-13 --expected-judgment-sha 52f78cfe2105177691e7e1c4b1fed60dd1893e2ed7bcca95fd253ca0ef6c4c9c --expected-rubric-sha a8dedafa389b69bcbd1ef42ac447cb53c6d47ad6c929b8d7f28a77dddd78e633`
   期望 exit 0，收據 releaseId／SHA 與 P4 檔一致。
3. 拒收反例（同 reader，仍不 freeze）：`--expected-date 2026-10-12` 應 exit 2（stale／日期不符）；錯 judgment SHA 應 exit 2。
4. 凍結不換版、狀態不符：沿用隔離 fixture 測試（`prepare-industry-map.test.mjs`、`industry-map-binding.test.mjs`），不在真集上做。
5. 結果寫 `rehearsal-20261013.md`，回覆 P4。
