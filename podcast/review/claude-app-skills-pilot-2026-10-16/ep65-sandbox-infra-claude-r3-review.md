# EP65 staging 手機沙盒升級：infra／data adapter 唯讀複審 R3（Claude，只核 R2 B1）

結論：**ACCEPT**。R2 唯一的阻擋 B1 已關閉：CLI 錯誤時 stdout 現在分得出「已退回舊版」（`ROLLED_BACK`）、「退回沒完成」（`ROLLBACK_INCOMPLETE`）和 stop 前的 gate 碼（例如 `PLAN_SHA_DRIFT`、`SHARED_DRIFT`），而外部字串和 `COMMAND_FAILED:<argv>` 仍然一律遮成 `VALIDATION_OR_RUNTIME_ERROR`。R1 的 P1-1、P2-1～P2-4 在 R2 已經關閉，本輪 diff 沒有碰到那些 gate，所以全部承接。

- 審查時間：2026-10-18(Sun) +0800，R3 定點複核
- 主機：jcv-code-dev（開發機）；physical cwd `/home/chenkuichen/app/jcv-podcast/podcast/review/claude-app-skills-pilot-2026-10-16`
- `shared-context.py check`：PASS，revision 68，stateSha256 `bfb83cd14c4bc8d7a6db2107561cb65c018c0bb68e83a16a26873e6322234e06`
- 範圍：只讀 code、只跑離線小 tests 和 plan-only CLI。沒有改程式、沒有派工、沒有連網路／SSH／systemd。
- 依據：R2 `ep65-sandbox-infra-claude-r2-review.md` B1、`ep65-c4-r3-cli.diff`、`ep65-c4-r3-cli-semantic-red.log`、`ep65-c4-r3-cli-green.log`。

## 本輪 current SHA256

| 檔案 | sha256 |
|---|---|
| web-entry-runtime/feedback-deploy.py | `d75caa312df0b911b9ae3c3285d11774affed6cd0905f787a413bbab31c08f7e` |
| web-entry-runtime/feedback-deploy.test.py | `26e74f2da1d3f7180420b7b1e13795e252236cf7731594d6fa5f19bbfac5674a` |
| web-entry-runtime/install-staging.py（沒有變更，等於 R2） | `4b2823aac71f511bd69d8268e36da68bf84c51415f58c13478b4700e82c4a1de` |
| web-entry-runtime/host-adapter.mjs（沒有變更，等於 R2） | `f82b1403873232497f73e8f7c19ff6037898bb0a9a17e0e7ebf5d54333a80b40` |
| web-entry-runtime/feedback-tests.py（沒有變更，等於 R2） | `4d1af9851822acf5587742909e297da96e9acbc938527df0b1cdf64185119847` |

diff 的基準檔（`jcv-podcast.worktrees/ep65-flow/.../feedback-deploy.py`）SHA 是 `e0427a0c…2704`，test 是 `7818f677…9705`，跟 R2 簽的版本一模一樣。我用這份基準重算 diff，結果跟 `ep65-c4-r3-cli.diff` 完全一致，所以 diff 裡就是 R2 之後的全部改動。

## B1 逐點核對

1. **diff 範圍只有兩處**：`FAILURE_CODES` 白名單擴充，以及把 `__main__` 的錯誤處理抽成 `cli()`（成功回 0、錯誤回 2，`sys.exit(cli())`）。`execute`／`transaction`／`restore`／`validate_*`／deadline／CAS／shared check 都沒有出現在 diff 裡，所以部署和回退的 gate 原樣不動。
2. **白名單只收寫死的碼**：白名單共 161 個碼。我逐一確認，每個碼都以字串字面值出現在 `feedback-deploy.py`（白名單本身以外的地方）或 `install-staging.py` 裡；沒有任何一個碼是從外部輸入組出來的。`ROLLED_BACK`／`ROLLBACK_INCOMPLETE` 是 `transaction()` 和 rollback 路徑寫死的 phase 值，經 `raise RuntimeError(receipt['phase'])` 丟出。
3. **遮蔽規則沒有放寬**：`failure_code()` 仍然要同時滿足三件事才會放行：型別剛好是 `RuntimeError`、字串完全符合 `[A-Z0-9_]+`、而且在白名單裡。我的探測結果：
   - `RuntimeError('TOKEN_ABC123')`，也就是「長得像碼的大寫秘密」：遮成 `VALIDATION_OR_RUNTIME_ERROR`
   - `RuntimeError('COMMAND_FAILED:/usr/bin/x:1')`：字串裡有冒號，所以遮成 `VALIDATION_OR_RUNTIME_ERROR`
   - `ValueError('PLAN_SHA_DRIFT')`：型別不對，遮成 `VALIDATION_OR_RUNTIME_ERROR`
   - `RuntimeError('FAILED')`：這是 phase 中間值，不在白名單裡，所以遮成 `VALIDATION_OR_RUNTIME_ERROR`
   - `RuntimeError('ROLLED_BACK')`、`RuntimeError('ROLLBACK_INCOMPLETE')`：原樣輸出
4. **R2 的重現步驟現在會回正確的碼**：`echo '{}' > plan.json; python3 -I feedback-deploy.py plan.json --plan-sha256 000…0` 會輸出 `{"status": "STOPPED", "reason": "PLAN_SHA_DRIFT"}`，exit 2。R2 那時候印的是 `VALIDATION_OR_RUNTIME_ERROR`。
5. **兩個新 test 是有效的 RED 轉 GREEN**：
   - `test_real_cli_reports_plan_hash_drift_before_host_operations`：用真的 `python3 -I` entrypoint 跑 plan-only。semantic-red log 顯示 RED 時拿到 `'VALIDATION_OR_RUNTIME_ERROR' != 'PLAN_SHA_DRIFT'`；GREEN 時 exit 2、reason 是 `PLAN_SHA_DRIFT`、stderr 是空的。
   - `test_cli_preserves_safe_rollback_outcomes_and_pre_stop_gate_codes`：在隔離的 subprocess 裡呼叫真的 `cli()`，把 `ROLLED_BACK`／`ROLLBACK_INCOMPLETE`／`PLAN_SHA_DRIFT`／`SHARED_DRIFT` 注入進去，斷言 stdout 等於 `{'status':'STOPPED','reason':code}`、exit 2、stderr 是空的。RED 時舊檔還沒有 `cli()`，所以 exit 1（`1 != 2`）。
6. **我自己重跑**：`python3 -I feedback-deploy.test.py` 跑 38 tests，結果 OK；兩個重點 tests 單獨再跑一次，2 tests 也是 OK。

## 承接 R2

R1 P1-1（quadrants 不可重繪）、P2-1（rollback 被舊 pins／截止時間卡死）、P2-2（健康檢查等待時間）、P2-3（formal 和雙來源審核 gate）、P2-4（收據錯誤碼）都在 R2 關閉。本輪 diff 沒有碰到這些地方，`install-staging.py`、`host-adapter.mjs`、`feedback-tests.py` 的 SHA 也都等於 R2，所以照 R2 結論承接。R2 列的「保留限制」1～6 也照舊。其中第 4 點要特別注意：`.tmp/web-feedback-code/adapter/` 裡的舊 adapter 和 `package-receipt.json` 要由主責重新打包、重新 readback。

## 界線

- `feedback-deploy.py` 的 SHA 已經從 `e0427a0c…` 換成 `d75caa31…`，所以 code receipt 和 plan 都要由主責依序重 pin，再另外 readback。這不在本次簽字範圍內。
- 本 ACCEPT 只代表這份工具候選的 source 和離線 tests 通過。code archive、plan、staging native 驗收和手機實測都要由主責另外驗收；本 ACCEPT 不代表可部署、可錄，也不代表正式 ready。
