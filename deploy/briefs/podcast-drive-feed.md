# P3 週期放料 uploader（僅此 packet）

> JP-23 起 `drive-cycle.py` 不再派模型讀本檔；上傳改走 Drive API，見 [drive-feed-api-upload.md](../drive-feed-api-upload.md)。本檔保留給舊收據（Apps 事件重播）對照。

只用既有 Google Drive app 工具；不讀 token、cookie、`.env*`，不寫 Notion／正式機／registry，不部署、不再派模型。唯讀收集的正式原件已由 builder 放在下列 manifest；勿從舊 EP 補數或啟動正式 P3 lane。

- 目標 episode：`{{EPISODE}}`
- source manifest：`{{MANIFEST}}`，SHA256 `{{MANIFEST_SHA256}}`
- 收據：`{{RECEIPT}}`
- controller 原生唯讀預檢計畫：`{{METHOD_PLAN}}`（在 uploader 啟動前由程式產生；包含 methods、method_gaps 與 before raw 路徑）
- inbox folder：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method folder：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`；唯一 packet ID：`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`。

禁寫測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、dryrun、outbox、root；market-narrative 僅唯讀。

1. 核 source manifest 的 episode、ready=true、dryrun=false、每個 local file 的 bytes/SHA、唯一 packet publish_last，並核 packet 五欄與正式 registry snapshot 相符。任何檔缺、SHA 漂移或目的 folder 不在上述集合及下方已驗卡料子樹即 STOP。保存原 source manifest bytes。
2. 2026-11-02(Mon) 起，讀正式 inbox/market-narrative/（固定 ID，不用名稱解析）。讀 Drive `market-narrative` folder `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 的當週最新週評，記原檔名與一句主命題；找不到、讀不全或週次不符就明列 gap，不猜。只可對 **generated START-HERE** 追加 `當週最新週評檔名：<原檔名>\n一句主命題：<原句>`，或 `週評缺件：<原因>`；新 note 另存為 source manifest 同目錄的 `START-HERE-final.md`，複製 source manifest 為同目錄 `final-upload-manifest.json` 並只更新該 note 的 local_path／bytes／sha256。原料及 packet 的 bytes/SHA 不改。新 note 和 final manifest 各自核 SHA，source manifest 仍原樣保留。18:10 後官方補數只是給 Claude app 的提示，不將未驗數字寫進 packet。
   **controller 已在任何 uploader 啟動前完成 method gate**：沿既有 NativeDrive adapter 列完整 method 目錄、核 metadata、下載 raw，由程式計 SHA 並保存 inventory／before raw／計畫。讀上述 `method-plan.json`，只准處理 `methods` 內同名唯一的既有 ID；不能自行填 SHA、替換 controller inventory 或略過計畫。三份新 method（`app-card-rules.md`、`app-writing-rules.md`、`delivery-contract.md`）尚未建立時只列 `method_gaps`；controller 已把「規則未接線」附到 START-HERE 與交料 manifest，研究原料和 packet 照常交付。不得刪除這些缺件文字；本輪不再臨時建立或補接這三檔。既有 method 缺件、重名、raw 讀不全或 metadata 異常已由 controller STOP；若之後又發生漂移，同樣 STOP。首次建立另由 Claude 用 Drive connector 審離線建立計畫後處理。

3. 列完整 inbox（含分頁）查同名。此步只處理非 publish_last 的原件與 START-HERE，packet 留到第5步。原件同名 0 檔才 upload，唯一且 raw bytes/SHA 相同才 reuse；唯一不同或重名即 STOP。create 後必須用 `upload_file` 回傳的 `structuredContent.id` 取得 metadata／raw，核 ID、name、parent、bytes／SHA；缺 ID 或任一不符即 STOP，不得只靠同名檔認定成功。method 只按 controller 計畫的既有唯一同名 ID 處理，mutation 前重新核 before raw SHA 與計畫一致，raw SHA 不同才更新，先保存 before raw，後核 metadata 與 raw SHA；method_gaps 內三新檔跳過且不建立，其餘找不到既有 method 檔就 STOP。每檔 mutation 上限一次；任何重試前一定先 readback；回覆未知不能盲重送，readback 不增加 mutation 額度。
4. 先依下方〈圖卡材料〉逐層完成 folder 與材料 manifest／原件，再完成所有原件、計畫 methods 內的既有 method 與 START-HERE 的 Drive raw readback。每項核 ID、name、parent、MIME、bytes、SHA。任何缺件或未知寫入回覆就保目前 intent/receipt 並 STOP。
5. 最後處理已釘的唯一 `session-packet.json` ID，先保存 before raw；raw bytes/SHA 相同只 reuse（0 mutation），內容不同才更新一次，之後下載 raw 核五欄、bytes/SHA。不得 create 第二個 packet。成功或失敗都留下原 packet 身分與實際 mutation 紀錄。
6. `{{RECEIPT}}` 寫 JSON：`status`（DONE/STOPPED）、`episode`、`source_manifest_sha256`、`final_manifest_path`、`final_manifest_sha256`、`packet_id`、`packet_raw_sha256`、`verified_files`（依 final manifest 順序逐筆 local_path、Drive ID、bytes、sha256、readback_sha256）、`verified_methods`（依 source manifest 順序僅列計畫 methods 內的既有檔，逐筆 file_name、file_id、before_sha256、bytes、sha256、readback_sha256）、`external_mutations`、`gaps`、`method_gaps`（完整照抄 controller 計畫）。DONE 只在所有上傳項逐檔原 bytes readback PASS 且 packet 最後讀回（reuse 或更新）後才可寫。若無法證明，寫 STOPPED 並保原先成功項，不修改此 source manifest。

最終只回報狀態與收據路徑，不貼帳密、原文稿或行情數字。已錄／可錄／Notion／通知／圖卡／正式部署是不同驗收，這張票不代證。

## 外部事件原件（drive-upload-events/v1）

既有 launcher/tool 原文是外部呼叫的原件；保留它，不能由最後的 DONE 反推或補造呼叫。另在 source manifest 同目錄保存 `drive-events.json`，收據增加 `event_log_path`、`event_log_sha256`；`verified_methods` 每項也必填實際 `drive_id`。既有無事件收據不升格 DONE。

事件檔頂層為 `schema: "drive-upload-events/v1"`、`episode`、`source_manifest_sha256`、`events`。`events` 按實際序列保存 `{tool, arguments, result}`：tool 是 `google_drive.list_folder/get_file_metadata/fetch/upload_file/update_file/create_folder`；arguments 是實際呼叫參數；result 保留 Apps 原始 envelope（`structuredContent`／`isError`）。每次呼叫前先保存 request 位置，再補真 result；呼叫序列化，未知回覆在同位置保留 `error`，不可刪掉 request。讀週評的原文另保留於 launcher 原件，這份有界事件檔只含 manifest 目的地與項目，不混入敘事 folder 呼叫。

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

此命令僅讀本地封包，無 Drive adapter／launcher。只接受帶 READY preparation 的 `UPLOAD_INTENT_UNKNOWN`，或 upload 階段且保有 delivered receipt 的 STOPPED；prepare／timeout STOP 不可恢復。完整驗明才接續 DONE；無法驗明保原 STOPPED／UNKNOWN bytes，另寫具名 readback audit，記 operator 信任之 SHA-pinned receipt 的來源路徑、expected／actual SHA 及驗過的 event log 來源／SHA。成功保留 `before-readback.json`。舊收據若丟失 preparation、事件缺漏或 Drive 尚無足夠 readback seam，保留安全 STOPPED，交 owner 補只讀原件，不能重送或重設 intent。不得與 `--run-root`、`--replay-manifest`、一般執行／verify-only 參數混用。週三首批讀回補證成 DONE 後，17:10 以前再跑一次一般執行，才會接補送；不要改跑排程外殼（時段外會被 `SKIP_MISSED_LAUNCHD_SLOT` 擋掉），直接跑 `drive-cycle.py` 須帶環境變數 `JCV_FEED_FORMAL_DIRECTORY_PIN`（否則會停在 `FORMAL_MAC_DIRECTORY_PIN_MISSING`），完整指令見當次安裝卡。

## 圖卡材料（lane-7d4：已接入 packet builder／collector／receipt consumer）

材料由 `podcast/tools/lib/drive-session/card-materials.mjs` 消費**正式唯讀快照**，不在 uploader 重找舊集或補數。`planCardMaterials({snapshot, episode, slot})` 只回傳原件清單；`buildCardMaterials({... , out})` 只寫全新的本地目錄及 `card-materials-manifest.json`，沒有網路／Drive mutation。snapshot.files 每列須帶 podcast-relative `path`、`bytes`、`sha256`、原 `base64`，identity 須為正式 jcv-dev／jcv-dev-joyce-20260605。CLI 不給 `--out` 只乾跑列清單（不印 base64）；缺件 exit 3，不補造。

- 週三固定兩系列「每週對帳單」「本週族群榜」；週五固定「每週台股大小事」「大小事後來呢」（保留歷史 slug `上週大小事開獎`）、「下週族群表態」（`下週族群風向`）。已登記集型只認 registry；未登記目標須明示 slot，只作缺件盤點（air_date=null、target_registered=false），不推定播出日或前集；EP64／EP66／EP68 在正式 registry 都是週五，不能當週三模板。
- 模板只取 registry 指定時間順序的上一同型集，每系列附標準 HTML、完整原尺寸圖片及既有 card-data／manifest；當集附 card-data、必要的 recording-binding.json 及可取得稿件、名單、契約、結算等原件（只有 draft.md／broadcast-script.md 仍列口徑缺件）。上一同型集缺 HTML／實圖時，改附固定 Git commit 的 repo 標準 renderer 原始碼與相對 import 依賴，每份列 SHA、git_path，清單標 `template_source: repo-standard`／`template_format: renderer-source`；不補造示意數字或實圖，不跳到更舊一集冒充。數據、名單、契約等真缺件仍列 gaps。週三原始 card-data 由 weekly-scorecard 與 sector-board 的現有 producer 檔供應，不另造 card-data.json。深讀輪播不是週三必備項；當集確有單檔深讀時須由 owner 明示對應系列與原件，未提供不宣稱已交。
- 當集必要原件按 slot 明列，不依賴 JSON 引用才收件：週五須有 published／frozen-calls、selection-finalization、forecast-contracts、scoring-population、biaotai／reveal scan、reveal-daily、verdicts、event-forward-register／event-review-verdicts、research-mainline-shadow-settlement；週三須有 weekly-scorecard-delivery、該 window.end 的 data.json 或 data.csv、sector-board 與共用 holdings-disclosure-ledger。缺任一適用原件即列 gap。
- 前集圖版只有整組 HTML／實圖齊全才收件，後備系列不夾帶前集殘缺圖版；前集 JSON／CSV、published-calls、forecast-contracts、event-forward-register 及其引用一律標 `prior_episode_reference`，保留前集路徑，不得放成當集資料。
- 字型共五個 binary：Noto Serif TC、Noto Sans TC、Gloock、PlexMono Regular／Bold；每家族須與 `vendor/fonts/SOURCE.json` 的 SHA 相符，並同送其 OFL copyright／license。原 OFL 1.1 允許隨包提供，須保留著作權及授權，不單獨售字型、不改字型名稱或授權。官方條款：https://openfontlicense.org/open-font-license-official-text/ 。任一授權或 SHA 缺漏就不供應該家族並列 gap。
- 保持原始 bytes，HTML 的 CSS url()／@import、img src／link href 內的 file: 或 VM 絕對路徑 另列 `resource_warnings`。app 做候選時改用包內相對字型；未完成對應時不能宣稱可攜版或 visual-lock PASS。`reference_notes` 保留程式、歷史／policy 及外部 workspace 依賴（不把選集範圍外參照誤說成 producer 缺檔）；當集 exact bound 的共用 holdings-disclosure-ledger 原件仍要提供並核 SHA。uploader 不讀取外部 checkout。

本地／Drive 路徑對應：只准在既有 inbox **之下**使用 `card-materials/<episode>/originals/`；其下 `repo-standard/<git-commit>/tools/` 是 Git 釘版 renderer 樣板（原碼供 app 參考，不執行，不冒稱已 render；external_dependencies 另列），`ep<上一同型集>/<系列>/` 是可取得的歷史模板，`ep<當集>/<系列>/` 及當集根檔是資料，`vendor/fonts/` 是字型＋授權，`episode-registry.json` 是分流依據。原 podcast-relative 目錄完整保留，避免同名 card-data／授權碰撞，也保留可用的相對資源關係。不得寫 method／outbox／測試 inbox。材料 manifest 的 `folder_path` 是 inbox-relative 路徑，不是 Drive ID。

`prepare-drive-session` 已在主 manifest 的 `card_materials` 綁定材料 manifest 的 local_path／bytes／SHA／episode／slot，另列 `card_materials_gaps`；START-HERE 同步列缺件與 resource_warnings。正式唯讀 collector 先讀研究，再在限定的本集／上一同型系列及字型白名單內收卡料（每檔32 MiB、卡料合計96 MiB、研究維持每檔4 MiB／合計24 MiB，全部最多800檔）；卡料缺件不改研究 ready。隔離 installer 同送固定 Git commit 的 renderer blobs 與 SHA 清單，runtime 不依賴 checkout／Git。本輪只離線驗收，尚未部署或啟用新排程。uploader 僅在上述主 manifest 綁定存在時處理卡料：

1. 先核材料 manifest SHA、episode／slot 與主 packet 同集；逐檔核 bytes／SHA／MIME，保存完整 gaps／resource_warnings。`complete` 只表示材料齊備，不能代正式 gate，也不能取代主 packet 的 ready。缺件須寫入 generated START-HERE，交現有原件時明說尚缺哪些系列。
2. 從釘定 inbox 起逐層列目錄（含分頁），同父同名唯一才 reuse，無才 create 一次；重名、非 folder 或未知回覆立即 STOP，不重送。每個新／復用子目錄必讀回 ID／name／parent／MIME，收據記 folder_path→ID；允許集合只增加這條已驗的 inbox 子樹。
3. 檔案以材料 manifest 的 `folder_path`／`file_name` 定位；同父同名唯一且 raw bytes／SHA 相同才 reuse，無才 upload 一次，其他情況 STOP。原件不改名、不改 HTML／字型 bytes、不用文字 MIME 上傳圖片。所有材料檔 `publish_last=false`。
4. 材料及其目錄全部 raw／metadata readback 完成後，才能回到上方第5步處理唯一 packet。收據另列 `card_materials_manifest_sha256`、`card_materials_gaps`、`card_material_folders`（folder_path、drive_id、parent_id、name、mime_type）、`verified_card_materials`（按材料 manifest 的 files 順序，最後再附材料 manifest 本身，source=`generated card materials inventory`），每項保留 source、local_path、drive_id、parent_id、mime_type、bytes／sha256／readback_sha256。folder 與 file 實際 mutation 均計入 external_mutations。未實際完成的項目不能填 DONE。

`create_folder` 只用 `{name, parent_folder}`。父目錄須先有完整 list／metadata 並驗 inbox ancestry；新增前完整列舉同名0筆，新增後重新列唯一 ID／metadata。所有 folder_path 必須是材料檔路徑及其祖先，不接受額外 folder、method 或未知 ID。事件 verifier 驗所有卡料與 manifest raw 及 folder readback 後，才允許唯一 packet update／final raw。舊的研究專用 frozen manifest（無 card_materials binding）仍可驗原收據；新 builder 在材料規劃及建檔成功時附卡料 binding；例外以 CARD_PLAN_ERROR 列卡料 gap、無 binding，研究原料照常交。packet 一旦嘗試 mutation 即封鎖所有後續 mutation（即使尚未 raw readback 或結果未知），只准唯讀核對。

卡料 manifest 本身亦存 `card-materials/<episode>/originals/card-materials-manifest.json`。collector 僅按固定 slot 原件、deliverables.artifacts 明列檔與具名引用計畫讀取，不掃卡料目錄；非正規路徑列 escape、引用 SHA 不合列 sha_mismatch、前集不明列 ambiguous，卡料錯誤不拋到研究。字型缺 SOURCE.json／唯一 SHA pin 時不收 binary 並列 gap。HTML、圖片、card-data 保留正式機唯讀原 bytes 的 host／project／path／SHA readback 來源；SHA 為原 bytes 完整性，沒有外部驗證的宣稱。


## 週五兩次放料（本輪 manifest 為準）
`feed_number=1` 是 15:35 首批；`feed_number=2` 是 18:40 同集補料。
packet 原五欄仍必填，只允許週五增加整數 feed_number=1 或 2；不要改 delivery.json。
第 2 次 manifest 已由程式扣除首批 source paths。只能傳 manifest 的新增檔；同名存在只准
exact raw reuse，bytes 不同就 STOP。不得更新任何舊原料、卡料、method 或首批 START-HERE，
不更名重傳。新的 START-HERE-EP<N>-feed-2.md 也只准首次建立或 exact reuse；
最後只更新原固定 ID session-packet.json，必須維持同 episode/air_date/slot/phase。
首批 START-HERE 保留。本人通常 16:30–17:00 錄音，補料用於數字、圖卡與 Notion，
已錄稿不回改。來源數字與研究缺件照列；READY_PARTIAL 只表示能交現有原件，不是研究完成。

第 2 次在 packet update 前必再核固定 packet ID 的 immediate-before raw SHA，必須等於
manifest.previous_feed_packet_sha256（第 1 次 packet）。已切別集、phase 變動或 bytes
不同都 STOP；不得把已錄／已發布 packet 倒退成 writing。controller 的寫前唯讀核對與
事後 event verifier 都保留；controller 核對後到 mutation 的競態仍是既有 F1 限制，
不能將事後拒絕稱作已阻止外部寫入。

## 數字先送與同程序研究補送（JP-82）
- 週三、週五首批（`feed_number=1`，不含 `late_first`）只要該集數字齊全即立刻送出第一包；研究重點（`cowork/brief.research.json`）與數字同一次齊備則一包送完不補送。數字未齊時仍等至原截止（週三 16:30、週五 16:00）。
- `readiness.json` 與 `upload-manifest.json` 另帶 `numbers_ready`（布林）與 `send_reason`（`research`／`numbers`／`cutoff`）；`status`、`core_ready`、`gaps` 語義不變。
- 首批 `DONE`／`ALREADY_DONE` 且 `core_ready` 不為 true 時，同一程序接著執行一次補送（不加排程）：最晚週三 17:10、週五 16:30（Asia/Taipei）。最後一次真的讀檔是截止前 5 分鐘（週三約 17:05、週五約 16:25）；之後才寫好的研究重點，週三當天不會送、也不發警報，週五改由 18:40 那批送。研究重點齊備（JP-79 容量跳過的 PDF 列入 gaps，不擋補送）且有新檔即送；截止無新檔（且無研究重點錯誤）回 `NO_NEW_FILES`、不上傳、不寫狀態檔、離開碼 0，只留 `state/noops/<date>-<slot>-supplement.json`。
- **研究重點檔壞掉＝當作沒有研究重點（數字與其他新檔照送）**：
  - 首批、`late_first`、週五 18:40 第 2 批若研究重點檔存在但核對不過或壞 JSON，同一輪立刻改用 `--without-brief <原因碼>` 重讀（EP85 以前 17:20 主線不動；EP86 起取消週五 17:20 主線班次）；第二次讀檔遇暫時錯誤（如 `SOURCE_CHANGED_DURING_READ`、`WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF`、`SOURCE_SKIPPED_BRIEF_MISSING`，以及本機暫時 I/O 與 `REGISTRY_TARGET_MISSING`／`SOURCE_ABSENT_ANCHOR_CHANGED`）會等下一輪重試，其餘錯誤才 `STOPPED` 並同時保留第二次原因與 `brief_reason`。
  - 補送在失敗當下距離截止還超過 300 秒時照舊等下一輪；剩下 ≤300 秒（截止前不會再有真的讀檔）則立刻改用 `--without-brief --deadline-reached` 送出其他新檔；若沒有新檔則仍 `STOPPED` 並發警報（不會變成 `NO_NEW_FILES`）。
  - 終局時段（補送、週五 18:40 第 2 批、`late_first`）以 `brief_withheld` 完成 `DONE` 後離開碼仍為 0，並走既有 `sendOpsAlert` 發一次警報（標題把 `STOPPED` 換成 `缺研究重點`，本文含集數、key、`reason=<原因碼>` 與「研究重點這次核對不過，這一批沒送它（當天前面送過的仍在）；其他新檔已送」，當批數字未齊時句尾加「今天的數字也還沒送到」，`ALREADY_DONE` 去重）；首批帶 `brief_withheld` 不發警報（交補送處理）。
  - 補送為 `STOPPED`／`RETRYABLE` 且第一包 `numbers_ready` 非 true 時，警報本文另加「今天的數字也還沒送到」。週五 18:40 第 2 批與 `late_first` 在 `RETRYABLE` 時也會發警報（週五首批維持靜默）。
- 補送只送第一包未送過的新檔，以及研究重點 `required_inputs` 新釘 SHA 的改版檔（不覆蓋、不改名、不刪舊檔，在 `START-HERE-EP<N>-supplement.md` 註明取代關係），並附 `START-HERE-EP<N>-supplement.md`、`feed-status.json` 與第一包 bytes 完全相同的 `session-packet.json`（走 `existing_id_exact`，回 `REUSED`）。不送 card-materials，不送 method。
- 補送狀態檔為 `<date>-wed-supplement.json`／`<date>-fri-supplement.json`（`feed_number: "supplement"`）。失敗或結果不明時第一包仍為 `DONE`，補送標 `STOPPED`、離開碼 3、發一次標題含「補送」的警報並寫 `FEED-FAILURE` 通知。
- 週五 18:40 第 2 次扣除首批與已 `DONE` 的補送（透過衍生的 `prior-deliveries.json`，不改原始 manifest；改版檔以補送 SHA 為準，最後一列仍是首批 packet）。未證實的補送狀態不扣檔。若週五補送因 17:08 保護延到 18:40，首批送過、之後又改版的檔，18:40 不覆蓋、不改名，只列在缺件（沿用第 2 批既有規則）。
- 每日產業地圖續期期間（`INDUSTRY_MAP_LAST_DATE` 之後的週三且 brief 未標 `industry_map.state="ready"`），START-HERE 第一屏附註今天沒有地圖、不算缺件、這一集不寫地圖排名且不拿舊圖來講；續簽後第一個週三之前，把這個常數和這句話拿掉。
