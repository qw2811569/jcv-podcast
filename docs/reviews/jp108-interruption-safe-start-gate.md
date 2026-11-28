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
| `serve`（監督程序） | 唯一能准入的元件。終身持有 `gate/supervisor.lock` 的排他 flock，同時只會有一個；第二個直接拒絕，不碰前一個的 socket。單執行緒 accept loop，准入、啟動、關閘與確認走同一序列化邊界。開放批次與待啟動准入只存在本程序記憶體 | 不改 mode、不寫 operation journal、不清鎖 |
| `run`（啟動 shim） | 先對該批 `gate/run-<batch>.lock` 取共享 flock，再分兩段請求：`admit` 得 `GRANTED`（只記在監督程序記憶體），啟動前一刻再送 `start`，拿到 `GO` 才啟動工作。flock 傳給整條工作鏈；以 child subreaper 等到 ECHILD，再寫收據 | 拒絕時不啟動、不做任何業務寫入 |
| `hold`（wrapper 替身） | 用 production-lock.mjs 契約取 `podcast/data/.production-tick.lock`，跑一個子程序；以 subreaper 證實整條鏈收尾才釋放自己的鎖，否則留鎖 | 不是 `deploy-staged.mjs`，不代證它 |
| `op`（變更替身） | `apply`／`recover`／`unfence`／`confirm`。必須是持鎖者的直接子程序；首筆寫入前驗 owner 授權、registry 錨點、封包與執行 uid | 不能開閘；`confirm` 只是請求，監督程序不採信請求內容、全部自行重驗 |
| `coverage` | 唯讀列出六個 timer 的 ExecStart 與入口的已管制／未管制項 | 不改 timer |

## 3. 流程

**准入，第一段（admit）**，全部由監督程序自查，任一不符即 `DENIED`：
1. 呼叫者 uid 等於 registry 的 `caller_uid`（`SO_PEERCRED`）。
2. registry 由錨點核可（`trusted/registry-<sha>.anchor`）、封包 SHA 相符，且與當次確認時相同。
3. 入口屬於本程序**這次啟動後**已確認的批次。
4. 參數與 registry 登錄的完全相同；入口目錄 mode 與檔案 SHA 相符。
5. `/proc/locks` 顯示呼叫者本人持有該批 run lock 的共享 flock。
6. 回 `GRANTED`，准入（綁 registry、封包、批次、operation、確認 ID、入口、參數、boot、呼叫者 pid）只放在本程序記憶體。

**准入，第二段（start）**，shim 啟動工作前一刻：
1. 准入必須在**本程序**的待啟動清單裡（監督程序重啟後清單為空；`close` 與任何 `confirm` 請求會清掉該批的待啟動准入）。
2. 送 `start` 的必須是同一個 pid，且該批仍以同一份確認開放。
3. 准入寫入 `gate/grants.jsonl` 並 fsync 檔案與目錄，才回 `GO`。從此它算「已啟動」，需要收據。

**收據與 FINISHED**：shim 等整條鏈結束（ECHILD）後，在 caller 帳號擁有的 `gate/receipts/<caller uid>/`（部署時預先建立；shim 不建，fixture 單帳號時由監督程序建立）裡，把 `{admission, boot, entry, batch, exit, chain: ECHILD}` 寫進暫存檔、fsync，改名為 `<admission>.done`，再 fsync 目錄；**全部成功後**才向監督程序送 `finish`。監督程序依序核對：
1. 回報者就是拿到 `GO` 的那個 shim：核心給的 peer pid 等於記錄的 pid，且 `start` 時取得的 pidfd 仍指向存活的同一程序。工作與 shim 同帳號，但它是 shim 的子程序，拿不到 shim 的 peer 身分；在 Yama `ptrace_scope ≥ 1`（Ubuntu 預設）下也無法 ptrace 祖先 shim。監督程序重啟後沒有任何 shim 被釘住，晚到的回報一律拒絕，該准入維持未收尾（`test_63k`）。
2. 鏈已結束以 OS 事實判定：shim 是 child subreaper，工作的任何存活子孫都會是 shim 的子程序，所以 shim 必須沒有任何子程序。
3. 該准入已記為已啟動；收據檔與目錄都屬 caller uid、不可被 group/other 寫；內容剛好一行完整 JSON 且與准入相符。
4. 監督程序自己再 fsync 收據檔與目錄，最後把 `FINISHED {admission, 收據 SHA}` 寫入 `gate/finished.jsonl`。

只有 `FINISHED` 且收據檔仍是同一內容才算收尾。檔名、可見的 `.done`、目錄同步失敗或改名後 shim 被殺留下的 `.done`、監督程序同步收據失敗，都不算（`test_61`–`63d`）。shim 送不到 `finish` 時重試約 10 秒，仍不行就以 exit 72 結束，該准入維持未收尾。`start` 時若 caller 的收據目錄沒有預先建立好，直接拒絕、不啟動（`test_63j`）。

**正面紀錄只在完全落盤時存在**：`FINISHED` 與確認紀錄這兩種「會放行」的紀錄，寫入、檔案 fsync、目錄 fsync 任一步失敗，就把檔案截回這次寫入前的長度，讀者看不到它；監督程序同時把它記進本程序的「未落盤」清單，萬一截回本身也失敗，仍不採信（`test_63f`–`63h`、`test_35`、`test_35b`）。「會擋住」的紀錄（已啟動、pending、可疑）失敗時保留可見內容，往拒絕的方向偏。

**變更（apply／recover／unfence）**，順序固定：
1. 驗持鎖（鎖檔內容是父程序 pid、父程序確實開著該 inode）、uid、錨點、封包、owner 授權（`trusted/approve-<op>-<action>.json`，綁 operation、批次、registry、封包）。
2. 請監督程序 `close` 該批，必須拿到 `CLOSED`。`recover` 也一樣：監督程序失聯時沒有人能證明工作已收尾，所以不改任何狀態（`test_63e`）。
3. 以排他 flock 排空該批 run lock；逾時回 `DRAIN_INCOMPLETE`（exit 4），零寫入。
4. 排空後、首筆寫入前：再驗一次仍是持鎖者的子程序；再 `close` 一次取最新清單，**每個已啟動准入都要已 `FINISHED`**，否則 `UNFINISHED_ADMISSIONS`、零寫入（排他 flock 成功不代表工作鏈已結束：子孫可能已丟掉繼承的 fd）。apply、unfence、recover 一律適用（`test_64` 與各收據負件都驗 recover 零寫入）。
5. 當前歸屬（跨 operation 的事件順序）：每個 operation 的 `APPLY_START` 帶一個在共同鎖下配發的遞增序號。某入口一旦被序號較新的 operation 取得意圖，序號較舊的 operation 對它永久失去處置權：recover、unfence、confirm 都回 `SUPERSEDED_BY_NEWER_OPERATION`，即使較新的 operation 已經解封釋出（`test_81`）。此外本批任何入口若正由別的 operation 持有（已封、可能已解、意圖未定），一律 `BATCH_HELD_BY_ANOTHER_OPERATION`（`test_69`）。兩條都在首筆寫入前檢查。
6. `recover` 把**整批**收回本 operation：有記錄的入口要符合記下的 inode；沒來得及記的入口（例如在第一筆意圖後就被殺）補寫意圖再封。從不解封。
7. `unfence` 要求本 operation 正封著整批，逐一記 `LIFT_INTENT`／`RESTORED`。
8. 沿用 JP-107 journal 契約：只算換行結尾的行；結案行後接 `COMMIT` 才算結案；寫入失敗時依可見內容判定，並補 `CLOSE_UNCONFIRMED`（開啟事件，需先 recover）。補不上時請監督程序把該結案列為可疑。
9. `unfence` 結案後放開排他 flock，請監督程序 `confirm`（無用戶端逾時，op 與其持鎖者會一直等到回覆或監督程序消失）。

**確認（confirm）**。收到請求先撤回該批現有准入（開放狀態與待啟動准入），再由監督程序自己依序取證；任一步失敗，該批維持拒絕：
1. 請求者 uid 是 `owner_uid`，其父程序持有共同鎖且開著該 inode。
2. 該 operation 的 `unfence` 授權綁定本次 registry 與封包。
3. operation journal 鏈完整、為本批、未開啟、最後結案是已 `COMMIT` 的 `UNFENCED`；其他 operation 都未開啟；該結案不在可疑清單（見步驟 6）。
4. 當前歸屬：本批入口沒有別的持有者，且**每個**入口在本 operation 最後一次 unfence 之後的最後事件都是 `RESTORED`。
5. 全量讀回：本批每個目錄的 (dev, ino) 等於 journal 記下的身分、mode 與檔案 SHA 等於登錄；其他入口依各 journal 應為 0000 或登錄值；SAT 與三項相依、保留原件、六個 timer 的 SHA 不變。
6. 自取該批 run lock 的排他 flock，且每個已啟動准入都已 `FINISHED`。
7. 產生本次確認的 attempt ID，把 `CONFIRM_PENDING {attempt, operation, 結案 hash}` 寫入 `gate/pending.jsonl` 並落盤（寫不進就拒絕，此時還沒做任何同步）。
8. fsync journal 檔、journal 目錄、本批入口目錄與其上層，再對涵蓋這些路徑的每個檔案系統各做一次 `syncfs`。任一失敗即標為可疑（記憶體＋`gate/suspect.jsonl`）。
9. 確認紀錄（帶同一 attempt ID）寫入 `gate/confirmations.jsonl`，檔案與目錄都 fsync 成功才算；失敗即截回、記入未落盤清單並拒絕。只有帶**同一 attempt ID**、且完全落盤的確認紀錄能化解該筆 pending。
10. 開放：先設為開放，再在同一個單執行緒處理內重驗：請求者與持鎖者自確認開始就以 pidfd 釘住（pid 不會被重用），請求者仍存活且仍是持鎖者的子程序，共同鎖仍是同一 inode、同一持有者。任一不符就撤回開放再回錯。這段期間不會處理任何 admit。

**為何持鎖不中斷**：持鎖者（`hold`）只在整條子程序鏈結束（ECHILD）後才釋鎖，而請求者就在那條鏈裡。開放設定之後若請求者仍活著，持鎖者就還沒走到釋鎖那一步；加上鎖檔在確認開始與結束時是同一 inode、同一 pidfd 釘住的持有者，從第一次驗鎖到開放生效之後，共同鎖沒有空檔。這個推論依賴 `hold` 替身的釋鎖規則；真 `deploy-staged.mjs` 的同等性未驗。

可疑清單 = 記憶體標記 ∪ `suspect.jsonl` ∪（沒有任何確認紀錄引用其 attempt ID 的 pending）。所以：同步失敗時就算連可疑紀錄也寫不進、監督程序又重啟，先前落盤的 pending 仍讓該結案在 recover 前被拒（`test_38`）；監督程序在同步中途死亡也一樣（`test_23`）；同一結案先前確認過，之後的重新確認失敗，舊確認也不會抵銷新的 pending（`test_80`）；本次確認紀錄自己落盤失敗時也不會化解本次 pending，重啟後仍需 recover（`test_35`、`test_35b`）。

殘餘：截回失敗（同一檔案連續兩種 I/O 錯誤）時，只靠本程序記憶體拒絕；此時若監督程序又重啟，看得到的紀錄會被採信。程序在寫完正面紀錄、fsync 之前被殺時，紀錄可見但未落盤：其內容是真的（收據或結案確實已同步），斷電若遺失它只會往拒絕的方向偏。

## 4. 中斷與接手

| 中斷點 | 結果 | 接手 |
|---|---|---|
| `apply`／`unfence`／`recover` 整批變更途中被殺 | journal 開啟；閘門關閉；部分目錄可能已恢復原 mode 仍拒絕 | 持鎖者證實鏈收尾後釋鎖；新持鎖程序 `recover` 把整批收回，再經授權 `unfence`，由監督程序重新確認 |
| `apply` 在第一筆意圖後、任何 mode 變更前被殺 | 同上 | `recover` 也替沒記到的入口補意圖再封，之後整批 `unfence`、確認（`test_70`） |
| `COMMIT` 已寫、未 fsync 即被殺 | journal 可見已結案；閘門仍關 | 新持鎖程序 `confirm`：監督程序重驗、同步、寫新確認 |
| 結案已落盤、尚未請求准入 | 同上 | 同上 |
| 監督程序在同步後、確認紀錄前死亡 | 拒絕（不可達即拒絕）；pending 未化解 | 新監督程序把該結案視為可疑：`recover` → `unfence` → 確認 |
| 監督程序在開放後重啟 | 全部拒絕，舊確認紀錄只是歷史 | 新持鎖程序 `confirm` |
| 已 `GRANTED`、尚未 `start` 時監督程序重啟或該批被關 | `start` 被拒，工作不啟動、不記為已啟動 | 呼叫端重新請求 |
| 確認中途請求的 op 被殺、持鎖者釋鎖 | 最後一刻的持鎖檢查失敗，不開放 | 新持鎖程序 `confirm` |
| 持鎖者本身被殺 | 鎖留在原地（內容、inode 不變）；孤兒 op 首筆寫入前拒絕；下一個持鎖者 `LOCK_BUSY` | **HOLD**，不清鎖；需 owner 處理 |
| 已啟動後 shim 被殺、工作仍在 | 沒有收據：apply／unfence 首筆寫入前拒絕，confirm 拒絕（工作若仍持 run lock 則先是 `BATCH_NOT_DRAINED`） | **HOLD**：結果有疑義，不重送、不自動清；本票不提供清除入口（避免新增特權入口），處置交 owner 另定 |
| 收據短寫、同步失敗、只剩空的 `.done`、改名後目錄同步失敗或 shim 被殺、監督程序無法同步該收據 | 未 `FINISHED`，同上；recover 也零寫入 | 同上 |
| 監督程序失聯時要 recover | `GATE_CLOSE_NOT_CONFIRMED`，零寫入 | 監督程序恢復後再 recover |
| 監督程序的 `FINISHED` 或確認紀錄落盤失敗 | 紀錄截回不可見；准入未收尾／pending 未化解 | 收尾不明者 HOLD；結案需 recover → unfence → 確認 |
| 工作執行中監督程序重啟 | 新監督程序拒絕晚到的 `finish` | HOLD |
| 較新的 operation 已取得同批入口（無論是否已釋出） | 舊 operation 的 recover／unfence／confirm 一律拒絕 | 由較新的 operation 處置 |

程序重啟的驗收只涵蓋程序中斷。斷電後的持久性需要隔離儲存的重開機證據，本票沒有。

## 5. 角色與權限配置（設計，未驗）

fixture 只有一個帳號（沒有 root 無法建帳號），owner、caller、trusted、監督程序都是同一個 uid。分帳號後預定的配置如下：**監督程序與 owner（持鎖、執行變更）同一個帳號，呼叫入口的 caller 是另一個帳號，trusted 是第三個（正式應為 root 或 owner 指定的帳號）。** 程式已照此寫（目錄模式、收據目錄位置與擁有者檢查、socket 模式可由 registry `layout.socket_mode` 設定），但**跨 uid 全部未在 fixture 驗證**。

| 物件 | 擁有者／模式（程式實際設定） | 誰用、怎麼用 |
|---|---|---|
| `gate/`、`gate/receipts/` | 監督程序（=owner）帳號，0711（`serve` 每次啟動設定） | caller 只需經過 |
| `gate/s.sock` | 監督程序帳號；模式取 `layout.socket_mode`（fixture 預設 0600，分帳號時 0660＋群組 `gate-clients`） | caller 加入 `gate-clients`。設定群組要在部署時由有權限者做，本票不做 |
| `gate/run-<batch>.lock` | 監督程序帳號，0644 | caller 以唯讀開啟取共享 flock；op 與監督程序取排他 flock（flock 不需寫入權） |
| `gate/receipts/<caller uid>/` | **部署時**由有權限者建立、擁有者設為 caller 帳號，0755；shim 不建（`gate/receipts/` 是 0711，caller 也無權建）；收據檔 0644 | caller 能開目錄 fsync；監督程序（他帳號）可讀、可對唯讀 fd fsync，並驗目錄與檔案都屬 caller uid、不可被 group/other 寫。目錄不存在或不合格時 `start` 拒絕 |
| `gate/grants|finished|pending|confirmations|suspect.jsonl`、`supervisor.lock` | 監督程序帳號，0600 | 只有監督程序 |
| `state/<op>/journal.jsonl` | owner 帳號，0600 | op 寫；監督程序同帳號讀 |
| 共同鎖 | owner 帳號，0600（production-lock.mjs 契約） | 持鎖者；監督程序同帳號讀內容 |
| `/proc/<holder>/fd`、pidfd | — | 監督程序與持鎖者同帳號，不需額外權限 |
| `trusted/`（錨點、授權） | trusted 帳號，不可被 group/other 寫 | 全部角色唯讀；owner 帳號不能改，所以無法自己核准 |

這樣每個合法呼叫都只用到自己帳號已有的權限，不需要 ptrace、sudo 或新的特權入口。代價與限制：
- owner 帳號同時是監督程序帳號。owner 帳號若被取得，可以停掉監督程序、自行執行原件；本設計只防 caller 帳號與中斷，不防 owner 帳號本身。授權檔仍由 trusted 帳號寫，owner 不能自行核准。
- caller 帳號能寫自己的收據目錄，所以能寫出收據檔；收尾身分不靠檔案：`FINISHED` 只在**拿到 `GO` 的那個 shim 程序**（peer pid＋pidfd）回報、且它已沒有任何子程序時才寫。工作本身是 shim 的子程序，取不到 shim 的 peer 身分。殘餘：同帳號的**非子孫**程序若能 ptrace 或替換 shim（Yama `ptrace_scope=0`、或 shim 執行檔可被改），可以偽造回報；這屬於「同帳號可改管制資料」的未管制範圍，跨 uid 隔離未驗。
- socket 群組、caller 帳號建立、目錄擁有者設定都要在部署時處理，本票只交設計。

## 6. 管制覆蓋與限制

| 範圍 | 已在 fixture 驗 | 未管制／未驗 |
|---|---|---|
| 手動入口 | 經 shim 的手動啟動逐一受同一規則約束，拒絕發生在啟動與首筆業務寫入前 | 未盤點的入口或副本；不經 shim 直接執行原件 |
| 同帳號 | 同一呼叫帳號的手動與排程請求走同一規則 | 能直接讀取並啟動原件、能改 gate／授權／鎖／run lock／收據的同帳號程序不受管制。跨 uid 角色隔離見 §5，**未驗** |
| root／sudo | — | 一律未管制；`requires_root` 入口在 `coverage` 列為 `REQUIRES_ROOT_ENTRY`。需新增特權入口或改信任邊界者另待裁定 |
| 排程 | fixture 的六個 timer 檔 SHA 全程不變；`coverage` 依 ExecStart 分類（經 shim／直接啟動退役入口／非退役入口）；以 timer 的 ExecStart 實際觸發，結果與手動相同 | 隔離 systemd 的 unit、啟用狀態、`LAST/NEXT` 讀回未做；共同鎖外的重疊寫入未盤點 |
| SAT 與保留原件 | SAT＋三項相依、保留原件在每次讀回與每組驗收結束時比 SHA | SAT 的獨立可信原件、SAT 接手的 peer／封包門（JP-107 第 9 輪五個樣本都停在 `CONTROLLER_PACKAGE_IDENTITY`） |

其他已知限制：
- peer pid 與父子關係取自連線當下，pid 重用的競態未處理。
- `/proc/locks` 只比 inode 與 pid，不比裝置欄（某些檔案系統的裝置欄與 `st_dev` 不同）。
- `GO` 回覆到工作實際 exec 之間仍有極短空窗；在這空窗裡關閘，工作仍會啟動，但它已記為已啟動並持有 run lock，排空與收據檢查會等它。
- fsync 錯誤後，後來的程序無法得知先前的錯誤（Linux errseq 以開檔時取樣）。監督程序端已用落盤的 pending 處理（見 §3）。op 端的殘餘：結案 `COMMIT` 同步失敗、journal 再也寫不進、監督程序的可疑紀錄也寫不進時，可疑標記只在該監督程序記憶體。之後的確認仍會重新 fsync／syncfs；若 errseq 把先前錯誤藏起來，斷電後磁碟上可能沒有該結案，重開機後依磁碟 journal 重判（遺失 `COMMIT` 即為開啟，需 recover）。
- 故障是在 syscall 包裝層注入（`JP108_FIXTURE_FAULTS`：失敗、程序死亡或 SLOW 延遲，不會讓步驟成功），不是真實裝置故障；真實 `ENOSPC`、不同掛載的實際 `syncfs` 範圍未驗（`test_u3` 只以注入的裝置號驗同步目標的選擇）。

## 7. 合成驗收對照

在 linux-test（Ubuntu 24.04、Python 3.12、核心 6.8）與 CI 執行 `python3 deploy/start-gate/test_start_gate.py`。

| 計畫要求／審查項 | 驗收 |
|---|---|
| 預設拒絕 | `test_01` 從未啟動／已停的監督程序；`test_02` 新程序拒絕全部六個入口 |
| 持鎖與授權 | `test_03` 非持鎖者請求開閘被拒；`test_04` 無授權、授權綁錯 registry、授權檔 group/other 可寫，都在首筆寫入前拒絕；`test_05` 參數不符、未知入口、他批、未持 run lock；`test_06` registry 變更無錨點 |
| 正常流程與接手 | `test_10`：預檢與 coverage、三批 close→drain→fence（期間逐入口零啟動、零業務寫入）、recover、授權 unfence、監督程序確認；同一 registry、封包、錨點、鎖路徑與前步產物下，核准入口手動與排程各完成下一筆工作，其他批仍拒絕，原件 SHA 不變 |
| 在途收尾 | `test_11`：close 列出在途准入；工作與其脫離的孫程序未結束前 apply 回 `DRAIN_INCOMPLETE`、零寫入；結束後才改狀態 |
| 雙向爭鎖與整條鏈收尾 | `test_12`：以 base 的 `production-lock.mjs`（真模組）與 `hold` 雙向爭鎖；held 子程序已退出但脫離的孫程序仍在時，持鎖者不釋鎖。**真 `deploy-staged.mjs` 未驗** |
| 程序中斷與接手 | `test_20`–`test_28`、`test_70`（見 §4 表） |
| 良性 I/O 失敗（監督程序） | `test_30` journal 檔 fsync EIO、`test_31` 目錄 fsync EIO、`test_32` `syncfs` EIO、`test_33` 確認紀錄短寫、`test_34` ENOSPC、`test_35` 確認紀錄 fsync EIO、`test_36` 全量讀回 EIO、`test_37` pending 寫不進、`test_38` `syncfs` EIO 且可疑紀錄寫不進；故障後與新監督程序下皆拒絕，同步結果不明者需 recover 後再確認 |
| 良性 I/O 失敗（operation journal） | `test_40` 結案行短寫、`test_41` ENOSPC、`test_42` `COMMIT` fsync EIO、`test_43` `COMMIT` 目錄 fsync EIO、`test_44` `COMMIT` fsync EIO 且 journal 再也寫不進（改由監督程序記可疑）；recover 前，新程序試正常入口、apply、unfence、confirm 都被拒 |
| B1 確認失敗撤回舊准入 | `test_60`：已開放的批次，經授權的重新確認因原件漂移讀回失敗 → 立即拒絕；非持鎖者的確認請求同樣撤回 |
| B2 收據 | `test_61` 短寫、`test_62` fsync EIO、`test_63` 空的 `.done`、`test_63b` 改名後目錄 fsync EIO（`.done` 可見）、`test_63c` 改名後 shim 被殺、`test_63d` 監督程序同步回報的收據失敗、`test_63f`／`63g`／`63h` 監督程序的 `FINISHED` 紀錄 fsync EIO／目錄 fsync EIO／短寫（截回不可見）、`test_63k` 監督程序重啟後晚到的回報：都不是 `FINISHED`，apply 與 recover 首筆寫入前拒絕、confirm 拒絕 |
| 收尾身分與收據目錄（M2） | `test_63i`：非 shim 程序回報 `finish` 被拒，真 shim 之後正常收尾；`test_63j`：收據目錄未預先建立時 `start` 拒絕、零業務寫入 |
| B3 任何變更都先確認收尾 | `test_64`：shim 死亡、工作丟掉 run lock 仍在跑；排他 flock 成功，但 apply 與 recover 都因未 `FINISHED` 零寫入；`test_63e` 監督程序失聯時 recover 零寫入 |
| B4 唯一監督者與啟動邊界 | `test_65` 第二個監督程序拒絕、不動 socket；`test_66` `GRANTED` 後監督程序重啟，`start` 被拒、零業務寫入、零已啟動紀錄；`test_67` `GRANTED` 後關閘，`start` 被拒 |
| B5 開閘時仍持鎖 | `test_68`：確認寫完紀錄後、開放前，請求的 op 被殺、持鎖者釋鎖 → 不開放。開放後再驗的順序（§3 步驟 10）沒有可重現的時間點可測，以設計推論說明 |
| B6 同步失敗跨重啟 | `test_38`、`test_23`、`test_80`（同一結案已確認過，重新確認同步失敗且可疑紀錄寫不進，重啟後舊確認不抵銷新 pending）、`test_35`／`35b`（本次確認紀錄 fsync／目錄 fsync 失敗：截回不可見，重啟後仍需 recover） |
| M1 當前歸屬 | `test_69`：較新的 operation 仍持有時舊 operation 的 recover／confirm 拒絕；`test_81`：較新的 operation 已解封釋出，舊 operation 的 confirm／recover／unfence 仍拒絕，較新者可確認；`test_70` recover 收回整批 |
| 同步範圍 | `test_u3`（注入裝置號）、`test_u4`（同步故障在該次同步回錯） |
| 覆蓋盤點 | `test_50`：timer 直接啟動退役入口時回 `COVERAGE_GAPS` |

原始證據：`JP108_EVIDENCE=<檔案>` 時每個步驟寫一行 JSON：角色、入口、退出碼、閘門代碼與階段、業務寫入數、registry／封包 SHA、程序鏈（holder／op pid、shim／work pid）、鎖 inode／持有者、確認 ID、成功的 fsync／syncfs 清單或失敗清單、可見 bytes、原件前後 SHA。**每一組**開始時寫一行起始原件 SHA、registry SHA，以及封包的登錄 SHA 與實測 SHA；結束時再寫：「准入 ↔ 收據 ↔ FINISHED」對照（含殘留暫存收據）、每個背景程序（shim、持鎖者）的 pid、退出碼與原始輸出、起始與結束的原件 SHA、實測 registry 與封包 SHA（故意改動原件的組會在 `changed` 列出）。排程觸發記下 ExecStart、原始輸出與業務寫入標記。CI 的 JP-108 步驟把這份證據印在 job log 裡。

## 8. 未驗與待核依賴

- owner 核簽的實機入口與角色全集
- `deploy-staged.mjs` 實際執行內容的獨立證明；真 wrapper 與本閘門的整合
- SAT 的獨立可信原件、同環境控制器接手
- 跨 uid 角色隔離（§5 配置：監督程序＝owner 帳號、caller 另一帳號）實際執行；socket 群組與帳號建立
- `hold` 釋鎖規則與真 wrapper 的同等性（§3「為何持鎖不中斷」的前提）
- root／sudo 管制、`requires_root` 入口
- 隔離 systemd 的 timer 讀回
- 斷電持久性、真實裝置 I/O 故障、不同掛載檔案系統的實際 `syncfs`
- 未完成准入（未 `FINISHED`）的 owner 處置流程

以上補齊前，本設計不能當作正式機已管制的證明。
