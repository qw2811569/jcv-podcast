REJECT

# bugfix-cards implementation2 施工審查 R3（最後一輪，獨立 Claude，只讀）

完整報告存在 `/home/chenkuichen/app/jcv-podcast.worktrees/bugfix-deploy-candidate/podcast/review/formal-cutover-2026-10-15/bugfix-cards-implementation2-review-r3-report.md`。

審查環境：2026-10-16(Fri) 22:24～22:40，開發機 jcv-code-dev。cwd 是本 worktree，shared-context check PASS（revision 43）。

我沒有改 source 或 test，沒有 commit、push、deploy，沒有碰正式機、真 EP64、真圖卡模型、Notion 或通知，也沒有派 agent。新增檔案只在該 review 目錄，檔名都含 `-review-r3-`。

## 結論

36 檔 pin 判 **REJECT**，有 2 項必修，兩項都實跑重現了：

- **R3-1 HIGH（F1b 出口）**：研究卡還在兩輪之間、或兩輪都退件在等 Code 人工修時，如果稿件先被合法採用，研究 lane 和完整 lane 會一起卡死。三組圖卡都不再前進，也沒有 next_action。
- **R3-2 中高（R3 自己改出來的回歸）**：卡片程序如果在寫完 guard-lease 之後、finally 之前被殺，下一輪回收這個殘留 lease 時會丟 `ReferenceError`。lease 永遠刪不掉，研究卡 lane 永久停在 INPUT_BLOCKED。R2 版本這段是對的。

R2 的 NEW-1、L1 和 R1 的 F1～F8 舊反例，在釘版碼上全部轉綠，沒有退回去。救援的 23 條測試也是綠的。

## 必修 1：R3-1，稿件早於研究卡完成就卡死

**位置**：`run-podcast-card-job.mjs:866–887`。

- 只要條件是「owner 已綁、marker 不在、draft.md 存在」，就會進這個分支。
- 研究 scope 在這裡只做 `check:true` 檢查（:872），不是 VERIFIED 就直接回 `INPUT_BLOCKED`（:873）。
- 研究 lane 真正會跑下一輪的路徑在 :930–:974，從此再也走不到。
- 完整 lane（:886）又要求研究 scope 已經驗收，所以兩邊互等。

**反例**：`-review-r3-repro-adopt-before-scope.test.mjs`。setup 照抄施工者的 native fixture，用真 renderer、producer、gates 和真 delivery 採用；唯一差別是第 1 輪 codex 寫 REJECT。

| 情境 | 結果 |
|---|---|
| 對照組（稿件沒被採用） | 下一個 tick 照常跑第 2 輪，研究 scope VERIFIED |
| 採用組（第 1 輪退件後稿件被採用） | 兩個 tick 都是 `INPUT_BLOCKED`／`REVIEW_REQUIRED`；`next_action` 是 null；0 次模型；研究 attempts 停在 1；`full-episode` 目錄沒有建立 |

REPAIR_REQUIRED 和 RELEASE_BLOCKED 也會走到同一行 :873，這兩種是讀碼推定，沒有另外實跑。

**最小修法**：
- :873 在非 check 模式時改跑 `runCardJobInternal(options, RESEARCH_EXECUTION)`，讓研究 lane 照原本的額度、writer lease、人工修和 release 續跑規則把自己做完。研究 lane 本來就不讀稿件，所以稿件已採用不影響它。
- 回傳時根狀態維持「未完成」，並寫明要等研究 scope 完成，下一個 tick 才匯入完整 lane。
- 本反例要放進測試做 RED→GREEN，至少涵蓋 REVIEW_REQUIRED 和 REPAIR_REQUIRED 兩種。

## 必修 2：R3-2，殘留 lease 回收時丟例外

**位置**：:943 在讀 `leaseWritten`，但這個變數到 :948 才用 `let` 宣告，兩者在同一個 block。JavaScript 的 TDZ 規則（宣告之前不能讀）讓 :943 丟例外，再被 :976 吞掉，變成 INPUT_BLOCKED。R2 版本這行原本是無條件 `fs.unlinkSync(leaseFile)`。

**反例**：`-review-r3-repro-stale-lease.test.mjs`。照崩潰狀態擺好 guard、owner 和 lease（pid 用已結束的程序），連跑兩個 tick：
- 兩次都報 `Cannot access 'leaseWritten' before initialization`。
- lease 檔一直都在。
- guard 有被釋放，所以主筆和 delivery 不受影響；但研究卡這一集不會再自動做。

現有測試沒抓到，因為 213 條裡沒有任何一條走到這個殘留 lease 的分支。

**最小修法**：:943 改回無條件 unlink，或把 `let leaseWritten = false` 移到 :931 之前，並把本反例加進測試。

## 驗收缺口：時鐘和 inspector 限制，不予免除

施工者的 native 證據有兩個問題：

- **時間順序倒過來**：研究卡在次日 00:30，稿件採用在前一天 22:45，完整 lane 在次日 00:40。所以只證明了「研究已全部驗收之後才有稿」這一種順序。
- **主筆狀態不一致**：author inspector 被換成固定回 `SELF_REVIEWED_DRAFT`，但主筆收據仍是 `AUTHOR_CHILD_FAILED`，marker 也是 fixture 自己刪的，不是主筆受控補寫交易關掉的。真的 inspector 看到這個狀態不會放行採用。

只把順序改成「稿件在研究兩輪之間到」，就打出了 R3-1。可見這個限制遮住了真問題，不能當成可接受的範圍說明。修完之後，至少要補一條時間單調往前的 fixture：研究進行中，稿件採用，研究自己做完，完整 lane 接續。另外要有一條是一般有 issuance 的週五，不是靠 MISSED 晚窗。

## 低嚴重度（不阻擋）

- **L-a 刪收據會重開已用的輪次**：在 scratch 複本把 `full-episode/latest.json` 移走後，下一個 tick 又叫了 producer-2 和 reviewer-2 兩次模型，前一次的用量紀錄也從收據消失。這和舊 lane 刪收據會從頭算的行為同類，不是 R3 新引入的。保存的證據目錄我沒動。
- **L-b 匯入檔的輪數沒有對收據核**：`research-card-full-import.mjs:50–57` 沒有比對 `imported.attempts` 是否等於研究收據的 attempts，只差一行等值比對。
- **L-c ops-status 看不到新 lane**：`production-ops-projection.mjs:305` 只讀舊的 `data/card-jobs/<ep>/latest.json`，研究 lane 和完整 lane 的真實狀態都不會出現在 ops 畫面。這支不在 pin 內，屬於呈現不一致。

**檢查過、沒問題的**：
- 匯入只允許追加，不允許改或刪原本的值。
- 研究的 PNG、HTML、收據、release attest、owner 和 friday-release.jsonl 都逐 byte 鎖住。
- QA config 雖然可以在研究 scope 內加新欄位，但研究像素是固定的，放寬不到研究卡。
- 刪掉 research-import.json 時會擋下來，不會洗白。

## 實跑結果（全部離線 fixture，0 次真模型花費）

| 檢查 | 結果 | log |
|---|---|---|
| 核心子集（card-job、prepare-release、amend、cost、lane、full-import、gates、boundary、dispatch、admission-r3） | 231/231 | `-review-r3-core-subset.log` |
| 救援測試 | 23/23 | `-review-r3-rescue.log` |
| R3-1 對照組／採用組 | 對照 PASS，採用組 FAIL（反例成立） | `-review-r3-repro-adopt-before-scope.log` |
| R3-2 殘留 lease | FAIL（反例成立） | `-review-r3-repro-stale-lease.log` |
| L-a 刪完整 lane 收據 | 多叫 2 次模型 | `-review-r3-probe-full-receipt-delete.log` |

施工者的 RED log、pinned-core 213、native manual 和 auto 各 1/1、author ledger 3/3，我都讀過 log。兩份保存 fixture 的 tools 36/36 和受保護 9/9 都和 pin 一致。依 brief 沒有重跑 28 分鐘整套，也沒有用 R3_FIXTURE_SAVE。

## 限制

- 模型簽名都是合成的，不能說成真模型看過圖。這是工程施工審查，不代表正式 timer、Notion 或通知已驗收。
- R3-2 的崩潰是照狀態擺出來的，沒有真的送 SIGKILL。
- R3-1 沿用施工者 MISSED fixture 的晚窗時間，一般有 issuance 的週五沒有另外跑。

## SHA 核對

- **開審**：36/36 和 pin 一致；9 個受保護來源都等於 HEAD；HEAD 是 4dfb7da9e6fffd529f9940cce5b04230d41c19d0，8975c2e 在它的歷史裡。
- **收尾**（2026-10-16(Fri) 22:37:25 +0800）：36/36 仍一致，沒有漂移；受保護 9/9 仍等於 HEAD；HEAD 沒變。

## 下一步

這是最後一輪，判 REJECT 之後，施工者要把 bug4 封存成 PARTIAL，不修、不開 R4。R3-1 和 R3-2 的行號、反例檔和最小修法都在報告裡，留給主責之後另案處理。本審不代主責簽字。
