# JP-108｜跨中斷的舊入口啟動管制（候選，NO-GO）

狀態：**候選設計＋合成 fixture 驗收，正式變更 NO-GO，實機 HOLD。** 本票沒連正式機（含唯讀）、沒改 #199（`task/jp107-integration-196`）、沒建索引、沒讀 `.env*` 或憑證，也沒新增正式特權入口或部署請求。合成流程只證明本機 fixture 裡的管制機制，不代證 SAT、wrapper 或實機。

依據：
- 施工單 `tools/briefs/jcv-podcast-JP-108.md`、計畫 `tools/briefs/plans/jcv-podcast-JP-108-plan.md`
- 介面參照（只讀 Git 原件，未 import、未執行）：`git show 01cbfa48:deploy/shared-deploy-lock/fence.py` 的 `Journal`、`active_fences`、`cmd_recover`、`cmd_unfence`、`syncfs_paths`、`verify_all`，以及同 commit 的 `deploy-staged.mjs` 收尾與釋鎖段（L369–405）
- JP-106 基線：`44aecc74`（`deploy/legacy-exclusion/`、`docs/reviews/jp106-legacy-controller-exclusion.md`）
- 共同鎖契約：base 的 `podcast/tools/lib/production-lock.mjs`（`wx`、0600、`<pid>\n`，只由持有者刪）

程式：`deploy/start-gate/start_gate.py`（fixture 專用）。驗收：`deploy/start-gate/test_start_gate.py`。

## 1. 問題與結論

退役、回復、解封都會改目錄 mode。中途被中斷時，可能出現「部分目錄已恢復原 mode，但整批狀態、落盤或接手都還沒確認」的時刻。若啟動與否只看 mode、journal 可讀或一次掃描，這個時刻的舊入口就可能被啟動。

推薦：**在候選程序之外放一個獨立的監督程序，所有受管入口（手動、排程）都經它准入；它預設拒絕，只有它自己當次收齊證據才開放。** 監督程序重啟或失聯即全面拒絕，舊准入隨程序記憶體消失。

以下都**不能**讓閘門開放（fixture 有對應驗收）：
- 目錄已回到原 mode（`test_20`、`test_27`：一半目錄已恢復，仍拒絕）
- journal 已可讀、已見 `UNFENCED`＋`COMMIT`（`test_21`、`test_22`：要新持鎖程序重驗並同步）
- 先前監督程序寫過的確認紀錄（`test_24`：重啟後舊紀錄不生效）
- 候選程序自己說「已完成」（`op` 只能關閘、排空與改狀態；它的 `confirm` 只是請求，監督程序不採信請求內容、全部自行重驗；`test_03`：非持鎖者直接請求開閘被拒）

## 2. 元件

每個角色都是獨立 OS 程序。只支援 Linux；其他平台一律拒絕（fail closed）。

| 元件 | 作用 | 不做的事 |
|---|---|---|
| `serve`（監督程序） | 唯一能准入的元件。單執行緒 accept loop，准入與關閘走同一序列化邊界。開放狀態只存在本程序記憶體 | 不改 mode、不寫 operation journal、不清鎖 |
| `run`（啟動 shim） | 先對該批 `gate/run-<batch>.lock` 取共享 flock，再請求准入；`GRANTED` 才啟動工作，並把該 flock 傳給整條工作鏈；以 child subreaper 等到 ECHILD，再寫收據 | 拒絕時不啟動、不做任何業務寫入 |
| `hold`（wrapper 替身） | 用 production-lock.mjs 契約取 `podcast/data/.production-tick.lock`，跑一個子程序；以 subreaper 證實整條鏈收尾才釋放自己的鎖，否則留鎖 | 不是 `deploy-staged.mjs`，不代證它 |
| `op`（變更替身） | `apply`／`recover`／`unfence`／`confirm`。必須是持鎖者的直接子程序；首筆寫入前驗 owner 授權、registry 錨點、封包與執行 uid | 不能開閘，只能請監督程序自行確認 |
| `coverage` | 唯讀列出六個 timer 的 ExecStart 與入口的已管制／未管制項 | 不改 timer |

## 3. 流程

**准入（admit）**，全部由監督程序自查，任一不符即 `DENIED`：
1. 呼叫者 uid 等於 registry 的 `caller_uid`（`SO_PEERCRED`）。
2. registry 由錨點核可（`trusted/registry-<sha>.anchor`）、封包 SHA 相符，且與當次確認時相同。
3. 入口屬於本程序**這次啟動後**已確認的批次。
4. 參數與 registry 登錄的完全相同；入口目錄 mode 與檔案 SHA 相符。
5. `/proc/locks` 顯示呼叫者本人持有該批 run lock 的共享 flock。
6. 准入紀錄（綁 registry、封包、批次、operation、入口、參數、boot id）寫入 `gate/grants.jsonl` 並 fsync 檔案與目錄，才回 `GRANTED`。

**變更（apply／recover／unfence）**，順序固定：
1. 驗持鎖（鎖檔內容是父程序 pid、父程序確實開著該 inode）、uid、錨點、封包、owner 授權（`trusted/approve-<op>-<action>.json`，綁 operation、批次、registry、封包）。
2. 請監督程序 `close` 該批（`apply`／`unfence` 要拿到 `CLOSED`；`recover` 在失聯時仍可續作，因為只加管制）。`close` 回傳在途准入清單。
3. 以排他 flock 排空該批 run lock；逾時回 `DRAIN_INCOMPLETE`（exit 4），零寫入。
4. 排空後、首筆寫入前，再驗一次仍是持鎖者的子程序（持鎖者若已死，這裡就拒絕）。
5. 沿用 JP-107 journal 契約：只算換行結尾的行；結案行後接 `COMMIT` 才算結案；寫入失敗時依可見內容判定，並補 `CLOSE_UNCONFIRMED`（開啟事件，需先 recover）。補不上時請監督程序把該結案列為可疑。
6. `unfence` 結案後放開排他 flock，再請監督程序 `confirm`。

**確認（confirm）**，監督程序自己依序取證，任一步失敗即維持拒絕：
1. 請求者 uid 是 `owner_uid`，其父程序持有共同鎖且開著該 inode。
2. 該 operation 的 `unfence` 授權綁定本次 registry 與封包。
3. operation journal 鏈完整、為本批、未開啟、最後結案是已 `COMMIT` 的 `UNFENCED`，且沒有可疑標記；其他 operation 都未開啟，本批入口不在別人的管制下。
4. 全量讀回：本批目錄的 (dev, ino) 等於 journal 記下的身分、mode 與檔案 SHA 等於登錄；其他入口依各 journal 應為 0000 或登錄值；SAT 與三項相依、保留原件、六個 timer 的 SHA 不變。
5. 自取該批 run lock 的排他 flock（沒有任何工作鏈還在），且所有准入都有收據。
6. fsync journal 檔、journal 目錄、本批入口目錄與其上層，再對涵蓋這些路徑的每個檔案系統各做一次 `syncfs`。任一失敗即標為可疑（記憶體＋`gate/suspect.jsonl`），之後要 recover 產生新結案才可再確認。
7. 確認紀錄寫入 `gate/confirmations.jsonl` 並 fsync 檔案與目錄，讀回可見後，才把該批設為開放。

## 4. 中斷與接手

| 中斷點 | 結果 | 接手 |
|---|---|---|
| `apply`／`unfence`／`recover` 整批變更途中被殺 | journal 開啟；閘門關閉；部分目錄可能已恢復原 mode 仍拒絕 | 持鎖者證實鏈收尾後釋鎖；新持鎖程序 `recover` 補回全部管制，再經授權 `unfence`，由監督程序重新確認 |
| `COMMIT` 已寫、未 fsync 即被殺 | journal 可見已結案；閘門仍關 | 新持鎖程序 `confirm`：監督程序重驗、同步、寫新確認 |
| 結案已落盤、尚未請求准入 | 同上 | 同上 |
| 監督程序在同步後、開放前死亡 | 拒絕（不可達即拒絕） | 新監督程序從拒絕開始；新持鎖程序 `confirm` |
| 監督程序在開放後重啟 | 全部拒絕，舊確認紀錄只是歷史 | 同上 |
| 持鎖者本身被殺 | 鎖留在原地（內容、inode 不變）；孤兒 op 首筆寫入前拒絕；下一個持鎖者 `LOCK_BUSY` | **HOLD**，不清鎖；需 owner 處理 |
| 准入後 shim 被殺、工作仍在 | 監督程序重啟後，因 run lock 仍被持有而 `BATCH_NOT_DRAINED`；工作結束後因沒有收據而 `UNFINISHED_ADMISSIONS` | **HOLD**：結果有疑義，不重送、不自動清；本票不提供清除入口（避免新增特權入口），處置交 owner 另定 |

程序重啟的驗收只涵蓋程序中斷。斷電後的持久性需要隔離儲存的重開機證據，本票沒有。

## 5. 管制覆蓋與限制

| 範圍 | 已在 fixture 驗 | 未管制／未驗 |
|---|---|---|
| 手動入口 | 經 shim 的手動啟動逐一受同一規則約束，拒絕發生在啟動與首筆業務寫入前 | 未盤點的入口或副本；不經 shim 直接執行原件 |
| 同帳號 | 同一呼叫帳號的手動與排程請求走同一規則 | 能直接讀取並啟動原件、能改 gate／授權／鎖／run lock 檔的同帳號程序不受管制。fixture 的 owner、caller、trusted uid 都是同一個（沒有 root 無法建帳號），**OS 權限隔開呼叫者與執行身分未驗** |
| root／sudo | — | 一律未管制；`requires_root` 入口在 `coverage` 列為 `REQUIRES_ROOT_ENTRY`。需新增特權入口或改信任邊界者另待裁定 |
| 排程 | fixture 的六個 timer 檔 SHA 全程不變；`coverage` 依 ExecStart 分類（經 shim／直接啟動退役入口／非退役入口）；以 timer 的 ExecStart 實際觸發，結果與手動相同 | 隔離 systemd 的 unit、啟用狀態、`LAST/NEXT` 讀回未做；共同鎖外的重疊寫入未盤點 |
| SAT 與保留原件 | SAT＋三項相依、保留原件在每次讀回與每組驗收結束時比 SHA | SAT 的獨立可信原件、SAT 接手的 peer／封包門（JP-107 第 9 輪五個樣本都停在 `CONTROLLER_PACKAGE_IDENTITY`） |

其他已知限制：
- peer pid 與父子關係取自連線當下，pid 重用的競態未處理。
- `/proc/locks` 只比 inode 與 pid，不比裝置欄（某些檔案系統的裝置欄與 `st_dev` 不同）。
- fsync 錯誤後，後來的程序無法得知先前的錯誤（Linux errseq 以開檔時取樣）。本設計把已知的同步失敗記成可疑；若連可疑紀錄也寫不進（`suspect.jsonl` 寫入失敗），只留在該監督程序記憶體，重啟即失。後果有界：重開機後監督程序從拒絕開始，依磁碟上的 journal 重判；`COMMIT` 若遺失即視為開啟，需 recover。
- 故障是在 syscall 包裝層注入（`JP108_FIXTURE_FAULTS`，只會讓步驟失敗或程序死亡），不是真實裝置故障；真實 `ENOSPC`、不同掛載的實際 `syncfs` 範圍未驗（`test_u3` 只以注入的裝置號驗同步目標的選擇）。

## 6. 合成驗收對照

在 linux-test（Ubuntu 24.04、Python 3.12、核心 6.8）與 CI 執行 `python3 deploy/start-gate/test_start_gate.py`。

| 計畫要求 | 驗收 |
|---|---|
| 預設拒絕 | `test_01` 從未啟動／已停的監督程序；`test_02` 新程序拒絕全部六個入口 |
| 持鎖與授權 | `test_03` 非持鎖者請求開閘被拒；`test_04` 無授權、授權綁錯 registry、授權檔 group/other 可寫，都在首筆寫入前拒絕；`test_05` 參數不符、未知入口、他批、未持 run lock；`test_06` registry 變更無錨點 |
| 正常流程與接手 | `test_10`：預檢與 coverage、三批 close→drain→fence（期間逐入口零啟動、零業務寫入）、recover、授權 unfence、監督程序確認；同一 registry、封包、錨點、鎖路徑與前步產物下，核准入口手動與排程各完成下一筆工作，其他批仍拒絕，原件 SHA 不變 |
| 在途收尾 | `test_11`：close 列出在途准入；工作與其脫離的孫程序未結束前 apply 回 `DRAIN_INCOMPLETE`、零寫入；結束後才改狀態 |
| 雙向爭鎖與整條鏈收尾 | `test_12`：以 base 的 `production-lock.mjs`（真模組）與 `hold` 雙向爭鎖；held 子程序已退出但脫離的孫程序仍在時，持鎖者不釋鎖。**真 `deploy-staged.mjs` 未驗** |
| 程序中斷與接手 | `test_20`–`test_28`（見 §4 表） |
| 良性 I/O 失敗（監督程序） | `test_30` journal 檔 fsync EIO、`test_31` 目錄 fsync EIO、`test_32` `syncfs` EIO、`test_33` 確認紀錄短寫、`test_34` ENOSPC、`test_35` 確認紀錄 fsync EIO、`test_36` 全量讀回 EIO；故障後與新監督程序下皆拒絕，同步類需 recover 後再確認 |
| 良性 I/O 失敗（operation journal） | `test_40` 結案行短寫、`test_41` ENOSPC、`test_42` `COMMIT` fsync EIO、`test_43` `COMMIT` 目錄 fsync EIO、`test_44` `COMMIT` fsync EIO 且 journal 再也寫不進（改由監督程序記可疑）；recover 前，新程序試正常入口、apply、unfence、confirm 都被拒 |
| 同步範圍 | `test_u3`（注入裝置號）、`test_u4`（同步故障在該次同步回錯） |
| 覆蓋盤點 | `test_50`：timer 直接啟動退役入口時回 `COVERAGE_GAPS` |

原始證據：`JP108_EVIDENCE=<檔案>` 時每個步驟寫一行 JSON（角色、入口、退出碼、閘門代碼、業務寫入數、鎖 inode／持有者、同步失敗、可見 bytes、原件前後 SHA）。PR 附同 head 的原始輸出。

## 7. 未驗與待核依賴

- owner 核簽的實機入口與角色全集
- `deploy-staged.mjs` 實際執行內容的獨立證明；真 wrapper 與本閘門的整合
- SAT 的獨立可信原件、同環境控制器接手
- OS 權限隔開的呼叫者／執行身分（需 root 建帳號）
- root／sudo 管制、`requires_root` 入口
- 隔離 systemd 的 timer 讀回
- 斷電持久性、真實裝置 I/O 故障、不同掛載檔案系統的實際 `syncfs`
- 未完成准入（無收據）的 owner 處置流程

以上補齊前，本設計不能當作正式機已管制的證明。
