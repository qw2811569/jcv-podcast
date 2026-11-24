# P3 未提交的檔、worktree、草稿 PR、合回預設分支盤點（JP-74）

查核時間：2026-11-24（二）19:52–20:10（Asia/Taipei），開發機 jcv-code-dev。
基準：release `e53e4727`、預設分支 `93b58b24`、主工作目錄 HEAD `8ceef5a8`（落後預設分支 5 個 commit）。

## 結論

**沒有東西會弄丟，但也不能一次全部 commit。** 主工作目錄 165 筆未提交（資料夾展開是 267 個檔），267 個檔的內容 GitHub 上都已有一份（11/22 的備份，私有 repo，用雜湊逐檔比對 267／267 相符）。真正該進版控的只有 3 個檔；158 筆（260 個檔）是執行產物，補 `.gitignore` 就好；4 筆可丟。

**release 合回預設分支目前不能直接按合併。** 直接合會有 34 個檔衝突，但都是假衝突：前兩次同步用了 squash（把整批 commit 壓成一個，兩邊因此失去共同歷史）。改成「以 release 為準」試算是 0 衝突，結果等於 release 加上一份 11/22 封存索引。要等今晚 23:14 的正式機部署驗收過，再由本人合併。

兩個草稿 PR（#117、#70）都建議關掉，內容已被取代。

## 本人要勾的清單

每件獨立，不勾就維持現狀。

- [ ] **1. 關草稿 PR #117**：關掉後少一個假待辦。11/19 改成「未校對直接寫進 Notion 頁尾」，已由 #157 做完；分支與內容都留著。
- [ ] **2. 關草稿 PR #70**：關掉後少一個假待辦。10/31 的唯讀稽核，可用的結論已收進 #101；另有一處寫錯，本來就不能照原樣合。
- [ ] **3. 開新票提交 2 份文件＋補 `.gitignore`**（進 release）：收 Codex-56 名單釐清報告與 10/26 本人原話，並把 158 筆執行產物設成忽略。檔案留在原地，不刪。
- [ ] **4. 同一張票一起收「交付看板」10/31–11/13 的段落**：這份看板先前列為不要動的禁區，所以單獨問。收了之後這段紀錄才進版控；不勾就繼續只在主工作目錄和備份裡。
- [ ] **5. 丟掉 4 筆可丟的檔**：還原 2 個被改過的檔，刪 2 個未追蹤的檔。重點是 `podcast/ep46/published-calls.json`，它像是測試殘留，裡面的發布時間是測試用的假值，**不能 commit**。
- [ ] **6. 開新票準備「release 合回預設分支」的 PR**：只準備，不合併。條件在第四節；部署驗收過、CI 綠之後，由本人在 GitHub 按 **Create a merge commit**（不要按 Squash，不然下次又會冒出假衝突）。
- [ ] **7. 清 4 個沒人用的舊 worktree**：`jcv-podcast-formal`、`p3-vm-wakeup-20261111`、`p3-friday-r4-final`、`p3-friday-r5-integrated`，約 2.8 GB。分支和內容都在 GitHub。
- [ ] **8. 清 4 個已撤回或已交付的 tool worktree**：`p3-market-views`、`p3-roles-adopted`、`p3-tool-20261116-three-methods`、`p3-app-acceptance-kit`，約 2.2 GB。只拿掉工作目錄，分支留著，GitHub 備份 ref 也有。
- [ ] **9. `p3-writing-rules-20261117` 要不要接著做**：勾＝開一張小票，先查 release 的錄前檢查現在還會不會因為文字規則擋稿，會才把「只警告不擋」那段收進來。不勾＝維持現狀，worktree 留著。
- [ ] **10. FinMind 研究閘的懸空設定**：鎖定的 worktree 資料夾已經不在，設定檔還指著它。勾＝請研究閘的負責方（不是 P3 自己改）決定是重建還是停用。

## 一、165 筆未提交檔

### 怎麼比對

- 逐檔算雜湊，對 release、預設分支、所有遠端分支的完整歷史（不只看現在的樹）。
- 對 GitHub 上 `refs/backup/jcv-code-dev-20261122/` 的快照與 stash 逐檔比對：快照 264 個相符，其餘 3 個在 stash 裡，合計 267／267。
- 對 Release `data-archive-20261122` 的 `podcast-review-untracked` 清單：262 個檔的路徑與大小相同。這份清單只有路徑與大小，該包另有 5 個檔因疑似含密鑰沒上傳，所以「已備份」以上一行的雜湊比對為準。
- 秘密掃描：用 repo 既有的 `podcast/tools/fixtures/launcher-snapshot/scripts/redact-secrets-stream.sh`，外加私鑰、`github_pat_`、Telegram token、Slack token、網址夾帶帳密等規則。267 個檔 0 個命中（先用正例確認掃描器真的會抓）；`.zip` 有展開掃文字檔，`.png` 沒掃。電子郵件規則命中 12 個檔，除 1 個檔的 2 筆是 `local.ai` 網域外，都是 systemd 的 `xxx@yyy.service` 單元名。
- 3 個沒進快照的檔（`default-r2-test-conflict-root-audit.md`、`inventory-native-source-commands.py`、`verify-native-ascii-input.py`）：各有 1 行含 `task-det…`，會撞到 `sk-` 開頭的 API key 規則。推定是備份工具誤判，不是真密鑰。
- `error.log` 沒有 token，但有 ChatGPT 帳號識別碼，所以不進版控。

### A：該進版控（3 筆／3 個檔）

| 檔 | 理由 | 進哪裡、哪張票 |
|---|---|---|
| `docs/reviews/2026-10-31-codex56-ledger-retry.md` | 已追蹤的 `podcast/decisions/owner-rulings.jsonl` 第 74 行（R076）引用它，現在是斷掉的連結。內容完整，同系列 codex52／54／58 都在版控。文內連到的 5 份收據屬 B 類，提交時加一行指到 `data-archive-20261122` | release；清單第 3 項的新票 |
| `podcast/review/system-completion-2026-10-26/desktop-ready/owner-directive.md` | 9 行，10/26 本人原話；已追蹤的 `desktop-ready/work-plan.md` 第 3 行連到它，而 `AGENTS.md`／`CLAUDE.md` 又指到那份 work-plan | release；同上 |
| `docs/superpowers/plans/2026-10-23-podcast-delivery-board.md`（已修改，＋562 行） | `AGENTS.md` 指定的交付看板。10/31–11/12 的段落只在主工作目錄。新增段落沒有空段、沒有寫到一半。release 這份另加了 6 行（vm-wakeup），兩邊都加在檔尾，試併有 1 處衝突，保留兩段即可 | release；清單第 4 項，要本人點頭解除禁區 |

### B：產出物，不進版控（158 筆／260 個檔，約 13.9 MB）

都留在原地、不刪；GitHub 已有備份。

| 路徑（主工作目錄內） | 筆／檔 | 理由 | `.gitignore` |
|---|---|---|---|
| `podcast/review/system-completion-2026-10-26/desktop-ready/`（扣掉 A、C 各 1 個） | 152／152 | 10/26–10/30 桌面版施工的一次性產物：34 份傳輸收據、19 份正式機唯讀讀回、10 份 EP67／68 唯讀讀回與腳本、14 份 `formal-*` 讀回與腳本、11 份其他 JSON、26 支一次性 Python、38 份稽核或計畫草稿。已被 11/1 起的寫稿端主導流程取代；`work-plan.md` 連到其中 12 份（含 owner-directive 共 13 份），這些連結會繼續是斷的 | 補：忽略該資料夾，另用 `!` 放行 `work-plan.md`、`owner-directive.md` |
| `…/desktop-ready/tonight-ep67-20261028/` | 1／18 | EP67 當晚放料包與正式機讀回；其中 4 個檔的內容已在 release | 併入上一行 |
| `podcast/review/ep68-recording-2026-10-30/` | 1／60 | EP68 圖卡成品、審稿包（11.3 MB）。同類的 `ep66-recording-2026-10-23` 已在 `.gitignore`。EP68 是禁區，只忽略、不動檔 | 補 |
| `podcast/review/drive-writing/` | 1／23 | EP67／68 收稿程式的執行產物（三稿副本、收據、Notion 狀態）；6 個檔的內容已在 release 當測試素材 | 補；先確認收稿相關測試不受影響 |
| `podcast/review/ledger-retry-2026-10-31/` | 1／5 | Codex-56 的收據與測試 log | 補 |
| `.jcv/`（`workflow.json`） | 1／1 | 本機設定。內容曾在 release 歷史，現在兩邊都沒追蹤；`jcv-ops` 的 `sync-work-order-rules.mjs` 會讀它、也會寫回，所以不要丟 | 補 |
| `error.log` | 1／1 | 11/11 的 Codex CLI 除錯 log，45 行 | 補 `/error.log` |

### C：可丟（4 筆／4 個檔；丟之前要本人點頭）

| 檔 | 理由 | 怎麼丟 |
|---|---|---|
| `.claude/skills/podcast-episode/SKILL.md`（已修改） | 和 release 現在的版本雜湊完全相同，已收錄 | 還原成 HEAD；合回預設分支後自然就是這一版 |
| `podcast/ep46/published-calls.json`（已修改） | 整檔被壓成一行，`published_at` 變成 `2026-08-14T12:00:00.000Z`，並改了 `scoring_basis`、`disclosure`、8 檔的 `evaluation_basis`。寫法與 `freeze-published-calls.test.mjs` 第 131–133 行的測試相同，**推定是測試殘留**（沒有重跑重現）。release 與預設分支的版本都沒變。屬已發布事實，不可 commit | 還原成 HEAD |
| `docs/runbooks/podcast-old-flow-timers-codex73-r2.md` | 11/2 停用三支舊排程的失敗紀錄（STOPPED），已被版控內的 `docs/runbooks/podcast-retired-schedules-g15.md` 取代；裡面的還原指令寫明不要再照貼 | 刪；封存包裡有 |
| `…/desktop-ready/bridge-exec.mjs` | 這個內容已在 release 歷史（`podcast/tools/lib/drive-session/bridge-exec.mjs` 的較早版本），現行版較新 | 刪 |

### 勾了之後多久會乾淨

要照順序：第 3、4 項進 release → 第 6 項合回預設分支 → 主工作目錄更新。更新前，第 5 項要先做完，看板也要先還原成 HEAD（內容已進 release），不然 git 會因為本機有修改而拒絕更新。沒有任何未追蹤檔會擋到更新（264 個檔的路徑，release 都沒追蹤）。

**今晚先不要清主工作目錄的 `.tmp/`**：正式機部署封包 `.tmp/deploy-jp58-d561f472-v5/` 放在那裡。`ig-patrol` 排程也會用到 `.tmp/ig-patrol`。

## 二、worktree（12 個，另加本票自己這個）

「沒 push」指 commit 不在任何遠端分支上。備份 ref＝GitHub 上的 `refs/backup/…`（在 GitHub 網頁的分支清單看不到）。

| # | 路徑 | 分支／HEAD | 沒 push 的 commit | 未提交修改 | 已併進 release／預設 | 還有人用嗎 | 建議 |
|---|---|---|---|---|---|---|---|
| 1 | `/home/chenkuichen/app/jcv-podcast` | `migration/podcast-standalone-20261007`／`8ceef5a8` | 無（落後 5） | 165 筆 | 否／是 | 是，Assistant 對話在這裡 | 保留 |
| 2 | `~/.local/share/jcv-podcast/vm-wakeup/releases/b169a7d2…` | detached／`b169a7d2` | 無 | 無 | 是／否 | 是，`jcv-podcast-vm-wakeup.timer` 每 2 分鐘從這裡跑 | 保留 |
| 3 | `/home/chenkuichen/app/jcv-podcast-formal` | `formal-vm-runtime`／`624412f0` | 無 | 無 | 是／是 | 沒查到 systemd unit 或程序在用 | 可清（651 MB，要點頭） |
| 4 | `/home/chenkuichen/app/jcv-podcast.worktrees/research-gate-pinned-61be6aef` | detached／`61be6aef` | 無 | 資料夾已不存在 | 是／是 | FinMind 研究閘設定有 13 筆指到它；相關 2 支 timer 已 disabled | 只剩登記與鎖（鎖註明 11/6 前不可移除，已過期）。先處理清單第 10 項，再解鎖清登記 |
| 5 | `/mnt/data/worktrees/p3-app-acceptance-kit-20261113` | `tool/app-acceptance-kit-20261113`／`e657748b` | 1 個（備份 ref 有） | 無 | 否／否 | 否。ZIP 已隨 11/13 回單交給寫稿端，現行 skill 沒提到它 | 可清（733 MB，要點頭），分支留 |
| 6 | `/mnt/data/worktrees/p3-friday-r4-final` | detached／`ea8b1d21` | 無 | 23 個檔＋1 個失效的 `node_modules` 捷徑；23 個檔與備份快照 `de224943` 雜湊全同 | 否／否（HEAD 在 113 條遠端分支上） | 否。release 已沒有這條「簽核草稿＋機械上架」的程式 | 可清（701 MB，要點頭），不需再提交 |
| 7 | `/mnt/data/worktrees/p3-friday-r5-integrated` | `feat/friday-cards-r5-source-20261018`／`7155926d` | 無 | 只有失效的 `node_modules` 捷徑 | 否／否（HEAD 在 113 條遠端分支上） | 否 | 可清（701 MB，要點頭） |
| 8 | `/mnt/data/worktrees/p3-market-views-20261112` | `tool/20261112-market-views`／`ebc82851` | 2 個（備份 ref 有） | 無 | 否／否 | 否。11/17 裁示撤回「收進 method」，規則已在寫稿 skill 0.10.1 | 可清（28 MB，要點頭），分支留 |
| 9 | `/mnt/data/worktrees/p3-roles-adopted-20261113` | `tool/20261113-roles-adopted`／`04fbcc85` | 2 個（備份 ref 有） | 無 | 否／否 | 否。文字規則部分同上撤回；另有 AGENTS／CLAUDE／cowork 的分工條款沒收進 release | 可清（733 MB，要點頭），分支留 |
| 10 | `/mnt/data/worktrees/p3-tool-20261116-three-methods` | `tool/20261116-three-methods`／`000fd62c` | 2 個（備份 ref 有） | 無 | 否／否 | 否。同上撤回，三套方法已在寫稿 skill 0.10.1 | 可清（733 MB，要點頭），分支留 |
| 11 | `/mnt/data/worktrees/p3-vm-wakeup-20261111` | `feat/p3-vm-wakeup-20261111`／`70a9c655` | 無（落後遠端 1） | 無 | 是（#122）／否 | 否，執行用的是第 2 列 | 可清（765 MB，要點頭）；裡面忽略掉的 `.tmp` 有 9.3 MB 驗收原件，先照容量退休流程封存再清 |
| 12 | `/mnt/data/worktrees/p3-writing-rules-20261117` | `tool/20261117-writing-rules-to-app`／`c4534c94` | 3 個（備份 ref 有） | 無 | 否／否 | 否。改了 26 個檔，含把文字檢查改成只警告，release 還沒有 | 保留，等清單第 9 項 |
| — | 本票 `task-74-p3-worktree-pr-release` | `task/74-…` | — | — | — | 本票 | 收票後由 Herdr 處理 |

第 5、8–10、12 列沒有對應的 GitHub PR，只存在本機分支與備份 ref。其餘開發機 P3 排程（drive-feed、blocked-data-mirror、weekly-market、ig-patrol）都從 `~/.local/share/jcv-podcast/` 的釘版資料夾跑，不依賴上面這些 worktree。

## 三、草稿 PR

| PR | 現況 | 判斷 | 建議 |
|---|---|---|---|
| [#117](https://github.com/qw2811569/jcv-podcast/pull/117) 錄後逐字稿改由 app 校對＋relay | 草稿；59 檔、＋7335；與 release 衝突；`fast` 檢查失敗；11/7 後沒更新 | 被取代。11/19 改走「未校對直接寫頁尾」，#157（`d561f472`）已在 release；release 裡沒有任何 `postrecord-relay`／`postrecord-correction` 程式。今晚部署若失敗，退路也不是這個 PR | 關掉，理由寫「已被 #157 取代」；分支保留 |
| [#70](https://github.com/qw2811569/jcv-podcast/pull/70) 策略連續性稽核與 EP60 恢復方案 | 草稿；8 檔，只有文件；可合併；沒跑過 CI；10/31 後沒更新 | 被取代。#101 的 R18（`docs/runbooks/podcast-g17-history-20261102.md` 第 5 行）已審過並收可用結論，也記下 benchmark 寫錯；EP60 原始資料缺 54／72，恢復不了 | 關掉，理由寫「結論已收進 #101，A3／A2 策略結算不做」 |

和 JP-64（#161）11/21 的判斷一致；本票重查後沒有新證據推翻。目前 open 的 PR 只有這兩個。

## 四、release 合回預設分支

### 194 個 commit 是什麼

63 個主線節點（其餘是各 PR 內部的小 commit 與合併）：

- 11/2 收尾批：#86–#103（G1–G17：告警、週榜、圖卡收件、IG 巡查、舊流程退場）
- 11/5–11/8：#111–#121（feed 容量、週五流程、逐字稿程式寫頁尾、保證金上傳、podcast-episode 備援）
- 11/11–11/18：#108、#122–#154（JP-2、3、7、34、35、37、38、39、41、42、44、47、48、52、54，及同期窄修）
- 11/19–11/23：#155–#170（JP-51、53、55、56、58、59、60、63–70、72、73）

到 #144 為止的內容其實 11/17 已由 #143 進了預設分支：#143 的合併結果 `f8aa2aad` 與它的來源 `5fb9cac0`（release 合到 #144）兩棵樹完全相同。只是用 squash，所以 git 仍算成「多 194 個」。兩邊真正的內容差距是 79 個檔、＋7280／−240。

### 衝突試算（只算不合）

| 試算 | 結果 |
|---|---|
| `git merge-tree --write-tree origin/migration/… origin/release/…`（直接合） | 34 個衝突；共同祖先停在 11/1 的 `9e783800` |
| `git merge-tree --write-tree -X ours origin/release/… origin/migration/…`（衝突以 release 為準） | 0 衝突；結果與 release 只差 1 個檔：`docs/data-archive/2026-11-22.md`（＋25 行） |

「以 release 為準」會不會蓋掉預設分支獨有的內容：兩邊都有、但內容不同的 47 個檔，45 個在預設分支上的版本，release 歷史裡本來就有；另外 2 個是 `AGENTS.md`（release 只多一行）和 `podcast/tools/dev-channel-tools.test.py`（release 把時限由 6 改成 20 分，JP-47），都是 release 較新。預設分支獨有的只有 #169 的封存索引，會保留。

### 合併前的條件

1. 今晚 11/24 23:14 的正式機部署（JP-58，`d561f472`）驗收過。沒過就不合。
2. 合併當下的 release head CI 綠。現在的 `e53e4727`：`fast`、`app-python313` 都 success。本票與第 3、4 項的票合入後 head 會變，要重看。
3. 新票從當時的 release head 開整合分支，用真的 merge commit 併入預設分支（不 squash、不 rebase），確認結果樹＝release 加 `docs/data-archive/2026-11-22.md`，再開 PR 到預設分支，CI 綠。
4. 這張票要設成「只開草稿 PR、不自動合併」，因為 Herdr 目前設定 ready 後會自動合。

### 本人要做的那一步

在 GitHub 打開那個 PR，按 **Create a merge commit**（repo 設定已允許）。開發機的 P3 排程都跑釘版資料夾，不會因為這次合併改變；正式機另案部署，也不會跟著變。

## 五、本票自己的失誤

- **我用了 `git fetch --prune`，超出「只讀」。** 它刪掉共用 repo 裡一批遠端追蹤 ref（本機記的「遠端有哪些分支」），那些分支在 GitHub 上本來就已刪除。當時輸出只留最後 15 行，看得到 13 條，實際總數沒留下來。
- 影響：本機與遠端分支檔案都沒動。事後查到 46 個沒有 ref 指到的 commit，全部對得上 GitHub 的 `refs/pull/N/head`，拿得回來。
- **它也觸發了背景 gc（清理沒人指到的物件），而且真的跑了**：本票 worktree 的 `gc.log` 時間是 11/24 19:52:29。gc 會刪掉「沒有任何 ref 指到、又超過兩週」的鬆散物件。主工作樹 11/23 21:06 已跑過一次同樣的 gc，所以這次最多只影響之後才滿兩週的那些；刪了哪些沒有紀錄，無法逐一列出。
- 跑完後核對：本機 715 個 ref（含 archive、retention、stash、分支、標籤）指到的內容全部讀得到，`git fsck` 沒有錯誤。164 個 PR 頭 commit 有 163 個還在本機，唯一沒有的是 #169，它的內容已合進預設分支，GitHub 上也有 PR ref。
- 另有 3 個中間版 commit（`16e69c20`、`e31e6f50`、`a5529f26`，分屬 #157、#162、#164 的早期版）沒有 PR ref，只剩本機鬆散物件；無法證明是這次造成還是先前就如此。三個 PR 的最終版都已合併。
- `git merge-tree` 會在物件庫寫入暫時的樹物件，這是票上指定的做法，不影響分支。

## 六、沒做、沒證明

- 沒有改、提交、刪任何主工作目錄或其他 worktree 的檔；沒有關 PR、合併、push 主工作目錄；沒有碰正式機、Notion、Drive。
- `ep46` 的測試殘留是依特徵推定，沒有重跑測試重現（重跑會寫 repo）。
- 「沒人用」依據是 systemd user／system unit、程序 cwd 與主要設定檔，沒查遠端機器或 Mac。
- `.gitignore` 改法沒有實測，留給新票。
- 沒有逐字讀完 260 個 B 類檔；依資料夾性質、檔名、引用與雜湊分類。
- Gemma 這次回 `exit 3`（記憶體不足），看板改由程式檢查結構、人工看標題與檔尾。
