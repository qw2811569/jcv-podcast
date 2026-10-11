# R065 候選池不足兩檔修正（開發環境）

依 2026-10-11(Sun) Claude 主控更正派工：②③④合格池≥2時發滿2檔，合格池<2有幾檔發幾檔，零檔沿用既有卡面空格與文案。舊排序背景對照同樣處理。不從池外補股，不放寬資格、冷卻、UNKNOWN或其他source gates。EP64／2026-10-16(Fri)生效點不改。

## 本輪修改

程式：
- `podcast/tools/preflight-new-call.mjs`：builder與verify replay移除R065額外min2限制；原prefix resolver仍找到2個PASS或耗盡池，HARD_BLOCK排除、UNKNOWN阻擋。
- `podcast/tools/biaotai-legacy-comparison.mjs`：新／舊對照允許0–2席，source replay、finalization／roster SHA、正式profile、實際時鐘與outcome驗證保留。分母按實際席次，不造空股。
- `podcast/tools/scan_biaotai.py`：修正文首規格說明，scanner排序與資格程式未改。
- `podcast/tools/demo-biaotai-r065.py`：唯讀demo顯示不足池沿用實際席次、capacity_gate PASS，保留新prefix未正式preflight界線。

先寫回歸測試：
- `podcast/tools/preflight-new-call.test.mjs`：②0/1池不block、③④新排序兩席、HARD_BLOCK後不足仍少發、UNKNOWN仍block、union replay及偽造stock拒絕。
- `podcast/tools/biaotai-legacy-comparison.test.mjs`：②0/1背景issuer及settlement只計實際席次，不改公開calls。
- `podcast/tools/lib/friday-carousel-presentation.test.mjs`：②0/1沿用原quad label／h3、零檔無q-stock，一檔只一列，四頁卡照常render；renderer程式未改。
- `podcast/tests/test_biaotai_r065.py`：②0/1scanner池不擴張；EP62唯讀demo與capacity_gate。

修正舊交接：
- `podcast/review/biaotai-r065-2026-10-11/handoff.md`
- `podcast/review/biaotai-r065-2026-10-11/delivery.md`

- `podcast/decisions/owner-rulings.jsonl`：以source_type=claude-correction追加R066 supersedes R065，只更正不足池處理；前63行不改。
- `podcast/review/biaotai-r065-pool-fix-2026-10-11/owner-correction-brief.md`：保存本次派工的三條規格節錄，標明Claude來源而非本人逐字原話。

兩份已消除「不足兩席BLOCK」誤述，並明示原測試／review／candidate SHA是修正前歷史證據。原review、凍結candidate與測試logs保留。

完整12檔與SHA：candidate-files.json／candidate.sha256；相對本輪開工原件的diff：candidate.diff；before/保存各原件。

## 驗收

- 先測RED：tests-red.log（3個Node案例失敗）、python-red.log（demo缺新capacity欄位）。
- 相關Node：57/57，tests-green.log。
- Python全套：214/214，python-full.log。
- 完整runtime：1496/1496，runtime.log（repo根 `npm run -s test:podcast-runtime`）。
- 裁示ledger追加後brief綁定2/2，ruling-binding-tests.log，四種slot/phase皆綁current SHA且缺檔／漂移阻擋。
- EP62 scanner capability PASS，ep62-capability.log。
- EP62 immutable first-pass preflight replay PASS，ep62-preflight-replay.log。
- 281受保護EP62/history/ledger與deploy manifest readback見protected-readback.json。

全域negative-fixtures額外檢查未全綠：既有card-qa baseline回綠失敗，在alignment-source-drift setup以exit2中止；其 `.tmp-fixtures/alignment-source-drift` 不符合既有canonical lowercase episode basename規則。negative-fixtures.log／negative-failure-detail.log保留實際錯誤。本輪未修改這些工具，不擴張範圍修其baseline，不宣稱全域negative套件PASS。

## EP62 凍結掃描示範

選股日2026-10-09(Fri)，價格基準2026-10-08(Thu)，來源SHA `07792caf8655783aa76e4e4c7c747269cf1b4e18cbb94b16fb8305d8328c5379`。指令：`python3 tools/demo-biaotai-r065.py --scan ep62/biaotai-scan.json`，結果ep62-readonly-demo.json。

- ②完整合格池1檔，騰輝電子-KY（6672）發1檔，capacity_gate PASS，不因不足2檔BLOCK。
- ③排名華星光（4979）、環球晶（6488）。
- ④排名材料*-KY（4763）、致伸（4915）。

③④只示範新排序，未執行新候選的正式preflight。沒有重發EP62或改卡／歷史紀錄。EP62現有preflight PASS證明原單席路徑保留；合成R065回歸證明新政策同樣允許0/1且renderer四頁正常。既有EP62 release card-data不能直接進draft-only renderer；記憶體draft投影亦被現有Q1缺研究結論擋下，未保存任何新卡。EP60 issued_at等原release blocker未補造；不宣稱EP62完整發布gate PASS。

## Manifest與交付界線

manifest實檔未改，影響清單runtime-manifest-impact.json：
- 本輪既有條目需重pin：`podcast/tools/preflight-new-call.mjs`、`podcast/tools/scan_biaotai.py`。
- 原R065新依賴尚未納入manifest、本輪又修改：`podcast/tools/biaotai-legacy-comparison.mjs`、`podcast/tools/demo-biaotai-r065.py`（demo可按交付範圍決定）。
- 裁示ledger資料 `podcast/decisions/owner-rulings.jsonl` 已追加更正，目前未在deploy manifest中；brief producer會帶入current原件。
- 原R065其他待pin／待納入项仍見../biaotai-r065-2026-10-11/runtime-manifest-impact.json。

獨立Claude Code複審已ACCEPT（claude-review-r3.stdout.md）；最終12檔SHA全數核對，281保護檔零漂移。既有 `/home/chenkuichen/app/test/scripts/launch-claude.sh --local`，brief及真stdout/stderr保存本目錄；交付時以native-receipt.json的最終結果與stdout為準，必須ACCEPT才交件。

僅開發修正，沒有Notion、發布、部署、commit或刪鎖。正式環境接線、manifest更新與EP64真稿卡驗收不屬本次交付。

第一次工程複審已ACCEPT。其裁示ledger落差已由R066追加完成（claude-correction，不冒充本人原話），不留給下一個寫稿agent。補審範圍為新增ledger與原話證據；工程10檔SHA與第一輪一致。既有全池零席背景結算會記INADMISSIBLE、不計勝率、不擋卡；手動q3-confirmation-shadow v1仍要求兩席，不在週五卡gate內，未修改凍結版本。

第二輪因R066誤標本人原話被REJECT；已保存退回版本，在無commit／交付或EP63/EP64真brief消費的狀態下修正主責新增草稿行，原63行保持逐byte相同，按R049標成claude-correction，不代填本人新話。派工原始assistant Bash tool_use出處已native驗證：dispatch-provenance-readback.json。

最終候選 `candidate.sha256` 檔自身SHA：`c6a4bb871310672526b2cca026133e60de2aedf235f2f92c995272040e3a3108`。本次交付已完成，native-receipt.json為最後回讀與邊界。
