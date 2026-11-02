# G15：移除 cards／mainline-preflight 的 repo 安裝來源

本票依 2026-11-02 本人「舊的流程沒用就停掉」「舊排程為什麼不刪掉？換成新的」，採 `.tmp/codex73/r2/investigation.md` 的 producer→consumer 分流。`prod_deploy_needed=yes`；本票 `prod_ops=0`。不表示正式機既有 unit 已刪除或 app 內容已交付。

既有對應物與接手：

| 舊責任 | 接手路徑 | 驗證界線 |
|---|---|---|
| release 等 legacy ISSUED／TERMINAL | postclose producer lock 內事前 create-only `friday-release-route/v1` → release／run-slot | 2026-11-06 起 exact registry、route fields SHA（只綁 recordingNotionWriter）、R075/G15 採用版本及 20:00 前宣告；缺失／混集／混版仍擋。不能以稿件、缺 issuance 或事後 snapshot 反推 route。歷史無 route 仍走 legacy。 |
| 舊 Q1 發行／policy ledger | app route 的 `scan_biaotai.py --app-raw` | 沿同一官方行情取數與年份／交易日／完整週窗 gate；輸出獨立 `biaotai-raw-scan.json`，在 Q1 selection、preflight、issuance、history／policy-ledger 寫入前返回；raw 不載入 legacy published-call／Q2 baseline provenance，既有 R075 發布不會要求補造舊 scan。raw＋完成收據皆 create-only；重試核獨立完成收據的 raw SHA／bytes、route／calendar pins 後沿用 bytes。兩檔間斷電留下缺收據時保留原檔並擋下，不重抓、不覆寫。不是 legacy finalization。實際 release→run-slot CLI 保留 plan／dry-run／成功與失敗的完整回傳契約，不以 raw-ready 代 canonical／編輯通過。 |
| 日曆準備 | release tick 檢查日曆，固定取源槽單次預約 | 沿用 exact Friday 官方來源；週四19:00一槽，週五16:30至19:30每半小時一槽，共八槽硬上限；20:00後與週六不新增取源槽。每槽在網路前 create-only 預約，重啟／下一個五分鐘不重試同槽。app 不依賴 legacy index 序號／writer。週六不補抓；取源失敗獨立 calendar 告警，app 等料回 WAITING_CALENDAR，不假報 release scanner 失敗；calendar／audit 例外不吃掉 release。run-slot 必須有 parser 驗過的官方日曆並傳 SHA，raw 與 packet 綁同份 bytes。 |
| 欠卡／freeze 巡查 | release → `audit-app-card-ledgers.mjs` | NOT_DUE 前也跑；只查 active 與 active-1 內的 owner／app 集，不遍歷歷史、不啟動 legacy worker。純讀檢查在鎖外，僅通知去重取原 production lock 並 finally 釋放。R075 沿原 verifier 核 source refs／history／contract／result；已結算且原件／結果／history／runtime pins 及完整 verifier import closure SHA（含 compute／forecast／scoring 三個 subprocess roots 與所有相對 imports）未變才沿 cache，任何漂移重驗；各卡組 inventory 仍每次重讀。歷史已完成收據與原欠件保留供既有具名 reader／人工救援，不改帳。無製作、模型、freeze、mark-published 或結算寫入。audit 不宣稱 QA／交付完成。 |
| 新 app 圖卡材料 | formal-reader → card-materials | 沿當集／前一同型集 source_refs exact SHA／bytes 收 owner-ruled-card 原件；recorded 不索取不存在的 frozen／forecast，contract 仍 exact 對 canonical；三組圖卡需求、容量／symlink／越界與真 missing 均保留。新 route 收 raw＋route＋calendar，不補造 legacy settlement。 |
| 錄前／下集開獎 | 原 settle／checker／compute | 未索引來源的 settle 仍 SKIP；R075 typed source 經原 owner verifier 後不強迫讀不存在的 legacy settlement。compute 的 research typed profile 分支未改，歷史 issuance／policy／calendar／settlement 原件未刪。recorded 沿原 R075 專用結算。 |
| 舊模型應發期待 | 保留 mainline-deadline | 只跳過已有合法 app route 的新週，不寫假 MISSED。歷史漏登、未結算、四週回顧及 append-once MISSED 原路徑保留。 |

移除：兩支 formal／temporary timer、Mac plist、專用 trigger、VM dispatch／health 安裝清單、manifest 及文件內可復裝入口。共用 service template、mainline-deadline、postclose、release、recording-preflight、biaotai-preview 等留存。舊 card worker／production-tick 核心尚供歷史 check、既有 consumer 與具名救援使用，保留核心，不再由退休 timer 進製作模式。新的 source dependencies 同步納入 VM manifest 與獨立 feed installer。

週五18:00起由 release 既有 tick 做 route／active Friday 集號日期預檢並獨立告警；錯集不可默回 NOT_DUE，宣告缺失不能事後補造。前週五同日雙集在 formal-reader 與 packet builder 均硬擋；前週 published-calls 與其型別必要 frozen／contract 若缺，core 缺件不可由 deadline 放成 READY_PARTIAL。R075 recorded 不要求不存在的 legacy frozen／contract。

週五19:00起，已宣告 route 但官方日曆仍缺失／無效時，release-preflight 獨立發 `FRIDAY_CALENDAR_NOT_READY`，明示20:00前待處理；有效官方原件到齊即解除。

正式退休前置：legacy（非 owner、非 app）欠卡的替代報告負責人為**原 Claude 協調主控**，沿既有逐集欠卡原件與保留的 `runCardJob({check:true, episodeArg})` 唯讀檢查出具具名欠卡報告；G15 新 audit 的近期 owner／app 範圍不能代此報告。正式刪 cards timer 前，由 Claude 核實該報告入口、名單及接手責任已落實；本 PR 不增加歷史自動巡查或宣稱已實跑。lock liveness 留後續票。

正式刪除另由 Claude 向本人提案。不得重用舊封版部署控制器的 units 清單，亦不得因 repo 刪檔即宣稱正式端已刪除；現有 cards service 應自然結束，不 kill、不清鎖。部署前先核新 release SHA、兩端 source manifest／host config pin、source closure 與 retained lane bytes。回退以部署前的 release／manifest／config／unit 原件復原，任何服務恢復與 timer enable 仍屬另票正式操作；歷史帳本／發布／原卡資料不做回退或覆寫。

驗證原件位於 `.tmp/lanes-20261102/g15-decouple-old/`。離線 fixture 與 source/install 驗證不代正式自然觸發、手機通知、app 採用、實際圖卡交付或正式刪除。
