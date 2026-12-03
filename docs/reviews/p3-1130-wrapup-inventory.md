# P3 11/30 收尾盤點：還開著的 bug／紅燈＋Mac mini 16GB 維護清單（JP-80）

查核時間：2026-11-25（三）11:45–12:32（Asia/Taipei；平行票狀態截至 12:30），開發機 jcv-code-dev；基準 release `e87d9e54`。只查不改，沒有連正式機、Notion、Drive。

## 結論

**總共 56 件：擋節目 0 件、錯資料／缺料 12 件、吵或假警報 14 件、純整理 30 件。沒有找到會讓節目錄不成的，最接近的是第 1 列。11/30 前能收 44 件（前提是 v8 今晚、v9 週六都上得成，見第二節），其中 8 件已經好了、只要記一筆；其餘 12 件轉成維護或等本人一句話。要正式機的 10 件，要本人決定的 25 件（第四節收成 15 行；另有 5 件本人已准）。**

四個之前沒人發現的紅燈，最急：

1. **今天 15:35 的 EP75 放料多半傳不上 Drive。** 上傳要靠 Codex 跑一輪，Codex 週額度已用到 100%，11/26（四）15:52 才重置（第 1 列）。
2. **證交所 11/13 把休市表換成 2027 年版，程式從那天起拒絕判斷 2026 年的任何一天。** 已重現。週五那集的原始掃描多半因此產不出來，11/20 EP74 的包就缺。**v8 沒有修這個**，部署 v8 不會好（第 2 列，已開 JP-85）。
3. **開發機的資料鏡像從 11/13 起 264 輪全紅，協調檔裡沒有一次告警**；週榜材料從 11/23 起全紅（第 3、4、11 列）。
4. **選集日若是 12/25（五）或提前到 12/24，日曆會再卡一次**：隔週跨年，就算有 2026 年版也不夠（第 6 列，已實跑；12/25 本身休市，那週怎麼排未定）。

四項都已當場通知 P3 Assistant（t14z）。

## 一、全表

嚴重度＝所在小節（甲乙丙丁）。欄位：「機」＝要正式機窗口；「本人」＝要＝要本人決定，准＝收據記本人 11/25 已准（`/home/chenkuichen/app/jcv-podcast/.tmp/jp58-deploy-20261124/receipt.md:32`、`:33`，本票沒有直接聽到），—＝不用。工時是估計。「完成」是建議完成日。

### 甲、擋節目

0 件。最接近的是乙表第 1 列：寫稿端只認 Drive 上的 packet 決定集數，但 EP69、71、73 三次週三放料都失敗，仍交出三稿（怎麼繞過的沒有紀錄可查），所以不放在這一級。

### 乙、錯資料／缺料

| # | 是什麼 | 證據 | 建議 | 機 | 本人 | 工時 | 完成 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 今天 15:35 週三放料（EP75）多半傳不上 Drive。寫稿端開工第一步只認 Drive 上的 packet 決定集數（`podcast/method/app-writing-rules.md:44`），沒更新就可能讀到 EP74、少當集原料 | 最後一份 Codex 紀錄（`~/.codex/sessions/2026/11/22/`）`used_percent 100`、`resets_at 1795679577`（程式換算 2026-11-26(Thu) 15:52:57）；11/23 18:20 上傳原文 `You’ve hit your usage limit`（`~/.local/state/jcv-podcast/blocked-data-mirror/batches/weekly-20261123T182000254706+0800/launcher.log`）；上傳只呼叫 `launch-codex.sh`（`podcast/tools/drive-cycle.py:1411`，現裝 `c9c9e52b`）。今天 15:35 還沒發生，屬推定 | 修：今天先人工給料（第四節第 1 件）；長期看第 5、45 列 | — | 要 | 10 分鐘 | 11/25 |
| 2 | 證交所休市表換成 2027 年版，日曆程式拒絕 2026 年。正式機週五取不到日曆，原始掃描（`biaotai-raw-scan.json`）產不出來 | 重現：`blocked-data-calendar.mjs calendar …holidaySchedule-2026-11-23.json 2026-11-24` 回 `trading calendar 只涵蓋 2027，不得外推 2026-11-24`（`podcast/tools/lib/research-mainline-strategy.mjs:299`）；同指令換 11/12 的原件就過。正式機現裝 `2f7dde62` 有同一道年份檢查（`prepare-research-mainline-calendar.mjs:45`）。旁證：11/20 EP74 包缺這份，EP72 有、日曆指紋 `7644c1a8` 是 2026 版。**正式機現況沒看** | 修：JP-85（已開、施工中）；EP76 先放已封存的 2026 官方原件，**這件本人已准**（receipt.md:33）；程式修正要 v9，還沒核准 | 要 | 要 | 修 4 小時；放原件 15 分鐘 | 原件 11/26 19:00 前；程式 11/28 |
| 3 | 開發機資料鏡像（法說、T86、融資券原件）11/13 起 264 輪全紅 | `journalctl --user -u jcv-podcast-blocked-data-mirror`：11/13、16–20、23、24 各 32 輪，11/25 到 11:40 共 8 輪，成功 0；前 213 輪死因是第 2 列，之後是第 4 列 | 修：等 JP-85 合併後重裝開發機那份（現裝 `6f468eac`） | — | 要 | 1 小時 | 11/29 |
| 4 | 週榜材料（MI_INDEX、T86 週彙整）11/23 起全紅，也卡住第 3 列 | 11/23 18:20 撞 Codex 額度後留下「結果未知」的批次，之後每輪 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED`（`podcast/tools/blocked-data-mirror.py:799`）；那批只有 5 個檔、沒有上傳收據 | 修：額度回來後由有權的人唯讀核 Drive，確認沒寫進去再依原規則解除，不刪檔 | — | 要 | 1 小時 | 11/27 |
| 5 | 額度用完被當成「結果未知」，一次就永久卡住 | feed 只認 `at capacity`（`drive-cycle.py:244-256`），額度訊息是 `usage limit`；鏡像則一律記未知（`blocked-data-mirror.py:835`） | 修：小票，認得「還沒開始就沒額度」，記成可重試 | — | — | 0.5 天 | 11/29 |
| 6 | 跨年那週沒有任何單一年度日曆夠用；選集日若是 12/25（五）或提前到 12/24 都會擋 | 封存的 2026 官方日曆＋現行規則 `LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE` 實跑 `resolveResearchMainlineExecutionWindow`：11/27、12/18 過；12/24、12/25 都回 `只涵蓋 2026，不得外推 2027-01-01`（程式取選集日之後的下一個週一起五天）。12/25 是證交所休市日（同一份原件第 28 行），那週有沒有集、排哪天是推定 | 修：併 JP-85（它的測試清單原本沒有這一項，已通知） | 要 | — | 2 小時 | 11/28 |
| 7 | 截至 11/20 快照，EP70、EP72 的開獎名單沒有入正式總帳；EP74 與現況未知 | 11/13、11/20 兩次正式機快照：`ep70/published-calls.json`、`ep72/published-calls.json` missing（`~/.local/state/jcv-podcast/drive-feed/runs/2026-11-13-fri-1`、`…/2026-11-20-fri-2`）。R075／R076 只點名 EP66、68。這兩集當時有沒有公開名單，本票沒查 | 修：先核有沒有公開名單，有才照 R075 入帳 | 要 | 要 | 2 小時 | 11/28 |
| 8 | EP71、72 逐字稿沒進 Notion；EP73 起自動寫入沒開 | 11/19 唯讀：EP71 頁尾沒有、EP72 沒全文讀（操作單第 1 節），之後沒有寫入收據；JP-58 已在 release、沒部署；11/24 v5 失敗（receipt.md）；操作單 `docs/reviews/jp58-prod-transcript-notion-runbook.md` 第 3、4 節 | 修：路線 A 與 4.2 照已准的排程；4.3（開逐字稿排程）建議改到 v9 之後，原因見第二節 | 要 | 准 | 窗口 2 小時 | 路線 A、4.2：11/25–26；4.3：11/28 |
| 9 | 週二對帳單沒有排程，每週二都沒有 | `docs/reviews/p3-next-deploy-target-v8.md:7-13`；v8 選 A 只放檔不跑 | 併入維護：先上檔、12 月再開 | 要 | 要 | 開排程 1 小時 | 決定 11/30；開啟 12/01 後 |
| 10 | 正式機的研究 brief 每集都沒產出 | 11/04、11/13、11/20 的包都寫 `cowork/brief.research.json: missing producer brief`；EP71 查過是「EP69 產業地圖未結案＋缺 `holdings-source.md`」（`/home/chenkuichen/app/test/.tmp/session-coordination.md:6068`、`:6093`）。其他集原因沒查 | 修或關：寫稿端主導後還要不要這份，先定 | 要 | 要 | 查 1 小時；修另估 | 11/28 查清 |
| 11 | 排程壞了沒人知道：鏡像連紅 264 輪、週榜連紅兩天，協調檔 0 行告警；正式機沒裝 lane-health（專門喊「排程沒跑」的程式） | 協調檔 11/13 後搜不到 mirror／weekly-market；`docs/runbooks/podcast-writer-led-codex70.md:132`（11/2 快照，現況沒重驗）、`p3-next-deploy-target-v8.md:100` | 修：開發機加「連紅 3 輪就喊一次」；正式機另決定 | 要 | 要 | 0.5 天 | 開發機 11/29 |
| 12 | 產業地圖監看的 Telegram 轉送，正式機沒有可安裝的服務 | `docs/reviews/jp72-imap-alert-broker-for-sector-map.md:3`、`:22` | 併入維護：由 P4／OPS-38 主責開接線票，P3 只供程式 | 要 | 要 | 跨 repo，另估 | 不在 11/30 前 |

### 丙、吵或假警報

| # | 是什麼 | 證據 | 建議 | 機 | 本人 | 工時 | 完成 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13 | 正式機錄音預檢每次 exit 1 | JP-78 已在 release，`docs/reviews/recording-preflight-timing.md:1-9` | 修：v8＋同窗口換一支排程檔（v8 RUNBOOK 7.1） | 要 | 准 | 窗口內 20 分鐘 | 11/25–26 |
| 14 | 每個週五包列 82 項缺件，多數是已退休流程的產物，真的缺的反而看不到 | 11/20 `model-1/upload-receipt.json` 的 `gaps` 共 82 筆，其中 58 筆是圖卡類 | 修：只列現行流程真的會產的；第 10 列「要不要」最晚 11/28 先定，不必等正式機查核 | — | — | 1 天 | 11/29 |
| 15 | IG 巡查每週一都回 `DISCOVERY_INCOMPLETE`，只查 EP68 | `journalctl … jcv-podcast-ig-patrol` 11/16、11/23；R075 已定入帳不等 IG | 關掉：停用這支排程 | — | 要 | 10 分鐘 | 11/30 |
| 16 | 11/20 18:47 放料被判失敗（`EVENT_LIST_INCOMPLETE`） | 用現裝 `c9c9e52b` 離線重跑同一份收據回 `DONE`（JP-60 已修，11/20 21:13 裝好） | 可關 | — | — | 0 | 11/25 |
| 17 | 放料失敗：週三 11/04、11/11（15:35 一次、18:18 補跑又一次）、11/18；週五 11/06 一次、11/13 兩次（首批、補料） | `journalctl … jcv-podcast-drive-feed`。週三三輪都是 `STOPPED stage=prepare`，JP-54／55 已修並裝好（`docs/reviews/jp55-dev-feed-208892cf-install.md:3`），還沒有週三自然成功過。11/06 是傳輸沒設 `maxPayload`（協調檔 `:5362`），現裝版已有；11/13 首批後來核回 `DONE`，現裝版離線重跑同一份收據也是 `DONE`，補料那次是被首批狀態未知擋下；11/20 首批自然 `DONE` | 併入維護：等第一次週三自然成功 | — | — | 0 | 12/02 驗收 |
| 18 | issue #97 IG 綁定檢查剩 UTF-16 與 `\u` 轉義兩種沒擋 | 仍 open；`podcast/tools/lib/instagram-publication.mjs` 搜不到任何 UTF-16 處理；確認檔都由自家工具寫 UTF-8 | 關掉，標不做 | — | 要 | 5 分鐘 | 11/30 |
| 19 | issue #116 舊集圖卡缺件 EP39–69 | 仍 open；`podcast/tools/run-podcast-card-job.mjs:560` 仍沒套 `since_episode`，只影響手動盤點舊集；11/06 比對 0 組確定欠 | 關掉，標不做 | — | 要 | 5 分鐘 | 11/30 |
| 20 | `finmind-research-guard.test.mjs` 測試紅（夾具 `fs is not defined`） | 本票單檔重跑重現：46 項 37 過 9 紅，8 項是 worktree 沒裝 `node_modules`，真紅 1 項（recording-essential scorecard，`ReferenceError: fs is not defined`）；不在 CI | 併入維護：小修 | — | — | 0.5 小時 | 12 月 |
| 21 | `run-negative-fixtures.mjs` 第 24 項中止 | `docs/reviews/JP-3-recording-preflight.md:49` | 併入維護 | — | — | 2 小時 | 12 月 |
| 22 | 本機環境造成、不是程式壞的紅：`test_biaotai_*` 5 項（集數資料不在 Git）；`test:ci` 14 項（開發機 `/tmp` 本身是 Git repo）、1 項（沒裝瀏覽器） | `jp58-prod-transcript-notion-runbook.md:327`、`recording-preflight-timing.md:149` | 併入維護：寫進維護入口，別當新 bug | — | — | 0.5 小時 | 11/30 |
| 23 | 11/2 記的 `production-notify-telegram` 測試 1 紅 | `docs/reviews/g13-ci-contract-20261102.md`；它在 `test:ci` 清單，run 45533304441（11/25）綠 | 可關 | — | — | 0 | 11/25 |
| 24 | 最近 20 次 Actions 失敗 | 11/06–11/23，分屬 13 條分支，PR 全部已合併；release 手動那次（43500343246）後一次 43504635592 綠；11/24–25 連續 12 次綠。逐條見第五節 | 可關 | — | — | 0 | 11/25 |
| 25 | 錄音預檢的已知限制：停播日 18:52 仍喊缺稿；只收到部分稿就錄完也會報；只有前夜版完整時會誤回 `READY` | `recording-preflight-timing.md:144-145`、`:147` | 併入維護：已知行為，寫進入口 | — | — | 0 | 11/30 |
| 26 | 被 skip 的測試：Linux 才跑的 9 項、ABF 真資料 1 項（乾淨 checkout 永遠跳過）、WeasyPrint 1 項、systemd 1 項。**Linux 那 9 項現在的 CI 也沒跑**，搬到 Mac mini 後就沒有任何地方跑 | `platform-runtime.test.mjs` 7 項（`podcast-ci.yml`、`test:ci` 都沒有這支）、`run-podcast-author-job.test.mjs:422,464` 2 項（CI 用名稱篩選跑，選不到）、`collect-abf-valuation.test.mjs:363`、`test_offline_render.py:169`、`run-tuesday-scorecard-tick.test.py:79`。字型、EP49／52／54 那幾項的原件都在，現在會真的跑 | 併入維護：併第 40 列，把這 9 項加進 MacBook CI | — | 要 | 併 40 | 12 月 |

### 丁、純整理

| # | 是什麼 | 證據 | 建議 | 機 | 本人 | 工時 | 完成 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 27 | 草稿 PR #117 | 開工時（約 11:47） open、CONFLICTING；被 #157 取代；12:14 已由 JP-83 關掉 | 可關 | — | — | 0 | 11/25 |
| 28 | 草稿 PR #70 | 開工時（約 11:47） open；盤點已收進 #101 R18；12:14 已由 JP-83 關掉。剩下沒決定的在第 55 列 | 可關 | — | — | 0 | 11/25 |
| 29 | JP-74 第 3、4 項：`.gitignore`＋交付看板 | #178（12:22 合併） | 可關：JP-81 已合併 | — | — | 0 | 11/25 |
| 30 | JP-74 第 5 項：丟 3 筆 | #179（12:27 合併）；主工作目錄 162 筆（原 165），那 3 個檔已無修改 | 可關：JP-83 已合併 | — | — | 0 | 11/25 |
| 31 | JP-74 第 6 項：release 合回預設分支 | `e87d9e54` 時差 14／200，12:30 時差 14／203 | 修：草稿 PR #177 已備好，**現在還不能按**。JP-82 訂四個條件（`docs/reviews/release-to-default-merge-prep.md`〈合併前條件〉）：v8 驗收過且預檢排程已換；JP-81、JP-82 都進 release（已成立）；整合分支補齊到最新 release；補齊後同一個 commit 的 `fast`、`app-python313` 都綠。都成立才由本人按 Create a merge commit | — | 准 | 1 小時 | 11/28 |
| 32 | JP-74 第 7 項：更新主工作目錄 | 主工作目錄停在 `8ceef5a8` | 修：排在 31 之後 | — | 准 | 0.5 小時 | 11/29 |
| 33 | JP-74 第 8–10 項：清 7 個舊 worktree | `git worktree list` 7 個都還在 | 修：JP-84 進行中 | — | 准 | 2 小時 | 11/29 |
| 34 | JP-74 第 11 項：兩條沒收的規則分支 | `p3-writing-rules-20261117`（文字檢查改成只警告不擋）、`p3-roles-adopted-20261113`（三方分工條款），release 都還沒有；分工條款只有寫稿 skill 第七節收了一部分（`jp74-p3-uncommitted-inventory.md:28`、`:99`、`:102`） | 分工條款：併進第三節第 2 條的文件票，先查現在還需不需要，需要才收；「只警告不擋」11/30 前不收，分支留著 | — | 要 | 5 分鐘 | 11/30 |
| 35 | JP-74 第 12 項：FinMind 研究閘指到不存在的資料夾 | `research-gate-pinned-61be6aef` 仍 locked | 關掉：請負責方停用 | — | 要 | 0.5 小時 | 11/30 |
| 36 | JP-74 第 13 項：29 個只在本機的 commit | JP-74 第五節；其中 3 個是鬆散物件，約 12/3–12/5 後會被自動清理刪掉，要在那之前備份 | 修：打備份 ref 推一次，比讀完便宜 | — | 要 | 0.5 小時 | 11/29 |
| 37 | v8 控制器常數不在 repo | `p3-next-deploy-target-v8.md` 第 4 節 | 併入維護：跟 v9 一起進 | — | — | 併 v9 | 11/28 |
| 38 | 部署控制器不擋「舊檔擁有者不對」 | `docs/reviews/jp58-deploy-package-v6.md` 已知缺口 | 併入維護：操作卡人工擋 | — | — | 0 | 11/30 |
| 39 | 正式機 v5 那次留著 `ROLLBACK_FAILED` | receipt.md | 關掉：當歷史紀錄留著，v8 用新 attempt | — | — | 0 | 11/30 |
| 40 | 310 支測試檔只有 111 支在 CI；199 支沒有，含 `test_postrecord_transcript.py`、產業地圖研究那組 | 本票用腳本對 `podcast-ci.yml` 與 `test:ci`；`g13-ci-contract-20261102.md:29` | 併入維護：每週在 MacBook CI 跑一次整套 | — | 要 | 1 天 | 決定 11/30 |
| 41 | 已取消的 Drive 逐字稿路線還留程式與 1 組排程（service＋timer） | 本人 11/19 取消（`docs/reviews/u2-transport-inventory.md:20`），v8 會把它放上正式機但不裝 | 併入維護：12 月刪 | 要 | — | 0.5 天 | 12 月 |
| 42 | 入口文件過期（清單見第三節） | 第三節 | 修：開一張維護入口票 | — | — | 1 天 | 11/30 |
| 43 | 還原手冊會把不該裝的排程一起裝 | `docs/ops/RESTORE.md:137` `cp deploy/systemd-user-formal/*` | 修：併 42，改成只複製要用的 | — | — | 併 42 | 11/30 |
| 44 | repo 還有 5 支舊 Mac 排程檔，裝到 Mac mini 會變第二個 writer | `podcast/tools/com.jiucai.podcast.*.plist`、`package.json:33` | 修：併 42，先寫「不要裝」 | — | — | 併 42 | 11/30 |
| 45 | 開發機 5 支 P3 排程退場後去哪 | drive-feed、鏡像、週榜、ig-patrol、vm-wakeup；前三支上傳都要 Codex，正式機沒有不用模型的 Drive 寫入路（`u2-transport-inventory.md` 盤點表） | 併入維護：11/30 先不停機，等 APP-43 | — | 要 | 另估 | 決定 11/30 |
| 46 | 一次性排程 `drive-trial-20261101` 殘留 | `systemctl --user list-timers` | 關掉：跟 15 一起停 | — | — | 5 分鐘 | 11/30 |
| 47 | CI 只剩 MacBook 一台 | 線上 runner 只有 `jcv-mac-ci-jcv-podcast`；`CI_HOSTED_AVAILABLE=false` | 併入維護：MacBook 睡著 PR 就排隊 | — | 要 | 0 | 決定 11/30 |
| 48 | R057／R058 週三產業地圖頁改雲端，沒做 | repo 沒有對應程式；`podcast/wednesday-artifact.md:24,28` 最後更新 10/14 | 關掉 | — | 要 | 5 分鐘 | 11/30 |
| 49 | R063／R065 要求 ③ 的新規則實驗繼續記錄，release 裡只記到 EP62 一筆 | `owner-rulings.jsonl` 第 61、63 行（R065：「③ 既有 q3-confirmation shadow v1 照常記錄」）；`podcast/data/strategy-evaluation/q3-confirmation-shadow-index.jsonl` 共 1 行；找不到排程會呼叫它。正式機那份沒看 | 關掉：停掉實驗，這是新決定，要記一筆新裁示 | — | 要 | 0.5 小時 | 11/30 |
| 50 | R042 的 C（熟化研究包）從 9 月掛著；R053／R055 Cowork 週四週六看稿沒有程式可驗 | `owner-rulings.jsonl` 第 40、51、53 行 | 關掉 | — | 要 | 5 分鐘 | 11/30 |
| 51 | 裁示與文件文字沒跟上：R048 仍標 proposed（R051 已取代）、R060 說要 cards 排程（G15 已移除）、維護歸屬現行是 R049（R045→R049，R071 寫明整條鏈），`build-cowork-brief.mjs:1324-1330` 還寫 Cowork | 同左 | 併入維護：併 42 | — | — | 併 42 | 11/30 |
| 52 | 舊的 `check-recording-ready` 用新流程交件一定 BLOCKED | `JP-3-recording-preflight.md:18-42` | 關掉：現行流程不靠它，註明即可 | — | 要 | 0.5 小時 | 11/30 |
| 53 | U5 叫醒寫稿端的收件回執，沒做 | `docs/reviews/jp52-tuesday-feed-wake-gap.md` U5；叫醒入口 11/22 起 404（記憶檔，本票沒重驗） | 關掉：改請本人在 app 說一句 | — | 要 | 5 分鐘 | 11/30 |
| 54 | JP-44／51／56 正式機直傳 Drive | 本人 11/19 取消，改走 Notion | 可關 | — | — | 0 | 11/25 |
| 55 | A3／A2 策略結算：寫明要另開實作票，一直沒開 | `jp74-p3-uncommitted-inventory.md:19`、`p3-open-items-triage-20261121.md:23`（建議不做）、`docs/runbooks/podcast-g17-history-20261102.md:19` | 關掉：不做，記一筆，免得跟著 #70 不見 | — | 要 | 5 分鐘 | 11/30 |
| 56 | 11/2 誤動專用 CI 機器的 SSH 設定，說要另票回退，沒查到回退紀錄 | `g13-ci-contract-20261102.md:20-22`、`:33`；那台機器的 project 已停計費（共用頁） | 關掉：project 已停計費，VM 現況未確認；若以後重綁付款，開機前先查，寫進維護手冊（第三節第 7 條） | — | — | 0 | 11/30 |

## 二、11/30 前的順序

順序照「擋節目 > 錯資料 > 假警報 > 整理」。正式機集中成四個時段，其中**週六那一個是主窗口**。

| 日期 | 做什麼 | 列 | 正式機 |
| --- | --- | --- | --- |
| 11/25（三）下午 | 決定 EP75 的料怎麼給（程式 15:35 開始備料、最晚 16:30 備好，壞的是之後的上傳） | 1 | 否 |
| 11/25（三）夜 | v8＋換預檢排程檔＋逐字稿路線 A（本人已准「今晚」）。週三夜不會踩到 JP-79 說的指紋問題，那是週四 18:30 才綁（讀程式推的） | 8、13 | 是 |
| 11/26（四）19:00 前 | 把 2026 官方日曆原件放到正式機 EP76 的位置（本人已准，v8＋路線 A 之後）；15:52 後 Codex 額度回來 | 2 | 是 |
| 11/26（四）23:10–23:50 | 只做 JP-58 的 4.2。操作單規定的窗口，要停 6 支排程，停著時錯過的不補跑。4.3 先不開（見下） | 8 | 是 |
| 11/27（五） | 做 v9 封包：重算正式清單、跑控制器測試、審查（**目前沒有票**）；核 11/23 卡住的那批 | 2、37、4 | 否 |
| **11/28（六）07:00–09:30** | **v9：日曆修正＋跨年＋常數進 repo；同窗口查研究 brief；resume 成功之後才補 EP70／72 入帳、才開 4.3 逐字稿排程**（先寫會讓控制器 rollback 失敗，`recording-preflight-timing.md:110`） | 2、6、7、8、10、37 | 是 |
| 11/28–29 | release 合回（第 31 列四個條件都成立才按）、更新主工作目錄、清 worktree、重裝開發機鏡像、額度判斷、連紅告警、缺件清單瘦身 | 3、5、11、14、31–33、36 | 否 |
| 11/30（一） | 維護入口文件；關 issue；舊裁示一次收掉；停 IG 巡查；另外第 9、12、26、40、45、47 列只要一個決定 | 15、18、19、22、25、34、35、38、39、42–44、46、48–53、55、56 | 否 |

**v8、v9 的關係**（只列事實與條件）：

- v8 不含日曆修正。上了 v8，週六還是要再上一次 v9。
- v8 今晚沒上成時：
  - 路線 A（補 EP71／72）不靠 v8，v8 還沒開始或已乾淨結束時可以照做，但不能和部署控制器同時跑（v8 RUNBOOK 第 10 節）。若 v8 停在異常狀態，先問本人；11/24 那次是一起停掉的（`receipt.md:20`）。
  - 第 8 列的 4.2／4.3 和第 13 列要等程式上線，跟著順延。
  - 放日曆原件的核准寫的是「v8＋路線 A 後」，週四能不能照放要先問本人。
  - #177 的第一個條件寫死 v8，改走 v9 要先改條件，第 31、32 列跟著等。
  - 若像 11/24 那樣停在異常狀態，要先收尾，才知道 v9 從哪一版開始。
- v9 要週六上，五件事都要成立，缺一就順延到 12/05（六）：
  1. 本人核准（現在還沒核准）。
  2. JP-85 已合併（查核時還在做）。
  3. v8 收乾淨，沒有停在異常狀態。
  4. 週五把封包做好（現在沒有人、沒有票）。設定檔指紋要在週四 4.2 之後取（`u3-tuesday-scorecard-deploy-runbook.md:59` 同樣的情形），所以只剩週五這一天；v8 上成了起點是 `800456ec`。
  5. **4.3 的逐字稿排程還沒開，或 v9 前先關掉並等它跑完。** 它週六每 10 分鐘到期一次（`deploy/systemd-user-formal/jcv-podcast-postrecord.timer`），控制器停排程期間只要跨過一次，開回來時下次時間就對不上，會報 `CALENDAR_NEXT_CHANGED`、把這批排程再全停（`deploy/prod-controller/controller.py:547-555`）。這是讀程式推的，沒有實跑。本人准的是「週四 4.2／4.3」，所以 4.3 改到 v9 之後要先跟本人說。
- v9 順延時：
  - 第 2 列的程式修正、第 6、37 列一起移；4.3 也跟著等。第 3 列（鏡像重裝）不等 v9，等的是 JP-85 和第 4 列。第 7、10 列可以另約正式機時間，不必等 v9。
  - EP76（11/27）本來就靠放原件。**會再缺的是 12/04（五）那集**（由 EP74＝11/20、EP76＝11/27 推為 EP78），因為日曆檔每集一份（`podcast/tools/lib/research-mainline-job.mjs:119`）。要在 12/03（四）19:00 前再放一次，而且要另外核准，現有核准只含 EP76。

11/30 前收不完的 12 件：第 9（12/01 後才開）、10（只查清原因）、11（只做開發機那半）、12、17（12/02 驗收）、20、21、26、41 列，以及 11/30 前只做決定的 40、45、47 列。

## 三、只剩維護：Mac mini（M4／16GB）跑什麼

### 量到的記憶體

開發機（Linux x86）用 `/usr/bin/time -v` 一次一支量；「整樹」是每 0.15 秒加總父子程序的峰值，取和 Max RSS 較大的那個。**沒有一支超過 236 MB，離 8GB 很遠**。Mac mini 沒有實測，macOS 數字會不同。

| 指令 | Max RSS（MB） | 整樹峰值（MB） | 秒 | 結果 |
| --- | --- | --- | --- | --- |
| `python3 deploy/check-runtime-closure.py` | 56 | 56 | 5 | exit 0 |
| `python3 podcast/tools/check-desktop-writer-sources.py` | 18 | 20 | 0 | exit 0 |
| `python3 podcast/tools/check-desktop-writer-sources.test.py` | 22 | 42 | 32 | exit 0 |
| `python3 podcast/tools/runtime-manifest.test.py` | 97 | 119 | 30 | exit 0 |
| `python3 -m unittest discover -s scripts/ci -p 'test_*.py'` | 153 | 175 | 7 | exit 0 |
| `python3 podcast/tools/dev-channel-tools.test.py` | 53 | 84 | 8 | exit 0 |
| `python3 podcast/tools/dev-channel-poller.test.py` | 29 | 56 | 15 | exit 0 |
| `python3 podcast/tools/dev-channel-weekly.test.py` | 46 | 46 | 4 | exit 0 |
| `python3 podcast/tools/drive-native-adapter.test.py` | 28 | 29 | 1 | exit 0 |
| `python3 podcast/tools/drive-cycle.test.py` | 75 | 118 | 62 | exit 0 |
| `python3 podcast/tools/formal-reader.test.py` | 75 | 103 | 3 | exit 0 |
| `python3 podcast/tools/wait-drive-session.test.py` | 75 | 98 | 64 | exit 0 |
| `python3 podcast/tools/receive-drive-drafts.test.py` | 25 | 25 | 1 | exit 0 |
| `python3 podcast/tools/friday-flow.test.py` | 76 | 114 | 12 | exit 0 |
| `python3 podcast/tools/postrecord-drive.test.py` | 30 | 32 | 15 | exit 0 |
| `python3 podcast/tools/run-tuesday-scorecard-tick.test.py` | 60 | 116 | 17 | exit 0 |
| `python3 podcast/tools/run-tuesday-scorecard-notion.test.py` | 53 | 53 | 2 | exit 0 |
| `python3 -m unittest podcast/tests/test_postrecord_transcript.py` | 65 | 107 | 66 | exit 0 |
| `node --test podcast/tools/podcast-recording-preflight.timing.test.mjs` | 76 | 126 | 2 | exit 0 |
| `node --test podcast/tools/sync-transcript-to-notion.test.mjs` | 124 | 236 | 212 | exit 0 |
| `node --test podcast/tools/sync-tuesday-scorecard-notion.test.mjs` | 95 | 145 | 2 | exit 0 |
| `node --test podcast/tools/lane-health-watch.test.mjs` | 92 | 208 | 4 | exit 0 |
| `node --test podcast/tools/historical-verdict-rulers.test.mjs` | 61 | 172 | 1 | exit 0 |
| `node --test podcast/tools/run-temporary-vm-lane.test.mjs` | 74 | 122 | 1 | exit 0 |
| `node podcast/tools/check-industry-map-curriculum.mjs` | 50 | 50 | 0 | exit 0 |
| `sha256sum -c PACKAGE-SHA256SUMS（v8 封包）` | 3 | 5 | 0 | exit 0 |
| `git diff --check` | 21 | 21 | 1 | exit 0 |

### 可以在 Mac mini 做（都還沒在 macOS 實測）

- 看 PR、CI、issue：`gh`、`git`。
- 上表的單檔測試與檢查，一次一支。`node` 測試要先 `npm ci`。
- 收據核對：`sha256sum -c PACKAGE-SHA256SUMS`（macOS 用 `shasum -a 256 -c`）。部署封包只在開發機 `.tmp/`、不在 Git，要先另外備份過去。
- 改文件、寫稿規則、小修程式，開 PR 交 CI。

### 留給 MacBook CI（不在 Mac mini 跑）

**注意：下面除了 `test:ci`、控制器測試和 4 支 `test_biaotai_*`，現在的 `podcast-ci` 大多沒有跑**，要另外加（第 40 列、第四節第 11 件）。

| 什麼 | 為什麼 |
| --- | --- |
| `npm test`、`npm run test:ci` | 整套；會開 Chromium。估計數 GB，沒量 |
| `npm run test:browser`、圖卡重畫、視覺回歸 | 要 Playwright／Chromium |
| `python3 deploy/prod-controller/test_controller.py` | 54 項、4 個程序、4–6 分鐘，且要 Linux 的 `/usr/lib/python3` 是 `root:root` |
| `test_biaotai_*`（CI 現在跑 4 支）、產業地圖研究重算 | 資料量大；其中 5 項原件不在 Git，到 CI 一樣會紅 |
| `platform-runtime.test.mjs`、`run-podcast-author-job.test.mjs` 的 Linux 項 | 在 macOS 會跳過，跑了等於沒驗；CI 現在也沒跑 |
| 要 `systemd-analyze`、`/proc`、`/usr/bin/flock` 的 | macOS 沒有 |

### 不在 Mac mini 也不在 CI

- 轉逐字稿（whisper large-v3）、所有 lane、收稿：只在正式機。估計轉稿要數 GB，Mac mini 不跑。
- 正式部署控制器：只在正式機，會核主機身分。

### 要補「維護入口」的地方（只列，不寫）

1. `INDEX.md`、`README.md:5`：還寫 10/07 開發機臨時運行。
2. `podcast/cowork-workflow.md:11` 以下：還是舊主筆與互審流程，和開頭 R074 打架。改寫時一併查 `p3-roles-adopted-20261113` 的三方分工條款現在還需不需要，需要才收（第 34 列）。
3. `AGENTS.md`／`CLAUDE.md`：開工必讀的 `/home/chenkuichen/.config/jcv-development` 在 Mac mini 上沒有，要寫 Mac mini 怎麼開工。
4. `docs/ops/RESTORE.md`：第 6 節正式機是空的（`:184`）；`:137` 會裝錯排程；缺 macOS 段。
5. `docs/ci-hosted-ready.md`（還寫 6 分鐘上限與 `jcv-ci-1`）、`podcast-ci.yml:1-3`（還寫專用 VM）：實際是 MacBook 上的 Linux ARM64 runner、20 分鐘。
6. `podcast/tools/com.jiucai.podcast.*.plist`、`package.json:33`：註明不要在 Mac mini 裝。
7. 新增一頁「維護手冊」：上面的指令表、已知會紅的項目（第 20–22、25、26 列）、壞了先看哪裡、誰能碰正式機、重綁付款前要查什麼（第 56 列）。
8. `deploy/blocked-data-mirror.md`、`deploy/drive-feed-install.md`：開發機退場後怎麼辦、Codex 額度用完怎麼解卡。

## 四、本人要決定的事

| # | 決定什麼 | 做了 | 不做 | 我的建議 |
| --- | --- | --- | --- | --- |
| 1 | 今天 EP75 的料怎麼給（列 1） | 寫稿端今晚有當集的料和正確集數 | 寫稿端可能讀到 EP74、少原料 | 15:35–16:30 程式備好包之後，請 app 端代傳 |
| 2 | 週六 07:00–09:30 上 v9，4.3 逐字稿排程改到 v9 之後才開（列 2、8、10；同窗口一併做第 6、37 列） | 日曆長久修好、跨年不卡；EP73 起自動寫逐字稿晚兩天 | 順延到 12/05，12/04 那集要再核准、再放一次原件。若週四照原核准開 4.3，v9 前要先關掉 | 做，前提見第二節五件事；要先開一張 v9 封包票 |
| 3 | EP70、72（和查過的 74）補入開獎總帳（列 7） | 勝率分母完整 | 若當時有公開名單，就少兩到三集 | 先核有公開名單再補 |
| 4 | 週二對帳單的排程（列 9） | 週二 18:30 前自動進 Notion | 照舊沒有 | 現在不開，12/01 後單獨開 |
| 5 | 研究 brief 還要不要（列 10），請 11/28 前定 | 要：修正式機那條 | 不要：缺件清單少一大塊 | 不要，寫稿端已自己研究 |
| 6 | 開發機 5 支排程：續用、停、搬（列 1、3、4、15、45） | 續用：開發機不能關 | 停：寫稿端自己抓料 | 鏡像、週榜、feed 先續用並修好；IG 巡查現在停 |
| 7 | 關 issue #97、#116（列 18、19） | GitHub 上清零 | 一直掛著 | 關 |
| 8 | 兩條沒收的規則分支（列 34） | 收：分工條款進文件；共用的文字檢查 `lint-deliverable` 多數項目改成只警告（日期與內部邊界照擋），舊可錄檢查只放寬重複句，CI 只放寬 `app-writing-rules.md`；用到它們的緊急備案、圖卡、發布蓋章會跟著變鬆（依共用程式推的，沒有逐一驗） | 不收：分工只有 skill 裡那一部分；平常收稿線本來就只警告，左邊那幾處照舊會擋 | 分工條款查過再收，「只警告不擋」先不收 |
| 9 | FinMind 研究閘懸空設定（列 35） | 停用後沒有壞連結 | 留著沒人用 | 請負責方停用 |
| 10 | 29 個本機 commit（列 36） | 打備份 ref | 之後可能被 git 收走 | 備份一次 |
| 11 | MacBook 固定開著、每週跑一次整套，並把 Linux 那 9 項加進 CI（列 26、40、47） | 另外 199 支測試有人看住 | 只有 111 支在守，MacBook 睡著就停 | 每週日跑一次 |
| 12 | 舊裁示與舊案一次收掉：R057／58、③ 實驗、R042-C、R053／55、舊可錄檢查、U5（列 48–50、52、53） | 裁示檔不再有「說要做沒做」；代價是少了 R063 那組 A／B／C 候選的資料（停實驗、不刪程式，別的程式還在用它） | 每次盤點都會再冒出來 | 全部收掉，記一筆新裁示 |
| 13 | 產業地圖告警要不要進 P3 那個 Telegram（列 12） | 產業地圖壞了手機會響 | 照舊不響 | 要，交 P4 主責開票 |
| 14 | 正式機要不要裝 lane-health（列 11） | 排程沒跑會喊 | 像這次紅 8 個交易日沒人知道 | 裝，排 12 月，先在開發機觀察吵不吵 |
| 15 | A3／A2 策略結算做不做（列 55） | 研究策略有獨立的結算帳 | 沒有；公開勝率不受影響，那是另一本帳 | 不做 |

## 五、20 次 Actions 失敗逐條

| run | 分支 | 失敗步驟 | 後來 |
| --- | --- | --- | --- |
| 45180664073 | task/73 | skill 正本檢查 | #170 已合併，45188518459 綠 |
| 44450018592、44291623519 | task/53 | 正式清單；契約 | #152 已合併，44484133096 綠 |
| 44310931135 | task/54 | 正式清單；放料；契約 | #153 已合併，44322232301 綠 |
| 44061357613 | task/47 | 資料工具；CI 守門 | #149 已合併，44067957425 綠 |
| 43967168917 | task/38 | 正式清單 | #144 已合併，43976601450 綠 |
| 43965596346 | task/41 | 契約 | #143 已合併；這條分支最後一次是 skipped，之後 push 綠 |
| 43581964530 | task/34 | 契約 | #139 已合併，43585947934 綠 |
| 43500343246 | release 手動 | Python 單元測試 | 43504635592 綠 |
| 43483353100、43474243681 | task/24（default） | 雲端機依賴 | #134 已合併；分支最後一次 cancelled |
| 43474530248 | task/24（release） | 雲端機依賴 | #133 已合併，43487249362 綠 |
| 43391357847、43388214284、42999330825、42996480181 | feat/p3-vm-wakeup | 正式清單；契約 | #122 已合併，43439172667 綠 |
| 43019717384 | task/3 | 正式清單 | #123 已合併，43022654161 綠 |
| 42467923918 | fix/podcast-episode-fallback | fast；setup-python | #121 已合併，42470453466 綠 |
| 42224422822、42222628085 | feat/p3-friday-flow | G15 | #118 已合併，42231947625 綠 |

## 六、怎麼掃的、沒掃到什麼

- GitHub：開工時（約 11:47） open issue 2（#97、#116）、open PR 2（#117、#70）；12:20 時 #117、#70 已關，open PR 是 #177（JP-82 草稿）、#178（JP-81）；12:30 時 #178、#179、#180 已合併，只剩 #177。最近 20 次 failure 全列。secret scanning 與 code scanning 在這個 repo 沒開；Dependabot 告警的 API 權限不足，沒讀到。
- repo：`TODO／FIXME／XXX／HACK` 全掃，命中都是檢查規則自己的字串或字型／圖檔位元組，**真的待辦 0 筆**。
- `docs/reviews/` 11 月以後 26 份：結論與未證明段都看過；10/31 的 5 份依規則不看。11 月的 runbook 用關鍵字掃過。
- 測試 skip：全 repo 掃 `skip／skipIf／skipUnless／skipTest／todo`。
- 裁示 75 筆：10/20 後逐筆讀，之前的用「待、尚未、另案、接線」等字樣挑出來讀；有挑漏的可能。
- 另外掃了工單沒列的開發機 systemd 紀錄，第 1–4、11、15 列就是從那裡找到的。
- 交付看板（`docs/superpowers/plans/2026-10-23-podcast-delivery-board.md`）只看 10/31 後的段落標題與待辦字樣，沒有逐條核。
- Gemma 回 `HTTP 404`（模型名不存在），長文件改成自己讀；所有寫進表的事實都對過原檔。
- **沒有證明的**：正式機現況（版本、排程、EP70–74 的帳、日曆檔、lane-health）；今天 15:35 的結果；EP70／72 有沒有公開名單；Mac mini 上的實際記憶體；Playwright、整套測試、whisper 的記憶體（都是估計）。
- 第 2、6 列的重現只讀已封存的原件，沒有連證交所。
- 本票 commit 時觸發了 git 自動整理（`gc.log` 時間 11/25）。JP-74 點名的 7 個本機 commit 事後都還讀得到，`git fsck --connectivity-only` 沒有錯誤；沒有手動跑 `git gc` 或 `git prune`。
- 量測用單檔測試會在 `/tmp` 建暫存並自行清掉；跑完工作樹只多這份報告。

## 七、獨立審查

第 1 輪（Claude，唯讀，審 `14f38da6`）：0 blocker、4 major、8 minor，逐條對原檔後全部照改。major：把本人已准的「放日曆原件」又列成要決定；寫「Linux 測試以 CI 為準」但 CI 沒跑那 9 項；第 34、49 列的關閉理由與原檔相反；漏列 A3／A2 策略結算（第 55 列）。審查者自己重跑了 finmind 單檔（46 項 37 過 9 紅），並核對兩份日曆原件、264 輪的分界、82／58 筆缺件與記憶體表；`gh`、`journalctl` 它不能跑，看的是匯出檔。啟動器不收票上的 `dontAsk`／`--tools` 參數，改用它要求的 `--permission-mode plan`（限制更嚴）。

第 2 輪（Claude，唯讀，審 `1144f43e`）：0 blocker、1 major、9 minor，對原檔後全部照改。major：第四節第 8 件寫「文字檢查照舊會擋」，其實平常收稿線本來就只警告（`drive-candidate-diagnostics.mjs:49` 起），會擋的是緊急備案、舊可錄檢查、圖卡和一般集數的發布蓋章（`mark-published.mjs:64-75`）。

第 3 輪（Claude，唯讀，審 `99c91f22`）：0 blocker、4 major、6 minor，對原檔後全部照改。major 一個在第 31 列（漏了 #177 的四個合併條件），三個在 v8／v9 段：順延時缺的是 12/04 那集而不是 EP76；路線 A 不靠 v8；順延原因不只一件、推算的「少 5 件」不成立。改法是只留事實與條件，不再推算件數。

第 4 輪（Claude，唯讀，審 `645c8629`）：0 blocker、1 major、5 minor，對原檔後全部照改。major：v9 的條件漏兩件——週四開 4.3 會讓週六的控制器停下、v9 封包沒有排人做。
