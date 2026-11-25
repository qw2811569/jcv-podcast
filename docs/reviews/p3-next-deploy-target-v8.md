# JP-79：下次正式機部署改用新目標（v8 封包，目標 `800456ec`）

**結論：下次部署改用 release 最新版 `800456ec`，週二對帳單（U3）的程式檔會跟著放上正式機，但排程不裝、不開，所以不會跑、不會寫 Notion。這個做法（選項 A）可行，v8 封包已經做好，在開發機的模擬目錄從前置檢查跑到恢復排程全部通過。正式機沒有碰；部署仍要本人另行核准、選日期。**

## 本人要決定的一件事

**下次上線，週二對帳單的自動排程要不要一起開？**

- **選 A（建議）**：這次上「逐字稿程式」和「錄音預檢不再亂叫」。對帳單的程式檔會放到正式機，但沒有任何排程會去跑它，Notion 不會多出東西，其他排程照舊。以後要開，不用再換一次程式，另外核准一次、裝上排程就好。
- **選 B**：A 的全部，再加每週二 17:30、18:15 和週三 08:00、11:30 自動跑對帳單。程式會自己在 Notion「主題與內容」建週三那集的頁，並在頁底寫對帳單。還沒試過兩件事：正式機那把 Notion 鑰匙有沒有建頁的權限；寫稿端同時建頁會不會變成兩頁。而且這兩件和新程式會在同一週第一次上線，出事比較難分是誰造成的。

選 A 的話，v8 可以直接用。選 B 的話，程式檔也是這一包，多做的是部署完再照 U3 操作單裝排程（它的核准、Notion 權限檢查都照舊，不能省）。

日期另外選，建議週六 07:00–09:30（最近是 2026-11-28），原因見第 6 節第 1 點。

## 1. `d561f472..800456ec` 的 17 個 commit

怎麼判斷：把每個 commit 改的檔，跟 `800456ec` 的正式清單 `deploy/vm-runtime-manifest.json`（477 檔）比對；在清單裡、或是 systemd 單元，才會改到正式機。**17 個裡有 6 個會改到正式機，其中 3 個是 U3 的程式，另有 1 個（JP-67）只是跟 U3 配套的說明文字。**

| # | commit | 內容 | 改到正式機？ | U3？ | 檔案 |
| --- | --- | --- | --- | --- | --- |
| 1 | `624522ff` JP-59 #158 | 封包 v4 | 否 | 否 | 只有 `docs/reviews/` 2 檔 |
| 2 | `c9c9e52b` JP-60 #159 | Drive 列檔可從較小檔位開始 | **是** | 否 | `podcast/tools/lib/drive-native-adapter.py`（＋manifest）。正式機的 `drive-receive` 會載入，但沒有傳新參數，行為不變；`drive-cycle.py` 與測試不在正式清單 |
| 3 | `7ef7348e` JP-63 #160 | U2 盤點 | 否 | 文件 | `docs/reviews/u2-transport-inventory.md` |
| 4 | `ef5ee87d` JP-64 #161 | 清 GitHub 舊項 | 否 | 否 | `docs/reviews/` 1 檔 |
| 5 | `e1de9660` JP-65 #162 | 週二對帳單寫 Notion 頁底 | **是（新檔）** | **是** | `run-tuesday-scorecard-notion.py`、`sync-tuesday-scorecard-notion.mjs`（＋manifest，另把 `prepare-tuesday-scorecard.mjs`、`lib/feed-status.py` 登記進清單）；CI 與測試不在 |
| 6 | `86198604` JP-66 #163 | U3 入口與排程單元 | **是（新檔）** | **是** | 單元 `jcv-podcast-tuesday-scorecard.service`、`.timer`，`run-tuesday-scorecard-tick.py`，`sync-tuesday-scorecard-notion.mjs`（＋manifest） |
| 7 | `79cb3b4f` JP-68 #164 | 找不到週三頁就先建空白頁 | **是** | **是** | `run-tuesday-scorecard-notion.py`、`sync-tuesday-scorecard-notion.mjs`；另外改到逐字稿程式 `sync-transcript-to-notion.mjs`，只是兩個函式前面加 `export`，行為不變（＋manifest） |
| 8 | `744f1d22` JP-69 #165 | U3 操作單與測試 | 否 | 文件＋測試 | `u3-tuesday-scorecard-deploy-runbook.md`、`run-tuesday-scorecard-tick.test.py` |
| 9 | `a0e22115` JP-70 #166 | 封包 v5 | 否 | 否 | `docs/reviews/` 2 檔 |
| 10 | `4a1aa20b` JP-67 #167 | 寫稿端說明 | **是（說明文字）** | 配套 | `podcast/cowork-workflow.md`（＋manifest）；`podcast/method/*`、寫稿 skill 不在正式清單 |
| 11 | `0ac46a50` JP-72 #168 | 通知 broker 盤點 | 否 | 否 | `docs/reviews/` 1 檔 |
| 12 | `e53e4727` JP-73 #170 | 寫稿 skill 正本對齊 | 否 | 否 | `podcast/method/*`、`podcast/skills/*`、檢查工具，都不在正式清單 |
| 13 | `122bc2f1` JP-74 #171 | 未提交檔盤點 | 否 | 否 | `docs/reviews/` 1 檔 |
| 14 | `e9003963` JP-75 #172 | 封包 v6 | 否 | 否 | `docs/reviews/` 2 檔 |
| 15 | `a54a3cb6` JP-76 #173 | 補回 2 份文件 | 否 | 否 | `docs/reviews/` 1 檔、`podcast/review/` 1 檔 |
| 16 | `341463f0` JP-77 #174 | 控制器進版控 | 否 | 否 | `deploy/prod-controller/*`、CI、文件；控制器是部署工具，不在正式清單 |
| 17 | `800456ec` JP-78 #175 | 錄音預檢不再亂報 | **是（含排程單元）** | 否 | 單元 `jcv-podcast-recording-preflight.timer`，`podcast-recording-preflight.mjs`，`lib/production-notify.mjs`（＋manifest）；測試與文件不在 |

加總：正式清單從 470 檔變 477 檔，**新增 7 檔（全是 U3），改 6 檔**（`recording-preflight.timer`、`cowork-workflow.md`、`drive-native-adapter.py`、`production-notify.mjs`、`podcast-recording-preflight.mjs`、`sync-transcript-to-notion.mjs`），刪 0。JP-65 登記的 `prepare-tuesday-scorecard.mjs`（JP-53）、`feed-status.py`（JP-54）在 Git 裡早就有，但舊清單沒列、正式機沒裝，所以也算新檔。

從正式機現況 `2f7dde62` 算起（v8 實際要換的）：新增 12 檔、改 22 檔。比 v7 多新增 7、多改 3（`recording-preflight.timer`、`cowork-workflow.md`、`production-notify.mjs`）；其餘是 v7 本來就要換的。

## 2. 為什麼 A 做得到

「檔案在、排程不裝」是三個既有設計合起來的結果，不用改控制器：

1. **控制器只放檔到程式樹，不裝排程。** 它的第一段說明就是不安裝 unit（`deploy/prod-controller/controller.py:4`）；install 只寫正式清單裡的檔、兩個指紋檔和 `release.json`。systemd 讀的是 `~/.config/systemd/user/`，不是程式樹。
2. **控制器會檢查備份之後沒有人去裝。** 新檔清單裡的 unit 名稱，在 `~/.config/systemd/user`、`timers.target.wants`、`default.target.wants` 三處都要不存在，備份之後到驗收、回退一直核（`controller.py` 的 `unit_files()`、`cas()`）。v8 有四個新 unit（U3 兩個、逐字稿 Drive 兩個），共 12 條路徑。**但它只擋「備份之後才裝的」**：前置檢查以前就裝好的會被當成原狀，一路 `VERIFIED`，本來就 active 的還會在 resume 被開回來（開發機實跑三種情況，`evidence/preinstalled-unit.txt`）。所以 RUNBOOK 第 2 節多一條檢查 `NEW_UNITS 12 []`，備份前就會停；U3 操作單註明沒有部署過，正式機上應該沒有，但沒有看過。
3. **沒有別的程式會叫到 U3。** 逐行掃 477 個正式檔，提到 `tuesday-scorecard`、`feed-status`、`prepare-tuesday` 的只有 U3 自己那 7 檔；五條 lane 的入口（`run-temporary-vm-lane.mjs`）沒有它。

對其他 lane 的影響：每條 lane 開跑前會核整份清單的指紋，多 12 檔（比 v7 多 7 檔）只是多核幾次。模擬跑完五條 lane 與收稿入口都驗過。

實證（開發機模擬目錄；systemd、主機身分是假的，檔案、鎖、Node 檢查、收稿檢查是真跑）：install → verify → resume 全過，模擬的 `~/.config/systemd/user` 裡沒有任何 `tuesday-scorecard`、`transcript-drive`；恢復的 timer 剛好是原本 6 支。原件：封包 `evidence/full-run-sim.json`。

## 3. B 一起上會有什麼影響

| 項目 | 內容 | 出處 |
| --- | --- | --- |
| 新增排程 | 週二 17:30、18:15；週三 08:00、11:30（台北），錯過不補跑 | `deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer:6-12` |
| 資源 | 最長 55 分鐘、CPU 100%、記憶體軟上限 3G；時窗外啟動直接回 `OUTSIDE_WINDOW` | 同名 `.service`；`podcast/tools/run-tuesday-scorecard-tick.py:5-8` |
| 寫本機 | `~/.local/state/jcv-podcast/` 下 `tuesday-scorecard`（批次＋鎖檔）、`tuesday-scorecard-feed`（嘗試紀錄）、`tuesday-scorecard-notion-runs`（每輪結果） | `.service` 的 `ExecStart` |
| 寫 Notion | 在「主題與內容」資料庫找本集頁，零頁才建一頁只有標題 `EP.NN｜…`；在頁底寫自己那段，內容變了會刪自己的舊塊再寫；失敗寫一行錯誤原文 | `podcast/tools/sync-tuesday-scorecard-notion.mjs:2-16` |
| 憑證 | 讀正式機 `~/.codex/config.toml` 的 Notion 憑證，和逐字稿共用 | 同上 |
| 還沒證明 | 這把憑證能不能在資料庫建頁；寫稿端同時建頁會不會變兩頁（程式會停在 `WEDNESDAY_PAGE_AMBIGUOUS` 不寫）；正式機 U1 第一次產批次、抓行情 | `docs/reviews/u3-tuesday-scorecard-deploy-runbook.md` 第 10 節 |
| 第一次自然跑 | 11/28 部署的話是 12/01（二）17:30 | 同上 |

選 A 之後，寫稿端不會因為「週二的頁沒有先建」而卡住：規則寫明找不到（建頁程式還沒上線）就照原流程建（`podcast/method/app-writing-rules.md:128`）。

## 4. v8 封包

- 路徑：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-p3-800456ec-v8/`（不進 Git）
- attempt：`p3-800456ec-v8`
- BASE：`2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`（正式機現況，依 11/24 收據）；TARGET：`800456eca556c34b4653babd2e560f02dd3db376`，manifest `026bfe9858a9a06583ebfc097cdb7161772860b90f089114600c6e612a24fe4a`

| 檔 | SHA256 |
| --- | --- |
| `PACKAGE-SHA256SUMS` | `c3e91a7d0139318bbaa55e6b8e1c1e42d339cb0e69bf2059d27f6e73c27c72b4` |
| `controller/seal.json` | `abe6643091f7c37be775e83652578cda97946f6fbb783ad42fe8f7afe72f4f1d` |
| `controller/controller.py` | `d291e0456debc96190462419388d9ade9f9eb8c46c1123a2f17260a9b0f4b43f` |
| `controller/test_controller.py` | `8010d5e3c42874291bc1d2eb35d82fcc25a960787af362bb3eab100e3da1b2a2` |
| `controller/runtime.tar.gz` | `1779076fab939504037126605fdef383f886a48b2954eb6f4aca619167f7a4a6` |
| `controller/closure.py`、`runtime-external-inputs.json`、`baseline-runtime.tar.gz` | 和 v7 逐 byte 相同 |

`sha256sum -c PACKAGE-SHA256SUMS` 8 行全 `OK`，再加 `SEALED_PACKAGE_OK`、`TARGET_COMMIT_PRESENT`（`evidence/package-check.txt`）。v5、v6、v7 三個封包開工前後 143 檔逐檔 SHA256 相同。

和 v7 的差別只有目標版本的常數（下一節的 patch）；`RUNBOOK.md` 另外併入 v7 封包 `REPORT.md`（`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v7/REPORT.md`，不在 Git）列的第 1–6 點（第 7、8 點是工具與措辭，不影響操作），新增第 2 節第五、六段（U3 排程沒被先裝、現裝的錄音預檢排程是預期那份）、第 7.1 節（換錄音預檢排程）與第 10 節（sidecar），並改掉 v7 第 9 節「resume 之後還能 rollback」的說法（見第 6 節第 2 點）。

**控制器常數沒有 commit 進 repo。** 任務單限定這次只 commit 報告與交叉引用，而 `build_package.py` 要求原始碼等於某個 commit，所以在暫存的本機 clone 做了一個**不 push** 的 commit（`1fa9adf9`）再用 `build_package.py` 產包。repo 現在的控制器仍是 v7 的目標。要從 Git 重建 v8：在 `800456ec` 上套 `evidence/controller-constants-v8.patch`（同一份 patch 的內容附在文末），commit，再跑 `python3 deploy/prod-controller/build_package.py <新目錄>/controller`；實際重建一次，全部檔案逐 byte 相同。選 A 之後建議另開小票把常數併進 repo，讓 CI 也跑 v8 這組數字。

### 哪些 timer 會開、哪些不開

| 排程 | v8 做完之後 |
| --- | --- |
| `biaotai-preview`、`drive-receive`、`mainline-deadline`、`postclose`、`release` | 開著，時間不變（控制器停、換檔、驗完、照原樣開） |
| `recording-preflight` | 開著，時間換成週三、週五 18:52 與 21:20。控制器不換這種檔，RUNBOOK 第 7.1 節在同一窗口手動換這一支；不換的話到期後沒人檢查，缺稿就沒人喊 |
| `tuesday-scorecard`（U3） | **不裝、不開** |
| `transcript-drive` | **不裝、不開** |
| `postrecord`（逐字稿） | 維持 disabled；照 JP-58 操作單 4.2、4.3 另外核准 |
| `lane-health` | 不裝、不開（11/24 收據記 active 的只有 6 支） |

### JP-58 路線 A（補 EP70–72）的 sidecar

改用 **`800456eca556c34b4653babd2e560f02dd3db376`**，和部署目標同一版。JP-58 操作單 3.1 核對用的 `sync-transcript-to-notion.mjs` 期望值要換成 `4e025177b632874e4430e434bc0bebf08fa30471c4fbbc9febc481841918fb24`，其他四支不變。逐字稿行為不變：它的依賴（28 檔）在兩版之間只差 `sync-transcript-to-notion.mjs`（多兩個 `export`）和 `drive-native-adapter.py`（正式機不傳的新參數）。在開發機照 3.1 做過一次封包：`MANIFEST_FILES_OK 477`（`evidence/sidecar-800456ec.txt`）。細節在 v8 RUNBOOK 第 10 節。

## 5. 前置檢查模擬（不連正式機）

`evidence/simulate.py` 用 v8 控制器，對開發機上「內容等於 `2f7dde62`」的假正式目錄跑，含正式機那 8 條捷徑：

```
preflight exit 0  PREFLIGHT_READY  blocked 0
WRITE_DIRS 10 FILES 39   FOREIGN_OWNER []   symlinks 8   read_paths 514   new files absent 12
沒有建備份目錄、沒有停或開任何 timer
NEGATIVE  先放一個 podcast/tools/lib/feed-status.py → exit 2  PREFLIGHT_BLOCKED  NEW_FILE_ALREADY_EXISTS
backup BACKED_UP → quiesce DRAINING → observe DRAINED → install INSTALLED → verify VERIFIED → resume DEPLOYED_VERIFIED
先裝好 U3 排程（不 enable／已 active）→ 前置檢查仍 READY，一路 DEPLOYED_VERIFIED；RUNBOOK 第 2 節第五段印出兩個檔、抓到
resume 之後再 rollback：換過排程檔 → EXTERNAL_DRIFT；只有 lane 寫過資料 → RESTORE_PROTECTED_DRIFT；兩種都是 ROLLBACK_FAILED、timer 0 支
```

全文：`evidence/simulate-output.txt`、`preflight-sim.json`、`rollback-after-resume.txt`。控制器測試 54 項全過、0 略過（`evidence/unittest-from-repo.txt`，這次測的包 seal 和 v8 相同）。測試 28 另外加了斷言：四個新 unit 都沒裝、`recording-preflight.timer` 的現裝檔沒被控制器動到。

## 6. 部署前要知道的

1. **建議週六，不要週四夜。** v8 比 v7 多換 `cowork-workflow.md`。盤後排程會把它的指紋綁進當集 brief（`podcast/tools/lib/bound-method-roles.mjs:4`、`podcast/tools/run-cowork-handoff.mjs:260`）。週四 18:30 那輪可能已替週五那集綁好，週四 23:10 換掉後，週五的核對可能報「SHA 漂移」（`podcast/tools/check-cowork-brief.mjs:113`）。這是讀程式推的，沒有實跑；週六 07:00 沒有這個問題（週五那集已錄，下一輪盤後最早週二 18:30）。
2. **resume 成功之後不能用控制器 rollback。** v7 操作卡第 9 節寫成可以（先放回設定再 rollback），JP-78 讀程式發現不行，這次在開發機模擬證實。而且 `build_package.py` 只接受「新版檔案包含舊版全部檔案」，做不出退回 `2f7dde62` 的反向封包。所以 resume 之後要修程式，只能往前出新版；只有排程時間可以單獨退。v8 RUNBOOK 已照這個寫。
3. **不要用 `cp deploy/systemd-user-formal/*` 裝排程。** `docs/ops/RESTORE.md:137` 的重建步驟會連 U3、`transcript-drive` 一起複製進 systemd 目錄（不會 enable，但控制器之後會把它當原狀）。v8 之後要重建排程，只複製要用的那幾支。
4. **選了 v8 就不要再上 v7。** 兩包的 BASE 一樣，先上 v7 的話 v8 的前置檢查會停。

## 7. 要部署才會生效的清單

| 什麼 | 生效條件 |
| --- | --- |
| JP-78 錄音預檢新判準（到期前安靜、到期才喊、三稿齊全回 `READY`） | v8 install＋resume |
| JP-78 新時點（週三、週五 18:52、21:20） | 再加 RUNBOOK 第 7.1 節換排程檔 |
| JP-58 逐字稿寫 Notion 頁尾（EP73 起） | v8 之後，另外核准 JP-58 4.2（設定）與 4.3（開 timer） |
| JP-58 補 EP70–72 | 路線 A sidecar，另外核准；不靠 v8 |
| JP-60 Drive 列檔 | v8 install（正式機行為不變） |
| JP-67 說明文字 | v8 install |
| U3 週二對帳單 | 選 A 時只放檔不跑；要跑需另外核准，照 U3 操作單第 5 節起 |

## 8. 還沒證明的

- 沒連正式機：現況（`2f7dde62`、6 支 timer、`drive-session` 755、設定指紋 `5db19995…`）都來自 11/24–11/25 收據，部署當下要重核。
- 12 個新檔在正式機是否真的不存在沒有看過；正式機的 Git HEAD（`05e80e06`）與 `2f7dde62` 的 Git 樹裡都沒有這 12 檔，前置檢查會再擋一次。
- 正式機 `podcast/` 目錄可不可寫沒有看過（v8 第一次要在這一層換檔），前置檢查會真的試寫一個暫存檔再刪掉；不行就停，那時還沒停任何 timer。
- 第 7.1 節換排程檔沒有在真的 systemd 上跑過，只核過四個時點的日曆格式，以及 repo 兩版檔案的 SHA256（舊 `bf51ce2a…`、新 `f66a127e…`）。正式機現裝那份等於 `bf51ce2a…`，依據是 2026-11-02 的快照（`docs/runbooks/evidence/g1-alerts-20261102/production-timers.json:28`），之後沒有重讀；模擬目錄裡那支現裝檔是假內容。RUNBOOK 第 2 節會在備份前先核。
- 模擬的 systemd、主機身分、設定檔是假的，`DEPLOYED_VERIFIED` 不代表正式機會過。
- 週四夜換 `cowork-workflow.md` 會不會真的卡週五那集，沒有實跑。

## 9. 獨立審查與驗證指令

第 1 輪（Claude，唯讀，審 `fdccb095`）：0 blocker、3 major、7 minor，全部已改。major：報告誤寫「有人先裝了就會停」（重現後改寫，RUNBOOK 加備份前檢查）；RUNBOOK 7.1 的前置核對移到備份前；JP-58 操作單 4.4 與第 6 節本文改掉「resume 之後 rollback」。審查者自己從 Git 重算 17 個 commit、常數與 sidecar 五支指紋，都相符。啟動器不收任務單那串 `--tools=`，改用啟動器核准的 `--permission-mode plan`（限制更嚴）。

```bash
cd /home/chenkuichen/app/jcv-podcast/.tmp/deploy-p3-800456ec-v8 && sha256sum -c PACKAGE-SHA256SUMS
python3 deploy/check-runtime-closure.py            # PASS，指紋不符 0、未登記 0
python3 -m unittest podcast/tests/test_postrecord_transcript.py   # 63 項過（sidecar 同版）
node --test podcast/tools/sync-transcript-to-notion.test.mjs      # 129 項過
```

最後兩條在 `800456ec` 上跑。

秘密掃描（`evidence/secret-scan.txt`）：本票改的 3 個文件加整個 v8 封包（含兩個 tar 內每個檔）共 977 檔，10 個二進位沒掃；先用 5 個假值確認掃得到（5／5）。命中 6 筆，是 3 行程式在兩個 tar 裡各一次（環境變數名、樣板字串、錯誤訊息），都不是密鑰，和 v7 相同。

文末的 patch 直接從本檔取出、套在 `800456ec` 重建一次，封包全部檔案逐 byte 相同（`REPORT_PATCH_REBUILDS_IDENTICAL`）。

## 附：v8 的控制器常數 patch（套在 `800456ec`）

（下面 diff 的空白上下文行開頭有一個空格，`git diff --check` 會報，不能清掉，否則套不上。）

```diff
diff --git a/deploy/prod-controller/controller.py b/deploy/prod-controller/controller.py
index 582dd560..6dfc9508 100644
--- a/deploy/prod-controller/controller.py
+++ b/deploy/prod-controller/controller.py
@@ -9,19 +9,21 @@ import argparse, contextlib, datetime, errno, fcntl, hashlib, importlib.util, io
 import grp, pathlib, pwd, re, shlex, socket, stat, subprocess, tarfile, time, urllib.request
 P = pathlib.Path
 HERE = P(__file__).resolve().parent
-ATTEMPT = 'jp58-d561f472-v7'
+ATTEMPT = 'p3-800456ec-v8'
 BASE = '2f7dde62532a54758a7dd4c31fc6d61fd06f42a7'
 BASE_MANIFEST = 'ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4'
 BASE_CONFIG = '5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5'
-TARGET = 'd561f472fe049b7b918fdd888c7bd19e2088a7dc'
-TARGET_MANIFEST = '07a28ae3ec3b27efe7ff141d637ff2181171ce2b84aac8711790e7788e033c0d'
-# Exact entry counts per sealed manifest (BASE 465, TARGET 470); archive = TARGET files + manifest.
-MANIFEST_COUNTS = {BASE_MANIFEST:465, TARGET_MANIFEST:470}
-ARCHIVE_ENTRIES = 471
+TARGET = '800456eca556c34b4653babd2e560f02dd3db376'
+TARGET_MANIFEST = '026bfe9858a9a06583ebfc097cdb7161772860b90f089114600c6e612a24fe4a'
+# Exact entry counts per sealed manifest (BASE 465, TARGET 477); archive = TARGET files + manifest.
+MANIFEST_COUNTS = {BASE_MANIFEST:465, TARGET_MANIFEST:477}
+ARCHIVE_ENTRIES = 478
 # JP-59: the only paths this package may create. Exactly TARGET manifest minus BASE manifest; sealed.
 NEW_FILES = ('deploy/postrecord-drive.example.json','deploy/systemd-user-formal/jcv-podcast-transcript-drive.service',
-             'deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer','podcast/tools/lib/transcript-drive-adapter.py',
-             'podcast/tools/run-postrecord-drive.py')
+             'deploy/systemd-user-formal/jcv-podcast-transcript-drive.timer','deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service',
+             'deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer','podcast/tools/lib/feed-status.py',
+             'podcast/tools/lib/transcript-drive-adapter.py','podcast/tools/prepare-tuesday-scorecard.mjs','podcast/tools/run-postrecord-drive.py',
+             'podcast/tools/run-tuesday-scorecard-notion.py','podcast/tools/run-tuesday-scorecard-tick.py','podcast/tools/sync-tuesday-scorecard-notion.mjs')
 IDENTITY = {'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}
 LANES = ['recording-preflight','postclose','release','biaotai-preview','mainline-deadline']
 PINS = ['PODCAST_VM_MANIFEST_SHA256','PODCAST_VM_CONFIG_SHA256']
diff --git a/deploy/prod-controller/test_controller.py b/deploy/prod-controller/test_controller.py
index e134963d..e9d3a076 100644
--- a/deploy/prod-controller/test_controller.py
+++ b/deploy/prod-controller/test_controller.py
@@ -159,8 +159,8 @@ def census(b,obj):
         if is_new:now['new_absent' if here=={'kind':'absent'} else 'new_present']+=1
         else:now['base' if here==obj.entry(obj.s['entries'][name]) else 'target' if here==row['record'] else 'other']+=1
     return now
-ALL_BASE={'base':23,'target':0,'new_present':0,'new_absent':5}
-PROOF={'old_files_equal_base':23,'new_files_absent':5,'pending_files':0}
+ALL_BASE={'base':26,'target':0,'new_present':0,'new_absent':12}
+PROOF={'old_files_equal_base':26,'new_files_absent':12,'pending_files':0}
 @contextlib.contextmanager
 def writes_refused(b,when=lambda p:True):
     """Real atomic(), but creating the temp file for a program, pin or release path is refused, as on 2026-11-24."""
@@ -416,12 +416,15 @@ class Scenarios(unittest.TestCase):
         for rel in c.NEW_FILES:
             p=b.root/rel;self.assertTrue(p.is_file() and not p.is_symlink())
             self.assertEqual(c.digest(p),manifest[rel]);self.assertEqual(p.stat().st_mode&0o7777,package[rel][1]&0o7777)
-        self.assertEqual([x for x in b.units.rglob('*transcript-drive*')],[])
-        for name in ('jcv-podcast-transcript-drive.service','jcv-podcast-transcript-drive.timer'):
+        self.assertEqual([x for pattern in ('*transcript-drive*','*tuesday-scorecard*') for x in b.units.rglob(pattern)],[])
+        for name in ('jcv-podcast-transcript-drive.service','jcv-podcast-transcript-drive.timer','jcv-podcast-tuesday-scorecard.service','jcv-podcast-tuesday-scorecard.timer'):
             for where in (b.units,b.units/'timers.target.wants',b.units/'default.target.wants'):
                 self.assertEqual(obj.s['entries'][str(where/name)],{'kind':'absent'})
         obj.verify();obj.resume();self.assertEqual(obj.s['status'],'DEPLOYED_VERIFIED')
-        self.assertFalse(any('transcript-drive' in ' '.join(e.get('systemctl',[])) for e in b.events))
+        self.assertFalse(any(unit in ' '.join(e.get('systemctl',[])) for e in b.events for unit in ('transcript-drive','tuesday-scorecard')))
+        self.assertEqual([x for pattern in ('*transcript-drive*','*tuesday-scorecard*') for x in b.units.rglob(pattern)],[])
+        # v8: the swapped recording-preflight.timer also stays in the program tree; the installed copy keeps its old bytes.
+        self.assertIn('installed old bytes',(b.units/'jcv-podcast-recording-preflight.timer').read_text())
         obj=controller(b);self.assertEqual(obj.rollback()['status'],'ROLLED_BACK')
         for rel in c.NEW_FILES:self.assertFalse((b.root/rel).exists() or (b.root/rel).is_symlink())
         save_receipt('new-files-create-and-remove',b,obj,{'new_files':list(c.NEW_FILES),'units_not_installed':True,'removed_on_rollback':True})
@@ -641,11 +644,11 @@ class Scenarios(unittest.TestCase):
         save_receipt('started-all-base-resumed',b,controller(b),{'cli_trace':b.cli_trace,'proof':PROOF})
 
     def test_43_replay_20261124_half_installed_refused_then_rollback_failed_all_base_resumes(self):
-        # The real order: 3 new files and 6 old ones were written before drive-session/ refused; rollback put those 9 back and died in the same place.
+        # v8 order: 5 new files and 8 old ones are written before drive-session/ refused; rollback puts those 13 back and dies in the same place.
         b=cli_drained('replay-20261124');before=b.protected_tree();d=b.root/'podcast/tools/lib/drive-session';d.chmod(0o555)
         try:
             self.assertIn('/podcast/tools/lib/drive-session/card-materials.mjs.'+c.ATTEMPT,cli(b,'install',expected=2)['reason'])
-            obj=controller(b);half=census(b,obj);self.assertEqual(half,{'base':17,'target':6,'new_present':3,'new_absent':2})
+            obj=controller(b);half=census(b,obj);self.assertEqual(half,{'base':18,'target':8,'new_present':5,'new_absent':7})
             self.refused(b,'UNCHANGED_','INSTALLING')
             self.assertIn('/podcast/tools/lib/drive-session/card-materials.mjs.'+c.ATTEMPT,cli(b,'rollback',expected=2)['reason'])
             obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj)),('ROLLBACK_FAILED',ALL_BASE));self.assertEqual(b.protected_tree(),before)
@@ -760,14 +763,14 @@ class Scenarios(unittest.TestCase):
         with self.subTest('only one new file had been created'):
             b=cli_drained('put-back-new')
             with writes_refused(b,lambda p:not p.name.startswith('postrecord-drive.example.json.')):cli(b,'install',expected=2)
-            self.assertEqual(census(b,controller(b)),{'base':23,'target':0,'new_present':1,'new_absent':4});self.refused(b,'UNCHANGED_NEW_FILE_PRESENT','INSTALLING')
+            self.assertEqual(census(b,controller(b)),{'base':26,'target':0,'new_present':1,'new_absent':11});self.refused(b,'UNCHANGED_NEW_FILE_PRESENT','INSTALLING')
             self.assertTrue(rollback_fails_too(b).s['restore_wrote']);self.allowed(b,verify_first=True)
         with self.subTest('only old files differ: someone removed the new ones first'):
             b=cli_drained('put-back-old')
             with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'install',expected=2)
             obj=controller(b)
             for name in obj.s['new_files']:P(name).unlink(missing_ok=True)
-            self.assertEqual(census(b,obj),{'base':17,'target':6,'new_present':0,'new_absent':5});self.refused(b,'UNCHANGED_FILE_NOT_BASE','INSTALLING')
+            self.assertEqual(census(b,obj),{'base':18,'target':8,'new_present':0,'new_absent':12});self.refused(b,'UNCHANGED_FILE_NOT_BASE','INSTALLING')
             with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'rollback',expected=2)
             obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj)),('ROLLBACK_FAILED',ALL_BASE));self.assertTrue(obj.s['restore_wrote']);self.allowed(b,verify_first=True)
 
@@ -781,7 +784,7 @@ class Scenarios(unittest.TestCase):
     def test_54_refused_resume_never_ends_a_rollback_in_progress(self):
         b=cli_drained('rollback-in-progress');before=b.protected_tree()
         with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'install',expected=2)
-        self.assertEqual(census(b,controller(b)),{'base':17,'target':6,'new_present':3,'new_absent':2})
+        self.assertEqual(census(b,controller(b)),{'base':18,'target':8,'new_present':5,'new_absent':7})
         b.live=[12345];self.assertEqual(cli(b,'rollback')['status'],'ROLLBACK_DRAINING');self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','ROLLBACK_DRAINING')
         b.live=[];self.assertEqual(cli(b,'observe')['status'],'ROLLBACK_READY');self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','ROLLBACK_READY')
         self.assertEqual(cli(b,'restore')['status'],'ROLLED_BACK');self.assertEqual(b.protected_tree(),before);self.assertEqual(len(starts(b)),1)
```
