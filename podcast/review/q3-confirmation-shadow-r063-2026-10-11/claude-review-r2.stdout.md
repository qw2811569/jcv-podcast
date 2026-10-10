結論：**沒有 blocking defect，判 ACCEPT**。上一輪要求的 N1、N2、N3、N5、N7、N8、N9、N10 都已修好，15 項測試我自己重跑也全過。這輪找到一個新問題：12/25 那週跨年，shadow 會失敗。它是第 12 週，不影響 EP62 issue，但要在 12/28 09:00 前修好。

開工核對：
- AI_CONTEXT check PASS（revision 8）。
- physical cwd 是 `/home/chenkuichen/app/jcv-podcast/podcast`，host 是 jcv-code-dev。
- `candidate-r2.sha256` 三檔都 OK（tool `d56e719e…`、test `faba1327…`、policy `e2215fa4…`）。工具裡寫死的 `POLICY_SHA256` 等於政策檔實際 SHA。
- repo 裡還沒有 index、ledger 或任何 ep62 shadow 檔，所以不存在「已登記 cohort 被改寫」。
- 除了工具、測試、政策這三個檔，沒有任何程式或排程引用這個工具，也就是沒有接上 release lane。

## 各項修正是否成立

- **N1 觀察窗用官方交易日（成立）**：`validateObservationWindow`（`tools/q3-confirmation-shadow.mjs:156-164`）從選股日 +3 天掃到 +7 天，用既有的 `isResearchMainlineTradingDay` 判斷哪天開市，要求窗的起訖剛好是下週第一個和最後一個交易日。日曆檔路徑 `${ep}/research-mainline-trading-calendar-${air_date}.json` 有列進 `source_refs`，等於釘住原件。
  - 測試：10/23 選股時，窗從 10/27(Tue) 開始合法，從 10/26 開始會被擋；10/09 選股時從 10/13 開始也會被擋，因為 10/12 是正常週一，不能跳過。
  - 我另外拿**真資料**驗：EP60 的 live 窗 2026-10-05(Mon)～10-08(Thu)（10/09 休市）可以通過。
  - 週一休市週，issue 截止時間也跟著順延到週二 09:00，因為截止是看 live 窗的起點。
- **N3 report 列出每個週五（成立）**：`calendar_weeks`（`:371-381`）列出 registry 中 ep62 以後每個已到日期的週五。
  - 狀態分成 MISSED_ISSUANCE、ORPHAN_ISSUANCE、ORPHAN_SETTLEMENT、PENDING_SETTLEMENT、SETTLED、REGISTRATION_PENDING。
  - index 和 ledger 裡的每一列照舊全部重驗，有壞的就整份報表失敗，不會降級放行。
  - report 不會自動補登記。registry 目前 12 個週五 key 都合法，不會讓 `episode()` 丟錯。
- **N5 只放行 metadata 前進（成立，尺沒有被偷改）**：`published-calls`、`forecast-contracts` 已移出 `source_refs`，第一次讀到的 SHA 只留作稽核（`:241-242`），驗證時會剔除。真正在比對的投影包含：
  - 完整的 Q3 profile 物件（深比對）
  - 兩檔 Q3 contract 整個物件
  - 窗口、名單（代碼、名稱、call_id）、大中門檻數字
  - threshold 和預設字串 exact 比對；有任何 override 就擋
  - `large_hit_rule` 的解析式和 live `compute-verdicts.mjs:318` 同一個 regex，兩邊對同一段文字會解出同一個門檻，shadow 不會和 live 各用各的尺。
  - 測試：`issued_at`、`published_at` 和 urls 可以往前更新，代碼改成 9999 就擋。
- **N2 raw manifest（成立）**：`rawManifest`（`:290-308`）收集 outcome 裡所有 `raw_sha256`、`twse_source_sha256`、`tpex_source_sha256`。settlement 用 `raw_manifest_ref` 綁住 manifest 的 SHA，report 會重驗 manifest 的 bytes、重新投影，再重播 raw。
  - 我核了 verifier 讀 raw 的所有呼叫點（`collect-reveal-scan.mjs:956-1121`），每個 hash 都來自這三種 key，manifest 沒有漏。
  - 拿真 EP60／EP62 的 reveal contract 試算：分別 20 和 17 個 hash，全部是合法格式，`data/raw` 裡也都在。
  - manifest 有寫明 `PROTECT_FROM_CLEANUP` 和「no durable backup claimed」。沒有建 CAS、沒有改 cleanup，raw 也沒進 git（`data/raw/` 仍被 gitignore）。
- **N7（成立）**：完整週數 ≥12 時 `review_due` 為 true。
- **N8（成立）**：`tie_policy:'none'`，以及 `large_hit_policy` 不是 null 也不是 'none'，都會被拒絕。live 的 `compute-verdicts.mjs:823` 確實會把 `tie_policy=none` 當成「沒有平手帶」，所以拒絕是對的。
- **N9（成立）**：issuance 會存四份實際執行程式的 SHA，只做稽核、不參與驗證，符合 brief。
- **N10（成立）**：暫存目錄改到 `.cache/q3-shadow/`。`.cache` 是實體目錄、不是 symlink，而且被 `podcast/.gitignore:27` 忽略。
- **N4、N6 照 brief 保留**：結算閘仍是 13:30，只寫在交接裡；壞原件會讓整份報表 fail-closed，也就是驗不過就整體失敗，不會只交部分績效。

## Blocking defect

無。

## Nonblocking（依急迫程度）

1. **新問題，12/28 09:00 前要修：12/25 那週跨年會失敗**。這週是第 12 週，在 8–12 週檢討期內。
   - 原因：從 12/25 往後掃到 +7 天會碰到 2027-01-01，但釘住的日曆只涵蓋 2026。
   - 實測錯誤：`trading calendar 只涵蓋 2026，不得外推 2027-01-01`。
   - live 研究主線用的是同一組日曆函式，所以 live 本來就得處理跨年，shadow 可以跟著做。
   - 修法：只改程式，多釘一份「既有、逐集保存的隔年官方日曆」就好。這樣不改政策檔，ep62～ep72 的 projection 也不會變。
   - 沒修的話，那週在報表上會顯示 MISSED_ISSUANCE，看得到，不會被藏起來。
2. **N3 的近似窗**：還沒登記的週，report 用「週一 09:00／週五 13:30」估截止。遇到週一休市，在週一 09:00 到週二 09:00 之間，報表會先顯示 MISSED_ISSUANCE，但其實這時還能 issue。只影響顯示，不影響 gate。
3. **`review_ready` 沒把 MISSED/ORPHAN 週算進去**，檢討的人要自己看 `calendar_weeks`。
   - 另外 report 不會落檔，brief 說「此前報表會留下 orphan 狀態」，只有在有人存過報表輸出時才成立。交接裡要照實寫。
   - 不過只要還沒補登，當下的報表一定看得到。
4. **`implementation_refs` 少列 `tools/lib/research-mainline-strategy.mjs`**。這是 r2 新加的日曆依賴；只影響稽核完整度。

## 測試

- 我自跑 `node --test tools/q3-confirmation-shadow.test.mjs`：15/15 PASS，0 fail、0 skip，和 `targeted-tests-r2-final.log` 一致。
- 那份 log 和 `targeted-tests-r2.log` 只差在執行時間。
- `delta-red.log` 是修改前的紅燈：當時還沒 export `validateObservationWindow`，所以 import 失敗。這證明新測試確實先紅後綠。
- 核心回歸 1342 PASS／22 項既有 fixture 問題，照上一輪保留，本輪沒有重跑。

## 簽字範圍

只涵蓋 `candidate-r2.sha256` 這個版本的本機 shadow 工程，不是 8 週績效審核，也不是排程、durable backup 或正式環境切換的驗收。我沒有改任何 repo 檔案，沒有派工，也沒碰 Notion、git 或鎖；scratchpad 裡的唯讀探針跑完已刪。

SHADOW_REVIEW_VERDICT: ACCEPT
