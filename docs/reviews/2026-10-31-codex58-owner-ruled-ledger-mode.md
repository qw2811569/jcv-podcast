# Codex-58c：#68 第二輪修正與 EP68 事前契約

同一分支 `codex/58-owner-ruled-ledger`，base `release/p3-drive-flow-v3` (`2931452a`)。程式可交原 Claude 複審；整票第 6 項的兩份「真實 scoring exit 0」尚未齊備，維持 STOPPED，不用測試行情代證。正式機、Drive、Notion、timer 均零寫入；部署另等 Claude 審過及本人同意。

## 既有對應物

本輪先查 codebase-memory `jcv-podcast-tools-release-v3`，generation `2026-10-30T22:35:53Z`。`compute-verdicts.mjs::evaluateProfile`、`buildCardFirstScoringPopulation`、`extractForecastRoleStockCodes`、`confirmedDualMarketClosure` 均有既有對應。具名 coverage 後直接讀本 PR source；`owner-ruled-card.mjs` 在 release index 的 freshness=missing，未用圖譜代本 PR 程式驗證。

## 必修對照

| 項目 | 實作與驗收 |
|---|---|
| 1 profile 來源 | renderer `ep58/下週族群風向/shot.mjs` 與 freeze 共用 `lib/quadrant-contract-profiles.mjs`。versioned mapping、profiles、large-hit rule 只讀 repo JSON，loader 驗固定 SHA；契約帶 `profile_source`。拒絕 operator `--contract-profiles`。資料逐值保留原 EP58 source profiles，沒有改尺。 |
| 2 EP70 接線 | 真 `prepare-reveal-inputs` → `init-reveal-adjudication` → `collect-reveal-scan` → `compute-verdicts --write` → 原 scoring gate。新增 settle 分支只認原 published／contract SHA pins，禁止 reveal profile／post-result overrides；先重驗官方 raw、公司行動與報酬指數，沒有用價指數或 raw 報酬冒充 total return。正常 initializer 補 owner 模式的 card SHA 欄位相容。PNG scoring 讀 SHA 綁定的 attestation HTML。 |
| 3 verify canonical | 同時讀封存及現行 canonical `episode-registry.json`，兩邊都用現行 `market-closure` 推導；窗口、身分或下一集日期不符即 FAIL。 |
| 4 卡②找列 | 只取 identity／代號欄（第一欄）的完整代號 token 做 equality；其他列的價格／張數與長代號 substring 均不得匹配。保留真原卡的「姓名＋代號」欄格式。 |
| 5 事前凍結 | 真 EP68 原卡／roster／scan／官方 fetch 收據重放產生契約，將 exact bytes 放入本 PR 指定路徑。匯入旗標 `--frozen-contracts` 加 `--frozen-contracts-sha256` 驗既有 bytes，不重新產生 frozen_at；逾開盤只可匯入事前契約。 |
| 6 真實 scoring | EP66 calls → EP68/scoring-population.json 的真原卡／錄音判定 gate exit 0；EP68 calls → EP70/scoring-population.json 尚不存在，真 gate exit 1。EP68 真契約 gate exit 0。此缺項已詢問原主控，未將 fixture／契約 gate 冒稱第二份真實 scoring PASS。 |

## EP68 凍結公開原件

- [forecast-contracts.json](../../podcast/review/ledger-entry-2026-10-31/ep68/forecast-contracts.json)
- SHA256 `ef50ac3c4f4c631b9f7c34f997ce8e44ca0a906a4fe41e8eeb9872a004abefd7`；2543 bytes。
- `frozen_at=2026-10-31T12:09:41.294Z`，即 2026-10-31(Sat) 20:09:41.294 Asia/Taipei。
- 觀察窗 2026-11-02(Mon)～2026-11-06(Fri)；凍結／push 硬期限 2026-11-02(Mon) 09:00 Asia/Taipei。
- 4979 → `quadrants-v2.q3-flow-out@1`；6805、2355 → `quadrants-v2.q4-divergence-avoid@3`。
- [freeze receipt](../../podcast/review/ledger-entry-2026-10-31/ep68/freeze-receipt.json)；push 完成時間另附 GitHub commit 與本機 push receipt，禁止倒填。

## 新 CLI 與正常流程

```bash
# 開盤前產生契約：profiles 沒有 operator 路徑旗標
node podcast/tools/freeze-published-calls.mjs ep68 \
  --source owner-ruled-card --owner-ruling R075 \
  --card CARD --card-sha256 CARD_SHA --roster ROSTER \
  --official-list OFFICIAL_FETCH_RECEIPTS \
  --verdict-source contract --scan-roster SCAN_ROSTER

# 經 Claude 審過及本人部署同意後，只匯入 PR 的 exact bytes；其餘原料旗標同上
# --frozen-contracts PR_FORECAST_CONTRACTS_JSON \
# --frozen-contracts-sha256 ef50ac3c4f4c631b9f7c34f997ce8e44ca0a906a4fe41e8eeb9872a004abefd7

# EP70 正常 rollover、官方 producer 完成與觀察窗收盤後；本票未執行真 EP70 開獎
node podcast/tools/prepare-reveal-inputs.mjs --episode ep70 --source ep68 --price-start 2026-10-30 --write
node podcast/tools/init-reveal-adjudication.mjs ep70
node podcast/tools/collect-reveal-scan.mjs ep70 --write
node podcast/tools/freeze-published-calls.mjs ep68 --source owner-ruled-card --settle
node podcast/tools/verify-published-calls.mjs ep68 --source owner-ruled-card
node podcast/tools/check-scoring-population.mjs podcast/ep70/scoring-population.json
```

EP66 `--verdict-source recorded`／`--recorded-verdicts`／`--recording-window-ruling` 與官方 `--official-prices` 收據路徑不變，仍逐字保存原公開判定。R075 只有原四項 waiver。未帶新 source flag 的 freeze／verify 保留已部署版 bytes parity。

## TDD 與證據

本機 `.tmp/codex58/58c-01`～`58c-04` red／green logs 保存四輪實際失敗與修正。原 canonical registry 漂移、substring、operator profiles、未接 contract settle、PNG evidence、normal initializer SHA 欄位拒絕均曾實紅；closure 既有重驗原本會拒 drift，作回歸保留，不冒稱該既有行為是新修。

`58c-focused-final.log`：owner＋prepare 71/71；`58c-legacy-final.log`：完整 freeze／verify focused suite 73/73，合計 144/144；`58c-parity.log`：原入口 bytes parity 2/2；`58c-runtime-final.log`：runtime 2/2；`58c-closure-final.json`：471 檔閉包 PASS。另有三檔 Q3／Q4 的同契約／同測試價格逐 bytes 重現、官方 raw 缺件拒絕、事後改尺拒絕、開盤後匯入 bytes 測試。這些 EP70 測試資料明示 synthetic，非未來行情。

最初較廣 focused run 的 10 個失敗是 sparse checkout 缺 EP46 fixture；保留 `58c-focused.log`，具名 Git 原件補齊後 legacy suite 73/73，原 10 個 missing-fixture 失敗已解除；舊負件完整保留。首次 closure 缺 sparse inputs，亦保留原負件；最終補具名 Git source 後閉包／runtime PASS。沒有跑全套 npm test，仍留 lane-6。

[真實 scoring 收據](../../podcast/review/ledger-entry-2026-10-31/58c-scoring-receipts.json) 明載 EP66 exit 0、EP68→EP70 尚無真結果 exit 1。原 CI 已用 3/3（含取消），不重跑、不喚醒；本輪 commit 使用 `[skip ci]` 保持額度，未宣稱新 head CI 綠。原 Claude 沿原對話接續複審，不新開模型。
