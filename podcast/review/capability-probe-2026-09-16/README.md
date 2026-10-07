# Cowork 寫入能力探針（使用者 2026-09-16 授權接續）

本目錄專供測試，不是 EP55 成品、不綁研究 brief。唯一准寫目標為同目錄 `cowork-write-test.txt`；不要改本 README、任何 ep55/、guard、raw、registry、Notion 或排程。

Code 已確認 EP55 錄完，現稿 SHA 是 `13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22`。舊 `0ed2d707…` 不再是 current；不要重複修稿。

## Cowork 操作（不需要 device_bash）

1. 先用 file 工具確認目標不存在。若已存在，停止並回報，不覆蓋未知版本。
2. 在可用雲端環境製作 UTF-8、無 BOM 的 bytes `cowork-probe-v1\n`（最後是真 LF），用 device_commit_files 建立上述目標。保存實際工具參數／結果、bytes、雲端 SHA、工具回傳的精確 mtime，不自行推算時間。
3. 用 device_stage_files 重新下載該目標，在雲端重算 SHA、bytes，確認等於 v1。保存回傳 mtime 作 oldMtime。
4. 若 commit 工具實際 schema 支援 expectedMtimeMs，提交 `cowork-probe-v2\n`，帶 oldMtime。成功後再 stage 讀回 v2 與 newMtime。若欄位不支援，明報不支援，不捏造參數。
5. 確認 newMtime 與 oldMtime 不同後，用舊 oldMtime 嘗試提交 `cowork-probe-stale\n`。預期拒絕，最後再 stage，內容仍須是 v2。若 mtime 相同，先停止請 Code 做定點衝突測試，不硬稱成功。若過期寫入成功，立即回報 CAS 不成立，不掩蓋或再覆寫。
6. 回覆完整工具結果及三個payload的 bytes/SHA、oldMtime/newMtime、實際失敗訊息。不要寫正式稿，不宣稱 VM 恢復。Code 會從 Mac 獨立讀回；等驗收證據封存後才清理本測試payload。

此測試只證明一個測試檔的下行／上行與mtime衝突，不證明多檔交易原子性、未來session權限或排程已成功。mtime 不能取代正式稿來源 SHA 與單一writer。
