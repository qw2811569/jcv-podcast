# JP-77 正式機部署控制器搬進 repo、CI 跑它的測試、補「install 失敗但檔案全是舊版」的恢復路徑：交付紀錄

**結論：控制器的正本改放 repo `deploy/prod-controller/`，清掉 `.tmp` 或換機器都能用一條指令從 Git 重建封包，CI 每次都跑它的 52 項測試。install 失敗但檔案全是舊版時，v7 能自己逐檔證明，然後准許一次把原本的 timer 開回來，不用再人工 start。正式機沒碰；部署仍要本人另行核准。**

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
| `deploy/prod-controller/test_controller.py` | 測試：原 41 項＋新 11 項 |
| `deploy/prod-controller/build_package.py` | 從這裡的原始碼＋Git 物件產生 `controller/`（兩個 tar、`seal.json`）；不部署、不連網 |

第一個 commit `3ddc67ae` 是 v6 原樣（四個檔 sha256 和 v6 的 `seal.json` 相同，寫在 commit 訊息），之後的 commit 才有改動。任務單列三個檔，多收的 `runtime-external-inputs.json` 是輸入設定，不是產物，沒有它不能重建封包。

重建一包：

```bash
python3 deploy/prod-controller/build_package.py <全新的絕對路徑>/controller
```

重建出來的 `runtime.tar.gz` 和 v6 **逐 byte 相同**；`baseline-runtime.tar.gz`（只有測試用）解壓後逐 byte 相同，gzip 檔頭少了原本夾帶的檔名，所以壓縮檔的 SHA256 不同。每個檔都對 Git 物件與 manifest 的 SHA256 核過，不符就停。`RUNBOOK.md`（操作卡）仍只在封包裡，沒有進 repo。

## CI 怎麼跑

`.github/workflows/podcast-ci.yml` 的 `fast` 加一步：

```
python3 deploy/prod-controller/test_controller.py
```

在 repo 裡直接跑時沒有 tar 和 seal，所以它先用 `build_package.py` 在暫存區重建封包，再把每一項測試放在各自的程序裡跑（最多 4 個同時），跑完刪掉暫存。不用 root、不碰網路（抽 test_01 整條 install→resume 用 `strace` 核，沒有任何 AF_INET 連線；封包重建只讀本機 Git 物件）。純文件的 PR 照舊不跑。這一行也登記進 `podcast/tools/ci-workflow-shape.test.mjs` 的必跑清單，之後有人拿掉會紅。

## v6 → v7 改了什麼

1. **`resume-unchanged` 多一個入口**：`install_started=true` 也可以，但全部要成立：
   - 狀態是 `INSTALLING` 或 `ROLLBACK_FAILED`，而且失敗的就是那一次 install（同一個程序把狀態從 `DRAINED` 帶到 `INSTALLING` 之後失敗，才會記 `install_failed_after_start`）。裝完過的、被 kill 沒留紀錄的、事後被拒的第二次 install 都不算。
   - 逐檔證明（`all_base()`）：planned 的 23 個舊檔全等於 BASE 備份（內容 sha256、mode、擁有者，備份檔本身也重算）、5 個新檔都不存在、所有會寫到或備份過的目錄裡沒有任何 `*.pending`（不管是誰留的；目錄列不出來也算不成立）。
   - v6 原有的檢查全部照做：timer 全停、沒有工作在跑、鎖拿得到、整份備份清單／Git HEAD／unit 檔／生效的指紋沒變、protected 等於備份當時（再加一條：也等於 install 開始當時）、timer 集合沒變。
   - 一個 attempt 只准一次。
2. **`ROLLBACK_FAILED` 走同一套證明。** rollback 如果真的放回過檔案、或已經走到驗回那一關，會先存下 `restore_wrote`；之後 `resume-unchanged` 要先通過同一關（依賴閉包、五 lane、receiver）才開 timer，沒過就維持原狀、不算用掉那一次。任務單沒寫這一條，是為了不繞過 rollback 原本「沒驗回就不開 timer」的規則。
3. **不會重開終態**：從 `ROLLBACK_FAILED` 恢復時開 timer 失敗，留在 `ROLLBACK_FAILED`，不會變成 `STOPPED` 而又能 rollback。
4. `status` 准許時多印 `proof`（23／5／0）與 `verify_first`；`resume-unchanged` 成功時把 `proof` 存進 state。
5. attempt 改名。preflight、backup、quiesce、observe、install、verify、resume 這幾個函式一行沒改。

任何一項不成立就維持現狀：狀態不變、檔案不動、timer 不開，`INSTALLING` 仍可走 rollback。

## v7 封包

- 路徑：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v7/`（不進 Git；v5、v6 封包開工前後逐檔 SHA256 相同）
- TARGET `d561f472fe049b7b918fdd888c7bd19e2088a7dc`、BASE `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`，和 v6 相同
- `controller/seal.json` SHA256：`d249493dfaef5d8b72a7d1668e036baee5d8e98009eab34b3ff51f7266cadd38`
- `controller/controller.py` SHA256：`b6b46cb33f878ed45c45ed862362783edcf3a4b0e5e8c3d569f096dcc0d9f6c4`
- `PACKAGE-SHA256SUMS` SHA256：`6d4c99d1b538e6c7936168bb06389f0e49ee672df062e3456982f8b2bfcc52c1`（8 行全 `OK`、`SEALED_PACKAGE_OK`）
- 操作卡 `RUNBOOK.md` 新增 §9.1「install 失敗但檔案全是舊版」；§5、§9 的分岔跟著改
- 差異全文：`evidence/controller-v6-to-v7.diff`（SHA256 `2d556c7b50cb94bced3be4ae6008adbc367e769510c97864a206402d75cde248`）、`evidence/test-v6-to-v7.diff`、`evidence/RUNBOOK-v6-to-v7.diff`

## 測試結果

- **全部 52 項過（原 41＋新 11），0 略過**：從 repo 跑 267.8 秒（開發機，同時還在跑改壞版），4 個程序。這一次用 Git 重建的封包 `seal.json` 和 v7 封包的 SHA256 相同，所以測的就是 v7 那一包（`evidence/unittest-from-repo.txt`）。
- 新 11 項（測試 42–52）對應任務單五條：

| 任務單要求 | 測試 |
| --- | --- |
| 第一個 `.pending` 建立失敗、現況全 BASE → 准許 | 42；11/24 真實順序（半新半舊 → 拒絕，rollback 失敗後全 BASE → 准許）是 43 |
| 1 檔已是 TARGET → 拒絕 | 44（另含差 1 byte、只有 mode 不同、舊檔不見、新檔存在、新檔是捷徑、備份檔壞掉、備份清單外圍的檔被改） |
| `.pending` 殘檔 → 拒絕 | 45（程式目錄、repo 根、`~/.config`、state 目錄、別人留的、目錄列不出來） |
| `ROLLBACK_FAILED` 全 BASE → 准許 | 43、46 |
| 第二次 → 拒絕 | 42、43、46、51 |
| 其他不放寬 | 47、48、52（rollback 放回過檔案就要先驗回，程序被 kill 也一樣）、49（裝完的／沒留紀錄的 install 不算）、50（protected、timer、unit、忙碌、鎖）、51（終態不重開） |

- **新測試真的抓得到**：同一批測試拿 v6 控制器跑，11 項紅 10 項（49 在 v6 也過，因為 v6 一律拒絕）。另外把 v7 故意改壞 17 種，每一種至少一項變紅（`evidence/new-tests-red-and-mutants.txt`、`mutants.diff`）。
- 重播：同一支腳本，v6 停在 `ROLLBACK_FAILED`、timer 0 支、`UNCHANGED_INSTALL_FAILURE_REQUIRED`；v7 `RESUMED_UNCHANGED`、timer 6 支（`evidence/replay-1124-v6.json`、`replay-1124-v7.json`）。
- 秘密掃描：repo 既有的 `redact-secrets-stream.sh` 加私鑰、`github_pat_`、Telegram、Slack、網址夾帶帳密、`sk-` 規則（先用 5 個假值確認真的會抓），掃本票改動與整個 v7 封包（含兩個 tar 內每個檔），970 個檔（文字 960、二進位 10 沒掃）命中 6 筆，是 3 行程式在兩個 tar 裡各一次（環境變數名、樣板字串、錯誤訊息），都不是密鑰。v6 用過的 gitleaks 這次沒跑：本機沒有安裝，下載被權限規則擋下。

## 尚未證明／已知缺口

- 正式機上的行為：v7 的 preflight、verify、`resume-unchanged` 都沒在正式機跑過。fixture 的 systemd、metadata、主機設定是模擬；檔案、鎖、Node gate、receiver 是真跑。
- v7 的恢復路徑只認 v7 自己的 attempt，**不能**拿去處理 11/24 v5 那次（那次 state 留著 `ROLLBACK_FAILED`，timer 已人工開回）。
- install 程序被 kill、沒留下失敗紀錄時，不准走這條路（仍可 rollback）；若 rollback 也失敗，要人工處理。install 還沒開始寫檔就失敗、又跑了 rollback 而失敗的 `ROLLBACK_FAILED`，也不准走，和 v6 相同。
- protected 沿用 v6 的規則，要等於**備份當時**。備份到停 timer 之間若有一輪自然跑的 lane 寫了業務資料，就不准走。
- 停 timer 期間跨過日曆型 timer 的 NEXT，開回來會因 `CALENDAR_NEXT_CHANGED` 再停，那一次機會就用掉（v6 既有行為，操作卡 §9.1 有寫）。
- v6 的已知缺口「要換的舊檔擁有者不是執行者，控制器不擋」沒有改，仍靠操作卡第 2 節 `FOREIGN_OWNER` 人工擋。
- 開發機與 CI 都是 Python 3.12；控制器語法用 3.10 文法檢查過，沒在 3.10 實跑。
- 控制器的 BASE、TARGET 是寫死的；下一次部署別的版本，要改這幾個常數（`controller.py` 開頭）再重建封包。
