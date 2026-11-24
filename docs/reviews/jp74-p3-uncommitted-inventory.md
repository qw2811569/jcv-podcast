# P3 未提交的檔、worktree、草稿 PR、合回預設分支盤點（JP-74）

查核時間：2026-11-24（二）19:52–20:30（Asia/Taipei），開發機 jcv-code-dev。
基準：release `e53e4727`、預設分支 `93b58b24`、主工作目錄 HEAD `8ceef5a8`（落後預設分支 5 個 commit）。

## 結論

**主工作目錄這 165 筆都有備份，但不能一次全部 commit。** 165 筆未提交（資料夾展開是 267 個檔），267 個檔的內容 GitHub 上都已有一份（11/22 的備份，私有 repo，用雜湊逐檔比對 267／267 相符）。真正該進版控的只有 3 個檔；158 筆（260 個檔）是執行產物，補 `.gitignore` 就好；4 筆可丟。

**release 合回預設分支目前不能直接按合併。** 直接合會有 34 個檔衝突，但都是假衝突：前兩次同步用了 squash（把整批 commit 壓成一個，兩邊因此失去共同歷史）。改成「以 release 為準」試算是 0 衝突，結果等於 release 加上一份 11/22 封存索引。要等今晚 23:14 的正式機部署驗收過，再由本人合併。

兩個草稿 PR（#117、#70）都建議關掉，內容已被取代。

## 本人要勾的清單

不勾就維持現狀。先後：第 4 項跟第 3 項同一張票；第 6 項排在第 3、4 項之後；第 7 項要等第 6 項的 PR 已由本人合併。其餘各自獨立。

- [ ] **1. 關草稿 PR #117**：關掉後少一個假待辦。11/19 改成「未校對直接寫進 Notion 頁尾」，已由 #157 做完；分支與內容都留著。
- [ ] **2. 關草稿 PR #70**：關掉後少一個假待辦。10/31 的唯讀稽核，可用的盤點已由 #101 的 R18 審過並收下。關掉不等於決定「A3／A2 策略結算」做不做；R18 寫的是另開實作票，要做再另外說。
- [ ] **3. 開新票提交 2 份文件＋補 `.gitignore`**（進 release）：收 Codex-56 名單釐清報告與 10/26 本人原話，並把 158 筆執行產物設成忽略。檔案留在原地，不刪。主工作目錄的筆數要到第 7 項做完才會變少。代價：被忽略的檔以後不會出現在 `git status`，`jcv-backup-refs.sh` 的快照也不會再收；`drive-writing` 是收稿程式的預設輸出位置，以後在開發機新收的稿要另外備份。忽略生效後若再手動跑那支備份，要換一個 `BACKUP_NS`，不然會用強制推送蓋掉 GitHub 現有的快照 ref。
- [ ] **4. 同一張票一起收「交付看板」10/31–11/12 的段落**：這份看板先前列為不要動的禁區，所以單獨問。不勾的話，主工作目錄會一直無法更新到最新預設分支，因為預設分支的看板已多 6 行，git 會拒絕蓋掉本機修改。
- [ ] **5. 丟掉 3 筆可丟的檔**：`podcast/ep46/published-calls.json` 還原成 HEAD（它像是測試殘留，裡面的發布時間是測試用假值，**不能 commit**），另刪 2 個未追蹤檔。第 4 筆可丟的 `SKILL.md` 不在這裡，見第 7 項。
- [ ] **6. 開新票準備「release 合回預設分支」的 PR**：只準備，不合併。條件在第四節；部署驗收過、CI 綠之後，由本人在 GitHub 按 **Create a merge commit**（草稿 PR 要先按 Ready for review；不要按 Squash，不然下次又會冒出假衝突）。
- [ ] **7. 把主工作目錄更新到最新預設分支**（第 3、4 項進 release，且第 6 項的 PR 已由本人合併之後）：先確認看板和 2 份文件都已在預設分支，再同一步內還原 `SKILL.md` 和看板、移走 2 份已進版控的本機副本、再更新。**`SKILL.md` 不能提早還原**：還原後到更新前，緊急備案會用到 11/13 以前的舊版（沒有 R077 流程、會引到錯的集號）。
- [ ] **8. 清 3 個沒人用的舊 worktree**：`jcv-podcast-formal`、`p3-friday-r4-final`、`p3-friday-r5-integrated`，約 2.1 GB。照 `docs/runbooks/podcast-storage-retirement.md` 做，不用 force；`p3-friday-r4-final` 的 23 個未提交檔只在隱藏的備份 ref，要先封存、驗回再清。
- [ ] **9. 封存並清 `p3-vm-wakeup-20261111`**（765 MB）：分支已併進 release，但 `.tmp` 裡有 392 個被忽略的驗收原件（9.3 MB），不在任何分支上。先封存、驗回，才清。
- [ ] **10. 清 3 個已撤回或已交付的 tool worktree**：`p3-market-views`、`p3-tool-20261116-three-methods`、`p3-app-acceptance-kit`，約 1.5 GB。照容量退休流程先核被忽略的檔（目前只有 Python 快取）再拿掉工作目錄，不用 force；分支留著，GitHub 備份 ref 也有。
- [ ] **11. `p3-writing-rules-20261117` 和 `p3-roles-adopted-20261113` 要不要接著做**：前者改了「文字檢查只警告不擋」，後者有 AGENTS／CLAUDE／cowork 的三方分工條款，release 都還沒有。勾＝各開一張小票，先查現在還需不需要，需要才收。不勾＝維持現狀，worktree 留著。
- [ ] **12. FinMind 研究閘的懸空設定**：鎖定的 worktree 資料夾已經不在，設定檔還指著它。勾＝請研究閘的負責方（不是 P3 自己改）決定是重建還是停用。
- [ ] **13. 29 個只在本機的舊 commit 要不要留**：勾＝開一張小票替它們打備份 ref 並推到 GitHub。不勾＝維持現狀，git 以後可能收走。看起來價值不高：26 個是 10 月的 WIP 與合併殘留，3 個是已合併 PR 的中間版；沒有逐一讀內容。

## 一、165 筆未提交檔

### 怎麼比對

- 逐檔算雜湊，對 release、預設分支、所有遠端分支的完整歷史（不只看現在的樹）。
- 對 GitHub 上 `refs/backup/jcv-code-dev-20261122/` 的快照與 stash 逐檔比對：快照 264 個相符，其餘 3 個在 stash 裡，合計 267／267。
- 對 Release `data-archive-20261122` 的 `podcast-review-untracked` 清單：262 個檔的路徑與大小相同。這份清單只有路徑與大小，該包另有 5 個檔因疑似含密鑰沒上傳，所以「已備份」以上一行的雜湊比對為準。
- 秘密掃描：用 repo 既有的 `podcast/tools/fixtures/launcher-snapshot/scripts/redact-secrets-stream.sh`，外加私鑰、`github_pat_`、Telegram token、Slack token、網址夾帶帳密等規則。267 個檔 0 個命中（先用正例確認掃描器真的會抓）；`.zip` 有展開掃文字檔，`.png` 沒掃。電子郵件規則命中 12 個檔，除 1 個檔的 2 筆是 `local.ai` 網域外，都是 systemd 的 `xxx@yyy.service` 單元名。
- 3 個沒進快照的檔（`default-r2-test-conflict-root-audit.md`、`inventory-native-source-commands.py`、`verify-native-ascii-input.py`）：各有 1 行含 `task-det…`。備份腳本 `~/.local/bin/jcv-backup-refs.sh` 用 `sk-[A-Za-z0-9_-]{20,}` 擋密鑰，剛好撞到，是誤判，不是真密鑰。這支腳本沒有排程，是手動跑的。
- `error.log` 沒有 token，但有 ChatGPT 帳號識別碼，所以不進版控。

### A：該進版控（3 筆／3 個檔）

| 檔 | 理由 | 進哪裡、哪張票 |
|---|---|---|
| `docs/reviews/2026-10-31-codex56-ledger-retry.md` | 已追蹤的 `podcast/decisions/owner-rulings.jsonl` 第 74 行（R076）引用它，現在是斷掉的連結。內容完整，同系列 codex52／54／58 都在版控。文內連到的 5 份收據屬 B 類，提交時加一行指到 `data-archive-20261122` | release；清單第 3 項的新票 |
| `podcast/review/system-completion-2026-10-26/desktop-ready/owner-directive.md` | 9 行，10/26 本人原話；已追蹤的 `desktop-ready/work-plan.md` 第 3 行連到它，而 `AGENTS.md`／`CLAUDE.md` 又指到那份 work-plan | release；同上 |
| `docs/superpowers/plans/2026-10-23-podcast-delivery-board.md`（已修改，＋562 行） | `AGENTS.md` 指定的交付看板。10/31–11/12 的段落只在主工作目錄和備份裡。新增段落沒有空段、沒有寫到一半。release 這份另加了 6 行（vm-wakeup），兩邊都加在檔尾，試併有 1 處衝突，保留兩段即可 | release；清單第 4 項，要本人點頭解除禁區 |

### B：產出物，不進版控（158 筆／260 個檔，約 13.9 MB）

都留在原地、不刪；GitHub 已有備份。

| 路徑（主工作目錄內） | 筆／檔 | 理由 | `.gitignore` |
|---|---|---|---|
| `podcast/review/system-completion-2026-10-26/desktop-ready/`（扣掉 A、C 各 1 個） | 152／152 | 10/26–10/30 桌面版施工的一次性產物：34 份傳輸收據、19 份正式機唯讀讀回、10 份 EP67／68 唯讀讀回與腳本、14 份 `formal-*` 讀回與腳本、11 份其他 JSON、26 支一次性 Python、38 份稽核或計畫草稿。已被 11/1 起的寫稿端主導流程取代；`work-plan.md` 以純文字提到其中 12 份檔名，不是連結 | 補：要寫成 `desktop-ready/*` 再用 `!` 放行 `work-plan.md`、`owner-directive.md`；寫成 `desktop-ready/` 的話 `!` 會失效 |
| `…/desktop-ready/tonight-ep67-20261028/` | 1／18 | EP67 當晚放料包與正式機讀回；其中 4 個檔的內容已在 release | 併入上一行 |
| `podcast/review/ep68-recording-2026-10-30/` | 1／60 | EP68 圖卡成品、審稿包（11.3 MB）。同類的 `ep66-recording-2026-10-23` 已在 `.gitignore`。EP68 是禁區，只忽略、不動檔 | 補 |
| `podcast/review/drive-writing/` | 1／23 | EP67／68 收稿程式的執行產物（三稿副本、收據、Notion 狀態）；6 個檔的內容已在 release 當測試素材 | 補；先確認收稿相關測試不受影響 |
| `podcast/review/ledger-retry-2026-10-31/` | 1／5 | Codex-56 的收據與測試 log | 補 |
| `.jcv/`（`workflow.json`） | 1／1 | 本機設定。內容曾在 release 歷史，現在兩邊都沒追蹤；`jcv-ops` 的 `sync-work-order-rules.mjs` 會讀它、也會寫回，所以不要丟 | 補 |
| `error.log` | 1／1 | 11/11 的 Codex CLI 除錯 log，45 行 | 補 `/error.log` |

### C：可丟（4 筆／4 個檔；丟之前要本人點頭）

| 檔 | 理由 | 怎麼丟 |
|---|---|---|
| `.claude/skills/podcast-episode/SKILL.md`（已修改） | 和 release、預設分支現在的版本雜湊完全相同（`e8a280ac`），已收錄。HEAD（`8ceef5a8`）是較舊的 `07e556de` | 不能單獨還原，會退回舊版備案流程；和更新主工作目錄同一步做（清單第 7 項） |
| `podcast/ep46/published-calls.json`（已修改） | 整檔被壓成一行，`published_at` 變成 `2026-08-14T12:00:00.000Z`，並改了 `scoring_basis`、`disclosure`、8 檔的 `evaluation_basis`。寫法與 `freeze-published-calls.test.mjs` 第 131–133 行的測試相同，**推定是測試殘留**（沒有重跑重現）。release 與預設分支的版本都沒變。屬已發布事實，不可 commit | 還原成 HEAD |
| `docs/runbooks/podcast-old-flow-timers-codex73-r2.md` | 11/2 停用三支舊排程的失敗紀錄（STOPPED），已被版控內的 `docs/runbooks/podcast-retired-schedules-g15.md` 取代；裡面的還原指令寫明不要再照貼 | 刪；封存包裡有 |
| `…/desktop-ready/bridge-exec.mjs` | 這個內容已在 release 歷史（`podcast/tools/lib/drive-session/bridge-exec.mjs` 的較早版本），現行版較新 | 刪 |

### 勾了之後要照這個順序

1. 第 3、4 項的票進 release。
2. 第 6 項的 PR 由本人合併進預設分支。
3. 第 5 項丟 3 筆（隨時可做，最晚在這裡）。
4. 第 7 項更新主工作目錄。更新前先確認 `2026-10-31-codex56-ledger-retry.md`、`owner-directive.md`、看板都**已在預設分支**（只在 release 不算，不然更新後看板段落會從主工作目錄消失），再移走或還原本機那份。這兩個未追蹤檔到時正好在要新增的路徑上，git 會拒絕更新，內容相同也一樣。

現在這一刻，264 個未追蹤檔的路徑 release 都還沒追蹤；做完第 3 項就會有上面 2 個例外。

**今晚先不要清主工作目錄的 `.tmp/`**：正式機部署封包 `.tmp/deploy-jp58-d561f472-v5/` 放在那裡。`ig-patrol` 排程也會用到 `.tmp/ig-patrol`。

## 二、worktree（12 個，另加本票自己這個）

「沒 push」指 commit 不在任何遠端分支上。備份 ref＝GitHub 上的 `refs/backup/…`（在 GitHub 網頁的分支清單看不到）。

| # | 路徑 | 分支／HEAD | 沒 push 的 commit | 未提交修改 | 已併進 release／預設 | 還有人用嗎 | 建議 |
|---|---|---|---|---|---|---|---|
| 1 | `/home/chenkuichen/app/jcv-podcast` | `migration/podcast-standalone-20261007`／`8ceef5a8` | 無（落後 5） | 165 筆 | 否／是 | 是，Assistant 對話在這裡 | 保留 |
| 2 | `~/.local/share/jcv-podcast/vm-wakeup/releases/b169a7d2…` | detached／`b169a7d2` | 無 | 無 | 是／否 | 是，`jcv-podcast-vm-wakeup.timer` 每 2 分鐘從這裡跑 | 保留 |
| 3 | `/home/chenkuichen/app/jcv-podcast-formal` | `formal-vm-runtime`／`624412f0` | 無 | 無 | 是／是 | 沒查到 systemd unit 或程序在用 | 可清（651 MB，要點頭；照容量退休流程） |
| 4 | `/home/chenkuichen/app/jcv-podcast.worktrees/research-gate-pinned-61be6aef` | detached／`61be6aef` | 無 | 資料夾已不存在 | 是／是 | FinMind 研究閘設定有 13 筆 P3 路徑指到它（整份設定共 20 筆指到 `research-gate-pinned-*`，其餘 2 筆屬 P4、5 筆屬 P1）；相關 2 支 timer 已 disabled | 只剩登記與鎖（鎖註明 11/6 前不可移除，已過期）。先處理清單第 12 項，再解鎖清登記 |
| 5 | `/mnt/data/worktrees/p3-app-acceptance-kit-20261113` | `tool/app-acceptance-kit-20261113`／`e657748b` | 1 個（備份 ref 有） | 無 | 否／否 | 否。ZIP 已隨 11/13 回單交給寫稿端，現行 skill 沒提到它 | 可清（733 MB，要點頭；照容量退休流程），分支留 |
| 6 | `/mnt/data/worktrees/p3-friday-r4-final` | detached／`ea8b1d21` | 無 | 23 個檔＋1 個失效的 `node_modules` 捷徑；23 個檔與備份快照 `de224943` 雜湊全同 | 否／否（HEAD 在 113 條遠端分支上） | 否。release 已沒有這條「簽核草稿＋機械上架」的程式 | 可清（701 MB，要點頭）。不需再提交，但 23 個檔先封存驗回；`node_modules` 捷徑先記原目標再拆 |
| 7 | `/mnt/data/worktrees/p3-friday-r5-integrated` | `feat/friday-cards-r5-source-20261018`／`7155926d` | 無 | 只有失效的 `node_modules` 捷徑 | 否／否（HEAD 在 113 條遠端分支上） | 否 | 可清（701 MB，要點頭）；`node_modules` 捷徑先記原目標再拆 |
| 8 | `/mnt/data/worktrees/p3-market-views-20261112` | `tool/20261112-market-views`／`ebc82851` | 2 個（備份 ref 有） | 無 | 否／否 | 否。11/17 裁示撤回「收進 method」，規則已在寫稿 skill 0.10.1 | 可清（28 MB，要點頭；照容量退休流程），分支留 |
| 9 | `/mnt/data/worktrees/p3-roles-adopted-20261113` | `tool/20261113-roles-adopted`／`04fbcc85` | 2 個（備份 ref 有） | 無 | 否／否 | 否。文字規則部分同上撤回；另有 AGENTS／CLAUDE／cowork 的分工條款沒收進 release（寫稿 skill 第七節已有一部分） | 保留，等清單第 11 項 |
| 10 | `/mnt/data/worktrees/p3-tool-20261116-three-methods` | `tool/20261116-three-methods`／`000fd62c` | 2 個（備份 ref 有） | 無 | 否／否 | 否。同上撤回，三套方法已在寫稿 skill 0.10.1 | 可清（733 MB，要點頭；照容量退休流程），分支留 |
| 11 | `/mnt/data/worktrees/p3-vm-wakeup-20261111` | `feat/p3-vm-wakeup-20261111`／`70a9c655` | 無（落後遠端 1） | 無 | 是（#122）／否 | 否，執行用的是第 2 列 | 可清（765 MB，要點頭）；`.tmp` 有 392 個被忽略的驗收原件（9.3 MB），先照容量退休流程封存驗回再清 |
| 12 | `/mnt/data/worktrees/p3-writing-rules-20261117` | `tool/20261117-writing-rules-to-app`／`c4534c94` | 3 個（備份 ref 有） | 無 | 否／否 | 否。改了 26 個檔，含把文字檢查改成只警告，release 還沒有 | 保留，等清單第 11 項 |
| — | 本票 `task-74-p3-worktree-pr-release` | `task/74-…` | — | — | — | 本票 | 收票後由 Herdr 處理 |

第 5、8–10、12 列沒有對應的 GitHub PR，只存在本機分支與備份 ref。其餘開發機 P3 排程（drive-feed、blocked-data-mirror、weekly-market、ig-patrol）都從 `~/.local/share/jcv-podcast/` 的釘版資料夾跑，不依賴上面這些 worktree。

## 三、草稿 PR

| PR | 現況 | 判斷 | 建議 |
|---|---|---|---|
| [#117](https://github.com/qw2811569/jcv-podcast/pull/117) 錄後逐字稿改由 app 校對＋relay | 草稿；59 檔、＋7335；與 release 衝突；`fast` 檢查失敗；11/7 後沒更新 | 被取代。11/19 改走「未校對直接寫頁尾」，#157（`d561f472`）已在 release；release 裡沒有任何 `postrecord-relay`／`postrecord-correction` 程式。今晚部署若失敗，退路也不是這個 PR | 關掉，理由寫「已被 #157 取代」；分支保留 |
| [#70](https://github.com/qw2811569/jcv-podcast/pull/70) 策略連續性稽核與 EP60 恢復方案 | 草稿；8 檔，只有文件；可合併；沒跑過 CI；10/31 後沒更新 | 被取代。#101 的 R18（`docs/runbooks/podcast-g17-history-20261102.md` 第 5 行）已整份審過，接受它的分帳盤點、不套用它的兩個 patch。JP-64 說 R18 還指出 benchmark 寫錯，本票在 release 找不到這句的出處，不採用。EP60 歷史恢復不了：同一份文件第 41 行寫 72 條原始快取中 18 條可恢復、54 條仍缺 | 關掉，理由只寫「盤點結論已收進 #101 R18」；A3／A2 策略結算另案，R18 的建議是另開實作票 |

「建議關」的判斷和 JP-64（#161）一致；#70 的理由有兩處不同，見上表。目前 open 的 PR 只有這兩個。

## 四、release 合回預設分支

### 194 個 commit 是什麼

63 個主線節點（其餘是各 PR 內部的小 commit 與合併）：

- 11/2 收尾批：#86–#95、#98–#103（G1–G17：告警、週榜、圖卡收件、IG 巡查、舊流程退場）
- 11/5–11/8：#111、#113–#115、#118–#121（feed 容量、週五流程、逐字稿程式寫頁尾、保證金上傳、podcast-episode 備援）
- 11/11–11/18：#108、#122、#123、#125、#127、#128、#133、#135、#137、#139–#142、#144–#151、#153（JP-2、3、7、34、35、37、38、39、42、44、46、47、48、52、54，及同期窄修）
- 11/19–11/23：#152、#154–#168、#170（JP-51、53、55、56、58、59、60、63–70、72、73）

到 #144 為止的內容其實 11/17 已由 #143 進了預設分支：#143 的合併結果 `f8aa2aad` 與它的來源 `5fb9cac0`（release 合到 #144）兩棵樹完全相同。只是用 squash，所以 git 仍算成「多 194 個」。兩邊真正的內容差距是 79 個檔、＋7280／−240。

### 衝突試算（只算不合）

| 試算 | 結果 |
|---|---|
| `git merge-tree --write-tree origin/migration/… origin/release/…`（直接合） | 34 個衝突；共同祖先停在 11/1 的 `9e783800` |
| `git merge-tree --write-tree -X ours origin/release/… origin/migration/…`（衝突以 release 為準） | 0 衝突；結果與 release 只差 1 個檔：`docs/data-archive/2026-11-22.md`（＋25 行） |

「以 release 為準」會不會蓋掉預設分支獨有的內容：兩邊都有、但內容不同的 47 個檔，45 個在預設分支上的版本，release 歷史裡本來就有；另外 2 個是 `AGENTS.md`（release 只多一行）和 `podcast/tools/dev-channel-tools.test.py`（release 把時限由 6 改成 20 分，JP-47），都是 release 較新。預設分支獨有的只有 #169 的封存索引，會保留。

### 合併前的條件

1. 今晚 11/24 23:14 的正式機部署（JP-58，`d561f472`）驗收過。沒過就不合。注意範圍：這次只部署到 #157，release 後面還有 #158–#168、#170 共 12 個 PR 沒部署，合回時會一起進預設分支。
2. 合併當下的 release head CI 綠。現在的 `e53e4727`：`fast`、`app-python313` 都 success。本票與第 3、4 項的票合入後 head 會變，要重看。
3. 新票從當時的 release head 開整合分支，用真的 merge commit 併入預設分支（不 squash、不 rebase），確認結果樹＝release 加 `docs/data-archive/2026-11-22.md`，再開 PR 到預設分支，CI 綠。
4. 這張票要設成「只開草稿 PR、不自動合併」，因為 Herdr 目前設定 ready 後會自動合。

### 本人要做的那一步

在 GitHub 打開那個 PR，先按 **Ready for review**（草稿不能合併），再按 **Create a merge commit**（repo 設定已允許）。開發機的 P3 排程都跑釘版資料夾，不會因為這次合併改變；正式機另案部署，也不會跟著變。

## 五、本票自己的失誤

- **我用了 `git fetch --prune`，超出「只讀」。** 它刪掉共用 repo 裡一批遠端追蹤 ref（本機記的「遠端有哪些分支」），那些分支在 GitHub 上本來就已刪除。當時輸出只留最後 15 行，看得到 13 條，實際總數沒留下來。
- 影響：本機與遠端分支檔案都沒動。事後列出 143 個沒有 ref 指到的 commit，現在全部還在本機：
  - 46 個對得上 GitHub 的 `refs/pull/N/head`。
  - 34 個是 11/22 備份快照，GitHub 現有 ref；另 34 個也是 11/22 備份快照（另外兩輪），GitHub 沒有那兩輪的 ref，但 34 個的樹都和有 ref 的那批相同，內容沒少。
  - **29 個只在本機**：10 月的 12 個 WIP／stash 殘留、10 個「Merge X into Y」、4 個一般 commit（`b7cc5046`、`1dd889b9`、`123e822b`、`ea566bfd`），加 3 個 #157、#162、#164 的中間版（`16e69c20`、`e31e6f50`、`a5529f26`，最終版都已合併）。無法證明是這次造成還是先前就如此。
- 那 29 個會不會自己消失：3 個中間版是鬆散物件，手動 `git prune` 會立刻刪，自動 gc 滿兩週（約 12/3–12/5）後會刪。26 個已打包，`git prune` 刪不到，也撐過了 11/23、11/24 兩次自動 gc；但手動 `git gc`，或打包檔超過 50 個（現在 7 個）時的自動整理，可能會收走。決定清單第 13 項之前，`git prune`、`git gc` 都先別跑。
- **它也觸發了背景 gc（清理沒人指到的物件），而且真的跑了**：本票 worktree 的 `gc.log` 時間是 11/24 19:52:29。gc 會刪掉「沒有任何 ref 指到、又超過兩週」的鬆散物件。主工作樹 11/23 21:06 已跑過一次同樣的 gc，所以這次最多只影響之後才滿兩週的那些；刪了哪些沒有紀錄，無法逐一列出。
- 跑完後核對：本機 716 個 ref（含 archive、retention、stash、分支、標籤）指到的內容全部讀得到，`git fsck` 沒有錯誤。164 個 PR 頭 commit 有 163 個還在本機，唯一沒有的是 #169，它的內容已合進預設分支，GitHub 上也有 PR ref。
- `git merge-tree` 會在物件庫寫入暫時的樹物件，這是票上指定的做法，不影響分支。
- 審查（Claude，唯讀）：第 1 輪審 `f646082d`，0 blocker、5 major、8 minor；第 2 輪審 `18aad6c7`，0 blocker、1 major、9 minor。都逐項查證後修正；第 2 輪說自動 gc 會收走 26 個打包的 commit，與實測不符，沒採用那一句。啟動器不收票上的 `--tools` 與 `dontAsk`，改用它要求的 `plan` 唯讀模式。

## 六、沒做、沒證明

- 沒有改、提交、刪任何主工作目錄或其他 worktree 的檔；沒有關 PR、合併、push 主工作目錄；沒有碰正式機、Notion、Drive。共用 git 的遠端追蹤 ref 是例外，見第五節。
- `ep46` 的測試殘留是依特徵推定，沒有重跑測試重現（重跑會寫 repo）。
- 「沒人用」依據是 systemd user／system unit、程序 cwd 與主要設定檔，沒查遠端機器或 Mac。
- `.gitignore` 改法沒有實測，留給新票。
- 沒有逐字讀完 260 個 B 類檔；依資料夾性質、檔名、引用與雜湊分類。
- Gemma 這次回 `exit 3`（記憶體不足），看板改由程式檢查結構、人工看標題與檔尾。
