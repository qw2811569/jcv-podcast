ACCEPT

結論：上一輪的 3 個 blocker 都已經處理好，我沒找到新的 blocker。第 1 個不是靠改程式碼，而是按裁示原文定案。以下都是我自己讀原件、自己跑測試核過的，不是轉述交付的 log。我沒有改任何檔案，也沒有 commit、發布或碰 Notion。

## 候選原件
- 22 個候選檔用 `sha256sum -c` 核對全部 OK。跑完測試後再核一次，仍然全部 OK。
- 跟上一輪比，這輪只改了 9 個檔：legacy-comparison（含測試）、seat-policy（含測試）、formal-provenance、scanner-history test、preflight test、prepare-friday-release、run-slot（含測試）。`scan_biaotai.py` 沒動。
- 舊版 scanner 存檔 `7eb53d3e…` 跟 `874fa11` 那版的 `scan_biaotai.py` 一模一樣。
- 280 個受保護的 EP62／歷史／ledger 檔，hash 全部沒變。

## Blocker 1：② 候選不足 2 檔就擋下
- 我讀了 `decisions/owner-rulings.jsonl` 的 R065。執行解讀（`operationalized`）欄寫的是「每格每週固定 2 檔不留空」以及「資格、冷卻、判定門檻與①研究主線不變」。
- 既然資格不能放寬、又要固定 2 席，候選不夠 2 檔時只能擋下，沒有第三種做法，所以這不算程式錯誤。
- 不過要注意：這句是執行解讀欄的文字，本人原話只有「我就是要換規則，提升勝率；不設底線」。

## Blocker 2：JS 用四捨五入分數重排，碰到同分會跟 Python 對不上（已修好）
- `tools/lib/biaotai-seat-policy.mjs:35-40` 改成照 Python 寫出的 `original_rank` 排序。順位必須是正整數、不能重複，同順位才比代號，用 code-point 比。
- 我回頭對了 Python 端：`scan_biaotai.py:4672-4693` 的 `original_rank` 是用全精度 share ratio 排序後再編號的。Python 的舊排序名單是把合格的票照這個順序挑出來，所以兩邊的順序一定相同。
- ② 那格沒有這個問題：兩邊排序用的 `display_score` 和 `raw_lane_score`，都是證據資料裡已經四捨五入到 4 位的同一個值（`:6464-6465`），所以兩邊一致。
- 新排序在 Python（`:287-302`）和 JS 兩邊也逐項比過：缺 MA20 的排最後；兩檔都缺的時候，JS 的減法會算出 NaN，但程式會往下用原順位比，所以結果跟 Python 一樣。

## Blocker 3：背景對照失敗會擋正式流程（已修好）
- **週五發布**（`prepare-friday-release.mjs:378-397`）：原本的 selection-validation 凍結還是同步跑，失敗照樣擋發布。對照工具改成另開子程序跑，原因是它的模組有 top-level await，用 `require` 載入會壞。我實測過：`require` 載入 selection-validation 正常；`require` 載入對照工具會出現 `ERR_REQUIRE_ASYNC_MODULE`，證明改用子程序是對的。子程序失敗時只寫錯誤紀錄，不會變成 `ReleaseBlocked`。呼叫時間點在 published-calls 凍結之後，正好是對照工具需要讀的那些檔都已經存在的時候。
- **開獎**（`run-slot.mjs:649-651, 1032-1039`）：`settle-due` 排在 compute-verdicts 已經寫完之後。子程序 exit 非 0 時，程式記錄錯誤後用 `continue` 繼續往下，不會把 `check-scoring-population` 設成 fail。EP66 那個測試是真的啟動一個會 exit 2 的假工具，跑完 gate 仍是 pass、verdicts 仍是 canonical，所以是真測試。
- **對照工具本身**（`biaotai-legacy-comparison.mjs:173-195`）：正式的 issue／settle API 遇到驗證不過還是直接報錯。背景版本則是把失敗寫成一筆不可改的 `MISSED_ISSUANCE` 或 `INADMISSIBLE` 紀錄，不會假造席次或結算結果。

## 其他 consumer
- 正式發布後，`mark-published` 只改 published-calls.json 最上層的發布欄位，對照工具重驗時只讀 `calls` 和 `window`，所以發布動作不會讓對照紀錄作廢。
- R064 的更正流程不會寫 published-calls 或 forecast-contracts。
- 對照工具寫出的新檔，沒有任何既有檢查會掃整個資料夾去誤判。
- formal-provenance 存的 `scanner_source_path` 改成相對路徑，換主機 bytes 也不會變。歷史比對測試的基準固定在 `874fa11`。

## 我自己重跑的測試
- R065 相關 node 測試：54/54，再加 run-slot／preflight 的 R065 測試 4/4。
- Python 全套：212/212。
- runtime-r4.log 已經跑完，結果是 1493/1493。
- `ep62-capability-r4` 是 PASS。`ep62-readonly-demo-r4` 跟第一版的輸出一字不差。
- 目錄裡另一個 wednesday-sector-board 卡住的檢測不是候選檔，跟這次無關。

## 不擋，但要讓本人知道或之後補
1. **② 不夠 2 檔時整份週五卡都不出，① 也一起停。** 上一輪複審統計 EP46→EP62 共 9 個週五，有 5 週 ② 不足 2 檔（這個數字我這輪沒有自己重算）。EP62 示範也是 ② 只有 1 檔。建議 EP64 前用白話跟本人說一次：「② 只有 1 檔的那週，週五整份卡會停發，要等你另外裁示」。
2. **結算碰到暫時性斷線，那週的對照紀錄就永久作廢。** 背景結算失敗一次就寫下不可改的 `INADMISSIBLE`，之後不會再試。以後可以把「暫時抓不到資料」和「驗證不過」分開處理。
3. **Q1 的策略凍結檔如果在結算前更新，還沒結算的週都會作廢。** 結算時重驗讀的是當下的 `q1-live-strategy-freeze.json`。
4. **已結算的週如果之後原始資料被清掉，會同時留下 SETTLED 和 INADMISSIBLE 兩筆紀錄。** 之後分析時要先定好哪一筆算數。
5. **作廢不會報錯，只會悄悄留檔。** CLI 碰到 INADMISSIBLE 一樣 exit 0。成功路徑的測試都用替身驗證器（stub），沒有一個測試是真的驗證器在 EP64 上跑出 PASS。所以 EP64 週五發布後，要人工確認產出的是 `ep64/biaotai-legacy-comparison-issuance.json`，而不是 disposition 檔。
6. **發布接線裡新加的背景分支沒有直接測試。** 這段程式很短，我逐行讀過，只有寫錯誤紀錄時磁碟寫不進去這種狀況才會變成擋發布。

## 剩下要 Claude 處理的事
- 重新 pin runtime manifest，依 `runtime-manifest-impact.json`：
  - 改動的 8 個 entry：package.json、scan_biaotai.py、check-biaotai-scan-capability、preflight-new-call、prepare-friday-release、run-slot、selection-validation、biaotai-formal-provenance。
  - 新增的 7 個依賴：r7 policy、Q2 seat r2、q3-confirmation-shadow、biaotai-seat-policy、biaotai-legacy-comparison、demo-biaotai-r065.py、`data/scanner-sources/scan_biaotai-pre-r065.py`。
- EP64 照正常流程開集、建 registry entry，之後預設 scanner 才會自動用 r7。
- EP64 發布後做上面第 5 點的人工確認。
- EP62 既有的 `ep60/published-calls issued_at` blocker 還在，不能說 EP62 全部 gate PASS。

`candidate.sha256` 檔本身 SHA：`f2070509b59e1810bee70c56595845d5dbdbecb8afb97d4d7c8c1931f7d9e76f`
