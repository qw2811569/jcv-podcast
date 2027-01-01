# Release 的 runtime source 與可變產物邊界

`run-weekly-scorecard.mjs` 的 `writeCardPreview` 正常改寫 `podcast/每週對帳單.html`。它是可變預覽產物，屬於 `deploy/runtime-external-inputs.json` 的 `paths`，不得列入 `deploy/vm-runtime-manifest.json`。否則下一次成功或失敗預覽寫入都可能造成 `RUNTIME_SOURCE_PIN_MISMATCH`，lane 與收件拒絕啟動。

本修正從 release `03522939` 的 461 筆重新推導，移除預覽頁後為 460 筆；不套用 #107 的 464 筆補丁包。#107 的正式機補丁已於 2026-11-04(Wed) 16:48 套用；本票只更新 release 分支，不操作正式機。來源與審查：[PR107 comment 6648025408](https://github.com/qw2811569/jcv-podcast/pull/107#issuecomment-6648025408)。

`runtime-source-policy.test.mjs` 驗證 manifest 與 policy 的 paths 交集為空、預覽頁必在 policy 且不得被 pin。policy 中每個 `.cjs`／`.js`／`.mjs`／`.py`／`.sh` 必須在 `generated_code_exceptions` 逐檔明列 producer 與 generated 原因；producer 必須是 repo root 內真實檔案，且來源含完整產物路徑或精確檔名（涵蓋 path.join 組路徑的寫入）；多餘、萬用或未具名例外均拒絕。既有 `podcast/產業地圖/assets/industry-data.generated.js` 由 `podcast/產業地圖/build-data.mjs:43` 寫出，明列為 generated browser data projection。

G13 登記：新測試由兩個 command 均已選中的 `run-temporary-vm-lane.test.mjs` 以靜態 import 載入；不改已 pin 的 `package.json`。`ci-workflow-shape.test.mjs` 固定核對兩個 command 的 lane suite membership 與 import，`test-isolated-runtime.test.mjs` 核對實際隔離 selection 與 import，原 core 完整清單不縮減；`gate-inventory.test.mjs` 核對測試及兩個 deploy 輸入進版控。`previous-friday-inventory.json` 按原 `TEST_FILE` 規則排除 `.test.mjs`，本票沒有新增 production 程式或改掃描範圍，不向該清單塞不存在的 production 成員。

## 仍然有 pin 的兩個手動工具輸出

以下兩檔仍留在 manifest，未移到 policy：

| 檔案 | 寫入工具與位置 | 手動操作後的義務 |
|---|---|---|
| `podcast/data/tpex-corporate-actions.json` | 底表走 PR（`build-corporate-action-ledger.mjs --seed` 或由 t11 以 `--update --live` 產出置換）；正式機動態檔 `podcast/data/tpex-corporate-actions.live.json` 只由 `--update` 寫入（按月整段置換），已列進 `deploy/runtime-external-inputs.json`、不進 git、不進 manifest | 底表變動時重新登記本次產物 SHA，檢查並經審查後交付 |
| `podcast/data/flow-tolerance-calibration.json` | `podcast/tools/calibrate-flow-tolerance.mjs:221` 的 `writeFileSync` | 重新登記本次產物 SHA，檢查並經審查後交付 |

手動執行會改寫這些資料。若未重新登記，`run-temporary-vm-lane.mjs` 的 `verifyRuntime` 與 `run-drive-receive-tick.py` 的 `verify_release` 仍會拒絕，所有依賴同份 manifest 的 lane 可再次停住。不可只為過 gate 更新 SHA：先核產物、來源與變更範圍，再依 release operator 流程修改該筆 pin，保留其他 pin；重跑 runtime-manifest／closure／CI，交同 head 審查。正式機 manifest／consumer pin 接線與部署需要各自授權，本文件不授權操作正式機。

## 檢查與執行環境

```sh
python3 podcast/tools/runtime-manifest.test.py
python3 deploy/check-runtime-closure.py
npm run -s test:ci
node --test podcast/tools/gate-inventory.test.mjs podcast/tools/ci-workflow-shape.test.mjs podcast/tools/test-isolated-runtime.test.mjs podcast/tools/lib/previous-friday.test.mjs
```

本票乾淨 release worktree `/mnt/data/worktrees/p3-release-preview-pin-20261105` 沒有 gitignored 的 `podcast/data/industry-map/latest.json`：實跑 closure **PASS**。Claude 對同版 archive 的 closure 亦 PASS。

帶有該 gitignored 檔的工作樹會使 closure **FAIL**，原因為 `formal.unshipped` 包含 `podcast/data/industry-map/latest.json`；Claude 已在 base 與第一版 head 都重現，屬既有環境差異，見 [review 6648807434](https://github.com/qw2811569/jcv-podcast/pull/111#issuecomment-6648807434)。本票另以同一份開發檔案在 base／candidate 的定向 closure overlay 重現此差異；只在 disposable temp root 測試，未改開發原件。

closure 沿檔案存在性取不同依賴路徑，所以不能把乾淨 checkout 的 PASS 當成正式機含該檔時的證明，也不把此既有負件改稱已解決。不搬入資料來湊綠、不刪原件、不改 closure 或其驗收門。兩個環境的原始輸出與 pin byte 證明保留於本票 `.tmp/lanes-20261105/release-pins/`；正式環境仍須另案依其真實檔案集合驗收。
