# JP-42 正式部署執行收據

新版尚未安裝；2026-11-16 14:04 台北的正式讀回顯示新逐字稿排程不存在，所以尚未排定下次 05:00 執行。本人目前不用操作；本票仍在唯讀前置核對，未進入正式寫入，也未送 Ready。

唯一操作依據是同目錄 [RUNBOOK.md](RUNBOOK.md)。本票沿用 2026-11-16 13:53 的部署與 Drive 無秘密測試檔授權，沒有擴大到權限修復、恢復舊排程、Notion、開發 feed 或整包 release。manifest 是逐檔內容指紋清單；pin 是執行入口預期的固定指紋；timer 是定時啟動工作的排程器。

## 本次已確認

- 開發工作樹：`task-42-139-137`，分支 `task/42-139-137`；開工時沒有 staged 或 unstaged 修改。
- 開發端共用頁為 revision 139、state SHA `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`。本機 `check` 因 `.shared-context.lock` 唯讀而 exit 3，依 brief 沿用 Assistant 13:53 的 PASS，不把本機失敗寫成親跑 PASS。
- 正式 native 身分：instance `jcv-dev`、instance ID `6713727124463636319`、project `jcv-dev-joyce-20260605`。正式 `check` exit 0／PASS，revision 與 state SHA 都相同。
- 正式程式版本仍是 `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`；Git HEAD 另為 `05e80e06458efb78c07e17915358c9bf1606d606`。不能把 Git HEAD 當現裝程式版本。
- 正式原 manifest SHA `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`，465 筆逐檔重算，drift 為空。config SHA `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`，兩個 pin 檔內的 manifest/config 值相同；有效服務入口尚未全部核完。
- 本工作樹重建 05:00 包：3 筆更換、5 筆新增、462 筆相同、0 筆移除，合計 470 筆。新 manifest SHA `b48283957738987197b4e836d2b9c183f29c25b40c298777b73b991ce18b5d2c`，與操作卡相同；seal SHA `39943e43cedd108799c3ae6dfbc7e3e15131f61611ef9afbf8e13b8a174bf0cc`，每個 artifact 重算都相符。
- 離線 checker exit 0：470 筆、471 個隔離解包檔案、五 lane verify-only、依賴閉包、29 項逐字稿與 2 項週五測試通過。checker 的外部資料與 ASR／Drive 測試是合成資料，不能代證正式模型、Drive 能力或自然交件。本票沒有跑 CI。

## 正式前置八項

| 操作卡項目 | 本票結果與限制 |
| --- | --- |
| 1. before 契約 | 檔案層通過：release、Git HEAD、465 筆、config SHA、雙 pin 檔相符。effective 消費端、全部 units 與 drop-ins 尚未核完。 |
| 2. 讀取權限 | 尚未通過。第一次採證把資料夾連結當成普通檔案而 exit 2，負件保留；修正後的相同唯讀採證尚未返回。不能據此宣稱正式檔案不可讀，也未確認歷史 root:root 600 阻點已解除。 |
| 3. Python／Node／Apps | 未執行。 |
| 4. large-v3 | 未執行模型快取、套件與逐檔 pin 檢查。 |
| 5. Drive 能力 | 未執行 folder listing、schema 或真寫入；沒有測試檔 ID／讀回 SHA。 |
| 6. timer／競爭 writer | 部分讀回：六個舊 timer 已 enabled／active，與 11/13 歷史收據不同；本票未啟停它們。舊 postrecord disabled／inactive，新 transcript-drive not-found／inactive。effective ExecStart、pins 與競爭 writer 未核完。 |
| 7. lock／state | 未執行；未清鎖、未清 state、未重設任何次數。 |
| 8. 外部閉包／資源 | 未在真正式 root 執行；隔離 checker 的合成資料不能代證。 |

六個舊 timer 是 `drive-receive`、`postclose`、`recording-preflight`、`release`、`biaotai-preview`、`mainline-deadline`；上述狀態是 14:04 的原生快照，不推定由誰或何時恢復。active 表示排程器啟動等候，不能據此認定服務或製稿工作正在執行。

## 步驟與負件

以下時間均為 2026-11-16 台北時間；尚未有 exit 的呼叫不列為已執行。

| 步驟 | 起訖／讀回時間 | exit | 原件 |
| --- | --- | --- | --- |
| 重建 05:00 包 | 14:02:43.913–14:02:52.351 | 0 | `.tmp/jp42/receipts/01-package.json` |
| 正式 native／before 檔案核對 | 正式輸出時間 14:02:06.093 | 0 | `.tmp/jp42/native-before-command.json`；這條命令沒有獨立正式端結束時間 |
| 離線驗包 | 14:04:53.241–14:05:06.473 | 0 | `.tmp/jp42/receipts/02-check.json` |
| 第一次唯讀權限採證 | 14:04:53.181–14:04:58.856 | 2 | `.tmp/jp42/receipts/03-permissions.json` |
| 修正資料夾連結分類後採證 | 尚未返回，沒有新收據 | 未有 | 目標收據 `.tmp/jp42/receipts/04-permissions-directory-link.json` |

第一次採證枚舉 34,097 個路徑，檢查到第 740 個時，對 `podcast/data/card-jobs/ep62/r063-copy/baseline-before-r063/node_modules` 開一 byte 得到 `[Errno 21] Is a directory`。它是指向正式 repo 內 `node_modules` 的資料夾連結，這是本票採證腳本分類錯誤，不是正式檔案的權限失敗；沒有修改正式檔案或連結。採證腳本只在本票 `.tmp/jp42/`，既有部署工具與封包均未修改。

後續沙箱外命令依 Assistant 的 JP-39 實測改用 `login=false`。先前未返回的採證 cell 已取消；重跑採證仍未返回，且沒有建立新收據，不把等待時間當成命令成功或安裝次數。

## 尚未進入的安裝與驗收

本次正式 backup attempt 尚未建立，因此沒有本次備份路徑、備份成功或回退成功可宣稱。未上傳／stage 封包，未停止 timers，未取 producer／receiver／worker lock，未換任何 runtime 檔、config、release、pin 或 unit；未 enable/start 新 timer，也未手動 `--tick`。沒有呼叫舊 v3／v4 controller、sudo、chown／chmod 或舊 attempt 恢復操作。

尚未證明：八項正式前置全通過、正式 470 筆重算、config 只多 `postrecord_drive`、所有有效 pins 同步、Drive 真寫入與讀回、新 timer 的 enabled／active／NextElapse、第一次自然 05:00 交件、EP71／EP72 補件、開發端週五 feed、Notion／本人採用。後續只沿操作卡接續；遇到真正不可讀、symlink 逃逸或授權外依賴就停止，不以修改部署工具或權限放行。

## Proof 與接續原件

- 同一份 recipe artifact：`139-137-proof-7ff1`，明示尚未部署；本地來源 `.tmp/jp42/proof/recipe.json`。手機 390×844 與桌面 1280×800 均已開啟、讀回及實看截圖。
- 重建包：`.tmp/deploy-transcript-feed-20261114/package-new/`；隔離檢查：同層 `check-new/`。這些檔案不進 commit。
- 本票採證與原始命令、時間、exit、stdout／stderr 保留在 `.tmp/jp42/`；設定內容、憑證與 Environment 全文沒有搬回或輸出。
- 下一步是收回修正後的唯讀採證結果，再依八項前置順序判斷。部署授權仍在，不因沙箱傳輸或採證格式問題重問本人。最終審查的一輪額度尚未使用，待最終交付再執行。
