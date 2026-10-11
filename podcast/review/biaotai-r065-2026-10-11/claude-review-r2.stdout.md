REJECT

結論：排序本身寫對了，EP62 也沒被動到。但有 3 個 blocker：兩個會讓週五整集卡死，一個是舊排序對照失敗會擋住正式發布／開獎。下面是我自己讀原件、實測後的結果，不是轉述測試綠燈。

## Blocker 1：② 池子不足 2 檔就整集 FAIL，按歷史大約一半的週五會卡死

- 位置：`tools/preflight-new-call.mjs:1068`（build）和 `:1435`（verify）。只要任一格選不滿 2 席，就把該格設成 FAIL，整份 receipt 的 gate 跟著變 FAIL。接著 `tools/scan_biaotai.py:1044` 拋出 `selected-prefix receipt 未 PASS`，第二輪 scan 做不出來，①–④ 整份週五卡都出不去。
- 歷史 preflight 的 ② 池子大小，EP46→EP62 依序是 3、2、5、1、0、3、1、0、1。也就是 EP52、EP54、EP58、EP60、EP62 這 5 週會整集被擋，9 個週五裡占 5 個。
- 這跟 R065 依據的回測前提相反。`data/biaotai-review/2026-10-11-r2/brief.md` 寫的是「每格每週照常發 2 檔（池不足時照現行規則）」，而 ② 的 13/18 本身就含 EP52、EP58 只發 1 檔的週。
- 這段 FAIL 其實不會幫忙補滿任何席次。prefix 逐檔往下找的邏輯本來就會在池子夠時填到 2 席，新加的 FAIL 只在池子不夠時生效，效果就是把整集擋掉。結果是為了 ② 不留空，把四格全清空。
- 最低修法要先請本人二選一：
  - 照回測前提：刪掉上面兩處 FAIL，池子不夠就照現行規則發現有的檔數。`biaotai-legacy-comparison.mjs:86` 的 `published.length!==2` 也要一起改成新舊兩邊同席數比較。
  - 本人明確接受「池子不夠，整集週五卡就不出」。

## Blocker 2：JS 重算舊排序時用的是四捨五入後的分數，碰到同分會整條擋下

- Python 舊排序用全精度的 `share_ratio` 排（`scan_biaotai.py:4672-4677`），但輸出到 JSON 時 `ranking_score` 被四捨五入到小數 6 位（`:4439`）。
- `tools/lib/biaotai-seat-policy.mjs:35` 拿四捨五入後的分數重排，同分再比代號。所以兩檔四捨五入後同分、但全精度順序剛好跟代號相反時，JS 算出的順序就跟 Python 不同。
- 接著觸發 `R065 legacy rankings drift`，然後 preflight、capability、selection-validation、q3 shadow、comparison 全部丟 ContractError，週五卡死，而且不改程式碼就救不回來。
- 我在 scratchpad 實測：Python 順序是 `['2002','1001']`，JS 算出 `['1001','2002']`，結果不相等。
- 這不是理論風險。歷史上 169 組相鄰分數裡，已經有 2 組只差 0.000001（剛好是第 6 位的最小差距）。
- 最低修法：改用 Python 寫出的 `original_rank` 排序（它就是全精度順序），同分時用 code-point 比代號、不用 `localeCompare`；再補一個「四捨五入同分」的 parity 測試。

## Blocker 3：舊排序只是背景對照，失敗卻會擋正式發布和開獎

1. **發布被擋**：`prepare-friday-release.mjs:381-388` 跑對照，任何失敗都會在 `:579-580` 變成 `ReleaseBlocked`。三條實際會走到的路：
   - 只排在舊排序前段的股票出現 UNKNOWN。例如上市未滿 30 個交易日會回 `sample_below_30`，或連線失敗。這時新排序 receipt 仍是 PASS，但舊排序那格 FAIL（測試 `R065 insufficient passed seats... legacy-only UNKNOWN` 本身就證明這種組合存在），然後 `biaotai-legacy-comparison.mjs:86` 報失敗。receipt 已經凍結，所以這一集會永久卡住。
   - 晚於下週一 09:00 才第一次凍結：`:107`、`:109` 直接 throw `MISSED_ISSUANCE`。可是 selection-validation 原本允許用 `MISSED_ISSUANCE` 狀態完成發布，也就是 EP64 起原本可走的晚發布路徑會變成永久 BLOCKED。
2. **開獎被擋**：`run-slot.mjs:650` 的 `settle-due` 一失敗，就把 compute-verdicts 的總 gate `check-scoring-population` 設成 fail。開獎判定結果因此停在 draft（`run-slot.mjs:547-549`），EP66 起的正式開獎出不去。`settle-due` 每週都會把所有過去的對照紀錄重驗一次（`:178`），所以只要其中一筆壞掉，例如原始資料被清掉或來源漂移，以後每週都會卡。
- 最低修法：
  - 對照紀錄失敗或 MISSED 時，寫一筆不擋流程的終態紀錄（例如 `INADMISSIBLE` 或 `MISSED`，附原因）就回傳，不讓它變成 `ReleaseBlocked`。
  - `settle-due` 改成獨立、不掛在 `check-scoring-population` 底下的 gate，或逐集 catch 後記錄失敗。

## 已獨立核過、沒問題的部分

- **候選原件**：21 檔 `sha256sum -c` 全部 OK。archive SHA `7eb53d3e…` 等於 `git show HEAD:podcast/tools/scan_biaotai.py`。280 個 protected EP62／歷史／ledger 原件 hash 全部沒變。
- **Scanner**：
  - 依集數自動選 policy：EP64 起用 r7，之前用 r6。明確指定舊／新 policy 跟集數不符時會提早擋下，日期早於 2026-10-16 也擋。
  - r7 和 Q2 seat policy 的 bytes 都釘死。
  - 排序 key 依序是「③優先組 → 距 MA20 → 原順位 → 代號」，缺 MA20 排最後。
  - ② 用完整的觸發 expressed 池；③④只重排冷卻後的合格池，資格判定、冷卻、①都沒動。
  - Python 和 JS 的 MA20 距離算式完全一樣，四捨五入後結果相同。
- **Snapshot 綁定**：Python 和 JS 兩邊都只在 r7 時才加 `q234_policy_sha256`，materializer 也有傳到。preflight 的 union keyset 有含舊排序那幾格；verify 會用 contractEqual 比對；R065 之前的 receipt 不准帶 `legacy_seat_comparison`。EP64 的 A3/A2 cohort 有整合測試覆蓋。
- **R063 Q3 shadow**：v1 policy bytes 沒改，r7 時抽樣池仍沿用 raw 舊順序。
- **對照工具本身**：
  - 用真實時鐘、在下週一 09:00 前凍結。
  - 用 `writeOnce` 加 link 寫入，重跑結果一致；index 和 ledger 只追加、遇衝突就擋。
  - 結算時間是期末 13:30 之後。
  - 判定：② 超額 ≤0 算中；③ 用 ±2pp；④ 用 5／10（兩端都含）。正式門檻只做相等比對，沒改。
- **Formal provenance**：≤EP62 的 r6 能接受的 SHA 集合跟改版前完全一樣。EP64 不能借舊 archive 過關，archive 漂移或缺件都會被擋，EP50 transition 拿到的 SHA 也跟改版前相同。
- **測試**：我實跑 R065 相關的 node 測試 51/51、Python 6/6，前後 `git status` 都沒變。`runtime-r3.log` 是 1489/1489。另外 `ep62-card-disclosure-final.log` 是既有的 EP60 `issued_at` FAIL，不能叫 EP62 全 gate PASS。

## 次要（不擋，但建議順手修）

- r7 下 `divergence_shadow_ranking` 改成新順序（`scan_biaotai.py:4744`）。目前沒找到 consumer 依賴舊順序。
- formal provenance 回傳的 `scanner_source_path` 是絕對路徑，若寫進 artifact，bytes 會因主機而不同。

## 修完後 Claude 要處理的

- runtime manifest repin：改動的 8 個 entry，加上 7 個新依賴，其中包括 archive 和兩份 policy。
- EP64 照正常開集流程建 registry entry。
- Blocker 1 修完要送本人白話確認。

`candidate.sha256` 檔本身 SHA：`2eb86cf04494dbfb9e53dbace1fc6f68aa586534966923d52a7ee71d8f1c2f88`
