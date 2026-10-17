# EP65 staging 手機沙盒升級：infra／data adapter 唯讀複審（Claude）

結論：**REJECT**（1 項 P1、4 項 P2）。P1 修好、重 pin 後就可以再審；P2 可以同輪修，也可以明列成已知限制。

- 審查時間：2026-10-18(Sun) 01:54 +0800
- 主機：jcv-code-dev（開發機）；physical cwd `/home/chenkuichen/app/jcv-podcast/podcast/review/claude-app-skills-pilot-2026-10-16`
- `shared-context.py check`：PASS，revision 68，stateSha256 `bfb83cd14c4bc8d7a6db2107561cb65c018c0bb68e83a16a26873e6322234e06`
- OWNER 決議（`OWNER-DECISIONS.md` sha256 `82e5f372…83ce`）：入口用手機網頁，先在測試機做出一條完整流程。本輪只審 infra／data adapter，C2 UI 不在範圍內。
- 範圍：只讀 code，沒有改程式、沒有再派工、沒有連網路／SSH／systemd。

## 精確讀過的 code SHA256

審查對象：

| 檔案 | sha256 |
|---|---|
| web-entry-runtime/feedback-deploy.py | `ede391ca155d62fe896ca7ec1207fdac1e63f0c13a20c69242b1f8ecb502883d` |
| web-entry-runtime/feedback-deploy.test.py | `e1c0695b41187fa6457e2870f01ab47695d39f8bf6085744fa8131007ee74047` |
| web-entry-runtime/host-adapter.mjs | `fdb4e3554bfc5727ffcc92bb1aec193b589b543578caffbc80fed6f35d3326ed` |
| web-entry-runtime/feedback-host-adapter.test.mjs | `70d4e04d25fbebfb777535958548dc0093be62df061a1e0c62a1db95a510207b` |
| web-entry-runtime/feedback-package.mjs | `59a308930bd43ddb683c119745f87515547d59e190d3d987a1af3aff031f3699` |
| web-entry-runtime/feedback-tests.py | `4d1af9851822acf5587742909e297da96e9acbc938527df0b1cdf64185119847` |

為了判斷而讀的上下文（不是審查對象）：install-staging.py `4b2823aa…a1de`（只當 helper import）、card-renderer.mjs `5876db96…7fb0`、sandbox-entry.mjs `7f909f44…6b3`、feedback-export.py `508de333…2ab2f`、`.tmp/web-feedback-code/.../podcast-sandbox.mjs` `462a973e…10fd`、`.tmp/web-feedback-inputs-integrated/manifest.json` `0f368139…b561`。

## 跑過的小 tests（離線）

- `python3 feedback-deploy.test.py`：25 tests OK
- `python3 feedback-tests.py`：8 tests OK
- `node --test feedback-host-adapter.test.mjs`：4 pass
- 另外在 scratchpad 做了兩個重現（見 P1-1、P2-4），以及一個 SQLite 假設的實測（見文末備註）。

## P1

### P1-1　manifest 寫了 quadrants「不可重繪」，adapter 和 server 都沒擋，還是能用舊 template／card-data 重繪

- 位置：`host-adapter.mjs:23-29`（`render()` 只檢查 `cardId==='quadrants'`，沒讀 `manifest.cards[].renderable`）。server 端 `podcast-sandbox.mjs:406-409` 只看 linkage。
- 事實：integrated manifest 的 quadrants 是 `renderable:false`，理由寫「當前原件的 template/card-data 已不同於既有 renderer pins；沒有對此版安全重繪入口」。問題是封包仍保留舊的 `下週族群風向/EP64-下週族群風向.html`（`8b3c9431…`）和 `card-data.json`（`4389427e…`），這兩個檔正好吻合 `rendererPins`，Q1 也是 `CASH`/`verified_empty:true`。新版原件在 `source-export/ep64/下週族群風向/`，是 `e7d19dd8…`／`ea9e84c8…`。另外 `feedback-package.mjs:87` 讓 12 張卡全部帶 legacy symbols 和全部 candidateIds，所以 server 的 linkage gate 對每張卡都放行，能擋的只剩 adapter。
- 後果：只要一個 render 請求，就會用**舊資料**做出一張新的 quadrants 卡，擺在新版 1080 原件旁邊。之後 `checks()` 的 render-integrity 比對的也是同一組舊 pins，所以會判 PASS。這違反「來源不可換」，也違反封包自己的宣告。
- 重現：`/tmp/claude-1001/-home-chenkuichen-app-jcv-podcast-podcast-review-claude-app-skills-pilot-2026-10-16/87dbc56e-0653-4b00-9bef-c91627bfd1ec/scratchpad/render-repro.mjs`。用 integrated inputs 加上目前的 host-adapter 呼叫 `render({renderRequest:{cardId:'quadrants',...}})`，結果 validateFiles、fence、renderer／adapter SHA、Q1、playwright 版本、template 安全檢查全部通過，一路跑到 chromium `page.setContent`（開發機本地在 30 秒逾時停下）。過程中沒有任何「不可重繪」的拒絕。
- 修法：`render()` 一開頭加 `manifest.cards.find(c=>c.id===snapshot.renderRequest?.cardId)?.renderable===true`，不成立就丟 `CARD_NOT_RENDERABLE`，並補一個負向 test。改了 adapter，它的 SHA 就變了，所以要依序重 pin `rendererPins.adapterSha256`，再更新 manifest SHA、code receipt 和 plan。

## P2

### P2-1　`--rollback` 套用和部署一樣嚴的 pins；03:57 之後就永遠退不回去

- 位置：`feedback-deploy.py:291`（`deadline_open()` 預留 3 分鐘）、`:296`（shared revision／SHA 必須和 plan 相同）、`:308`（收據目錄用 plan SHA 命名）、`:340`（P2／nginx 的 MainPID 與 ExecMainStartTimestamp、timer、public 檔都必須和 plan 相同）。
- 後果：回退只改 P3 的 unit／env，卻要求 P2 沒重啟、shared revision 沒升、而且還沒到 03:57。任何一項變了，tool 就拒絕回退。收據又綁在原 plan SHA 上，換一份新 plan 也找不到收據。04:00 關機時，unit／env 會停在新版本留到下次開機，`DEADLINE` 又是寫死的常數，所以之後這個 tool 再也不能回退。
- 重現：照原 plan 部署成功後，只要 P2 重啟一次（MainPID 改變），或時間過了 03:57，再跑 `--rollback`，就會分別得到 `ROLLBACK_BASELINE_DRIFT` 或 `WINDOW_CLOSED`。
- 修法：回退只驗 target、收據綁定和 P3 unit／env CAS；P2／nginx／public 檔改成「回退前後各記一次，前後要相同」，不再要求和 plan 相同。回退不受 window 限制（它不延長 window，只是把舊版放回來），或者至少在 runbook 寫清楚：用 `rollback.json` 的 base64 手動 CAS 還原的步驟。

### P2-2　健康檢查只等約 1.8 秒，比 server 開機做的事少很多

- 位置：`feedback-deploy.py:319-328`：`range(6)` 加 `sleep(0.3)`；連線被拒會立刻回來。
- 事實：`startServer()` 在 listen 之前要跑 loadTasks、startCommandCenter（開 SQLite）、loadLocalActivity，還要先把 4.5 MB 的 inputs 驗一次 hash。原 installer 給 20×0.5 秒，boot 腳本給 15×(3 秒＋1 秒)。這次 staging（4 vCPU）的實際啟動時間沒有實測。
- 後果：如果新版開機超過約 1.8 秒，部署一定會失敗回退。回退時要再啟動舊版，舊版用的是同一個 1.8 秒窗口，所以會被判 `ROLLBACK_INCOMPLETE`，即使 unit／env 已經還原、舊版過幾秒就會起來。手動再跑 `--rollback` 也會卡在同一個窗口，永遠拿不到 `ROLLED_BACK`。
- 修法：至少放寬到和 installer 相同（約 10 秒，總時間仍受 deadline 控制），並把等待秒數寫進收據。

### P2-3　deploy gate 沒有檢查 `formal:false` 和來源審核證據

- 位置：`feedback-deploy.py:137-152`（`validate_package`）。
- 事實：brief 要求新封包的 12 張卡保持 `formal:false`，並帶來源雙審證據。這次的 integrated manifest 本身是對的：manifest 和 12 張卡全部 `formal:false`，每張帶 8 份 `sourceReviewReceipts`（claude-review-1/2、codex-review-1/2、兩份 attested、reviewer-1/2）。但 root gate 自己沒有驗這些，完全靠 builder。
- 重現：用 `feedback-deploy.test.py` 的 `PackageTests.package()` fixture，把 manifest 和卡片改成 `formal:true`、拿掉 `sourceReviewReceipts`、讓 quadrants `renderable:true`，`validate_package` 仍然接受。
- 修法：加上 `manifest.formal is False`、每張卡 `formal is False`、`sourceReviewReceipts` 非空且每個 file／sha 都在 `listed` 裡且 pin 吻合。最好也檢查 Claude 和 Codex 各至少一份。

### P2-4　出錯時原因被丟掉，操作者分不出是哪一步壞了

- 位置：`feedback-deploy.py:240-249`：`except Exception:` 沒有留下錯誤碼，收據只寫 `FAILED/ROLLED_BACK/ROLLBACK_INCOMPLETE`，最後丟出 `RuntimeError(phase)`。
- 後果：真的出錯時，stdout 和收據都只看得到 `ROLLED_BACK`。到底是健康檢查失敗、CAS 漂移還是 PROTECTED 漂移，看不出來。再加上 P2-2，連「真的沒退回去」和「只是窗口太短」都分不出來。
- 修法：只把符合 `[A-Z0-9_:]+` 的錯誤碼存進收據的 `failureCode`，其他一律記成 `VALIDATION_OR_RUNTIME_ERROR`，這樣仍然不會外洩內容。

## 已確認通過的部分

- root seal：execute／rollback 會在 import helper 之前，先逐層 lstat 確認 root-owned、不可 g/o 寫、不是 symlink（`:25-36`）。plan、installer、archive、收據目錄都走 `trusted_root_path`；installer 用 SHA pin（`:294`）。
- archive：路徑整條 root 封、壓縮檔 ≤2 GiB、整檔 SHA、每個成員的 bytes／SHA、型別白名單（不收 symlink／hardlink／FIFO）、拒絕 pax／sparse、名稱安全、不准重複、成員要完整；解壓時再驗一次 SHA，而且不用 tar 的 mode。封包裡不准出現 secret 或 state 檔。
- shared／native pins：target metadata、shared revision＋SHA、unit／env／protected／public 檔 SHA、lock inode／device、P2／nginx 身分、04:00 timer 全部比對；DEADLINE 不能延長。
- unit／env 重綁：只換 5 個 directive 和 1 個 env key，其他 bytes 完全不動；原 `.service.lock` 路徑與 inode 保留；舊 inputs／config.json／state.sqlite 在新 unit 裡是 RO，ROOT 不再整個可寫；不准有 drop-in。
- CAS transaction：先存 0600 收據才 stop；每次寫入前都重驗 CAS；回退時不會覆蓋別人改過的版本。test 證明 7 個注入失敗點都能還原 unit／env 並重啟。
- token：輸出只有大寫錯誤碼；`h.command` 不印 stdout/stderr；收據放在 0700／0600。sandbox.env 現在只有路徑和帳號名稱。
- host-adapter 的版本鏈：完整候選、`derivedFrom` 不能換、原稿 SHA、parent 鏈、contentSha／versionId 重算、第一版必須等於原稿；`recordingReady:false`、`domainStatus:BLOCKED` 固定。
- feedback-package：輸出目錄不可覆寫；base／export／transport／native 收據都有 SHA 鏈；來源身分必須是 jcv-dev；12 張卡分 3 組；縮圖由 1080 原件 decode 後衍生；寫出前會重驗來源有沒有被改。

## 備註（不擋這輪）

- SQLite 假設已實測推翻：我原本懷疑舊版重啟時的 UPSERT 會改到 `state.sqlite`，結果在 node v24.13.1 用同樣的 `BEGIN IMMEDIATE` 加相同資料 UPSERT，檔案 bytes 不變。所以乾淨重啟不會讓 public state 漂移。例外是停機當下剛好有 running／pending job：重啟會把它標成 interrupted、寫進 DB，這時 verify 會報漂移（fail-closed）。
- `DEPLOY_ENV_DIR` 沒有重綁，新版仍指向舊 release 的 `empty-env`；`:370-371` 新建的 `empty-env` 等於沒用到。不影響安全，但新版會依賴舊 release 目錄存在。
- `:9-21` 的 stdlib import 發生在 seal 檢查之前；建議 operator 用 `python3 -I` 執行，避免同目錄有同名檔被先載入。
- `:383` chown 之後，到 stop 之前，舊 service 對 ROOT 有寫權，理論上可以改名 `new_root/inputs` 或換掉 `config.json`。inputs 會被 code receipt 和 manifest 的 SHA 在啟動時擋下；config.json 沒有 pin。建議把 new_root 的 config.json 和 inputs SHA 加進 `verify()`。
- `.tmp/web-feedback-code/adapter/package-receipt.json` 仍指向舊 manifest `0390e8cc…`，裡面 host-adapter 是 `617652c2…`，不等於 pin 的 `fdb4e355…`。如果最後的 code archive 由它打包，`validate_package` 會在 stop 之前就拒絕（fail-closed）。最後的 code archive 和 plan 我沒有看到，不在本次簽字範圍。
- test 缺口：沒有 test 涵蓋 `execute_locked` 的 rollback 分支、健康窗口、`renderable` 強制，也沒有 `formal` 的負向 test。

phone acceptance 由主責另外做；本審查不代表手機實測、可錄或正式完成。
