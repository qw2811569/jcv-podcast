結論：**沒有 blocking defect，判 ACCEPT**，EP62 可以照原計畫 issue。另有一項要在 10/23 那週之前修：遇到週一休市的週，shadow 會整週失敗（N1）。

開工核對：AI_CONTEXT check PASS（revision 8）；physical cwd `/home/chenkuichen/app/jcv-podcast/podcast`；host jcv-code-dev。三個候選檔的 SHA 和 `candidate.sha256` 一致（policy `78c4810d…`、tool `33d4624a…`、test `a3c2c744…`），工具裡寫死的 `POLICY_SHA256` 也等於政策檔的實際 bytes。

## 已驗證成立

1. **三臂選股**（`tools/q3-confirmation-shadow.mjs:110-133`）：先保留符合條件的 live 席，順序照 live；再按 `original_rank` 補符合條件的股票。還不足兩席時，用排名最前、條件沒過的股票補滿，並標 `condition_failed: true`。不留空席，也不會重複。缺值或非有限數一律算不合格。
   - EP62 我手算過，各股依序是「選股週還原報酬／選股週超額／前週超額」：
     - 4979：−3.42／−3.37／+0.53
     - 2449：+3.05／+1.32／−5.92
     - 8210：+3.92／+2.20／−7.18
     - 6488：−5.04／−4.99／+22.15
   - 算出來 A、B、C 三臂都是 4979、6488，live 是 4979、2449，和測試結果一致。
2. **eligibility／cooldown 不重算**（`:173-175`）：工具只讀原結果，再和 `provisional_rankings.q3`（4979、2449、8210、6488）交叉核對。cooldown 名單只有一檔 Q4 的 3105。scan 的 `evidence` 和 `raw_rankings` 兩處的指標逐值相同。
3. **前週取對了**：工具用 registry 往前推 7 天的 Friday slot，找到 ep60（`week_end` 2026-10-02(Fri)）。scan 裡的 `metadata.history_previous_week_end` 是 2026-09-25，用它會拿到兩週前的資料，工具沒有用。EP60 的 preflight 是 `PENDING`，工具照實記錄（`:197`）。
4. **日期**：選股週 2026-10-05(Mon) 到 2026-10-09(Fri)，10/09 休市。價格基準是 2026-10-08(Thu)，觀察窗 2026-10-12(Mon) 到 2026-10-16(Fri)，截止時間是 2026-10-12 09:00 +08:00。producer 的 `deriveWindowsFromPinnedCalendar` 會用官方日曆另外算一次「窗前最後交易日」，再和 `start_expected` 比對。所以基準日萬一寫錯，結算時會被擋，不會默默算錯。
5. **issue**
   - 用實際時鐘，09:00 整點就擋（`:221-225`）。
   - scan、policy、finalization、前週 scan 的 SHA 都綁在 `source_refs` 裡。
   - 寫檔是先用 `'wx'` 開暫存檔、fsync，再 link 成正式檔名（`:53-64`），等於獨佔建檔。檔案已存在就只驗、不覆寫。
   - index 只會 append。同一列重複寫入無害，內容衝突的列會報錯。
   - `published-calls` 只比對投影（名單、call_id、contract、window），所以 `published_at`／urls 可以往前更新，名單一改就擋。
6. **settle**
   - 未到期時，`NOT_DUE` 在任何抓取之前就回傳（`:290`），不碰網路，也不寫 ledger。
   - 到期後，在暫存目錄用三臂聯集 4979、2449、6488 跑既有的 `collectRevealScan`，每個請求都是 forceRefresh。
   - raw 檔固定落在 P3 的 `data/raw`（`tools/lib/market-fetch.mjs:21-22`），和 verifier 讀取的 root 是同一處。
7. **計分和 live 的 `evaluateProfile`／`largeHitUpgrade` 一致**
   - 判定順序都是 中 → 平手 → 失準，用同一套 `parseCmp`／`cmpHolds`。
   - EP62 契約沒寫 `large_hit_rule`，兩邊都用 10pp 當大中門檻。`large_hit_policy: 'none'` 的處理也相同。
   - 測試有涵蓋邊界 −2、+2、±2.0001。效用 +1／−1／0，大中也算 +1。
   - 拿 EP60 兩筆真實 live ③ 的機械判定比對，結果相符。
8. **report**：要滿 8 個完整週、配對效用嚴格贏 live、最大失準不更差（null 當 0）才標可檢討；`DO_NOT_PROMOTE` 是固定值，不會自動升級，也不改任何既有 cohort。
9. **沒接 release lane**：整個 repo 裡引用 `q3-confirmation-shadow` 的只有工具本身、測試、政策檔和這個 review 目錄，也沒有 timer。

## rawVerifier 界線：清楚、合理

- **CLI 沒有後門**：`main`（`:340-350`）只收 `issue|settle --episode epN` 和不帶參數的 `report`，沒有 skip-raw、也沒有 `--now`。測試用的替身 verifier 只能從 JS import 傳進去。
- **正式 verifier 真的重播原件**：逐檔讀 `data/raw/<sha>.json`，先確認內容 SHA 等於檔名，再重播交易日曆、加權報酬指數、公司行動與排除檢查。
- **負例成立**：`test:157-161` 證明假 contract 在正式 verifier 下會被擋，錯誤是「缺 content-addressed raw」。
- **我另補了正向探針**（在 scratchpad 唯讀執行，跑完已刪）：拿真的 `ep62/reveal-scan-contract.json`，改用 shadow 形狀的 lock，讓正式 verifier 對真 raw 重播，結果 PASS。所以正式路徑不只會擋，也放得過真資料。
- **假結算進不了正式報表**：CLI 的 `report` 每次都用正式 verifier 重驗所有 settlement，就算有人透過測試介面寫出假 settlement，`report` 也會擋下。

## Blocking defect

無。

## Nonblocking（依急迫程度排）

- **N1【10/23 那週前必修】週一休市週會整週失敗**（`tools/q3-confirmation-shadow.mjs:187`）。程式要求觀察窗起點剛好是週五 +3 天（週一）。但週一休市時，live 會把窗開在週二：
  - EP58 就是實例：週五 09/25 選股，窗從 09/29(Tue) 開始。
  - repo 自己的 `tools/lib/friday-carousel-presentation.test.mjs:209` 也預期 10/23 選股、10/26 休市、窗從 10/27 開始。
  - 照現在的程式，10/23 那週會 `SHADOW_FAILED`。8–12 週的實驗會少一週，而且專挑長週末後的週少。
  - 修法：改成「起點晚於選股日、不超過選股日 +7、中間的平日都已確認休市」；基準日照舊由 producer 用官方日曆核對。
  - 只改這道檢查不會改變 EP62 的 projection，EP62 已登記的紀錄仍然驗得過。
- **N2【第一次 settle 前補】raw 不在 git**。`podcast/.gitignore:28` 忽略了 `/data/raw/`：本機有 2337 個檔，git 追蹤 0 個。report（`:318`）每週都要重播 raw，所以 raw 一旦被清掉，或換一台機器跑，所有週會一起驗不過，8 週檢討就產不出來。建議 settle 成功後，把該週用到的 raw SHA 寫進受保護的 manifest（類似既有的 `research-mainline-raw-manifest.json`），並列入清理白名單。
- **N3【第 8 週檢討前補】報表看不到「沒登記的週」**。report 只讀 index（`:309`）。`:215-218` 又允許截止後才補 index，等於可以看完結果再決定要不要補登。分母可以被選擇性漏掉，報表卻看不出來。建議 report 逐一列出 registry 中 ep62 以後、觀察窗已結束的 Friday slot，標出 MISSED_ISSUANCE、有發行檔卻沒 index、有 settlement 卻沒 ledger 這三種狀況。政策寫了 `late_status: MISSED_ISSUANCE`，但工具目前只丟錯、不留紀錄。
- **N4 結算閘偏早**：工具在觀察窗末日 13:30 就允許 settle（`:279`、`:290`），第一次抓到的資料會被永久凍結。producer 自己的註解寫明官方同日盤後還可能修訂。handoff 建議實際排在 17:15 refresh 之後，但工具本身的閘還是 13:30。建議改成一致的時間，例如 18:00。四臂共用同一份快照，配對比較仍然公平。
- **N5 forecast-contracts 是整檔 bytes 綁定，不是只綁投影**（`:194`）。如果 EP62 卡片之後重新 freeze（`data/card-jobs/ep62/r063-copy` 目前狀態是 `CANDIDATE_NOT_REFROZEN`），`issued_at` 一變，EP62 shadow 就會永久驗不過。正常路徑不會發生，因為 `prepare-friday-release` 拒絕覆寫沒有收據的 frozen 檔，續跑也沿用原本的 `issued_at`。操作上，請確認卡片不會再重新 freeze 之後再 issue；或改成只比對 `live_projection`。
- **N6 一週壞就整份報表壞**（`:310-319`）。建議逐週標 INVALID，其他週照常列出。
- **N7 沒有第 12 週提醒**（`:330-337`）：超過 12 週還會一直累加。建議完整週數到 12 時輸出 `review_due`。
- **N8 profile 只比對 direction 和 threshold**（`:139-141`）：多出 `tie_policy` 這類欄位不會擋。profile id 帶 `@1` 版號，風險低；建議改成整個 profile 物件深比對。
- **N9 issuance 沒記錄工具本身的 SHA**（`:226-227`）。目前靠「改程式後 projection 會對不上」間接防竄改，直接記下來比較好稽核。
- **N10 結算暫存目錄沒被 gitignore**：`data/strategy-evaluation/.q3-outcome-*`（`:264-265`）在程序被 kill 時會留下殘檔。

## 測試

- 我自跑 `node --test tools/q3-confirmation-shadow.test.mjs`：13/13 PASS，0 skip，和 `targeted-tests.log` 一致。
- `runtime-tests.log`：共 1364 項，1342 PASS、22 FAIL，所以不能說全套回歸通過。22 項失敗都不是這次改動造成的：
  - 20 項在 `forecast-contract-qualifiers.test.mjs`：fixture 沒複製 commit 0e8df7e 新增的 `tools/lib/finalization-gap.mjs`，錯誤是 `ERR_MODULE_NOT_FOUND`。
  - 2 項在 `record-research-mainline-missed`：`research-mainline-shadow-index.json` 在工作樹已被修改，觸發「WEEKLY sequence 必須從 1 開始且不得跳號」。
  - 這兩組測試和對應工具本輪都沒有 diff，也不引用 shadow 模組。需要另案修。

## 簽字範圍

只涵蓋上述 SHA 版本的本機 shadow 工具實作，不是 8 週績效審核，也不是發布、排程或正式環境驗收；目前沒有任何績效結果。我沒有修改任何 repo 檔案、沒有派工、沒碰 Notion 或 git。

SHADOW_REVIEW_VERDICT: ACCEPT
