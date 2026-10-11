# R065 交付清單（開發環境）

2026-10-11(Sun) Claude 主控更正派工已修正席次不足處理；不是新增本人逐字裁示，R066記為claude-correction；最新修正與驗收見 `../biaotai-r065-pool-fix-2026-10-11/delivery.md`。下列原測試／review與candidate SHA屬修正前歷史證據，不代表本次修正版。

EP64／2026-10-16(Fri) 起按本人 R065 排序②③④，資格、冷卻、正式尺及①維持既有契約。不增加成交額排序／新底線。合格池至少兩檔時發滿兩檔；不足兩檔有幾檔發幾檔，零檔沿用既有空格，不因席次不足 BLOCK，不從池外補股。

## 程式與政策

- `package.json`
- `podcast/data/biaotai-policy-q34-r7-2026-10-11.json`
- `podcast/data/biaotai-seat-policy-q2-r2-2026-10-11.json`
- `podcast/tools/scan_biaotai.py`
- `podcast/tools/check-biaotai-scan-capability.mjs`
- `podcast/tools/preflight-new-call.mjs`
- `podcast/tools/preflight-new-call.test.mjs`
- `podcast/tools/prepare-friday-release.mjs`
- `podcast/tools/q3-confirmation-shadow.mjs`
- `podcast/tools/run-slot.mjs`
- `podcast/tools/run-slot.test.mjs`
- `podcast/tools/selection-validation.mjs`
- `podcast/tools/lib/biaotai-seat-policy.mjs`
- `podcast/tools/lib/biaotai-seat-policy.test.mjs`
- `podcast/tools/biaotai-legacy-comparison.mjs`
- `podcast/tools/biaotai-legacy-comparison.test.mjs`
- `podcast/tools/demo-biaotai-r065.py`
- `podcast/tests/test_biaotai_r065.py`
- `podcast/tools/lib/biaotai-formal-provenance.mjs`
- `podcast/tools/lib/biaotai-formal-provenance.test.mjs`
- `podcast/tools/lib/biaotai-scanner-history.test.mjs`
- `podcast/data/scanner-sources/scan_biaotai-pre-r065.py`

Scanner 新週預設取 q34-r7；②的 seat r2 另檔 pin，原 entry r1 門檻不變。新排序從完整合格池計算，MA20 讀 evidence 原始收盤/月線，缺值最後，③符合雙非正優先。同值原序，再代號。舊③④順序取 producer 的 original_rank，不用四捨五入後的 ranking_score 重排。

Snapshot 綁 q234 policy SHA；new／old 前綴共用 immutable raw/evaluations，但分別按原 gates 解決 HARD_BLOCK／UNKNOWN。① A3/A2 policy pins/cohort 原件維持。R063 q3-confirmation shadow 的 frozen v1 不改，EP64 後保留其舊池序比較。

舊排序最多兩席在 Friday prepare/freezer 留下 `biaotai-legacy-comparison-issuance.json` 與 append-only index；下一次 EP66+ 開獎流程的 settle-due 結算，保存 outcome／raw-manifest／settlement 與 append-only ledger。只記背景，不上卡。背景逾時／UNKNOWN／來源漂移保存 immutable MISSED_ISSUANCE／INADMISSIBLE disposition 與原因，不擋既有正式發布／開獎 gates；工具整體子程序失敗也另記 errors receipt。有效對照才結算，不把無法核對的週納入勝率。用已凍結的同一正式 profile：②超額≤0；③±2pp；④個股還原總報酬5/10%邊界。未到官方結束交易日13:30不抓資料、不寫結果；first issue 過首交易日09:00不回填。

已凍結 R6 的 scanner source 改核對保存的 exact 原件 SHA；EP64+ 不可用舊原件過關。原件逐 byte 等於本次開工 HEAD scanner，僅 hash 身分，不執行。舊 ledger／凍結檔不改。

## 測試與原件證據

- 先 red：ranking-red.log／policy-red.log／shadow-red.log／scanner-history-red.log；Claude REJECT 後的 regression red 在 review-fixes-red.log。修正版相關測試 review-fixes-green.log 47/47，background-runtime.log 真 runSlotShell 子程序 exit2 測試 1/1。
- `npm run -s test:podcast-runtime`：1493／1493，runtime-r4.log。
- Python 全套：212／212，python-r4.log。
- 新 A3/Q1 + R065 primitive/preflight union 回放：preflight-a3.log；背景正確結算、重跑、真鐘截止、raw 漂移：shadow-tests.log／runtime-r3.log。
- EP62 scan capability 真 PASS（ep62-capability.log）；280 個 EP62/history/ledger 受保護檔無漂移（protected-before.json、native-receipt.json）。
- EP62 card disclosure 仍被既有 `ep60/published-calls.json issued_at` 空值擋下。原版固定開工 commit verifier + 本次修改前 scanner 原件與新 verifier 的完整結果相同（scanner-history-r2.log）。沒有補造日期或改既有 gate；不是 EP62 全 gate PASS。

## EP62 唯讀反事實

來源選股日 2026-10-09(Fri)，價格基準 2026-10-08(Thu)。ep62-readonly-demo.json／`python3 tools/demo-biaotai-r065.py --scan ep62/biaotai-scan.json`；完全離線，不改舊卡與紀錄，新名單沒有執行正式 preflight。

| 格 | 新規則排名前兩席 |
|---|---|
| ② | 6672 騰輝電子-KY；完整池只有1檔，沒有overflow可補，不足兩檔不造成BLOCK |
| ③ | 4979 華星光、6488 環球晶 |
| ④ | 4763 材料*-KY、4915 致伸 |

## Claude 複審與後續

既有 launcher 的真 Claude Code 獨立複審已 ACCEPT（claude-review-r3.stdout.md），候選22檔全部SHA核對；獨立 node54/54 + 另外R065整合4/4、Python212/212。本輪 candidate.sha256 檔 SHA：f2070509b59e1810bee70c56595845d5dbdbecb8afb97d4d7c8c1931f7d9e76f。


獨立 review 已 ACCEPT；stdout/stderr 與 candidate.sha256 留在同目錄。manifest 檔沒有改，需 Claude 重新 pin 下列8個既有條目：

- `package.json`
- `podcast/tools/scan_biaotai.py`
- `podcast/tools/check-biaotai-scan-capability.mjs`
- `podcast/tools/preflight-new-call.mjs`
- `podcast/tools/prepare-friday-release.mjs`
- `podcast/tools/run-slot.mjs`
- `podcast/tools/selection-validation.mjs`
- `podcast/tools/lib/biaotai-formal-provenance.mjs`

另需納入新增政策、sorting lib、comparison tool、其 q3 helper dependency 與 preserved scanner source；demo 僅唯讀示範工具，可依 manifest 範圍決定是否帶入：

- `podcast/data/biaotai-policy-q34-r7-2026-10-11.json`
- `podcast/data/biaotai-seat-policy-q2-r2-2026-10-11.json`
- `podcast/tools/q3-confirmation-shadow.mjs`
- `podcast/tools/lib/biaotai-seat-policy.mjs`
- `podcast/tools/biaotai-legacy-comparison.mjs`
- `podcast/tools/demo-biaotai-r065.py`
- `podcast/data/scanner-sources/scan_biaotai-pre-r065.py`

EP64 正常開集／發布流程之後，必須以真 readback 確認 `ep64/biaotai-legacy-comparison-issuance.json` 與 index；不能把 CLI exit0 或 disposition 當成有效對照。MISSED／INADMISSIBLE 不計勝率；目前結算失敗為永久 INADMISSIBLE，暫時性斷線也不自動重試，Q1 freeze 更新或清掉 raw 也會觸發失效，分析時須檢查 disposition。這是尚未做的 EP64 真環境驗收，測試 fixture 不替代。

EP64 尚未登記在 episode-registry；由正常開集建立 entry，不提前造新集。EP60 issued_at 的既有阻擋由 Claude 以真原件確認，不用推定日期補過 gate。

本次沒有 Notion 寫入、公開發布、部署、git commit、刪鎖。圖譜不覆蓋 tools，structural queries/coverage 已確認後全部改用原件追查；未冒充完整 graph proof。
