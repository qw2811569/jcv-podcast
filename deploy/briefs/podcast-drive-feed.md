# P3 週期放料 uploader（僅此 packet）

只用既有 Google Drive app 工具；不讀 token、cookie、`.env*`，不寫 Notion／正式機／registry，不部署、不再派模型。沿 `podcast/tools/lib/drive-session/bridge-exec.mjs` 取得的正式原件已由 builder 放在下列 manifest；勿從舊 EP 補數或啟動正式 P3 lane。

- 目標 episode：`{{EPISODE}}`
- source manifest：`{{MANIFEST}}`，SHA256 `{{MANIFEST_SHA256}}`
- 收據：`{{RECEIPT}}`
- inbox folder：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method folder：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`；唯一 packet ID：`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`。

禁寫測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、dryrun、outbox、root；market-narrative 僅唯讀。

1. 核 source manifest 的 episode、ready=true、dryrun=false、每個 local file 的 bytes/SHA、唯一 packet publish_last，並核 packet 五欄與正式 registry snapshot 相符。任何檔缺、SHA 漂移或目的 folder 不在上述集合即 STOP。保存原 source manifest bytes。
2. 讀 Drive `market-narrative` folder `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 的當週最新週評，記原檔名與一句主命題；找不到、讀不全或週次不符就明列 gap，不猜。只可對 **generated START-HERE** 追加 `當週最新週評檔名：<原檔名>\n一句主命題：<原句>`，或 `週評缺件：<原因>`；新 note 另存為 source manifest 同目錄的 `START-HERE-final.md`，複製 source manifest 為同目錄 `final-upload-manifest.json` 並只更新該 note 的 local_path／bytes／sha256。原料及 packet 的 bytes/SHA 不改。新 note 和 final manifest 各自核 SHA，source manifest 仍原樣保留。18:10 後官方補數只是給 Claude app 的提示，不將未驗數字寫進 packet。
3. 列完整 inbox（含分頁）查同名。此步只處理非 publish_last 的原件與 START-HERE，packet 留到第5步。原件同名 0 檔才 upload，唯一且 raw bytes/SHA 相同才 reuse；唯一不同或重名即 STOP。method 只在既有唯一同名 ID 的 raw SHA 不同時更新，先保存 before raw，後核 metadata 與 raw SHA；找不到既有 method 檔就 STOP。每檔 mutation 上限一次；回覆未知先 readback，不能盲重送。
4. 先完成所有原件、method 與 START-HERE 的 Drive raw readback。每項核 ID、name、parent、MIME、bytes、SHA。任何缺件或未知寫入回覆就保目前 intent/receipt 並 STOP。
5. 最後處理已釘的唯一 `session-packet.json` ID，先保存 before raw；raw bytes/SHA 相同只 reuse（0 mutation），內容不同才更新一次，之後下載 raw 核五欄、bytes/SHA。不得 create 第二個 packet。成功或失敗都留下原 packet 身分與實際 mutation 紀錄。
6. `{{RECEIPT}}` 寫 JSON：`status`（DONE/STOPPED）、`episode`、`source_manifest_sha256`、`final_manifest_path`、`final_manifest_sha256`、`packet_id`、`packet_raw_sha256`、`verified_files`（依 final manifest 順序逐筆 local_path、Drive ID、bytes、sha256、readback_sha256）、`verified_methods`（依 source manifest 順序逐筆 file_name、bytes、sha256、readback_sha256）、`external_mutations`、`gaps`。DONE 只在所有上傳項逐檔原 bytes readback PASS 且 packet 最後讀回（reuse 或更新）後才可寫。若無法證明，寫 STOPPED 並保原先成功項，不修改此 source manifest。

最終只回報狀態與收據路徑，不貼帳密、原文稿或行情數字。已錄／可錄／Notion／通知／圖卡／正式部署是不同驗收，這張票不代證。

## 圖卡材料（lane-7；接線須等 lane-2 合入後另票）

材料由 `podcast/tools/lib/drive-session/card-materials.mjs` 消費**正式唯讀快照**，不在 uploader 重找舊集或補數。`planCardMaterials({snapshot, episode, slot})` 只回傳原件清單；`buildCardMaterials({... , out})` 只寫全新的本地目錄及 `card-materials-manifest.json`，沒有網路／Drive mutation。snapshot.files 每列須帶 podcast-relative `path`、`bytes`、`sha256`、原 `base64`，identity 須為正式 jcv-dev／jcv-dev-joyce-20260605。CLI 不給 `--out` 只乾跑列清單（不印 base64）；缺件 exit 3，不補造。

- 週三固定兩系列「每週對帳單」「本週族群榜」；週五固定「每週台股大小事」「大小事後來呢」（保留歷史 slug `上週大小事開獎`）、「下週族群表態」（`下週族群風向`）。已登記集型只認 registry；未登記目標須明示 slot，只作缺件盤點（air_date=null、target_registered=false），不推定播出日或前集；EP64／EP66／EP68 在正式 registry 都是週五，不能當週三模板。
- 模板只取 registry 指定時間順序的上一同型集，每系列附標準 HTML、完整原尺寸圖片及既有 card-data／manifest；當集附 card-data、必要的 recording-binding.json 及可取得稿件、名單、契約、結算等原件（只有 draft.md／broadcast-script.md 仍列口徑缺件）。上一同型集缺 HTML／實圖時，改附固定 Git commit 的 repo 標準 renderer 原始碼與相對 import 依賴，每份列 SHA、git_path，清單標 `template_source: repo-standard`／`template_format: renderer-source`；不補造示意數字或實圖，不跳到更舊一集冒充。數據、名單、契約等真缺件仍列 gaps。週三原始 card-data 由 weekly-scorecard 與 sector-board 的現有 producer 檔供應，不另造 card-data.json。深讀輪播不是週三必備項；當集確有單檔深讀時須由 owner 明示對應系列與原件，未提供不宣稱已交。
- 當集必要原件按 slot 明列，不依賴 JSON 引用才收件：週五須有 published／frozen-calls、selection-finalization、forecast-contracts、scoring-population、biaotai／reveal scan、reveal-daily、verdicts、event-forward-register／event-review-verdicts、research-mainline-shadow-settlement；週三須有 weekly-scorecard-delivery、該 window.end 的 data.json 或 data.csv、sector-board 與共用 holdings-disclosure-ledger。缺任一適用原件即列 gap。
- 前集圖版只有整組 HTML／實圖齊全才收件，後備系列不夾帶前集殘缺圖版；前集 JSON／CSV、published-calls、forecast-contracts、event-forward-register 及其引用一律標 `prior_episode_reference`，保留前集路徑，不得放成當集資料。
- 字型共五個 binary：Noto Serif TC、Noto Sans TC、Gloock、PlexMono Regular／Bold；每家族須與 `vendor/fonts/SOURCE.json` 的 SHA 相符，並同送其 OFL copyright／license。原 OFL 1.1 允許隨包提供，須保留著作權及授權，不單獨售字型、不改字型名稱或授權。官方條款：https://openfontlicense.org/open-font-license-official-text/ 。任一授權或 SHA 缺漏就不供應該家族並列 gap。
- 保持原始 bytes，HTML 的 CSS url()／@import、img src／link href 內的 file: 或 VM 絕對路徑 另列 `resource_warnings`。app 做候選時改用包內相對字型；未完成對應時不能宣稱可攜版或 visual-lock PASS。`reference_notes` 保留程式、歷史／policy 及外部 workspace 依賴（不把選集範圍外參照誤說成 producer 缺檔）；當集 exact bound 的共用 holdings-disclosure-ledger 原件仍要提供並核 SHA。uploader 不讀取外部 checkout。

本地／Drive 路徑對應：只准在既有 inbox **之下**使用 `card-materials/<episode>/originals/`；其下 `repo-standard/<git-commit>/tools/` 是 Git 釘版 renderer 樣板（原碼供 app 參考，不執行，不冒稱已 render；external_dependencies 另列），`ep<上一同型集>/<系列>/` 是可取得的歷史模板，`ep<當集>/<系列>/` 及當集根檔是資料，`vendor/fonts/` 是字型＋授權，`episode-registry.json` 是分流依據。原 podcast-relative 目錄完整保留，避免同名 card-data／授權碰撞，也保留可用的相對資源關係。不得寫 method／outbox／測試 inbox。材料 manifest 的 `folder_path` 是 inbox-relative 路徑，不是 Drive ID。

未來接線時，Root 必須先讓正式唯讀 collector 在其 read allowlist 內供應上述 HTML／圖片／字型／資料；現有 formal-reader 會排除 binary，直接餵舊 snapshot 將如實列缺件。本 PR **不改 prepare-drive-session 或 collector**，也不聲稱排程已會送卡料。接線後 uploader 僅在主 manifest 明確列出材料 manifest 的 path／SHA 時處理它：

1. 先核材料 manifest SHA、episode／slot 與主 packet 同集；逐檔核 bytes／SHA／MIME，保存完整 gaps／resource_warnings。`complete` 只表示材料齊備，不能代正式 gate，也不能取代主 packet 的 ready。缺件須寫入 generated START-HERE，交現有原件時明說尚缺哪些系列。
2. 從釘定 inbox 起逐層列目錄（含分頁），同父同名唯一才 reuse，無才 create 一次；重名、非 folder 或未知回覆立即 STOP，不重送。每個新／復用子目錄必讀回 ID／name／parent／MIME，收據記 folder_path→ID；允許集合只增加這條已驗的 inbox 子樹。
3. 檔案以材料 manifest 的 `folder_path`／`file_name` 定位；同父同名唯一且 raw bytes／SHA 相同才 reuse，無才 upload 一次，其他情況 STOP。原件不改名、不改 HTML／字型 bytes、不用文字 MIME 上傳圖片。所有材料檔 `publish_last=false`。
4. 材料及其目錄全部 raw／metadata readback 完成後，才能回到上方第5步處理唯一 packet。收據另列 `card_materials_manifest_sha256`、`card_materials_gaps`、`card_material_folders`、`verified_card_materials`，每項保留 source path、local path、Drive ID、parent、MIME、bytes／SHA／readback SHA 及實際 mutation。未實際完成的項目不能填 DONE。
