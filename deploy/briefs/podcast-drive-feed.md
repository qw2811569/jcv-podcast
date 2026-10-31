# P3 週期放料 uploader（僅此 packet）

只用既有 Google Drive app 工具；不讀 token、cookie、`.env*`，不寫 Notion／正式機／registry，不部署、不再派模型。沿 `podcast/tools/lib/drive-session/bridge-exec.mjs` 取得的正式原件已由 builder 放在下列 manifest；勿從舊 EP 補數或啟動正式 P3 lane。

- 目標 episode：`{{EPISODE}}`
- source manifest：`{{MANIFEST}}`，SHA256 `{{MANIFEST_SHA256}}`
- 收據：`{{RECEIPT}}`
- controller 原生唯讀預檢計畫：`{{METHOD_PLAN}}`（在 uploader 啟動前由程式產生；包含 methods、method_gaps 與 before raw 路徑）
- inbox folder：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method folder：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`；唯一 packet ID：`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`。

禁寫測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、dryrun、outbox、root；market-narrative 僅唯讀。

1. 核 source manifest 的 episode、ready=true、dryrun=false、每個 local file 的 bytes/SHA、唯一 packet publish_last，並核 packet 五欄與正式 registry snapshot 相符。任何檔缺、SHA 漂移或目的 folder 不在上述集合即 STOP。保存原 source manifest bytes。
2. 讀 Drive `market-narrative` folder `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 的當週最新週評，記原檔名與一句主命題；找不到、讀不全或週次不符就明列 gap，不猜。只可對 **generated START-HERE** 追加 `當週最新週評檔名：<原檔名>\n一句主命題：<原句>`，或 `週評缺件：<原因>`；新 note 另存為 source manifest 同目錄的 `START-HERE-final.md`，複製 source manifest 為同目錄 `final-upload-manifest.json` 並只更新該 note 的 local_path／bytes／sha256。原料及 packet 的 bytes/SHA 不改。新 note 和 final manifest 各自核 SHA，source manifest 仍原樣保留。18:10 後官方補數只是給 Claude app 的提示，不將未驗數字寫進 packet。
   **controller 已在任何 uploader 啟動前完成 method gate**：沿既有 NativeDrive adapter 列完整 method 目錄、核 metadata、下載 raw，由程式計 SHA 並保存 inventory／before raw／計畫。讀上述 `method-plan.json`，只准處理 `methods` 內同名唯一的既有 ID；不能自行填 SHA、替換 controller inventory 或略過計畫。三份新 method（`app-card-rules.md`、`app-writing-rules.md`、`delivery-contract.md`）尚未建立時只列 `method_gaps`；controller 已把「規則未接線」附到 START-HERE 與交料 manifest，研究原料和 packet 照常交付。不得刪除這些缺件文字；本輪不再臨時建立或補接這三檔。既有 method 缺件、重名、raw 讀不全或 metadata 異常已由 controller STOP；若之後又發生漂移，同樣 STOP。首次建立另由 Claude 用 Drive connector 審離線建立計畫後處理。

3. 列完整 inbox（含分頁）查同名。此步只處理非 publish_last 的原件與 START-HERE，packet 留到第5步。原件同名 0 檔才 upload，唯一且 raw bytes/SHA 相同才 reuse；唯一不同或重名即 STOP。method 只按 controller 計畫的既有唯一同名 ID 處理，mutation 前重新核 before raw SHA 與計畫一致，raw SHA 不同才更新，先保存 before raw，後核 metadata 與 raw SHA；method_gaps 內三新檔跳過且不建立，其餘找不到既有 method 檔就 STOP。每檔 mutation 上限一次；回覆未知先 readback，不能盲重送。
4. 先完成所有原件、計畫 methods 內的既有 method 與 START-HERE 的 Drive raw readback。每項核 ID、name、parent、MIME、bytes、SHA。任何缺件或未知寫入回覆就保目前 intent/receipt 並 STOP。
5. 最後處理已釘的唯一 `session-packet.json` ID，先保存 before raw；raw bytes/SHA 相同只 reuse（0 mutation），內容不同才更新一次，之後下載 raw 核五欄、bytes/SHA。不得 create 第二個 packet。成功或失敗都留下原 packet 身分與實際 mutation 紀錄。
6. `{{RECEIPT}}` 寫 JSON：`status`（DONE/STOPPED）、`episode`、`source_manifest_sha256`、`final_manifest_path`、`final_manifest_sha256`、`packet_id`、`packet_raw_sha256`、`verified_files`（依 final manifest 順序逐筆 local_path、Drive ID、bytes、sha256、readback_sha256）、`verified_methods`（依 source manifest 順序僅列計畫 methods 內的既有檔，逐筆 file_name、file_id、before_sha256、bytes、sha256、readback_sha256）、`external_mutations`、`gaps`、`method_gaps`（完整照抄 controller 計畫）。DONE 只在所有上傳項逐檔原 bytes readback PASS 且 packet 最後讀回（reuse 或更新）後才可寫。若無法證明，寫 STOPPED 並保原先成功項，不修改此 source manifest。

最終只回報狀態與收據路徑，不貼帳密、原文稿或行情數字。已錄／可錄／Notion／通知／圖卡／正式部署是不同驗收，這張票不代證。
