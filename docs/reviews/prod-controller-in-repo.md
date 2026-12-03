# JP-77 正式機部署控制器搬進 repo、CI 跑它的測試、補「install 失敗但檔案全是舊版」的恢復路徑：交付紀錄

**結論：控制器的正本改放 repo `deploy/prod-controller/`，清掉 `.tmp` 或換機器都能用一條指令從 Git 重建 `controller/`（操作卡還只在 `.tmp`），CI 只要不是純文件改動就跑它的 54 項測試。install 失敗但檔案全是舊版時，v7 能自己逐檔證明，然後准許一次把原本的 timer 開回來，不用再人工 start。正式機沒碰；部署仍要本人另行核准。**

## 11/24 的經過要更正一處（重播證實）

收據寫「正式程式樹實際沒被改到」，任務單寫「install 在建第一個 `.pending` 時就失敗」。**結束時**的狀態是對的（23 個舊檔全等於 BASE、新檔 0、`.pending` 0），但中間不是：

| 時間點 | 舊檔＝BASE | 舊檔＝新版 | 新檔已存在 | 新檔不存在 |
| --- | --- | --- | --- | --- |
| install 失敗後（23:17:56–23:19:10） | 17 | **6** | **3** | 2 |
| rollback 失敗後（23:19:10 起） | 23 | 0 | 0 | 5 |

封包寫檔的順序固定：前 9 個檔（3 個新檔、`package.json` 與 5 個 `podcast/tools/` 檔）都寫得進去，第 10 個 `drive-session/card-materials.mjs` 才被拒。rollback 照同一個順序先把那 9 個放回去，到第 10 個才又被拒。這是開發機 fixture 重播 v5（11/24 當時那版）與 v6 的結果，兩版相同（`evidence/replay-1124-v5.json`、`replay-1124-v6.json`），順序由封包內容決定，所以正式機當時也是這樣；正式機那 74 秒沒有人逐檔核過，這一句是推論。

這件事決定了設計：install 失敗當下**不能**直接恢復 timer（會讓排程跑到半新半舊的程式），要先 rollback；rollback 失敗但檔案已全是舊版，才准恢復，而且因為 rollback 真的放回過檔案，恢復前要先過 rollback 原本那一關驗回。

## 正本在哪裡

| 檔 | 用途 |
| --- | --- |
| `deploy/prod-controller/controller.py` | 控制器（attempt `jp58-d561f472-v7`） |
| `deploy/prod-controller/closure.py` | 依賴閉包檢查，和 v6 逐 byte 相同 |
| `deploy/prod-controller/runtime-external-inputs.json` | 閉包的外部輸入設定，和 v6 逐 byte 相同（和 `deploy/` 那份同名檔差兩處：多 `.podcast-local.json` 一項與一句 `controller_note`，所以兩份都要） |
| `deploy/prod-controller/test_controller.py` | 測試：原 41 項＋新 13 項 |
| `deploy/prod-controller/build_package.py` | 從這裡的原始碼＋Git 物件產生 `controller/`（兩個 tar、`seal.json`）；不部署、不連網 |

第一個 commit `3ddc67ae` 是 v6 原樣（四個檔 sha256 和 v6 的 `seal.json` 相同，寫在 commit 訊息），之後的 commit 才有改動。任務單列三個檔，多收的 `runtime-external-inputs.json` 是輸入設定，不是產物，沒有它不能重建封包。

重建一包：

```bash
python3 deploy/prod-controller/build_package.py <全新的絕對路徑>/controller
```

重建出來的 `runtime.tar.gz` 和 v6 **逐 byte 相同**；`baseline-runtime.tar.gz`（只有測試用）解壓後逐 byte 相同，gzip 檔頭少了原本夾帶的檔名，所以壓縮檔的 SHA256 不同。兩個 tar 的每個檔都從 Git 物件取、對 manifest 的 SHA256 核過，不符就停；四個原始碼檔要和 HEAD 的 Git 物件逐 byte 相同才建包，並印出 commit；常數（檔數、5 個新檔）也要等於兩份 manifest 的差。`RUNBOOK.md`（操作卡）與 `PACKAGE-SHA256SUMS` 仍只在封包裡，沒有進 repo。換到 zlib 不同的機器，壓縮後的位元組與 seal SHA256 可能不同，要比就比解壓後內容。

## CI 怎麼跑

`.github/workflows/podcast-ci.yml` 的 `fast` 加一步：

```
python3 deploy/prod-controller/test_controller.py
```

在 repo 裡直接跑時沒有 tar 和 seal，所以它先用 `build_package.py` 在暫存區重建封包，再把每一項測試放在各自的程序裡跑（最多 4 個同時），跑完刪掉暫存。不用 root、不碰網路（抽 test_01 整條 install→resume 用 `strace` 核，沒有任何 AF_INET 連線，原件 `evidence/strace-test01.txt`；封包重建只讀本機 Git 物件）。純文件的 PR 照舊不跑。這一行也登記進 `podcast/tools/ci-workflow-shape.test.mjs` 的必跑清單，之後有人拿掉會紅。

## v6 → v7 改了什麼

1. **`resume-unchanged` 多一個入口**：`install_started=true` 也可以，但全部要成立：
   - 狀態是 `INSTALLING` 或 `ROLLBACK_FAILED`，而且失敗的就是那一次 install（同一個程序把狀態從 `DRAINED` 帶到 `INSTALLING` 之後失敗，才會記 `install_failed_after_start`）。裝完過的、被 kill 沒留紀錄的、事後被拒的第二次 install 都不算。
   - 逐檔證明（`all_base()`）：planned 的 23 個舊檔全等於 BASE 備份（內容 sha256、mode、擁有者，備份檔本身也重算）、5 個新檔都不存在、所有會寫到或備份過的目錄裡沒有任何 `*.pending`（不管是誰留的；目錄列不出來也算不成立）。
   - v6 原有的檢查全部照做：timer 全停、沒有工作在跑、鎖拿得到、整份備份清單／Git HEAD／unit 檔／生效的指紋沒變、protected 等於備份當時（再加一條：也等於 install 開始當時）、timer 集合沒變。
   - rollback 已經開過 timer（讀回不符又停掉）就不准；一個 attempt 的 `resume-unchanged` 只准一次。
2. **`ROLLBACK_FAILED` 走同一套證明。** rollback 如果真的放回過檔案、或已經走到驗回那一關，會先存下 `restore_wrote`；之後 `resume-unchanged` 要先通過同一關（依賴閉包、五 lane、receiver）才開 timer，沒過就維持原狀、不算用掉那一次。任務單沒寫這一條，是為了不繞過 rollback 原本「沒驗回就不開 timer」的規則。
3. **不會重開終態**：從 `ROLLBACK_FAILED` 恢復時開 timer 失敗，留在 `ROLLBACK_FAILED`，不會變成 `STOPPED` 而又能 rollback。
4. **被拒不改狀態**：`ROLLBACK_DRAINING`／`ROLLBACK_READY`／`RESTORING` 時誤下 `resume-unchanged` 只會被拒；前兩個狀態 `observe`／`restore` 還能接著走（`RESTORING` 是 rollback 程序被殺，本來就不能接著走，只能先變 `ROLLBACK_FAILED`）。v6 會變成終態 `ROLLBACK_FAILED`，半新半舊時就沒有自動出路。
5. `status` 准許時多印 `proof`（23／5／0）與 `verify_first`；`resume-unchanged` 成功時把 `proof` 存進 state。
6. attempt 改名。preflight、backup、quiesce、observe、install、verify、resume 這幾個函式一行沒改。

任何一項不成立就維持現狀：狀態不變、檔案不動、timer 不開。`INSTALLING` 的控制器仍准 rollback，但要不要跑照操作卡 §9.1 的表：鎖被拿著、備份清單漂移這幾種先跑 rollback 會變成終態。

## v7 封包

- 路徑：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v7/`（不進 Git；v5、v6 封包開工前後逐檔 SHA256 相同，前後清單在 `evidence/v5-all-files-*.sha256`、`v6-all-files-*.sha256`）
- TARGET `d561f472fe049b7b918fdd888c7bd19e2088a7dc`、BASE `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`，和 v6 相同
- `controller/seal.json` SHA256：`0a3b59dde367c15f9f149a0303785c19557e8d596b1b9a24eea39bf39e49a4da`
- `controller/controller.py` SHA256：`027d9f8d20e36b3742da9bf5c980428f6f2deb1e6407f20c3916a54a04d74088`
- `PACKAGE-SHA256SUMS` SHA256：`2e688512457d6d2dd7e774d5c0271a12ca13189af47c7e3ba88ef8893a015f8c`（8 行全 `OK`、`SEALED_PACKAGE_OK`）
- 操作卡 `RUNBOOK.md` 新增 §9.1「install 失敗但檔案全是舊版」，被拒時怎麼走只看那一張表；§5、§9 改成指過去
- 差異全文：`evidence/controller-v6-to-v7.diff`（SHA256 `21c089438f59e0d99a429083464ab32de6b64ab633b56fbae30300adfbcdc3dd`）、`evidence/test-v6-to-v7.diff`、`evidence/RUNBOOK-v6-to-v7.diff`

## 測試結果

- **全部 54 項過（原 41＋新 13），0 略過**：從 repo 跑約 4–6 分鐘（開發機，4 個程序，確切秒數在收據裡）。這一次用 Git 重建的封包 `seal.json` 和 v7 封包的 SHA256 相同，所以測的就是 v7 那一包（`evidence/unittest-from-repo.txt`）。
- 新 13 項（測試 42–54）對應任務單五條：

| 任務單要求 | 測試 |
| --- | --- |
| 第一個 `.pending` 建立失敗、現況全 BASE → 准許 | 42；11/24 真實順序（半新半舊 → 拒絕，rollback 失敗後全 BASE → 准許）是 43 |
| 1 檔已是 TARGET → 拒絕 | 44（另含差 1 byte、只有 mode 不同、舊檔不見、新檔存在、新檔是捷徑、備份檔壞掉、備份清單外圍的檔被改） |
| `.pending` 殘檔 → 拒絕 | 45（程式目錄、repo 根、`~/.config`、state 目錄、別人留的、目錄列不出來） |
| `ROLLBACK_FAILED` 全 BASE → 准許 | 43、46 |
| 第二次 → 拒絕 | 42、43、46、51 |
| 其他不放寬 | 47、48、52（rollback 放回過檔案就要先驗回，程序被 kill 也一樣）、49（裝完的／沒留紀錄的 install 不算）、50（protected、timer、unit、忙碌、鎖）、51（終態不重開）、53（rollback 開過 timer 就不再開）、54（誤下 `resume-unchanged` 不中斷回退） |

- **新測試真的抓得到**：同一批測試拿 v6 控制器跑，13 項紅 12 項（49 在 v6 也過，因為 v6 一律拒絕）。另外把 v7 故意改壞 19 種，每一種至少一項變紅（`evidence/new-tests-red-and-mutants.txt`、`mutants.diff`）。
- 重播：同一支腳本，v6 停在 `ROLLBACK_FAILED`、timer 0 支、`UNCHANGED_INSTALL_FAILURE_REQUIRED`；v7 `RESUMED_UNCHANGED`、timer 6 支（`evidence/replay-1124-v6.json`、`replay-1124-v7.json`）。
- 秘密掃描：repo 既有的 `redact-secrets-stream.sh` 加私鑰、`github_pat_`、Telegram、Slack、網址夾帶帳密、`sk-` 規則（先用 5 個假值確認真的會抓），掃本票改動與整個 v7 封包（含兩個 tar 內每個檔），九百多個檔（確切數字在 `evidence/secret-scan.txt`，其中 10 個二進位沒掃）命中 6 筆，是 3 行程式在兩個 tar 裡各一次（環境變數名、樣板字串、錯誤訊息），都不是密鑰。v6 用過的 gitleaks 這次沒跑：本機沒有安裝，下載被權限規則擋下。

## 尚未證明／已知缺口

- 正式機上的行為：v7 的 preflight、verify、`resume-unchanged` 都沒在正式機跑過。fixture 的 systemd、metadata、主機設定是模擬；檔案、鎖、Node gate、receiver 是真跑。
- v7 的恢復路徑只認 v7 自己的 attempt，**不能**拿去處理 11/24 v5 那次（那次 state 留著 `ROLLBACK_FAILED`，timer 已人工開回）。
- install 程序被 kill、沒留下失敗紀錄時，不准走這條路（仍可 rollback）；若 rollback 也失敗，要人工處理。install 還沒開始寫檔就失敗、又跑了 rollback 而失敗的 `ROLLBACK_FAILED`，也不准走，和 v6 相同。
- protected 沿用 v6 的規則，要等於**備份當時**。備份到停 timer 之間若有一輪自然跑的 lane 寫了業務資料，就不准走。
- 停 timer 期間跨過日曆型 timer 的 NEXT，開回來會因 `CALENDAR_NEXT_CHANGED` 再停，那一次機會就用掉（v6 既有行為，操作卡 §9.1 有寫）。
- v6 的已知缺口「要換的舊檔擁有者不是執行者，控制器不擋」沒有改，仍靠操作卡第 2 節 `FOREIGN_OWNER` 人工擋。
- CI 上的實際耗時要看 PR 那一次（自架 runner 若只有 2 核，估約開發機兩倍；`fast` 上限 20 分鐘）。測試會用到 runner 的 `/usr/bin/python3`，以及 `/usr/lib/python3` 是 `root:root 755`（v6 測試 38 原本就要）。
- 有人在 `INSTALLING` 時自己照 BASE 把檔放回去，控制器看到的是全 BASE，會准許而且不先驗回（內容、mode、擁有者、生效指紋都核過）。操作卡禁止這樣做。
- 開發機與 CI 都是 Python 3.12；控制器語法用 3.10 文法檢查過，沒在 3.10 實跑。
- 控制器的 BASE、TARGET 是寫死的；下一次部署別的版本，要改這幾個常數（`controller.py` 開頭）再重建封包。

## 獨立審查

第 1 輪（Claude，唯讀，審 `22baab59`）：0 blocker、2 major、7 minor。審查者的權限模式讀不到封包、收據與任務單，也沒跑測試，所以結論只涵蓋程式與 repo 文件。

- major 1：rollback 自己開 timer 失敗後，`resume-unchanged` 會再准開一次。已改成不准（測試 53）。
- major 2：回退等待中誤下 `resume-unchanged`，會把還能走的回退變成終態。已改成只拒絕、不改狀態（測試 54）。
- minor 已修：正式建包要等於 commit、結論措辭、CI 措辭、操作單 4.1 的下一步、舊文件補「結束時」。
- minor 沒改：人工放回舊檔不先驗回、CI 依賴主機系統檔，理由寫在上一節。

第 2 輪（Claude，唯讀，審 `0e473e7f`，材料複製進工作樹讀得到，測試仍沒跑）：0 blocker、1 major、5 minor；M1、M2 的修正判定正確，沒找到會誤准開 timer 的狀態。

- major：操作單 4.1、操作卡 §5、§9.1 對「被拒之後怎麼走」互相矛盾，照其中一處先跑 rollback 會走進死路。已改成只留 §9.1 一張表，逐項分三種狀態；控制器沒改。
- minor 已修：rollback 非零時印的不是狀態、`RESTORING` 說過頭、「只差一件事」、strace 與 v5 前後清單補證據、`build_package.py` 兩處收緊。

之後的輪次以 Herdr 任務 JP-77 的紀錄為準。
