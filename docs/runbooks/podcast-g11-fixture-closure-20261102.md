# G11：L6 測試 fixture 閉包

Owner：G11 `g11-fixture-closure`。基準為本票啟動時最新 release
`5b82bbb8d59b40f28a317ad4025597a5d1ef6fe3`；只修測試輸入，不部署。

## 本輪範圍與既有對應物

本輪重新執行 `npm run test:node` 等價的全清單：Node 5,013 項、4,722 pass、291 fail，
無 cancelled／skipped／todo。以檔案與完整測名對照原 lane-6 分診，四個 ID 仍有 201 項失敗：

| ID | 這輪實際失敗測名數 | 修復位置 |
|---|---:|---|
| L6-FIXTURE-CLOSURE | 129 | 七個既有測試檔的 fixture |
| L6-AUDIENCE-INIT | 1 | `check-card-process-audience.test.mjs` |
| L6-CARD-BOOTSTRAP | 69 | `check-card-source-alignment.test.mjs`、`check-visual-signoff.test.mjs` |
| L6-DELIVERABLES | 2 | `ep-deliverables.check-all.test.mjs`、`ep-deliverables.release-preflight.test.mjs` |

既有 production 對應物是 `lib/friday-copy-amendment.mjs`、R066／promotion／cleanup
模組與 `preflight-new-call.mjs`。新的 testlib 只將這條真實、具名的 12 檔 import 閉包複製進
既有臨時樹；沿用既有 CLI、gate、fixture 資料與 assertion，不新增第二套 gate，也不複製整個 tools 樹。

`collect-weekly-scorecard-prior.test.mjs` 另沿既有 `lib/workspace-roots.mjs`，
把 workspace 與 env 檔顯式接到測試自己的最小目錄，保持兩組前集查找的原正反例。

## 根因原件

首次執行保留 TAP／stderr；沒有先把同檔其他案例當成同根因。
對 bootstrap 缺少錯誤訊息的準備 assertion，另以 release 原版測試加上 subprocess 記錄重現；
67 個 source-alignment 加 2 個 visual-signoff 案例逐一保留真 child stderr，69 個都是同一條缺檔鏈。
真 child 的 status=1、stdout 空，stderr 明列：

```text
ERR_MODULE_NOT_FOUND: .../tools/lib/ep62-promotion-state.mjs
imported from .../tools/lib/friday-copy-amendment.mjs
```

這也發生於兩個 aggregate 案例：主程式尚未完成 import，weekly child／return-basis
child 根本沒啟動，才產生空呼叫紀錄。保留原 child argv、順序與 stage 的斷言。

Audience 的 `stage=init` 同樣先被漏帶閉包截斷；補件後原 `stage=check`、
前瞻底稿錯誤訊息及同期間 peers 正反例自行通過，未改任何 assertion。

週報 fixture 首次是缺 `workspace-roots.mjs`；補該檔及測試自己的合法 workspace／env 路由。
未讀外部憑證、未改 workspace consumer。

## 驗證與界線

新增隔離載入 witness：臨時樹無父 checkout／node_modules／workspace，真 R064/R066 循環 import
須成功；刪除 `ep62-promotion-state.mjs` 後必須明確 `ERR_MODULE_NOT_FOUND`，不能由外層模組補洞。
原測試名稱不刪減，所有原 assertion 保留。Aggregate 原有 stub 只記錄 child 接線，
本票不以其成功代證 child gate 自己的行為。

最終 focused 以 `node --test --test-concurrency=2 --test-reporter=tap` 執行八個測試檔，
206/206 PASS，沒有 cancelled／skipped／todo。八檔為上述七個既有測試檔加
`friday-copy-fixture.test.mjs`。全套候選及逐名失敗比對以本票 PR 回報為準。
manifest 靜態檢查須標明環境：本票施工樹未含 gitignored 的
`podcast/data/industry-map/latest.json`，原收據與 r2 重跑為 PASS；Claude 覆審環境含該本機資料，
在 base `5b82bbb8` 與 head `061abd07` 執行 `python3 deploy/check-runtime-closure.py`
均為 FAIL，`formal.unshipped = ["podcast/data/industry-map/latest.json"]`。
這是兩版皆有、未由本 PR 改變的環境負件，不能把施工樹 PASS 說成所有環境閉包通過。
隔離安裝測試 3/3 PASS；Python 285 項測名一致，原五個 error 相同、沒有新增。
七個既有測試檔共 829 行 assertion 逐行一致。重疊執行曾遇主機 load 約 80，兩項
`status=null`、疑似撞到 30 秒 timeout 的負件保留；相同程式與原 timeout 串行單名重驗均通過。
未完成的重疊全套以 SIGINT 停止，只停本票獨立 process group；最終改用
`--test-concurrency=2`，focused 完成後才接全套，不以舊次數或局部綠燈代最終驗收。
本機原件：主工作樹 `.tmp/lanes-20261102/g11-fixture-closure/`，
包含 `baseline-node.tap`、`baseline-bootstrap.tap`、`baseline-other.tap`、
`source-bootstrap-diagnostic.log`、兩個 aggregate 的 diagnostic stdout、
`original-bootstrap-*.jsonl`、`bootstrap-stderr-audit.json`、`collect-closure-only.tap`、
`scope.json`、`comparison.json`、`candidate-abort-receipt.json` 與 manifest 收據。
這些是保留的本機驗收原件，不宣稱為 GitHub 附件。

本票只改測試／testlib／本說明；runtime manifest 與 production source 不變，
`prod_deploy_needed=no`。本票修復 201 項；排除覆審發現、已在 base／head 分別單名重驗
12/12 通過的 `mops-income-retry` load flake 後，剩餘失敗集為 base 失敗集的子集。
剩餘 Node 失敗數隨負載變動（90–102）：本票在開發機先完成 focused 再跑全套、
`--test-concurrency=2` 的串行驗收為 base 291／head 90；Claude 覆審 load 30–47
時為 base 302／head 102，不能將 90 寫成固定餘數。
這些剩餘 Node 失敗與五個歷史 Python error 另有 owner，不納入本票修復，
也不藉本票成功升格為節目或正式環境驗收。
