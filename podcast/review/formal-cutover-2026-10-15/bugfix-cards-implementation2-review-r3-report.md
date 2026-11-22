REJECT

# bugfix-cards implementation2 施工審查 R3（最後一輪，獨立 Claude，只讀）

日期 2026-10-16(Fri)，Asia/Taipei，22:24～22:40。physical cwd=/home/chenkuichen/app/jcv-podcast.worktrees/bugfix-deploy-candidate，hostname=jcv-code-dev（開發機）。shared-context check PASS（revision 43，state SHA 3318efad…）。沒有改 source/test，沒有 commit/push/deploy，沒碰正式機、真 EP64、真圖卡模型、Notion 或通知，沒派 agent。graph 沒有本 worktree index，用 rg／read。只在本目錄新增：本報告、2 個反例測試＋log、1 個預算探針＋log、2 份回歸 log（檔名都含 `-review-r3-`）。

## 結論

R3 pin（36 檔）**REJECT**。必修 2 項：

- **R3-1 HIGH（F1b 出口）**：研究卡還在兩輪之間（或待人工修）時，稿件一被合法採用，研究 lane 和完整 lane 同時卡死，三組圖卡都不再前進，也沒有 next_action。實跑重現。
- **R3-2 中高（R3 自己引入的回歸）**：卡片程序在 guard-lease 寫入後、finally 之前被殺，下一輪回收 stale lease 時丟 `ReferenceError`，lease 永遠不刪，研究卡 lane 永久 INPUT_BLOCKED。R2 版本這段是對的。實跑重現。

另外，施工者明列的時鐘／inspector 限制不是單純「證據不夠漂亮」：fixture 把研究卡放在次日 00:30、採用放在前一天 22:45，等於只測「研究先全部完成、稿才來」這一種順序；真實時鐘下「稿件在研究兩輪之間到達」這個順序正好就是 R3-1。依 brief，不因施工者明說限制就免除。

R2 的 NEW-1、L1、R1 F1～F8 舊反例在釘版碼上都轉綠，沒有回退；救援 23 條測試也綠。

## 來源 SHA

- 開審 22:24：36/36 與 `bugfix-cards-implementation2-review-r3-source.json` 一致；9 個受保護來源 same_as_HEAD 全為 true；HEAD=4dfb7da9e6fffd529f9940cce5b04230d41c19d0，8975c2e 是 HEAD 祖先。
- 收尾再核一次，結果附在本報告最末段。
- 兩份保存 fixture（`bugfix-cards-r3-pinned-manual/`、`-pinned-auto/`）內 tools 36/36、受保護 9/9 與 pin 相同。

## 必修

### R3-1 HIGH：研究 scope 未驗收前稿件被採用，兩條 lane 一起卡死（F1b 出口不完整）

- 位置：podcast/tools/run-podcast-card-job.mjs:866–887。只要 `owner && !marker && draft.md`，dispatcher 就進這個分支；研究 scope 只用 `check:true` 檢查（:872），不是 VERIFIED 就直接回 `INPUT_BLOCKED`（:873）。研究 lane 真正會跑下一輪的非 check 路徑在 :888 以後（:930–:974），這個分支之後永遠走不到；完整 lane（:886）又要求研究 scope 已驗收。所以只要稿件比研究卡先到，兩邊互等。
- 觸發條件（都是正常流程）：18:30 主筆失敗、研究 owner 綁定 → 研究第 1 輪被審核退件（REVIEW_REQUIRED，還剩第 2 輪）或兩輪都退件在等 Code 人工修（REPAIR_REQUIRED）或 release producer 中途停（RELEASE_BLOCKED）→ 這段期間主筆走受控補寫、delivery 合法採用 → 之後每個 tick。
- 反例：`bugfix-cards-implementation2-review-r3-repro-adopt-before-scope.test.mjs`。setup 照抄施工者 native fixture（真 renderer／producer／gates，離線模型簽名），唯一差別是第 1 輪 codex 寫 REJECT；採用用施工者自己的 `adoptSyntheticFullManuscript`（真 runDeliveryJob／inspectDeliveryEvidence）。
  - 對照組（不採用）：第 2 個 tick 照常跑第 2 輪（producer-2、reviewer-2、兩份 release attestation），研究 scope VERIFIED。PASS。
  - 採用組：00:40、00:50 兩個 tick 都是 `cards=INPUT_BLOCKED`、`research_lane=REVIEW_REQUIRED`、`next_action=null`、`full_episode_blocker=null`；`--check` 也是 INPUT_BLOCKED；新模型啟動 0 次；研究 attempts 停在 1；`data/card-jobs/ep60/full-episode` 不存在。FAIL（反例成立）。
  - log：`bugfix-cards-implementation2-review-r3-repro-adopt-before-scope.log`。
- 為什麼一定要修：剩下的付費第 2 輪和既有人工修復入口都變成不可達，研究卡本身也做不完；三組必交圖卡沒有任何自動或受控出口，連 R2 那句「主責須承接受控匯入」都沒有。唯一能動的方法是刪已採用的 draft.md，這違反「不改已錄／已發布事實」。REPAIR_REQUIRED 和 RELEASE_BLOCKED 走的是同一行 :873，我只實跑了 REVIEW_REQUIRED，另外兩種是讀碼推定。
- 最小修法：:873 不要直接回 INPUT_BLOCKED。非 check 時改跑 `runCardJobInternal(options, RESEARCH_EXECUTION)`，讓研究 lane 照原本的額度、writer lease、人工修復和 release 續跑規則把自己做完；研究 lane 本來就不讀稿件（snapshot researchOnly），所以稿件已採用不影響它。回傳時根狀態維持未完成，並寫明「研究 scope 未完成，完成後下一個 tick 才匯入完整 lane」。check 模式回同樣的說明，不要只回 INPUT_BLOCKED。本反例要放進測試做 RED→GREEN，至少涵蓋 REVIEW_REQUIRED 和 REPAIR_REQUIRED 兩種。

### R3-2 中高：stale guard-lease 回收路徑在 R3 變成 TDZ 例外，研究 lane 永久卡住

- 位置：run-podcast-card-job.mjs:932–943 讀 `leaseWritten`，但它在 :948 才用 `let` 宣告，兩者在同一個 block。JavaScript 的 TDZ（變數宣告前不能讀）會讓 :943 丟 `ReferenceError`，被 :976 吃掉變成 `INPUT_BLOCKED`。R2 版本（`bugfix-cards-r3-before-source.mjs:902`）這行是無條件 `fs.unlinkSync(leaseFile)`；R3 改 L1 時把它一起換成了 `if (leaseWritten) …`。
- 觸發：卡片程序在 :963 寫 lease 之後、:972 finally 之前被 SIGKILL／SIGTERM／OOM／重開機（中間會 spawn 研究 checker，不是零秒）。這個分支本來就是專門處理這種 crash 的。
- 反例：`bugfix-cards-implementation2-review-r3-repro-stale-lease.test.mjs`（tmp fixture、離線 runner）。模擬崩潰程序：取 guard、綁 owner、寫 lease（pid 為已結束的程序）。結果連續兩個 tick 都是 `research_lane=INPUT_BLOCKED`、error `Cannot access 'leaseWritten' before initialization`，lease 檔一直都在，0 次模型啟動。guard 本身有被釋放（不會擋住主筆或 delivery），但研究卡這一集永遠不會再做，錯誤訊息也沒有可操作的下一步。log：`bugfix-cards-implementation2-review-r3-repro-stale-lease.log`。
- 為什麼現有測試沒抓到：213／我的 231 條裡沒有任何一條走 stale lease 分支（rg `guard-lease` 只命中 L1 的 ENOSPC 注入）。
- 最小修法：:943 改回無條件 `fs.unlinkSync(leaseFile)`（前面已證明原持有者死了，也已釋放它的 guard），或把 `let leaseWritten = false` 移到 :931 之前。把本反例加入 research-card-admission-r3.test.mjs。

## 驗收缺口（brief 第 4 項，不因施工者明說而免除）

- native 證據的實際順序：研究卡 producer 的 now 是次日 00:30（MISSED_ISSUANCE 晚窗），delivery 用播出日 22:45 的 clock port，完整 lane 次日 00:40。時間倒退，所以只證明了「研究已全部 VERIFIED 之後才有稿」這一種順序。
- delivery 的 author inspector 被換成固定回 `SELF_REVIEWED_DRAFT`，但 author latest 仍是 `AUTHOR_CHILD_FAILED`，marker 是 fixture 自己刪的，不是主筆受控補寫交易關掉的。真實 inspector 看到這個狀態不會放行採用。受控補寫 3/3 是另外單獨跑的，沒有串成「主筆補寫 → delivery 採用 → 完整 lane」一條鏈。
- 判定：這不是「單調真時鐘的正式 timer witness」，施工者自己也這樣寫。我用同一套 fixture、只改順序（稿件在研究兩輪之間到）就打出 R3-1，表示這個限制遮住了真問題，不能當成可接受的範圍說明。修完 R3-1 之後，至少要補一條「研究進行中 → 稿件採用 → 研究自己做完 → 完整 lane 接續」的單調時間 fixture；正常有 issuance 的週五（不是 MISSED 晚窗）也要有一條。

## 低嚴重度（不阻擋，列給主責參考）

- L-a 刪收據會重開已用的輪次：把 `data/card-jobs/ep60/full-episode/latest.json` 移走（只在 scratch 複本做，保存的證據目錄沒動），下一個 tick 又叫了 `producer-2.md`、`reviewer-2.md` 兩次模型，前一次第 2 輪的用量紀錄也從收據消失。這和舊 lane 刪 latest.json 會從頭算的行為同類，不是 R3 新引入的，但和「不能 reset 或第三輪」的要求有落差。探針：`-review-r3-probe-full-receipt-delete.mjs`／`.log`。
- L-b lib/research-card-full-import.mjs:50–57 的 `readResearchImport` 有核研究收據的 SHA，但沒核 `imported.attempts` 等不等於該收據的 attempts。完整 lane 已有 latest 時，會被 `inherited_attempts` 比對擋下；只有「匯入檔存在、完整 lane 收據還不存在」時才有空隙。修法是一行等值比對。
- L-c production-ops-projection.mjs:305 的 ops-status 只讀 `data/card-jobs/<ep>/latest.json`。owner 綁定後，研究 lane 和完整 lane 的真實狀態都不會出現在 ops 畫面。這支不在 36 檔 pin 內，屬於呈現不一致。
- 檢查過、沒有問題的：匯入只准「追加」的比對（`extension`）不允許改或刪原本的值；研究的 PNG／HTML、研究收據、兩份 release attest、owner、friday-release.jsonl 都逐 byte 鎖住。QA config 雖然可以在研究 scope 內加新欄位，但研究像素是固定的，加欄位放寬不到研究卡。刪掉 research-import.json 時，研究 scope 的 check 先失敗，是 fail-closed，不會洗白。

## brief 必審項目對照

| 項目 | 結果 |
|---|---|
| 1. NEW-1：綁 owner 移進 guard，重讀 marker／18:30／AUTHOR_CHILD_FAILED／child 已結束，不分 producer | 讀碼 :952–:961 符合；`R2-NEW` 反例與對照組都綠 |
| 1. L1：lease wx 失敗只釋放自己的 guard | `R3 L1` 綠；但同一段改動引入 R3-2 |
| 1. 原 F1 反例 | REPRO-1～7 全綠 |
| 2. F1b：研究已驗收後才採用 → 匯入 → 完整 lane | 施工者 native manual／auto 各 1/1（我讀 log 並核 fixture pin）；匯入保護讀碼符合 |
| 2. F1b：研究未驗收時就採用 | **R3-1 卡死** |
| 2. 繼承額度、round1→round2、耗盡走人工兩方確認、全三組 gates | 讀碼符合（:1296–:1306、:1772–:1938）；manual／auto native log 綠 |
| 3. R1 F1～F8、F5 copy、source／gates／cost、救援合成 | 核心子集 231/231、救援 23/23 綠 |
| 3. 匯入不放寬研究 scope／raw／canonical／QA／budget | 符合，除 L-a／L-b 兩個低嚴重度 |
| 4. 時鐘／inspector 限制 | 見「驗收缺口」，不免除 |

## 實跑清單（全部 tmp 或 scratch fixture、離線模型、0 次真模型花費）

| 檢查 | 結果 | log（本目錄） |
|---|---|---|
| 核心子集：run-podcast-card-job、prepare-friday-release、amend-friday-copy、report-cost、research-card-lane、full-import、gates、boundary、dispatch、admission-r3 | 231/231，exit 0 | `-review-r3-core-subset.log` |
| ep64-card-rescue＋authority | 23/23，exit 0 | `-review-r3-rescue.log` |
| R3-1 對照組／採用組 | 1/2：對照 PASS，採用組 FAIL（反例成立） | `-review-r3-repro-adopt-before-scope.log` |
| R3-2 stale lease | 0/1（反例成立） | `-review-r3-repro-stale-lease.log` |
| L-a 刪完整 lane 收據 | 重開 2 次模型啟動 | `-review-r3-probe-full-receipt-delete.log` |

施工者的 RED→GREEN 證據（admission-red、lease-red-final、full-red-final）和 pinned-core 213、native manual／auto、author ledger 3/3，我都讀過 log。依 brief，沒有重跑 28 分鐘整套，也沒有重跑 native 長流程；沒有用 R3_FIXTURE_SAVE。

## 限制

- 模型全部是離線 fixture，簽名是合成的，不能說成真模型看過圖。本審是工程施工審查，不代表正式 timer、真人圖卡、Notion 或通知驗收。
- R3-1 只實跑了 REVIEW_REQUIRED；REPAIR_REQUIRED 和 RELEASE_BLOCKED 是同一行 :873 的讀碼推定。反例沿用施工者 MISSED fixture 的 00:30／00:40 晚窗時間，有 issuance 的一般週五沒有另外跑。
- R3-2 的崩潰是在同一個 node 程序內「照狀態擺出來」模擬的（dead pid＋lease＋guard），沒有真的送 SIGKILL。

## 下一步

依 brief，本輪是最後一輪，REJECT 後施工者封存 bug4 PARTIAL，不修、不開 R4。R3-1 和 R3-2 的修法、反例檔和行號留給主責之後另案處理。本審不代主責簽字。

## 收尾 SHA 核對

2026-10-16(Fri) 22:37:25 +0800：36/36 與 pin 一致、無漂移；9 個受保護來源仍等於 HEAD；HEAD 仍為 4dfb7da9e6fffd529f9940cce5b04230d41c19d0。staged 的 source/test 清單和開審時相同；本審新增的檔案只在本 review 目錄。
