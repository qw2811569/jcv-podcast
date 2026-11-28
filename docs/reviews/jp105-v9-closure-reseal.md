# JP-105｜v9 closure 修正、失敗 attempt 保留與重封

狀態：**候選包，NO-GO**。實機唯讀證據（`prod-requests/jcv-podcast-jp105-v9-readonly.md`）尚未回覆，正式窗口未指定。JP-99、turbo、4.3、JP-101 維持 HOLD。

## 1. 失敗原因（離線重現）

11/28 06:49 `install` 成功，`verify` 與 `rollback` 都回 `FORMAL_CLOSURE_FAILED`。控制器的 closure 以正式機真實根目錄為準，掃描程式裡寫死的檔名字串：字串對到的檔案若存在，又不在 manifest 或 `runtime-external-inputs.json` 的 `paths` 內，就算 `unshipped`。九個執行期收據在正式機存在，在 Linux 模擬的假目錄裡不存在，所以舊模擬沒抓到。

`deploy/prod-controller/jp105_replay_old.py` 用舊封包原件（`closure.py`、policy、兩份 archive）重播，檔案內容為合成：

| 情境 | BASE（rollback 看到的樹） | TARGET（verify 看到的樹） |
|---|---|---|
| 九檔都不在 | `unshipped` 0 | `unshipped` 0 |
| 單檔在場 | 只多該檔，九次都一樣 | 同左 |
| 九檔都在 | 正好九項，`missing`／`unresolved_code` 空，**與 rollback 回執一致** | 正好九項（合成結果） |

verify 的實機明細已被 rollback 覆蓋，沒有獨立證據。上表 TARGET 欄只說明「這九檔在場時 TARGET 也會因同樣九項失敗」，不能推定 verify 當時沒有更多項。TARGET 比 BASE 多出 110 個「若存在就會被算進去」的候選路徑（`jp105_latent_scan.py` 輸出、封包 `evidence/latent-old-policy.json` 的 `TARGET_only`），來源是 TARGET 新增或改過的程式（formal-reader、postrecord、U3 對帳單、JP-78 錄前預檢、休市表等），多半是相對檔名在各候選目錄的組合。正式機有沒有這些檔沒有證據；改由新 preflight 的 closure 門在停表前判定（見第 3 節）。

## 2. 九個路徑

全部未進 Git、被 `.gitignore` 排除，BASE `2f7dde62` 與 TARGET `120da3cd` 的 manifest 都沒有。寫入端都是原子 rename 或 `writeFileSync`，產生普通檔。closure 的邊來自下表的字面字串，其中兩項是告警文字。

| 路徑（`podcast/` 下） | 寫入端 | 形成邊的字面引用 | 格式 |
|---|---|---|---|
| `.cache/official/tpex_master.json` | `lib/market-fetch.mjs` 官方快取（有可用資料才寫） | `ep64-card-rescue.mjs:32` 允許清單 | 櫃買主檔 JSON |
| `.tmp/post-close/cowork-handoff-latest.json` | `post-close-trigger.sh` → `lib/write-cowork-handoff-receipt.py`；`lib/cowork-handoff-receipt.mjs` reconcile | 同兩支常數及 `lib/lane-health-watch.mjs:154` | `post-close-cowork-handoff/v1` |
| `.tmp/post-close/latest.json` | `post-close-trigger.sh` `LATEST_RECEIPT` | `check-post-close-witness.mjs:7`、`run-temporary-vm-lane.mjs:122` 等 | `post-close-operational-witness/v1` |
| `.tmp/weekly-scorecard/last-attempt.json` | `run-weekly-scorecard.mjs --prepare` 成功與例外兩支 | `post-close-trigger.sh:155` 告警文字 | 最近一次嘗試 |
| `data/author-jobs/ep64/latest.json` | `run-podcast-author-job.mjs`（集數動態） | `lib/ep64-card-rescue-authority.mjs:60` | `podcast-author/v1` |
| `data/card-jobs/ep64/latest.json` | `run-podcast-card-job.mjs`（集數動態） | `ep64-card-rescue.mjs:254` | card job 狀態 |
| `data/industry-map/latest.json` | `prepare-industry-map.mjs`（`plan.updateLatest` 才寫） | 同檔 `:244/:283` | 指向 immutable packet 的指標 |
| `data/notion-sync-state.json` | `sync-transcript-to-notion.mjs` `SYNC_STATE` | 同檔 `:1510` | page-ID keyed |
| `data/vm-runtime/postclose/latest.json` | `run-temporary-vm-lane.mjs`（lane 動態） | 同檔 `:134` 告警文字 | `podcast-vm-lane/v1` |

字面引用的起點：`cf4cec03`（2026-10-07，獨立 repo 匯入）、`7b7236f6`（10-13，industry-map）、`7f3208e3`（10-16，EP64 三項）。正式機上各檔的實際首次出現時間、mode、owner 未知，等唯讀回覆。

## 3. 修正內容（`deploy/prod-controller/`）

1. **policy 只加九個精確路徑**。另加 `runtime_state` 段記寫入端、引用與格式。不加目錄規則：EP64 兩項只限 `ep64/latest.json`；集數與 lane 動態路徑不是字面字串，本來就不會進 closure。`test_58` 證明相鄰集數（ep65、ep640）、多一層目錄、同目錄其他檔名、別的 lane 仍算 `unshipped`。
2. **九檔的型態門**。只接受「不存在」或「普通檔、link count 1、根目錄以下各層父目錄都是實體目錄」。symlink、目錄、硬連結、父層 symlink 都擋（`test_57`）。preflight 與每次 closure 都檢查；只做 `lstat`，不讀內容。
3. **closure 提前到 preflight 判定**。preflight 原本已對 BASE（現場）與 TARGET（封包覆蓋）跑 closure，只檢查可讀性；現在 `missing`／`unresolved_code`／`unshipped` 任一非空就 `PREFLIGHT_BLOCKED`，結果寫進收據 `closure_gate`。這次的失敗會在停表前擋下；正式機若另有未知執行期檔，也在停表前擋下（`test_56`、模擬 d1）。
4. **closure 觀察按動作保留**。`closure_observations` 逐筆記 `verify`／`restore`／`resume-unchanged`，rollback 不再覆蓋 verify 的明細。舊欄位 `closure_observation` 保留。
5. **舊 attempt 留作歷史，新 attempt `p3-120da3cd-v9r2`**。seal 升 `v5`，封入 `prior_attempts`：
   * 每個命令先持有所有其他 attempt 的 `*.command.lock`（唯讀開啟，不建立、不寫入），再讀自己的 state。舊命令執行中，新命令拒絕（`PEER_ATTEMPT_LOCK_HELD`）；新命令執行中，舊命令拿不到鎖（`test_59` 從持鎖區內實測）。兩個新 attempt 互搶也是雙方拒絕。
   * 任何其他 `controller.py` 程序存在就拒絕（`CONTROLLER_PROCESS_PRESENT`）。舊控制器失敗時是放鎖後才寫 state，這條補上那段空窗。
   * 舊 attempt 必須存在、`status=ROLLBACK_FAILED`、seal `88d2ddac…`；整個目錄（state、journal、inventory、restore archive、blob）的 metadata 與 SHA 記進 preflight，backup 時比對，之後每次 CAS 再比，有變就 `PEER_ATTEMPT_DRIFT`。舊鎖本身記 inode／size。
   * `deploy-backups` 裡的其他 attempt 必須已在 `DEPLOYED_VERIFIED`／`ROLLED_BACK`／`RESUMED_UNCHANGED`；不明項目或非終態都拒絕。
   * 換 ID 不會繞過 drift：BASE 全 465 檔、設定、pins、單元、protected 資料、release tick 的比對都照舊。
6. **不改的部分**：TARGET `120da3cd`、BASE `2f7dde62`、manifest、`NEW_FILES`、兩份 archive（與舊包逐 byte 相同）、`PREFLIGHT_DRIFT` 門、回退流程、`DEPLOYED_VERIFIED` 後無一鍵回退。

### 舊控制器路徑為何不能用

| 舊命令 | 現況 | 結果 |
|---|---|---|
| `rollback` | `ROLLBACK_FAILED` 不在允許清單 | `PHASE_ROLLBACK_STOP`，**而且會把錯誤寫回舊 state** |
| `restore` | 需 `ROLLBACK_READY` | 拒絕 |
| `resume-unchanged` | 需 install 寫入中失敗的標記，且 timer 從未被 rollback 啟動 | 拒絕（install 已完成；timer 已由本人授權另行啟動） |
| `status` | 會取舊命令鎖與 producer advisory 鎖 | 不寫 state，但不是零寫入採證入口 |

所以舊 attempt 不再執行任何命令；新包用自己的 attempt，沿上面第 5 點證明互斥。模擬 d4 實測：新 attempt 備份後若有人跑舊 `rollback`，舊 state 被寫入 error，新 attempt 下一步 `quiesce` 以 `PEER_ATTEMPT_DRIFT` 停在停表前。

## 4. 驗證

* 控制器測試：Linux 60 項全過（原 54 項＋JP-105 新 6 項，`test_55`–`test_60`），macOS 52 過、2 項為已知平台假紅（`/usr/lib/python3`、`root:wheel`）。
* Linux 離線演練 `simulate_jp105.py`：從 Git `914b51c9` 重建舊包，7 個 artifact 與交付的舊包 SHA 完全相同（seal `88d2ddac…`）。
  * 舊包重現：install 成功、verify 與 rollback 各自 `FORMAL_CLOSURE_FAILED`，兩份觀察都正好九項；state `ROLLBACK_FAILED`、檔案回 BASE、六支 timer 停；再模擬本人授權的六支 `start`。
  * 新包正向：同一個 HOME 上 preflight→resume `DEPLOYED_VERIFIED`，closure gate 全空，九檔型態都 `file`，舊 attempt 目錄與鎖完全不變，六支 timer 與五個固定 NEXT 和開始前相同，postrecord 維持 disabled/inactive。
  * 強制 verify 失敗：不 resume；`rollback` → `ROLLED_BACK`，BASE 465 檔核過、14 個新檔不在、六支 timer 恢復。restore 的驗證失敗時維持 `ROLLBACK_FAILED`，timer 停著。
  * 拒絕：未知執行期檔、symlink 收據、舊鎖被持有、命令之間舊控制器寫入、preflight 與 backup 間 release tick、備份後外部漂移、resume 時固定 NEXT 改變，全部在對應門擋下。
* 範圍：systemd、hostname、metadata、主機設定與九檔內容是合成的；九檔 mode／owner、`deploy-backups` 內容、舊 attempt 實際大小都還沒有實機資料。

## 5. 缺的實機證據

見封包 `EVIDENCE-GAPS.md`。最關鍵三項：九檔 `lstat`、`deploy-backups` 清單（新 preflight 遇到不明項目會擋）、可引用的完整 BASE 驗證收據。補齊前 NO-GO。

## 6. 第 1 輪退修（#196 `6f78e9aa`，2 blocker／4 major）

| 審查項 | 修正 | 驗證 |
|---|---|---|
| B1 停表後歷史 attempt 變動卡死回退 | `peer_check()` 分兩類：前進階段（quiesce／install／verify／resume）照舊拒絕；回 BASE 路徑（restore、resume-unchanged、status）先重新證明互斥（重取所有 command lock、無其他 `controller.py`、無未封入的控制器包），把變動記進 `peer_drift` 再繼續。檔案樹、單元、protected 資料的 CAS 不變，照樣擋 | `test_61`：install 後、quiesce 後兩種歷史變動都 `ROLLED_BACK` 並留 `peer_drift`；同時有其他控制器程序時 restore 拒絕；歷史變動加樹漂移仍 `ROLLBACK_FAILED`。模擬 c3 |
| B2 互斥只涵蓋掃描當下的鎖 | 新增 `session`：backup→quiesce→install→verify→resume（或失敗後唯一一次 rollback）在**同一個程序**完成，自己的鎖和所有舊 attempt 鎖從頭持有到尾；錯誤與狀態寫入都在鎖內（`main` 改成鎖內記錄）。正式後端（`session_only`）拒絕單步前進命令（`SESSION_REQUIRED`），單步只留給回復（status／rollback／ROLLBACK_DRAINING 的 observe／restore／resume-unchanged）。`deploy-backups` 只收封入的舊 attempt（每個都要有鎖檔），`~/.local/share/*/controller` 與 `deploy-backups/*/seal.json` 的每份控制器包都必須屬於本 attempt 或封入的舊 attempt，否則拒絕 | `test_62`：session 期間每次存檔與 verify 時，舊鎖都拿不到；`test_59` 未封入 attempt／鎖／包都拒絕。模擬 b：session 中途**真的執行舊控制器** `status`／`rollback`／`resume-unchanged`，三個都在自己的 flock 失敗，舊 state SHA 不變 |
| M1 九檔先被讀才驗型態 | `read_inventory` 一開始（protected 掃描、closure resolver 之前）就跑 `lstat` 型態門；九檔不進一般可讀性探測（不開檔、不跟隨），closure 結束後再 `lstat` 一次要相同 | `test_64`：symlink 收據與其目標都沒被 `readable()` 碰到；普通檔收據也不被探測 |
| M2 VERIFIED→resume 空窗 | `resume()` 啟表前重跑 closure＋九檔型態（記成 `resume` 觀察）；`resume-unchanged` 未經 restore 時也跑 | `test_63`：verify 後換成 symlink 或多一個未知執行期檔，resume 都拒絕、timer 不啟動 |
| M3 backup 完成到停表 | session 在停表前硬擋：`quiesce_by` 已過、離 `window_end` 少於 `rollback_reserve`、任一 timer 的 `LastTriggerUSec`／NEXT 與 preflight 收據不同（含 backup 寫備份那段）、有 jcv-podcast job、有工作在跑。這些都在停表前，狀態留 `BACKED_UP` | `test_62`、模擬 d5b／d5c／d8 |
| M4 目的端未核清單 SHA | 操作卡先比對核准的 `PACKAGE-SHA256SUMS` 完整 SHA（由正式請求提供），再 `sha256sum -c` | 操作卡第 3 節 |

### 互斥的邊界

session 期間能證明排除：所有封入 attempt 的控制器（它們用同一把 `<attempt>.command.lock`，實測舊 v9 控制器被擋）、任何正在跑的 `controller.py`、`~/.local/share` 與 `deploy-backups` 內未封入的控制器包。**證明不了**的是放在上述位置以外、從沒執行過的控制器包：它沒有鎖檔可持有。這要靠實機清單（`EVIDENCE-GAPS.md`），沒清單前正式互斥不成立，維持 NO-GO。

### 時間

正式機只有舊回執：preflight 91–101 秒、backup 58–72 秒（成功那輪 preflight 起算到 backup 完成 163 秒）。新版 session 的 backup 會重跑 preflight，並多算舊 attempt 目錄（約 60 MB tar＋34 MB state＋files）的 SHA。release 每 300 秒一跳，跳了就在停表前被擋，所以時間不足會安全失敗，但會浪費窗口。新版正式耗時沒有實測，不定窗口。Linux fixture：preflight 1.94 秒、session 7.91 秒（backup 4.77、install 0.58、verify 1.38、resume 0.99），不能拿來校準正式機。

## 7. 08:15 實機補件後的判定：BLOCKED（NO-GO）

`done-jcv-podcast-jp105-v9-readonly-followup.md`（READ_ONLY writes 0，皆為當時快照）：BASE 465／465 相符；九檔 link count 都是 1；舊 attempt 的 seal、inventory、restore archive 與 state 記錄相符（目錄 135,582,745 bytes、492 檔）；舊鎖是 0 byte 一般檔；當時沒有 controller 程序。

`deploy-backups` 除了 `p3-120da3cd-v9` 還有：

| 項目 | 狀態 | 為何不能安全處理 |
|---|---|---|
| `preflight-narrow-20261112-2ce3ba0c-v3`（含 `.command.lock`） | **`DRAINED`，非終態** | 這個 attempt 的控制器照它的狀態機還可以 `install`。session 期間能持有它的鎖擋住它，session 以外擋不住；把它封成「歷史」等於忽略一個還能寫的入口 |
| `jp58-d561f472-v5`（含 v4、v5 兩把 `.command.lock`） | `ROLLBACK_FAILED` | 它的控制器版本在 ROLLBACK_FAILED 下還接受哪些命令未核；v4 有鎖無目錄 |
| `sat-2f7dde62-r7`、`sat-2f7dde62-r7-recover`、`sat-2f7dde62-r7.controller-lock` | state 不存在或讀不到 | 鎖的命名不同（`.controller-lock`），不是同一套互斥機制 |
| 11 個 `codex43`–`codex76`、`prod-data-recovery-20261104-edcfbbea` | state 不存在或 root 才讀得到 | 未知入口 |

另有 `deploy-staging/sat-2f7dde62-r7` 一份 manifest 副本，代表 `~/.local/share` 以外還有控制器相關的 staging 位置，未列入目前的包掃描。

新控制器面對這個現場會在 preflight 一次列出全部 20 項並拒絕（`PEER_ENTRIES_REFUSED`），不建立 attempt、不停表；`test_65` 與模擬 d9 用同樣的名稱與型態驗過。這是正確的失敗方式，但也表示**在現場不變的情況下，這包不能上線**。要往下走，得先由 owner 處理（本票不做，也不碰舊狀態）：

1. `preflight-narrow-…-v3` 的 `DRAINED` 怎麼結束（例如由它自己的受審流程收尾），或證明它的控制器已無法執行。
2. `jp58-d561f472-v5`、`sat-2f7dde62-r7*`、codex／recovery 各目錄的狀態與控制器版本，逐一判定是否可以封成歷史、各用哪把鎖。
3. 主機上所有控制器包位置（含 `deploy-staging`）的清單。

上述有結論後，才能把確認過的項目封進 `PRIOR_ATTEMPTS`（每項都要有 seal 與終態）並重封；新版正式耗時也仍未實測。

## 8. 第 2 輪窄修（#196 `10530bc1`，本人准 2 blocker／2 major；minor 不修）

| 審查項 | 修正 | 驗證 |
|---|---|---|
| B1 回退把未知入口當歷史漂移 | `peer_check()` 不再吞 `peer_attempts()` 的拒絕：未知目錄、`.controller-lock`、未封入鎖、雜項檔在任何階段都拒絕。回退時唯一可放行的差異是「封入的舊 attempt 內容」，且該 attempt 的鎖仍由本程序持有（同 inode）；鎖被換掉也拒絕 | `test_66`：四種未知入口＋舊鎖換 inode，rollback 都 `ROLLBACK_FAILED`、沒寫任何檔、不記 `peer_drift`；`test_61` 舊內容變動仍可回退 |
| B2 封包身分未證明使用同一把鎖 | `sealed_packages()` 要求每份控制器包（`~/.local/share/*/controller`、`deploy-backups/*`）的 `seal.json` 與 `controller.py` 都和本包或封入舊包**逐 byte 相同**（舊包封入 `controller_sha256 7eea225a…`，即離線實測會被同一把 `p3-120da3cd-v9.command.lock` 擋住的那支）。每次 CAS（含前進階段）重取鎖、重掃程序與封包 | `test_67`：backup 後出現改過的副本，quiesce 在停表前拒絕；deploy-backups 內被改的副本拒絕。模擬：真舊包放進 `~/.local/share` 被接受、改一個 byte 被拒（d10） |
| M3 停表時間門太早 | `quiesce()` 跑完 CAS 雜湊後、送出 stop 前，再核一次期限、回退預留、tick、jobs、忙碌（session 傳入 gate） | `test_68`：四種情況在 CAS 期間發生，都停在 `BACKED_UP`、沒 stop |
| M4 `session:install` 不相容 | `resume-unchanged` 的 install 錯誤條件只多收精確字串 `session:install`；其他資格（寫入中失敗旗標、未啟過 timer、全部 BASE 證明）不變 | `test_69`：session 內 install 首寫失敗、回退也失敗 → `resume-unchanged` 允許並成功；session 的 verify 失敗不符資格 |

## 9. 09:14 舊入口盤點後的前提（`done-jcv-podcast-jp105-legacy-attempt-inventory.md`，READ_ONLY 快照）

- **甲系（`<attempt>.command.lock`）**：v3（schema v1）、jp58-v5、p3-v9（v4）各拿各的鎖，舊控制器彼此不互斥；jp58-v4 只剩孤兒鎖。新控制器在 session 內會**同時持有**所有現存的甲系鎖，所以這些控制器在 session 期間進不來（已用真舊 v9 控制器實測）；但這只對「鎖檔已存在、控制器照自己的 attempt 名取鎖」成立，不是全主機共用一把鎖。
- **乙系（root 持有的 `sat-2f7dde62-r7.controller-lock`＋TICK_LOCK）**：sat-r7／r7-recover 與 `deploy-staging/sat-2f7dde62-r7`（現行 BASE 的部署入口副本）用另一套鎖，新控制器無法也不應去持有 root 的鎖。
- **root 持有、讀不到**：codex43、codex76、9 個 codex 目錄內的 `rollback.py`、prod-data-recovery 的 `rollback.py`、sat-r7 的 state、`lock-recovery/codex47`。能不能執行、用什麼鎖都未知。
- 沒有排程引用不代表入口不能被人執行；v3 `DRAINED` 只是狀態值，不證明能 install（它停在 `Permission denied`）。`deploy-staging`、`lock-recovery` 不在新控制器的封包掃描範圍內，本輪依指示不擴大範圍。

新控制器對這個現場的反應是 preflight 一次列出 20 項並拒絕（`test_65`、模擬 d9 改用盤點的實際名稱、root 目錄設成不可讀，並模擬有人持有 SAT `.controller-lock`），不建 attempt、不停表。**共用鎖契約在正式機不成立，維持 NO-GO。** 要往下走需 owner 決定：另設一把全主機共用的部署鎖（新設計、需另審），或依正式請求把舊入口保留原件退役（例如搬到 retired/ 並記 SHA），並由有權限者唯讀檢查 root 項目。本票不做這些變更。

## 10. 第 3 輪窄修（#196 `4eedd5ee`，1 blocker／1 major）

| 審查項 | 修正 | 驗證 |
|---|---|---|
| B 從 `BACKED_UP` 走 rollback 會先停表才拒絕未知入口 | `rollback()` 在切換 `ROLLBACK_DRAINING`、停任何 timer 之前，先重新證明互斥並跑 `peer_check()`；未知目錄、`.controller-lock`、未封入鎖、雜項檔都在這裡拒絕，狀態不變。封入舊 attempt 的內容變動照舊記錄後繼續 | `test_70`：`BACKED_UP` 下四種未知入口，rollback 拒絕、仍 `BACKED_UP`、沒 stop、timer 全在；`test_66` 已安裝的情況也改成在換階段前拒絕 |
| M 最後一輪查詢可能耗盡時限或回退預留 | 停表 gate 改成先跑 systemd／程序查詢，再判定 `quiesce_by` 與回退預留，判定完到送出 stop 之間只剩寫入 `DRAINING` | `test_71`：gate 內查詢耗時跨過期限或吃掉預留，都停在 `BACKED_UP`、沒 stop |

已過審的封入 v9 身分／鎖契約與 `session:install` 復原資格未改。

## 11. 第 4 輪窄修（#196 `c2fd47e8`，1 major）

| 審查項 | 修正 | 驗證 |
|---|---|---|
| M 時間檢查通過後，`phase('DRAINING')` 的狀態檔與目錄 `fsync` 仍可能吃掉期限或回退預留才送 stop | `quiesce()` 在 `DRAINING` 落盤後、送出 stop 前，只看時鐘再判一次 `quiesce_by` 與回退預留。過了就把停表意圖以落盤方式撤回 `BACKED_UP`（移除 `drain_started`、記 `quiesce_withdrawn`），不送 stop；session 依 `drain_started` 判斷不進回退，與落盤前被拒相同 | `test_72`：落盤耗時跨過期限或吃掉預留，都回 `BACKED_UP`、沒 stop、timer 全在、`status` 可讀、CAS 仍過；預算內的正常路徑照常 `DEPLOYED_VERIFIED` |

復原契約不變：`DRAINING` 仍在 stop 之前落盤（中途當掉時狀態不會落後於 timer）；其他階段、`resume-unchanged` 資格與回退流程未改。

## 12. 第 5 輪窄修（#196 `55255cce`，1 major）

| 審查項 | 修正 | 驗證 |
|---|---|---|
| M 停表意圖落盤失敗或停表前中斷，可能被當成已停表、由自動回退送 stop | 意圖與事實分開：`DRAINING`＋`stop_intent` 只是意圖；`stop_sent` 只在 stop 呼叫返回且 timer 讀回 inactive 後記錄。`DRAINING` 寫入失敗（寫不進或 fsync 失敗）或落盤後時間不足 → 不送 stop，盡力撤回 `BACKED_UP` 並留 `quiesce_withdrawn`。session 只在 `stop_sent` 時自動回退；有意圖無確認（寫入後一切再寫都失敗、程序中斷、stop 呼叫失敗）保留 `DRAINING` 並由 `status`／session 回報 `stop_unconfirmed`，不自動回退、不誤記成功 | `test_73`：寫入失敗與 fsync 失敗都回 `BACKED_UP`、沒 stop、timer 全在；落盤後所有寫入失敗、程序在 stop 前中斷、stop 呼叫失敗都留可辨識的 `stop_unconfirmed`、沒有自動回退；真正停表後 verify 失敗仍在同一 session 回退成 `ROLLED_BACK` |

真正停表後的復原契約（rollback／restore／resume-unchanged 條件）不變；人工 rollback 仍依原規則由 owner 決定。
