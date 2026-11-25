# U3 週二對帳單上正式機：部署操作單（JP-66）

部署包已在開發機做好並測過：一組新的正式 service＋timer（週二 17:30、18:15 寫入，週三 08:00、11:30 補寫），外層入口會先核正式機指紋再跑，manifest 已把新 unit 與 JP-65 程式都登記進去。**本票沒有部署、沒有連正式機、沒有在開發機啟用任何 timer。**

**本人要不要動手：要點頭一次。** 部署會換正式機程式檔並新開一支 timer，照規定要本人同意才做；點頭後由 app Assistant 照本單代跑。部署前提見第 1 節；JP-68 已合併（PR #164），剩「路線 B 驗收」與重新封包。**目標 SHA＝部署當下 `release/p3-drive-flow-v3` 的 head（JP-69 撰寫時是 `79cb3b4f`），部署前重核**；第 2 節是以這個 head 重產的完整連帶變更清單（JP-69 補上漏列的逐字稿寫頁程式）。

日常怎麼看、怎麼停：[`docs/runbooks/podcast-tuesday-feed.md`](../runbooks/podcast-tuesday-feed.md)。

---

## 0. 名詞

- **tick（入口）**：`podcast/tools/run-tuesday-scorecard-tick.py`。四個時點同一支，靠台北時間決定做什麼；時窗外啟動直接回 `OUTSIDE_WINDOW`。
- **指紋（pin）**：正式機每支排程開跑前比對設定檔、manifest 與每個程式檔的 SHA256；對不上就拒跑。新入口沿用同一份 `~/.config/jcv-podcast/drive-receive-pins.env`。
- **部署控制器 v4**：JP-59 那套只換檔、可回退的工具（`controller.py preflight → backup → quiesce/observe → install → verify → resume`）。它只裝程式，不裝 unit、不 enable timer。
- **唯讀探針**：用只有一張收據的假批次叫 JP-65 寫入程式 `--dry-run`，它會連真 Notion 查資料庫、找頁、讀頁尾，不寫 Notion、也不記帳。原版 JP-65 在 dry-run「判斷失敗」時仍會在頁底寫一行錯誤；本票已最小修正（`sync-tuesday-scorecard-notion.mjs`，dry-run 失敗回 `error_line.status = SKIPPED_DRY_RUN`，附測試），修正版跟著本包上正式機，所以第 6.2、第 8 節的 dry-run 都是零寫入。

## 1. 部署前提（缺一就不部署）

> **JP-79（2026-11-25）：若下次部署用 v8 封包（目標 `800456ec`，選項 A），U3 的 7 個檔會先放進正式機，但不裝排程。** 那之後要開 U3：第 1 節前提 1、3、4（11/23 窗口已過）與第 2–4 節（重新封包、跑控制器）不再需要，先核 `release.json` 的 `release_sha` 是 `800456eca556c34b4653babd2e560f02dd3db376`，再從第 5 節開始；本人核准、第 6.2、6.3 節的 Notion 檢查照舊。第 8 節的日期改成當次的下一個週二，收據目錄 `u3-acceptance-20261124` 也換成那一天；第 5 節的 `UNITS_ABSENT` 檢查照跑。第 9 節最後一段「連程式一起回到 `d561f472`」不適用。見 [`p3-next-deploy-target-v8.md`](p3-next-deploy-target-v8.md)。

1. **路線 B（`d561f472`，11/21 07:00 窗口）已驗收**：控制器回 `DEPLOYED_VERIFIED`，且正式機 `~/.config/jcv-podcast/release.json` 的 `release_sha` 是 `d561f472fe049b7b918fdd888c7bd19e2088a7dc`、manifest 是 `07a28ae3ec3b27efe7ff141d637ff2181171ce2b84aac8711790e7788e033c0d`。本包的 BASE 就是它；路線 B 沒過，這包的「新增檔清單」會對不上，控制器 preflight 會擋（`NEW_FILE_SET_MISMATCH`）。
2. **JP-66（本票）與 JP-68 都已合併進 `release/p3-drive-flow-v3`**（JP-69 核對：兩者都在，release head `79cb3b4fb85c348f4a23a1c7c1c93751a89b1950`，PR #164 CI success）。本人 11/21 04:3x 改裁示：週二 17:30 正式機程式先建週三節目頁（只標題 `EP.NN｜`，「主題與內容」資料庫）再寫對帳單段，這段程式由 JP-68 做，也會改 `deploy/vm-runtime-manifest.json`。只部署本票、不帶 JP-68，週二頁照舊不存在，四輪大多只會記「週三節目頁尚未建立」。兩票誰後合誰 rebase、重算指紋，不覆蓋對方條目。
3. **重新封包**（第 3 節）以**部署當下的 release head** 為 TARGET 做完（目前 `79cb3b4f`；若之後又有合併，TARGET 跟著換），封包 SHA 與本單抄寫一致。部署前在開發機跑 `git fetch origin release/p3-drive-flow-v3` 與 `git rev-parse origin/release/p3-drive-flow-v3`，結果要等於封包的 TARGET；不等就先用第 2 節的指令重產清單、重新封包，不拿舊封包上。
4. **窗口**：要在週二 17:30 前完成才趕得上 11/24 第一次自然驗收（第 8 節）。JP-56 逐條核過的兩個窗口是週六 07:00–09:30（11/21 已給路線 B）與週四 23:10–23:50（11/26，已晚於 11/24）。所以 11/24 前只剩**非 JP-56 窗口**可用，建議週一 11/23 10:00–12:00：照現有 unit 檔，這段時間只有 `release`（每 5 分）、`lane-health`（每 5 分），以及 JP-58 4.3 若已開的 `postrecord`（每 10 分）會跑，控制器 quiesce 會等它們跑完。這個窗口**沒有經 JP-56 逐條核**，部署前 Assistant 先在正式機 `systemctl --user list-timers --all --no-pager 'jcv-podcast*'` 確認 NEXT 欄沒有別的排程落在窗口內；不行就等下一個 JP-56 窗口，第一次自然驗收順延到 12/01。

## 2. 這次會連帶帶上正式機的其他變更

**目標 SHA：部署當下 release head（JP-69 重產時是 `79cb3b4fb85c348f4a23a1c7c1c93751a89b1950`），部署前重核。** BASE 是路線 B 的 `d561f472`（`git merge-base --is-ancestor d561f472 79cb3b4f` 成立）。中間的提交依序是 JP-59、JP-60、JP-63、JP-64、JP-65、JP-66、JP-68。

怎麼產生（JP-69，11/21）：取 BASE 與 TARGET 兩份 `deploy/vm-runtime-manifest.json` 的檔案路徑聯集（477 條），跑

```bash
git diff --name-status d561f472fe049b7b918fdd888c7bd19e2088a7dc origin/release/p3-drive-flow-v3 -- <那 477 條路徑>
```

得到 7 行：`A` 5 檔、`M` 2 檔。另外比兩份 manifest 的檔案集合：BASE 470 檔 → TARGET 477 檔（manifest SHA256 `b4443b1e5e7ffeca3a30529307d78ee03084a184c20d3cd73980c046ce52f010`），新增 7、刪除 0。新增的 7 檔裡有 2 檔（`prepare-tuesday-scorecard.mjs`、`lib/feed-status.py`）在 BASE 時 git 裡就已經有、內容也沒變，所以 `git diff` 看不到；但 BASE 的 manifest 沒登記它們，正式機上沒有，這次一樣會被放上去。所以實際上正式機會**多 7 檔、改 2 檔**，全部列在下表。JP-68 沒有新增 manifest 檔，只改了已登記的檔。

| 狀態 | 檔案 | 所屬票 | 會不會新增／改 unit、會不會讓正式機既有行為改變 |
| --- | --- | --- | --- |
| 新增 | `deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service` | JP-66 | 是新 unit 範本；控制器只放進程式樹，**要第 5 節手動裝、第 7 節 enable 才會跑** |
| 新增 | `deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer` | JP-66 | 同上 |
| 新增 | `podcast/tools/run-tuesday-scorecard-tick.py` | JP-66 | 只被新 service 呼叫；沒 enable timer 就不會跑 |
| 新增 | `podcast/tools/run-tuesday-scorecard-notion.py` | JP-65（#162）＋JP-68（#164，給寫入程式本機預建紀錄目錄、記 prepare 步驟） | 只被新入口呼叫 |
| 新增 | `podcast/tools/sync-tuesday-scorecard-notion.mjs` | JP-65（#162）＋JP-66 一行修正（dry-run 失敗不寫錯誤行）＋JP-68（#164，找不到週三頁就建只有標題的頁） | 只被上面那支呼叫；唯一會寫 Notion 的新程式，也是唯一會在「主題與內容」資料庫**建頁**的程式 |
| 新增（git 未變） | `podcast/tools/prepare-tuesday-scorecard.mjs` | 程式來自 JP-53（#152，`9f4aa805`）；JP-65 才登記進 manifest | 只被新入口呼叫；寫正式樹外的批次目錄 |
| 新增（git 未變） | `podcast/tools/lib/feed-status.py` | 程式來自 JP-54（`208892cf`）；JP-65 才登記進 manifest | 只被 JP-65 外層呼叫；正式機原本沒有任何程式用它 |
| 修改 | `podcast/tools/lib/drive-native-adapter.py` | JP-60（#159，`c9c9e52b`） | 正式機 `drive-receive`（週三、週五 13:35 起每 5 分）會載入新版。改動是 `listing_scan()` 多一個 `baseline` 參數；正式機這條路徑（同檔第 130 行 `listing_scan(value, limit, previous)`）不傳 `baseline`，`relist_start_limits(None)` 回原本的 `(DEFAULT_PAGE_LIMIT,)`，行為不變。唯一傳 `baseline` 的是開發機 `drive-cycle.py`，不在正式 manifest。**不新增 unit、不改 unit、不改既有行為** |
| 修改 | `podcast/tools/sync-transcript-to-notion.mjs` | JP-68（#164，`79cb3b4f`） | **JP-69 補列（JP-68 漏列）。** 這是 JP-58 逐字稿寫 Notion 頁的程式，路線 B 剛把 `d561f472` 版放上正式機，正式機 `postrecord`（JP-58 4.3 開了之後每 10 分）經 `run-postrecord-transcript.py` 呼叫它。改動只有兩個字：`loadNotionHeaders`、`pageTitle` 兩個函式前面加 `export`，讓新的週二寫入程式能 import 同一份讀憑證和讀標題的寫法；函式內容一行沒改，CLI 進入點（檔尾 `if (process.argv[1] && … === fileURLToPath(import.meta.url)) main()`）BASE 就有、也沒改，被 import 時不會自己跑。**逐字稿寫頁的行為不變，不新增 unit、不改 unit。** 對應測試：`sync-transcript-to-notion.test.mjs`（用子程序跑 CLI 本身）、`podcast/tests/test_postrecord_transcript.py`（postrecord 外層呼叫它）都在 JP-69 重跑過全過；`sync-tuesday-scorecard-notion.test.mjs` 證明兩個新匯出能被 import 使用（第 11 節） |

沒有任何既有 unit 檔變更；`jcv-podcast-postclose`、`jcv-podcast-postrecord`、`jcv-podcast-recording-preflight` 等的 unit bytes 不動。JP-63（Drive inbox 投遞）、JP-64（GitHub 清理）的改動不在正式 manifest，這次不會帶上去。

**部署當下 head 若已不是 `79cb3b4f`**：照上面的指令用新 head 重產，跟本表逐行比；多出來的檔要先補進本表、標票號與會不會改既有行為，再封包。

## 3. 重新封包（不在本票做）

- **誰**：部署工具 owner（Codex worker，另開 Herdr 票），照 JP-59 做法。
- **何時**：第 1 節前提 1、2 都成立之後、部署窗口之前（建議 11/23 週一上午窗口前完成）。
- **控制器要改的常數**（`controller.py` 第 12–25 行）：`ATTEMPT='u3-<TARGET 前 8 碼>-v4'`；`BASE='d561f472fe049b7b918fdd888c7bd19e2088a7dc'`、`BASE_MANIFEST='07a28ae3ec3b27efe7ff141d637ff2181171ce2b84aac8711790e7788e033c0d'`、`BASE_CONFIG=<封包當時正式機 .podcast-local.json 的實際 SHA256>`（路線 B 4.2 加了 `postrecord` 段就不再是 `5db19995…`）；`TARGET=<部署當下 release head，目前 79cb3b4fb85c348f4a23a1c7c1c93751a89b1950>`、`TARGET_MANIFEST=<它的 manifest SHA256，79cb3b4f 時是 b4443b1e5e7ffeca3a30529307d78ee03084a184c20d3cd73980c046ce52f010>`；`MANIFEST_COUNTS={BASE_MANIFEST:470, TARGET_MANIFEST:477}`（`79cb3b4f` 時；JP-68 沒新增 manifest 檔）；`ARCHIVE_ENTRIES=<TARGET 檔數＋1>`；`NEW_FILES=<TARGET manifest 減 d561f472 manifest 的新增檔>`（`79cb3b4f` 時就是第 2 節標「新增」的 7 檔）。另外要重建 `runtime.tar.gz`、`baseline-runtime.tar.gz`、`seal.json`，並更新 `test_controller.py` 的預期值後重跑控制器測試。控制器 verify 會自動把 `NEW_FILES` 裡的 unit 名稱當成「必須仍未安裝」核對（`controller.py` 第 211 行從 `NEW_FILES` 推出），所以 verify 階段新 timer 還沒裝是對的。
- **交件**：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-u3-<TARGET 前 8 碼>-v4/`，含 `RUNBOOK.md`、`PACKAGE-SHA256SUMS`、`controller/seal.json`、控制器測試輸出、`evidence/change-list.md`（就是本單第 2 節，以 TARGET 實值重產）。下面第 4 節的 `$PKG`、`$ATTEMPT`、`$SEAL_SHA` 以該封包的值為準。

## 4. 換程式檔：控制器 v4（正式機，chenkuichen，不 sudo）

照封包 `RUNBOOK.md`。每條看完回傳才跑下一條，不串成一行；任何一步失敗先 `status`，不重跑、不換 attempt、不清 state、不刪鎖。下列以變數表示，實值抄封包。

```bash
PKG=/home/chenkuichen/app/jcv-podcast/.tmp/<ATTEMPT>      # 正式機放置處，全新目錄
C=$PKG/controller/controller.py
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
test ! -e /home/chenkuichen/.local/state/jcv-podcast/deploy-backups/<ATTEMPT> && echo ATTEMPT_FRESH
python3 -c 'import json; print(json.load(open("/home/chenkuichen/.config/jcv-podcast/release.json"))["release_sha"])'
```

要看到：`"status": "PASS"` 且 revision／SHA 和開發機相同、`ATTEMPT_FRESH`、`d561f472fe049b7b918fdd888c7bd19e2088a7dc`。第三行不是 `d561f472…` 就停（前提 1 不成立）。

| 步驟 | 指令 | 預期回傳 | 不符時 |
| --- | --- | --- | --- |
| preflight | `/usr/bin/python3 $C preflight > $PKG/preflight.json` | `PREFLIGHT_READY`、`blocked_paths` 為 `[]` | `PREFLIGHT_BLOCKED`：還沒備份、還沒停 timer，正式機原樣；回報 `blocked_paths`，本窗口結束 |
| backup | `/usr/bin/python3 $C backup --arg $PKG/preflight.json` | `BACKED_UP` | `PREFLIGHT_DRIFT`：停，timer 未動 |
| quiesce | `/usr/bin/python3 $C quiesce` | `DRAINING` | — |
| observe | `/usr/bin/python3 $C observe`（`DRAINING` 就隔 1 分鐘再跑） | `DRAINED` | 30 分鐘仍忙回 `STOPPED`／`DRAIN_TIMEOUT_SOURCE_UNTOUCHED`，已自動恢復原 timer，本窗口結束 |
| install（只准一次） | `/usr/bin/python3 $C install` | `INSTALLED` | 先 `status`；`install_started:false` 照它印的 `resume-unchanged`；`true` 走第 9 節 |
| verify | `/usr/bin/python3 $C verify` | `VERIFIED`（全部檔與 manifest、五 lane `--verify-only`、receiver、pins、業務保護檔、既有 unit bytes 不變、新 unit 名稱在三處都「不存在」） | 走第 9 節 |
| resume | `/usr/bin/python3 $C resume` | `DEPLOYED_VERIFIED` | 控制器會自己再停 timer、記 `STOPPED`，走第 8／9 節 |

resume 後：

```bash
systemctl --user list-timers --all --no-pager 'jcv-podcast*'
python3 -c 'import json; print(json.load(open("/home/chenkuichen/.config/jcv-podcast/release.json"))["release_sha"])'
```

要看到：原本 active 的 timer 都有 NEXT；**沒有** `jcv-podcast-tuesday-scorecard.timer`；release_sha 是 TARGET。

## 5. 裝新 unit（控制器之後；仍不 enable）

```bash
test ! -e /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.service && test ! -e /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.timer && echo UNITS_ABSENT
install -m 0644 /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.service
install -m 0644 /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.timer
cmp /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.service && cmp /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.timer && echo UNITS_MATCH_PINNED
systemctl --user daemon-reload
systemd-analyze --user verify /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.timer /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.service
systemctl --user is-enabled jcv-podcast-tuesday-scorecard.timer
```

要看到：`UNITS_ABSENT`、`UNITS_MATCH_PINNED`、verify **沒有任何輸出**（systemd 255 遇到寫錯的日曆只印警告、exit 仍是 0，所以要看「沒輸出」而不是只看 exit）、最後一行 `disabled`。`UNITS_ABSENT` 沒出現就停：代表有人先裝過，交 owner，不覆蓋。

## 6. 當次驗證（timer 仍未 enable）

### 6.1 新入口在正式機過得了指紋閘（唯讀）

```bash
E=/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env
cd /home/chenkuichen/app/jcv-podcast && env PODCAST_VM_CONFIG_SHA256=$(grep '^PODCAST_VM_CONFIG_SHA256=' $E | cut -d= -f2) PODCAST_VM_MANIFEST_SHA256=$(grep '^PODCAST_VM_MANIFEST_SHA256=' $E | cut -d= -f2) /usr/bin/python3 -c 'import importlib.util as u; s=u.spec_from_file_location("t","podcast/tools/run-tuesday-scorecard-tick.py"); m=u.module_from_spec(s); s.loader.exec_module(m); m.verify_runtime(); print("TUESDAY_TICK_PINS_OK")'
```

要看到 `TUESDAY_TICK_PINS_OK`。印 `TUESDAY_TICK_*` 錯誤就停、不 enable：`CONFIG_PIN_MISMATCH`／`MANIFEST_PIN_MISMATCH` 是指紋檔沒換到，`SOURCE_PIN_MISMATCH:<路徑>` 是那一檔不是封包版，`REQUIRED_PIN_MISSING` 是封包沒帶到新檔。這一步只讀檔（指紋讀法和 JP-58 操作單 4.2 相同），不跑 U1、不連 Notion。

### 6.2 Notion 憑證：讀「主題與內容」資料庫與頁尾（真連線、零寫入）

憑證名稱：正式機 `~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`（只寫名字，不讀值、不印值）。下面用最近一集已上架的週三集當探針（11/23 時是 EP73，節目頁 `41b41c31-5276-81cd-92db-fd71088b8d2d`；探針只讀）。

```bash
P=/home/chenkuichen/app/jcv-podcast/.tmp/u3-notion-probe
mkdir $P && mkdir $P/batch && mkdir $P/batch/2026-11-17 && echo PROBE_DIR_CREATED
printf '{"schema_version":"tuesday-scorecard-ready/v1","status":"TUESDAY_DATA_READY","episode":"ep73","window":{"week_start":"2026-11-10","end":"2026-11-17"},"outputs":[]}\n' > $P/batch/2026-11-17/tuesday-scorecard-ready.json
cd /home/chenkuichen/app/jcv-podcast/podcast && TZ=Asia/Taipei /usr/bin/python3 tools/run-tuesday-scorecard-notion.py --batch-dir $P/batch/2026-11-17 --notion-config /home/chenkuichen/.codex/config.toml --feed-status-root $P/feed --work-root $P/runs --node /home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --dry-run
test ! -e $P/feed && echo NO_LEDGER_WRITTEN
```

要看到 `NO_LEDGER_WRITTEN`，加上下面兩種結果之一（兩種都代表資料庫查詢、找頁、讀頁尾都成功了）：

- `"status": "DRY_RUN"`、`"page_id": "41b41c31-5276-81cd-92db-fd71088b8d2d"`；`$P/runs/*/*/result.json` 裡 `"notion_writes": 0`、`plan` 是 `append`。
- `"ok": false`、`"error_code": "TRANSCRIPT_ALREADY_ON_PAGE"`、`"page_id": "41b41c31-5276-81cd-92db-fd71088b8d2d"`：EP73 頁尾已有逐字稿（路線 B 4.3 開了之後就會），程式照規矩不插隊；讀取權限一樣證明到了。`result.json` 裡 `error_line.status` 是 `SKIPPED_DRY_RUN`，沒有寫頁。

缺件清單會列一堆「缺檔」，探針本來就沒放資料檔，正常。開發機已用假 Notion 跑過同一條：只發出 `GET /databases/…`、`POST /databases/…/query`（查詢，不寫）、`GET /users/me`、`GET /blocks/…/children` 四種請求。

其他結果都算失敗。怎麼讀：`HTTP 401 unauthorized` 是憑證無效；`HTTP 404 object_not_found` 打在 `/databases/2f241c31-…` 是資料庫沒分享給這把憑證的整合；`WEDNESDAY_PAGE_AMBIGUOUS` 是 EP73 有兩頁。任何失敗都不 enable，交 owner。

### 6.3 Notion 憑證：寫入與「建頁」權限

Notion API 沒有「不寫就能問有沒有寫入權」的端點，所以當次驗證分兩層，都不寫真 Notion：

1. **整合設定（唯讀看畫面）**：由本人或 app Assistant 用本人帳號開 Notion「設定 → 連線／整合」，找到這把憑證所屬的整合，截圖確認勾選「讀取內容」「更新內容」「插入內容」三項；再到「主題與內容」資料庫右上「⋯ → 連線」確認列出同一個整合。JP-65 在頁底加塊要「插入內容」、刪自己那段舊塊要「更新內容」；JP-68 在資料庫裡建 `EP.NN｜` 頁要「插入內容」。三項缺任何一項就不 enable。
2. **既有寫入紀錄（若已有）**：同一把憑證若已在路線 B 4.3 後自動寫過逐字稿（例如 EP73 頁尾），代表它對節目頁有「插入內容」。這只證明在既有頁加塊，**不證明能在資料庫建頁**；建頁的第一個實證是 11/24 17:30 JP-68 那一輪（第 8 節讀回）。

若本人要在 11/24 前就實證建頁，需要本人另外點頭一次真寫入（在「主題與內容」建一頁測試頁再封存），本單不預設做。

## 7. 啟用 timer

```bash
systemctl --user enable --now jcv-podcast-tuesday-scorecard.timer
systemctl --user list-timers --all --no-pager jcv-podcast-tuesday-scorecard.timer
systemctl --user is-active jcv-podcast-tuesday-scorecard.service
```

要看到：NEXT 是 `Tue 2026-11-24 17:30:00 CST`（若在 11/24 之後部署，就是下一個週二 17:30）；service `inactive`（enable 不會立刻跑，`Persistent=false` 也不補跑）。

開發機同一份 timer 的 `systemd-analyze calendar` 結果（基準 2026-11-21 12:00 台北）：週二 17:30 → `Tue 2026-11-24 17:30:00 CST`、週二 18:15 → `Tue 2026-11-24 18:15:00 CST`、週三 08:00 → `Wed 2026-11-25 08:00:00 CST`、週三 11:30 → `Wed 2026-11-25 11:30:00 CST`，下一輪各加 7 天。

## 8. 第一次自然驗收：11/24（二）17:30

由 app Assistant 在 17:35、18:20 與 11/25（三）08:05、11:35 各看一次，收據存在正式機 `/home/chenkuichen/app/jcv-podcast/.tmp/u3-acceptance-20261124/`（新建目錄）。

| 看什麼 | 指令或位置 | 過關條件 |
| --- | --- | --- |
| 真的是 timer 觸發 | `systemctl --user show jcv-podcast-tuesday-scorecard.service -p Result,ExecMainStatus,ExecMainStartTimestamp,ExecMainExitTimestamp` | 開始時間 17:30:0x；不是手動 start |
| 入口結果 | `journalctl --user -u jcv-podcast-tuesday-scorecard.service --since '2026-11-24 17:29' --no-pager` 最後一行 JSON | `"mode": "tuesday"`、`"batch_date": "2026-11-24"`、`u1.ok` 為 true、`status` 是 `WRITTEN`、`ok` 為 true（U1 失敗時即使 Notion 已寫過，入口也回 `ok:false`、service 顯示失敗） |
| U1 批次 | `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard/2026-11-24/tuesday-scorecard-ready.json` | `status` 為 `TUESDAY_DATA_READY`、`episode` 是本週週三集、七個資料檔都在且 sha256 與收據相同 |
| 嘗試紀錄 | `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard-feed/inbox/feed-status.json` | 同一 `attempt_id` 一筆 `STARTED`、一筆 `WRITTEN`；`date` 2026-11-24、`slot` null；18:15 那輪是 `ALREADY_DONE` |
| **恰好一頁 `EP.NN｜`**（本人 11/21 補充） | 新的 shell 先 `P=/home/chenkuichen/app/jcv-podcast/.tmp/u3-acceptance-20261124 && test -d $P && echo ACCEPTANCE_DIR_OK`，再跑第 6.2 第三條指令，但 `--batch-dir` 改成真批次 `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard/2026-11-24`、`--feed-status-root` 改成 `$P/feed-dryrun`、`--work-root` 改成 `$P/runs-dryrun`（保留 `--dry-run`） | `"status": "DRY_RUN"`、`page_id` 有值、`result.json` 的 `plan` 為 `done`。寫入程式（JP-68 後）掃整個資料庫，`EP.NN｜` 精確標題加近似寫法（`EP.NN\|`、`EP NN`、補零、全形）合計：2 頁以上回 `WEDNESDAY_PAGE_AMBIGUOUS`；0 頁時試跑的 `plan` 是 `create_page_then_append`、`page_id` 為空（表示這輪會建頁），所以 `plan` 為 `done` 且 `page_id` 有值，本身就是「恰好一頁」的讀回。把 `page_id`、`page_title` 抄進收據 |
| 頁底內容 | 同上 `result.json`；或 Notion 打開該頁 | 原 app 內容在上、對帳單段在最底下，開始標記 `〔週二對帳單·程式區塊·開始〕EPNN 資料期末 2026-11-24` |
| 讀回一致 | journal JSON 與 feed-status | 沒有 `TUESDAY_READBACK_MISMATCH`。**出現就先 `systemctl --user disable --now jcv-podcast-tuesday-scorecard.timer`**，否則每輪都會判定內容不同、刪掉重寫（JP-65 報告已提） |
| 週三兩輪 | 11/25 08:00、11:30 journal | `"mode": "wednesday"`、`"batch_date": "2026-11-24"`、`status` 為 `ALREADY_DONE`，沒有 U1 紀錄 |

只看到 timer active 或 service `success` 不算過；要有 Notion 讀回與 feed-status 兩樣。

## 9. 回退

**順序重要：先關 timer、再撤 unit、最後才用控制器回退程式。** 控制器 rollback 遇到不在它 state 裡的 active timer 會回 `UNEXPECTED_ACTIVE_TIMER`，`timers.target.wants` 下的連結會讓它回 `EXTERNAL_DRIFT`，所以一定要 `disable`，不能只 `stop`。

```bash
systemctl --user disable --now jcv-podcast-tuesday-scorecard.timer
systemctl --user is-active jcv-podcast-tuesday-scorecard.service
```

第二行回 `inactive` 才繼續（正在跑的那輪讓它自然結束，不 kill）。

```bash
rm /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.timer /home/chenkuichen/.config/systemd/user/jcv-podcast-tuesday-scorecard.service
systemctl --user daemon-reload
test ! -e /home/chenkuichen/.config/systemd/user/timers.target.wants/jcv-podcast-tuesday-scorecard.timer && echo UNIT_LINKS_GONE
```

要看到 `UNIT_LINKS_GONE`。這兩檔是第 5 節從程式樹複製的，刪了可隨時從 `deploy/systemd-user-formal/` 再裝。

要連程式一起回到 `d561f472`：照封包 `RUNBOOK.md` 跑 `/usr/bin/python3 $C rollback`（`ROLLBACK_DRAINING` 就 `observe`→`restore`）。回 `ROLLED_BACK` 時新增的 7 檔（第 2 節標「新增」者）只有內容仍是封包版才刪；`NEW_FILE_CHANGED_KEPT`、`EXTERNAL_DRIFT`、`ROLLBACK_FAILED` 保留現場交 owner。

不刪的東西：`~/.local/state/jcv-podcast/tuesday-scorecard*` 三個資料目錄（批次、嘗試紀錄、刪除備份）與入口鎖檔都留著；Notion 頁底已寫的段落不自動刪，要撤由寫稿端在 Notion 處理。

## 10. 尚未證明

- 正式機上任何一步：控制器 preflight／install／verify、6.1 指紋閘、6.2 真 Notion 讀取、unit 安裝與 enable。
- 正式機憑證的「插入內容」與在「主題與內容」資料庫**建頁**的權限（6.3 只看設定畫面；第一個實證是 11/24 JP-68 那一輪）。
- JP-68 的建頁程式與本入口的接法：JP-68 已合併，開發機端對端（假 Notion）已驗週二建頁＋寫入、建頁被 4xx 拒絕後下一輪重建並寫入、5xx 後下一輪不重建（第 11 節 JP-69）；正式機與真 Notion 上仍未證。
- 寫稿端（Claude app）自己也建頁時會不會變成兩頁 `EP.NN｜`：程式會回 `WEDNESDAY_PAGE_AMBIGUOUS` 不寫，但會讓那週對帳單送不到；分工由 JP-68／app 端定。
- 正式機 U1 自然產出 11/24 批次（JP-53 起就列未證：九檔、起算價、行情抓取、正式 workspace 設定）。
- 真 Notion 對大型 code block 讀回是否逐字保留（JP-65 已列）。
- 週一 11/23 10:00–12:00 窗口沒有經 JP-56 逐條核；第 1 節第 4 點要求部署前用 list-timers 實核。
- 被指紋閘拒絕的那一輪不會寫 feed-status（閘門在任何程式執行前就停，連記帳程式也不載入），只看得到 systemd `Result=exit-code` 與 journal 一行 `REFUSED`。lane-health 看門狗沒有接這支 service。

## 11. 本票驗證紀錄（開發機，2026-11-21）

- `systemd-analyze --user verify` 兩個 unit：無輸出（負例：故意寫錯星期會印 `Failed to parse calendar specification`，證明「沒輸出」有意義）。
- `systemd-analyze calendar` 四個時點下次觸發：見第 7 節。
- `python3 deploy/check-runtime-closure.py`：`PASS`，無缺件、無未登記、無指紋不符；新 service → 入口 → JP-65 兩支＋U1＋feed-status 都在閉包內。`--isolated`（只用 manifest 檔安裝）：`PASS`，477 檔，五 lane `VERIFIED_ONLY`。
- JP-65 dry-run 缺陷（reviewer 找到）：先紅後綠。修前新測試 `error_line.status` 實得 `WRITTEN`（dry-run 真的寫了一行）；修後 `sync-tuesday-scorecard-notion.test.mjs` 19 項全過。
- `python3 podcast/tools/run-tuesday-scorecard-tick.test.py`：23 項全過，含 manifest-only 樹＋假 Notion 端到端（週三補寫一次寫入、再跑 `ALREADY_DONE`；週二頁未建記 failed、週三補寫成功；U1 失敗沒批次不連 Notion；假 Node 擋所有其他網路）。
- 既有相關測試：`run-temporary-vm-lane`／`previous-friday`／`sync-tuesday-scorecard-notion`（node，49 項）、`run-tuesday-scorecard-notion`（8）、`runtime-manifest`（4）、`drive-receive-tick`（14）、`test_postrecord_deployment`（2）全過。
- 照 ExecStart 參數在開發機（週六）跑入口：`{"status": "OUTSIDE_WINDOW", "ok": true}`，三個資料目錄跑前跑後都不存在。
- 唯讀探針（第 6.2）用假 Notion 跑過：`DRY_RUN`、`notion_writes: 0`、不記帳。
- 完整 `npm run -s test:ci` 本機缺 `node_modules` 不算數，以 PR 的 GitHub CI 為準。

### JP-69 補驗（開發機，2026-11-21，對 release head `79cb3b4f`）

- 第 2 節清單用 manifest 路徑聯集重產（指令見第 2 節），補上 JP-68 漏列的 `sync-transcript-to-notion.mjs`，並把「git 未變但 manifest 新登記」的 2 檔標清楚。
- 新增 tick 端對端測試（manifest-only 樹＋假 Notion）：`test_tuesday_create_rejected_with_4xx_is_retried_and_written_next_round`（17:30 建頁被 403 拒絕→失敗、頁不存在；18:15 重建一次並寫入；週三 `ALREADY_DONE`、全程只一頁、建頁請求共 2 次）與對照組 `test_tuesday_create_with_5xx_is_not_retried_next_round`（502 後下一輪停在 `PRECREATED_CREATE_UNRESOLVED`、不送第二次建頁）。現行程式本來就對，所以兩項在 `79cb3b4f` 直接綠；證明測試有效的紅：同一份測試在 JP-68 前的 `86198604` 兩項都紅（回 `WEDNESDAY_PAGE_NOT_CREATED`），在暫時拿掉「4xx 刪建頁中紀錄」那一行的副本上 4xx 那項紅在第二輪（回 `PRECREATED_CREATE_UNRESOLVED`）。副本已刪，程式未改。
- `run-tuesday-scorecard-tick.test.py` 25 項、`run-tuesday-scorecard-notion.test.py` 13 項、`sync-transcript-to-notion.test.mjs`、`sync-tuesday-scorecard-notion.test.mjs`＋`postrecord-boundary.test.mjs`（39 項）、`podcast/tests/test_postrecord_transcript.py`（63 項）全過。
- 沒改 manifest 登記的檔（只改測試與本單，都不在 manifest），指紋不用重算；`check-runtime-closure.py` 一般與 `--isolated` 仍 `PASS`（477 檔、五 lane）。
