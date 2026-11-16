# JP-42 正式部署執行收據

新版尚未由本票安裝，沒有可驗的下次 05:00 執行時間；11/17 正式讀回仍顯示新逐字稿排程不存在。本人目前不用操作；模型與 Drive 唯讀已通過，正在補齊正式閉包分類與五 lane／receiver 驗證。兩個 EP70 舊 Notion 檔不擋，不 chown、不 sudo、不讀內容；尚未送 Ready。

唯一操作依據是同目錄 [RUNBOOK.md](RUNBOOK.md)。本票沿用 2026-11-16 13:53 的部署與 Drive 無秘密測試檔授權，沒有擴大到權限修復、恢復舊排程、Notion、開發 feed 或整包 release。manifest 是逐檔內容指紋清單；pin 是執行入口預期的固定指紋；timer 是定時啟動工作的排程器。

## 本次已確認

- 開發工作樹：`task-42-139-137`，分支 `task/42-139-137`；開工時沒有 staged 或 unstaged 修改。
- 開發端共用頁為 revision 139、state SHA `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`。本機 `check` 因 `.shared-context.lock` 唯讀而 exit 3，依 brief 沿用 Assistant 13:53 的 PASS，不把本機失敗寫成親跑 PASS。
- 正式 native 身分：instance `jcv-dev`、instance ID `6713727124463636319`、project `jcv-dev-joyce-20260605`。正式 `check` exit 0／PASS，revision 與 state SHA 都相同。
- 11/16 14:02 正式讀回的程式版本是 `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`；Git HEAD 另為 `05e80e06458efb78c07e17915358c9bf1606d606`。不能把 Git HEAD 當現裝程式版本，也不把昨日快照冒稱 11/17 已重新連線驗證。
- 正式原 manifest SHA `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`，465 筆逐檔重算，drift 為空。config SHA `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`，兩個 pin 檔內的 manifest/config 值相同；有效服務入口尚未全部核完。
- 本工作樹重建 05:00 包：3 筆更換、5 筆新增、462 筆相同、0 筆移除，合計 470 筆。新 manifest SHA `b48283957738987197b4e836d2b9c183f29c25b40c298777b73b991ce18b5d2c`，與操作卡相同；seal SHA `39943e43cedd108799c3ae6dfbc7e3e15131f61611ef9afbf8e13b8a174bf0cc`，每個 artifact 重算都相符。
- 離線 checker exit 0：470 筆、471 個隔離解包檔案、五 lane verify-only、依賴閉包、29 項逐字稿與 2 項週五測試通過。checker 的外部資料與 ASR／Drive 測試是合成資料，不能代證正式模型、Drive 能力或自然交件。本票沒有跑 CI。

## 正式前置八項

| 操作卡項目 | 本票結果與限制 |
| --- | --- |
| 1. before 契約 | 06 重新核正式 context PASS rev139／同 SHA，release 2f7、465 筆無漂移、config SHA、Git HEAD 相符。雙 pin 檔為 11/16 原件；effective 消費端、全部 units 與 drop-ins 尚未核完。 |
| 2. 讀取權限 | 05 完整採證列出並檢查 34,272 個路徑、列舉完整、目錄錯誤與 symlink 問題均為 0；兩把 advisory lock 的 r+ 能力均 PASS。僅兩個 EP70 舊 Notion 同步檔不可讀；06 與實際程式查核確認本次用不到，依最新指示不擋，不 chown／sudo／讀內容。 |
| 3. Python／Node／Apps | 07 通過：outer Python 3.10.12、ASR venv Python 3.12.15（faster_whisper 1.2.1／opencc／av 16.1.0 imports 成功）、Node v24.13.1、codex-cli 0.161.0；真實 executable／SHA 在收據。 |
| 4. large-v3 | 07 通過：既有 snapshot `edaa852ec7e145841d8ffdb056a99866b5f0a478`，7 檔完整 bytes／SHA／links 已核；model.bin 3,087,284,237 bytes，連結實檔仍在已核 Hugging Face cache 內。沒有下載或換模型。 |
| 5. Drive 能力 | 08 唯讀通過：固定 folder 標題 `transcript-correction-20261107`，listing 6 檔、低於 top_k 100 且無截斷標記、無重名；EP71／EP72 的 8 檔均 ABSENT。原生 upload/update schema 明示支援 absolute local file path；寫入 0、模型回合 0。真寫入尚待 11，不以 schema 代證。 |
| 6. timer／競爭 writer | 09 現場：六個舊 timer enabled／active，postrecord disabled、新 transcript-drive 不存在；有效環境 pin／入口摘要已讀，當時服務無 busy／Podcast 程序為空。本票未啟停它們，五 lane／receiver 尚待 10 補驗。 |
| 7. lock／state | 09 現場：producer／receiver 均未持鎖，production lock 不存在；Git 外新 worker.lock 與兩個 job/state roots 均不存在。沒有清鎖、清 state 或重設次數。 |
| 8. 外部閉包／資源 | 07 資源通過：8 核、MemAvailable 11,545,248 kB、磁碟可用 48,429,383,680 bytes，既有備份根可寫。09 真正式 root 的 missing／unresolved 均 0，因十個 runtime 資料被列為 unshipped 而停止；10 只改這十個精確路徑分類，原負件保留，尚待正式重驗。 |

六個舊 timer 是 `drive-receive`、`postclose`、`recording-preflight`、`release`、`biaotai-preview`、`mainline-deadline`；11/16 與 11/17 均有上述原生快照，不推定由誰或何時恢復。active 表示排程器啟動等候，不能據此認定服務或製稿工作正在執行。

## 步驟與負件

以下時間均為台北時間；11/16 為本票執行，11/17 的 04／04b／05 收據為 Assistant 沙箱外代跑，本票只讀回核對。

| 步驟 | 起訖／讀回時間 | exit | 原件 |
| --- | --- | --- | --- |
| 重建 05:00 包 | 11/16 14:02:43.913–14:02:52.351 | 0 | `.tmp/jp42/receipts/01-package.json` |
| 正式 native／before 檔案核對 | 11/16 正式輸出時間 14:02:06.093 | 0 | `.tmp/jp42/native-before-command.json`；這條命令沒有獨立正式端結束時間 |
| 離線驗包 | 11/16 14:04:53.241–14:05:06.473 | 0 | `.tmp/jp42/receipts/02-check.json` |
| 第一次唯讀權限採證 | 11/16 14:04:53.181–14:04:58.856 | 2 | `.tmp/jp42/receipts/03-permissions.json` |
| 修正資料夾連結分類後採證（Assistant 代跑） | 11/17 02:56:17.299–02:56:18.629 | 1 | `.tmp/jp42/receipts/04-permissions-directory-link.json`；stdout 空白，gcloud 重新登入失敗，未連正式機 |
| 登入後唯讀權限採證（Assistant 代跑） | 11/17 04:38:00.412–04:38:08.996 | 2 | `.tmp/jp42/receipts/04b-permissions-directory-link.json`；列舉 34,271 路徑，於第一個 root:root 0600 檔停止 |
| 完整唯讀權限採證（Assistant 代跑） | 11/17 04:41:42.956–04:42:03.278 | 2 | `.tmp/jp42/receipts/05-permissions-all.json`；`READ_ONLY_AUDIT_COMPLETE_WITH_FINDINGS`，34,272 項全部檢查，只有兩檔不可讀 |
| 正式 before／brief 引用核對（Assistant 代跑） | 11/17 05:04:13.414–05:04:13.890 | 0 | `.tmp/jp42/receipts/06-live-reference-preflight.json`；`REFERENCE_AUDIT_PASS`，27 份 brief／5,159 具名路徑，匹配與錯誤均為 0 |
| 正式 runtime／large-v3／資源檢查 | 提權逾五分鐘未返回；未有 native 收據 | 未有 | 已停止等待並交 Assistant 代跑，目標 `.tmp/jp42/receipts/07-model-runtime-resources.json` |
| 07 實際執行（Assistant 代跑） | 11/17 05:55:24.583–05:56:10.917 | 0 | `MODEL_RUNTIME_RESOURCES_PASS` |
| 08 Drive 唯讀（Assistant 代跑） | 11/17 05:56:23.753–05:56:36.293 | 0 | `DRIVE_READONLY_PREFLIGHT_PASS_WRITE_STILL_UNPROVEN` |
| 09 最後唯讀前置（Assistant 代跑） | 11/17 06:01:04.101–06:01:10.235 | 2 | `STOPPED / FORMAL_CLOSURE_NOT_CLEAN`；missing 0、unresolved 0、unshipped 10；未跑到五 lane／receiver |

第一次採證枚舉 34,097 個路徑，檢查到第 740 個時，對 `podcast/data/card-jobs/ep62/r063-copy/baseline-before-r063/node_modules` 開一 byte 得到 `[Errno 21] Is a directory`。它是指向正式 repo 內 `node_modules` 的資料夾連結，這是本票採證腳本分類錯誤，不是正式檔案的權限失敗；沒有修改正式檔案或連結。採證腳本只在本票 `.tmp/jp42/`，既有部署工具與封包均未修改。

04 收據 SHA 為 `c6e71603ed91ea21acb901fb3f149293048cd492c6c37c7348781449c0232857`。本票讀回確認 exit 1、stdout 0 bytes，stderr 含 `Reauthentication failed. cannot prompt during non-interactive execution`。Assistant 交接確認此呼叫未連上正式機；這是 gcloud 憑證需要本人重新登入，不是正式檔案權限檢查失敗。

先前把長時間等待歸因於 login shell／`login=false` 的說法撤回。Assistant 11/17 更正：Codex 提權核准後指令沒有真正啟動，系統未見子程序，但畫面持續顯示 Working 約 8 小時；這項系統診斷來自 Assistant，本票沒有自行重現。先前未返回的採證 cells 均已取消，未把等待時間當成功或安裝次數。後續提權呼叫若超過 5 分鐘未返回，停止乾等，按 Assistant 指示以 `herdr-task status` 寫明「需 Assistant 代跑：完整指令」，交由 Assistant 在外部執行並交回收據。

## 兩個 root 檔與窄版實際讀取範圍

05 原件 SHA `fd35ae8000dd95ad42f4709e3cefa6a69f0c4ab3a30e7c2b7e53ce5a6b959413`。不可讀的只有 `podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/` 下的 `notion-append-prefix.json`（inode 6492808）與 `notion-append-sync-state.json`（inode 6492822）；本票沒有讀到它們的內容，bytes SHA 未知，不以 metadata 冒充內容完整性證明。

按 11/17 Assistant 最新指示，先核真實 runtime 是否使用，未使用才在 proof 記為本次不擋；不 chown、不 sudo、不變更這兩檔。這是本票的最新有界授權，不修改 RUNBOOK 的通用規則或放寬真正必要輸入。

- 核對的是重建封包 manifest SHA `b482…5d2c` 對應的 470 筆實際檔案，不以浮動 release HEAD 代替。兩檔與 `podcast/data/notion-transcript-sync/` 均不在該清單，`verify_runtime` 逐檔 pin 驗證不會開它們。
- 每日 Drive 正常呼叫鏈為 `main → verify_runtime(target='drive') → tick → run_episode → recognize_audio → tools/transcribe.py → vendor/transcription/transcribe.py`；本地 job、audio、ASR、spool 與 status 在指定 Git tree 外 `state_root`。它只借用舊 worker 的驗證、RSS、ASR、雜湊與寫入狀態 helper，不呼叫 Notion 的 `run_job`／`resolve_page`／append 流程，也不掃 `data/notion-transcript-sync` 或舊 `data/postrecord-jobs`。
- #137 的 registry helper 在實際 caller 中只對 `episode-registry.json` 使用相容簽章處理；它不掃 Notion 同步目錄。standalone `formal-reader.py` 不遞迴掃該目錄，但 `collect` 會讀 brief 的 `required_inputs[].path`，也會跟隨 research／writing brief 內明列的其他 `path`。因此不能只以「沒有路徑字串」宣稱它永遠不會讀兩檔。
- 06 由 Assistant 沙箱外代跑後已讀回：正式 native identity、shared-context／before 契約通過；27 份 research／writing briefs 共 5,159 個具名路徑，對該目錄或兩個 root 檔的匹配為 0、brief 錯誤為 0。06 收據 SHA `167f5c8b34238758417088f62f8b512a08494aafcf226c1597c54da15fa69aef`，每份 brief 的 bytes／SHA 均保留在原件。
- **判定：兩檔不是本次窄版的必要輸入，不擋部署。** 依 11/17 Assistant 明示裁示，不 chown、不 sudo、不讀內容；只留原不可讀負件與 metadata，bytes SHA 仍未知。兩檔不屬於程式回退 write-set，不能因此省略其他 runtime／config／pins／units 的備份與正式驗證。未來若 brief 新增具名引用，仍會按真正必要來源驗證，並沒有全域忽略這個目錄。

## 09 真正式閉包負件與 10 有界分類修正

09 原件 SHA `4ccab9927d16f987fb2600436c98580d3c264b5a2d6c053dd45a940666d80ccf`。同一 checker 在真工作樹遇到存在的設定／狀態 JSON，就把它們加入依賴檔案；乾淨封包沒有這些現場資料。Assistant 於 11/17 明示批准：只在本票 `.tmp` gate 逐筆分類這十個 runtime-data，不放寬其他判斷。

| 精確路徑 | 本次分類原因／09 真實 consumer |
| --- | --- |
| `.podcast-local.json` | 主機專用設定；workspace-roots／正式 worker 讀取。另備份、合併片段與重 pin，不出貨為 source。 |
| `podcast/.cache/official/tpex_master.json` | EP64 rescue 讀取的市場主檔快取，屬現場資料。 |
| `podcast/.tmp/post-close/cowork-handoff-latest.json` | write-cowork-handoff-receipt 產生、handoff／health consumer 讀取的回執。 |
| `podcast/.tmp/post-close/latest.json` | 最近盤後工作回執，由 witness／handoff／lane health 讀取。 |
| `podcast/.tmp/weekly-scorecard/last-attempt.json` | post-close-trigger 讀取的週對帳執行狀態。 |
| `podcast/data/author-jobs/ep64/latest.json` | EP64 author 歷史工作回執，rescue-authority 讀取。 |
| `podcast/data/card-jobs/ep64/latest.json` | EP64 card 歷史工作回執，rescue 讀取。 |
| `podcast/data/industry-map/latest.json` | prepare-industry-map 的動態執行狀態。 |
| `podcast/data/notion-sync-state.json` | sync-transcript-to-notion 的既有狀態；本票不修改。 |
| `podcast/data/vm-runtime/postclose/latest.json` | run-temporary-vm-lane 產生的盤後執行回執。 |

原 09 腳本與原件不改。新檔 `.tmp/jp42/native-final-readonly-preflight-runtime-data.py` 保留原 checker bytes（SHA `e5411bf635157704246d4f242625f6ec3af3910d18e52ae22828141cb1cd3343`），只把這十個精確 `.json` 路徑從 source 出貨差異重新分類；實檔仍須存在、可讀且不得 symlink 逃逸，記當下 bytes／SHA／source edges。其他 unshipped、missing、unresolved、manifest drift、pins、locks 與 native verify-only 門均保留；不修改正式 `runtime-external-inputs.json` 或程式。

本機 regression exit 0：10a 原件保留；10b 進一步固定正式 before 的 465 筆 baseline，驗十個精確例外可分類，未知程式、提前出現的 target 程式、未知 JSON、missing、unresolved 全數拒絕，production commands 0。原件 `.tmp/jp42/receipts/10b-local-classification-baseline.json`；這不代正式 10 通過。10 新檔／新收據名已交 Assistant 先讀後代跑。

## 尚未進入的安裝與驗收

本次正式 backup attempt 尚未建立，因此沒有本次備份路徑、備份成功或回退成功可宣稱。未上傳／stage 封包，未停止 timers，未取 producer／receiver／worker lock，未換任何 runtime 檔、config、release、pin 或 unit；未 enable/start 新 timer，也未手動 `--tick`。沒有呼叫舊 v3／v4 controller、sudo、chown／chmod 或舊 attempt 恢復操作。

尚未證明：八項正式前置全通過、五 lane／receiver verify-only、正式 470 筆重算、config 只多 `postrecord_drive`、所有有效 pins 同步、Drive 真寫入與讀回、新 timer 的 enabled／active／NextElapse、第一次自然 05:00 交件、EP71／EP72 補件、開發端週五 feed、Notion／本人採用。後續只沿操作卡與本票最新有界裁示接續；真正必要檔案不可讀、symlink 逃逸或授權外依賴仍停止。

## Proof 與接續原件

- 同一份 recipe artifact：`139-137-proof-7ff1`；v7 納入 07／08 正式通過、09 原負件與十筆分類原因、本機 regression，明示 10 正式驗證仍待收據。歷史登入與權限負件均保留。本地來源 `.tmp/jp42/proof/recipe.json`；手機 390×844、桌面 1280×800 依更新實看截圖。
- 重建包：`.tmp/deploy-transcript-feed-20261114/package-new/`；隔離檢查：同層 `check-new/`。這些檔案不進 commit。
- 本票採證與原始命令、時間、exit、stdout／stderr 保留在 `.tmp/jp42/`；設定內容、憑證與 Environment 全文沒有搬回或輸出。
- gcloud 重新登入阻點已解除，04 原失敗不覆寫；06 已把兩個 root 檔的非必要性核實並記入 proof，接續操作卡前置 3–8 項。部署授權仍在，不重問同一部署許可。
- 最終審查的一輪額度尚未使用，待最終交付再執行。proof 的更新不代表部署完成或可以 Ready。

06 歷史代跑指令（已取得成功收據，不得重跑或覆寫；`herdr-task status` 的 40 字截短限制不改執行命令）：

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 06-live-reference-preflight remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-reference-preflight.py
```

07 原本提權呼叫超過五分鐘未返回，後由 Assistant 代跑取得成功收據。下列為歷史指令，既有收據不得重跑或覆寫：

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 07-model-runtime-resources remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-model-preflight.py
```

08 已在 07 通過後由 Assistant 代跑，成功收據已讀回；下列同為歷史指令。真 create→update→raw 測試仍保留在批准後、啟 timer 前的正式 gate，不以唯讀檢查代證。

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 08-drive-readonly-preflight remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-drive-readonly-preflight.py
```

現在交 Assistant 先讀後代跑的 10 指令：

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 10-final-readonly-runtime-data remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-final-readonly-preflight-runtime-data.py
```

只有 10 exit 0 且 `FINAL_READONLY_PREFLIGHT_PASS`，才可接續操作卡前置第 5 項中已批准的 Drive 真測。11 已備為 `.tmp/jp42/native-drive-write-probe.py`：在正式快取新建一個無秘密測試檔、同 ID 更新、兩次 fresh metadata／raw bytes 讀回，留存原 ID，不改分享；本地測試資料與 intent 只在 Git tree 外 `.cache/jp42/drive-write-probe-20261117/`。先驗原版 manifest／config／transport source 與 08 schema；每種寫入只呼叫一次，未知結果留 intent 並停止，不換名重試。不執行 model turn，也不寫節目內容或正式 runtime。

把真測放在程式換檔前，是為了寫入若不通可直接停止，尚不需要程式回退。這仍在本人 11/16 明示授權的 Drive 測試範圍；未有 10 成功收據不執行 11，未有 11 真能力原件不啟 timer。

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 11-drive-write-probe remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-drive-write-probe.py
```
