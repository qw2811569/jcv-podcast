# P3 週期放料 uploader（僅此 packet）

只用既有 Google Drive app 工具；不讀 token、cookie、`.env*`，不寫 Notion／正式機／registry，不部署、不再派模型。沿 `podcast/tools/lib/drive-session/bridge-exec.mjs` 取得的正式原件已由 builder 放在下列 manifest；勿從舊 EP 補數或啟動正式 P3 lane。

- 目標 episode：`{{EPISODE}}`
- source manifest：`{{MANIFEST}}`，SHA256 `{{MANIFEST_SHA256}}`
- 收據：`{{RECEIPT}}`
- inbox folder：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method folder：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`；唯一 packet ID：`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`。

禁寫測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、dryrun、outbox、root；market-narrative 僅唯讀。

1. 核 source manifest 的 episode、ready=true、dryrun=false、每個 local file 的 bytes/SHA、唯一 packet publish_last，並核 packet 五欄與正式 registry snapshot 相符。任何檔缺、SHA 漂移或目的 folder 不在上述集合即 STOP。保存原 source manifest bytes。
2. 讀 Drive `market-narrative` folder `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 的當週最新週評，記原檔名與一句主命題；找不到、讀不全或週次不符就明列 gap，不猜。只可對 **generated START-HERE** 追加 `當週最新週評檔名：<原檔名>\n一句主命題：<原句>`，或 `週評缺件：<原因>`；新 note 另存為 source manifest 同目錄的 `START-HERE-final.md`，複製 source manifest 為同目錄 `final-upload-manifest.json` 並只更新該 note 的 local_path／bytes／sha256。原料及 packet 的 bytes/SHA 不改。新 note 和 final manifest 各自核 SHA，source manifest 仍原樣保留。18:10 後官方補數只是給 Claude app 的提示，不將未驗數字寫進 packet。
3. 列完整 inbox（含分頁）查同名。此步只處理非 publish_last 的原件與 START-HERE，packet 留到第5步。原件同名 0 檔才 upload，唯一且 raw bytes/SHA 相同才 reuse；唯一不同或重名即 STOP。create 後必須用 `upload_file` 回傳的 `structuredContent.id` 取得 metadata／raw，核 ID、name、parent、bytes／SHA；缺 ID 或任一不符即 STOP，不得只靠同名檔認定成功。method 只在既有唯一同名 ID 的 raw SHA 不同時更新，先保存 before raw，後核 metadata 與 raw SHA；找不到既有 method 檔就 STOP。每檔 mutation 上限一次；**任何重試前一定先 readback**，回覆未知也不能盲重送，且 readback 不增加本票 mutation 額度。
4. 先完成所有原件、method 與 START-HERE 的 Drive raw readback。每項核 ID、name、parent、MIME、bytes、SHA。任何缺件或未知寫入回覆就保目前 intent/receipt 並 STOP。
5. 最後處理已釘的唯一 `session-packet.json` ID，先保存 before raw；raw bytes/SHA 相同只 reuse（0 mutation），內容不同才更新一次，之後下載 raw 核五欄、bytes/SHA。不得 create 第二個 packet。成功或失敗都留下原 packet 身分與實際 mutation 紀錄。
6. `{{RECEIPT}}` 寫 JSON：`status`（DONE/STOPPED）、`episode`、`source_manifest_sha256`、`final_manifest_path`、`final_manifest_sha256`、`packet_id`、`packet_raw_sha256`、`verified_files`（依 final manifest 順序逐筆 local_path、Drive ID、bytes、sha256、readback_sha256）、`verified_methods`（依 source manifest 順序逐筆 file_name、bytes、sha256、readback_sha256）、`external_mutations`、`gaps`。DONE 只在所有上傳項逐檔原 bytes readback PASS 且 packet 最後讀回（reuse 或更新）後才可寫。若無法證明，寫 STOPPED 並保原先成功項，不修改此 source manifest。

最終只回報狀態與收據路徑，不貼帳密、原文稿或行情數字。已錄／可錄／Notion／通知／圖卡／正式部署是不同驗收，這張票不代證。

## 外部事件原件（drive-upload-events/v1）

既有 launcher/tool 原文是外部呼叫的原件；保留它，不能由最後的 DONE 反推或補造呼叫。另在 source manifest 同目錄保存 `drive-events.json`，收據增加 `event_log_path`、`event_log_sha256`；`verified_methods` 每項也必填實際 `drive_id`。既有無事件收據不升格 DONE。

事件檔頂層為 `schema: "drive-upload-events/v1"`、`episode`、`source_manifest_sha256`、`events`。`events` 按實際序列保存 `{tool, arguments, result}`：tool 是 `google_drive.list_folder/get_file_metadata/fetch/upload_file/update_file`；arguments 是實際呼叫參數；result 保留 Apps 原始 envelope（`structuredContent`／`isError`）。每次呼叫前先保存 request 位置，再補真 result；呼叫序列化，未知回覆在同位置保留 `error`，不可刪掉 request。讀週評的原文另保留於 launcher 原件，這份有界事件檔只含 manifest 目的地與項目，不混入敘事 folder 呼叫。

- `list_folder` 保留完整 `files` 與 completeness flags；滿 `top_k`、未知分頁或不完整時 STOP，不自稱列舉完成。新增檔案前須有同 folder／name 0 筆的完整列舉；新增後重列唯一 ID。
- metadata 原樣保留 `id/title/parent_ids/mime_type/size`。`fetch` 必須使用 `download_raw_file=true, include_base64=true`，保留 `b64_string/file_size_bytes`。不得以文字預覽或自填 SHA 代替 raw。
- update 前保存既有唯一 ID 的 metadata/raw；原料同名不同 SHA 不更新。method 及 generated note 沿原 manifest operation；每 ID mutation 最多一次，未知仍算已嘗試。update 後重新取得 metadata 與 raw，不能沿用 before metadata。
- 所有原料、note、method 的 final raw 完整後，才可更新唯一 packet。packet 也先保存 before raw，同 SHA 只 reuse；最後再 metadata/raw 讀回。packet final readback 後不得再有 mutation。
- 本機 verifier 只核 frozen 事件與 bytes 的一致性，不能證明模型所寫事件真有發生；Root 必須交叉 launcher 原始 tool 區塊後才驗 native。無原 tool 原件保持未驗。
- 「呼叫重試前已先 readback」的當下證明由 P1 launcher 擷取真 Apps 呼叫才可提供；本 repo 的 frozen verifier 無法自行證明。P1 待辦未完成前，不以離線通過宣稱此限制已有 native 強制保證；本 PR 不修改 launcher。

## 未知結果：只讀恢復入口

沿原 state root、原 key、原 preparation／packet、原額度。先由原 owner **只讀**取得既有結果的 raw／metadata 與 frozen receipt；不能用本命令重新 upload，也不開模型：

```text
python3 podcast/tools/drive-cycle.py --state-root <原state-root> --recover-key <原YYYY-MM-DD-wed或fri> --readback-receipt <既有收據.json> --readback-receipt-sha256 <exact-sha256>
```

此命令僅讀本地封包，無 Drive adapter／launcher。只接受帶 READY preparation 的 `UPLOAD_INTENT_UNKNOWN`，或 upload 階段且保有 delivered receipt 的 STOPPED；prepare／timeout STOP 不可恢復。完整驗明才接續 DONE；無法驗明保原 STOPPED／UNKNOWN bytes，另寫具名 readback audit，記 operator 信任之 SHA-pinned receipt 的來源路徑、expected／actual SHA 及驗過的 event log 來源／SHA。成功保留 `before-readback.json`。舊收據若丟失 preparation、事件缺漏或 Drive 尚無足夠 readback seam，保留安全 STOPPED，交 owner 補只讀原件，不能重送或重設 intent。不得與 `--run-root`、`--replay-manifest`、一般執行／verify-only 參數混用。
