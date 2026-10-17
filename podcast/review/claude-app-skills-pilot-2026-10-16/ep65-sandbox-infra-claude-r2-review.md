# EP65 staging 手機沙盒升級：infra／data adapter 唯讀複審 R2（Claude）

結論：**REJECT**，只剩 1 項新阻擋（B1）。R1 的 P1 和 4 個 P2 已逐項關閉。B1 是 P2-4 修正帶出來的副作用：CLI 的 stdout 把所有錯誤都壓成同一個碼，連「已經退回舊版」和「沒有退回去」都分不出來。修法約 2 行，不需要放寬任何 gate。B1 修好、補一個 CLI test 後，本審查就可以改判 ACCEPT，不必整份重審。

- 審查時間：2026-10-18(Sun) 02:03–02:07 +0800
- 主機：jcv-code-dev（開發機）；physical cwd `/home/chenkuichen/app/jcv-podcast/podcast/review/claude-app-skills-pilot-2026-10-16`
- `shared-context.py check`：PASS，revision 68，stateSha256 `bfb83cd14c4bc8d7a6db2107561cb65c018c0bb68e83a16a26873e6322234e06`
- 範圍：只讀 code。沒有改程式、沒有派工、沒有連網路／SSH／systemd。只在 scratchpad 寫了一支探測腳本。
- 依據：R1 `ep65-sandbox-infra-claude-review.md`（`b98ac59f…9585`）、`ep65-c4-r2-report.md`（`9f6909f0…929a`）。

## 本輪精確 source SHA256

| 檔案 | sha256 |
|---|---|
| web-entry-runtime/feedback-deploy.py | `e0427a0ce4f54cce36c2d96acc67c926cf653f70ed1386b5fa1d87e55d692704` |
| web-entry-runtime/feedback-deploy.test.py | `7818f67786e331a63405bd5d33eae7966e00251231874128d95507df05179705` |
| web-entry-runtime/host-adapter.mjs | `f82b1403873232497f73e8f7c19ff6037898bb0a9a17e0e7ebf5d54333a80b40` |
| web-entry-runtime/feedback-host-adapter.test.mjs | `10ce19683d6f654e3c8feddcc340c717f9ffec8bb1ebefd33ed029bea46508ee` |
| web-entry-runtime/host-adapter.test.mjs | `66f3c8777faaf8a3482632a1fc706560b4fa00864f7c11c37a5de797ae043a45` |
| web-entry-runtime/install-staging.py（沒有變更） | `4b2823aac71f511bd69d8268e36da68bf84c51415f58c13478b4700e82c4a1de` |
| web-entry-runtime/install-staging.test.py | `9bddc7ba7cc164306f81cfae85d942ef48a3657e1843b5f9a80c0b1fa3e3123f` |
| web-entry-runtime/feedback-tests.py（沒有變更） | `4d1af9851822acf5587742909e297da96e9acbc938527df0b1cdf64185119847` |
| web-entry-runtime/sandbox-entry.mjs（只當上下文讀） | `7f909f443c33cd8f805c7916596e3715b9de35747b7fbcc34ef7e56d23a98956` |
| web-entry-runtime/card-renderer.mjs（只當上下文讀） | `5876db96c5554cee184e41a8dbb21586d4da9937b376d767c9f4953f53b77fb0` |
| .tmp/web-feedback-inputs-reviewed/manifest.json | `98c101028adc34f85200bd64ddbe1011e8a9c7c2c4d682842667fe78b62f0c90` |
| .tmp/web-feedback-code/agent-bridge-standalone/server/podcast-sandbox.mjs（P2 server） | `025360a90ade462b1fbc6628a85946db8b59618c0243548e9c04d080e92abc91` |

## 跑過的離線小 tests（不連網、不 SSH、不碰 systemd）

- `python3 -I feedback-deploy.test.py`：36 tests OK
- `python3 -I install-staging.test.py`：5 tests OK
- `python3 -I feedback-tests.py`：8 tests OK
- `node --test feedback-host-adapter.test.mjs host-adapter.test.mjs`：8 pass，0 fail
- 探測腳本：`/tmp/claude-1001/-home-chenkuichen-app-jcv-podcast-podcast-review-claude-app-skills-pilot-2026-10-16/fe2ee468-af75-43d8-851b-909b0a5a5282/scratchpad/r2probe.py`（用真 C3 reviewed manifest 跑 `validate_package`，並查 `failure_code` 的對照）

## R1 項目逐項關閉

### P1-1　quadrants 不可重繪卻能重繪：**已關閉**

- `host-adapter.mjs` 在 `render()` 第二行、`validateFiles()` 之前，就要求 `manifest.cards.find(...).renderable === true`，否則丟 `CARD_NOT_RENDERABLE`。所以在呼叫 browser 之前就會被擋下。
- 用的 manifest 物件可信：`sandbox-entry.mjs:10-14` 先讀 `manifest.json` 的 bytes，比對 package receipt 的 SHA，然後才 `JSON.parse` 交給 adapter。
- 負向 test 真的會擋：`ep65-host-adapter-renderability-red.log` 的 RED 是「沒擋住、一路跑進 card-renderer」，GREEN 8/8。我自己重跑也是 8/8。
- reviewed manifest 的 `rendererPins.adapterSha256` = `f82b1403…0b40`，等於現行 adapter；12 張卡全部 `renderable:false`。
- P2 server `025360a9…` 的 `renderCapability()`（`:225-231`）和 render action（`:449-450`）會看 `renderable===false`；`:214-216` 要求不可重繪的卡一定要附理由。這是兩層防線，adapter 比 server 更嚴：沒寫 `renderable` 時 server 會放行，adapter 不會。

### P2-1　rollback 被舊 pins 和截止時間卡死：**已關閉**

- `execute(rollback=True)` 不跑 `deadline_open()`，也不比對 plan 裡的 shared revision／SHA，只要求目前 shared check 是 `PASS`。
- `before = baseline(plan)` 是回退當下重新記的 protected／public／P2／nginx／lock／timer。還原完成後，用 `check_unchanged` 確認這些前後一致，unit／env 則要等於收據裡的舊 bytes。
- 收據綁定 `receipt_binding()`：舊 bytes 必須等於 plan 的 before pins，重算出來的新 bytes 必須等於 `afterSha256`；CAS 照舊。
- 過 04:00 的處理：`rollback_start()` 在 `window_remaining() <= 0` 時不啟動服務，並要求 `ActiveState=inactive`，回傳 `stopped`。如果啟動途中剛好過了截止時間，會先 stop 再檢查。

### P2-2　健康檢查只等 1.8 秒：**已關閉**

- `wait_health()` 最多等 10 秒，而且會被剩餘的截止時間截短；HTTP 和 `ActiveState` 的 probe 都吃同一個預算；`systemctl start` 的 timeout 是 `min(45, window_remaining())`。
- 等待秒數寫進收據的 `healthWaitSeconds`。

### P2-3　deploy gate 沒查 formal 和來源審核：**已關閉**

- 檢查內容：manifest 和每張卡都必須 `formal is False`；`sourceReviewReceipts` 不能是空的；每份 ref 的 file 要在 files 清單裡，SHA 要吻合（ref 有帶 bytes 的話也要吻合）；每張卡都要同時找得到 Claude 和 Codex 的來源審核。
- 用**真的** C3 reviewed manifest（`98c10102…`，95 檔加 manifest 共 96）跑 `validate_package`：PASS。這裡的 code receipt 是我合成的，只帶 manifestSha，所以這不算實際部署封包的驗收。
- 負例：把 `formal` 改成 true 會得到 `INPUT_FORMAL_FORBIDDEN`；拿掉所有 codex ref 會得到 `CARD_DUAL_SOURCE_REVIEW_REQUIRED`。兩個都擋下。

### P2-4　收據沒有錯誤原因：**收據部分已關閉，但修法帶出 B1**

- 收據的 `failureCode`／`rollbackFailureCode` 改用固定白名單，白名單以外一律寫 `VALIDATION_OR_RUNTIME_ERROR`。test 也證明 `TOKEN=private` 這類字串不會外洩。

## 新阻擋

### B1　stdout 把所有錯誤都印成 `VALIDATION_OR_RUNTIME_ERROR`，操作者看不出 P3 到底有沒有退回舊版

- 位置：`feedback-deploy.py:224-234`（`FAILURE_CODES` 白名單），以及 `:509-516`（`main` 的 except 也改用 `failure_code(error)`）。
- 事實：白名單只有 9 個碼，裡面沒有 `ROLLED_BACK`／`ROLLBACK_INCOMPLETE`。可是 `transaction()` 在 `:315` 用的是 `raise RuntimeError(receipt['phase'])`，rollback 失敗時丟的也只有白名單裡的碼。所有 stop 之前的 gate 碼（`SHARED_DRIFT`、`BEFORE_PIN_DRIFT`、`MANIFEST_PIN_DRIFT`、`CARD_*`、`ROLLBACK_RECEIPT_PLAN`、`ROLLBACK_BEFORE_PIN_DRIFT`、`PLAN_SHA_DRIFT`…）也都不在白名單裡。
- 後果：部署失敗之後，「已經退回舊版、P3 正常」和「退回沒完成、P3 可能停著」在 stdout 上看起來一模一樣，也跟「plan 檔打錯」一樣。只有用 root 去讀 `/var/lib/jcv-podcast-web-sandbox/feedback-<planSha>/rollback.json` 才知道真實狀態；stop 之前就被擋下的情況根本沒有收據。R1 時 stdout 至少看得到 `ROLLED_BACK`，所以這一項比 R1 時更難判斷。04:00 截止前，這會直接拖慢判斷。
- 重現（離線、plan-only、不碰主機）：
  - `echo '{}' > plan.json; python3 -I web-entry-runtime/feedback-deploy.py plan.json --plan-sha256 $(printf '0%.0s' $(seq 64))` 輸出 `{"status": "STOPPED", "reason": "VALIDATION_OR_RUNTIME_ERROR"}`，原本應該是 `PLAN_SHA_DRIFT`。
  - 執行 `r2probe.py`：`failure_code(RuntimeError('ROLLED_BACK'))` 和 `failure_code(RuntimeError('ROLLBACK_INCOMPLETE'))` 都回傳 `VALIDATION_OR_RUNTIME_ERROR`。
  - test 缺口：36 個 test 只測 `transaction()` 會丟出 `ROLLED_BACK`，沒有測 `main()` 的 stdout。
- 修法（不放寬任何 gate，也不會外洩內容）：白名單補上 `ROLLED_BACK`、`ROLLBACK_INCOMPLETE`，以及本檔 `require(...)` 用到的所有字面碼。這些碼都是寫死在程式裡的字串，不是外部輸入。`COMMAND_FAILED:<cmd>:<rc>` 可以保留成 `VALIDATION_OR_RUNTIME_ERROR`，或另外映射成 `COMMAND_FAILED`。另外補一個 CLI test，斷言 stdout 分得出 `ROLLED_BACK`、`ROLLBACK_INCOMPLETE` 和一個 stop 前的 gate 碼。改完要依序重 pin 本檔 SHA、更新 code receipt 和 plan。

## 保留限制（不擋這輪，請主責知悉）

1. deploy gate 允許 quadrants `renderable:true`（`:162`）。現在擋住重繪的是兩件事：plan 釘住的 manifest `98c10102…`（12 張全 false），以及 adapter 嚴格要求 `===true`。如果以後換一份 quadrants 為 true 的 manifest，gate 本身不會檢查 rendererPins 是否對得上新版原件。
2. Claude／Codex 是靠**檔名**認的（basename 用 `claude`／`codex` 分隔字比對）。gate 證明的是：檔案在封包裡，而且 SHA 釘死。審核內容是不是真的，要靠 C3 export／transport 的 SHA 鏈。ref 的 `scope` 也寫明「只適用原文所簽版本，非整條流程通過」。
3. rollback 仍要求當下 shared check 是 `PASS`。如果 staging 的共用頁 check 本身失敗，tool 會拒絕回退（fail-closed），這時要改走 runbook，用 `rollback.json` 的 base64 手動 CAS 還原。
4. `.tmp/web-feedback-code/adapter/host-adapter.mjs` 還是舊的 `fdb4e355…`，`package-receipt.json` 也還沒更新。如果實際 code archive 用這個舊目錄打包，啟動時會在 `ADAPTER_CODE_SHA_MISMATCH` 被擋下（fail-closed）。依 brief，code archive 和 plan 晚點另外 readback，不在本次簽字範圍。
5. 收據的 `healthWaitSeconds` 是共用欄位：部署失敗接著回退時，只會留下最後一次（回退那次）的等待秒數。不影響安全。
6. R1 的備註（`DEPLOY_ENV_DIR` 沒重綁、建議用 `python3 -I` 執行、new_root 的 `config.json` 沒 pin）本輪沒有重看，維持 R1 的說法。

已宣告的 EP65 缺包、真 backend、Notion 不在本輪範圍，不列為新洞。本審查不代表手機實測、可部署、可錄或正式完成。
