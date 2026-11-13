# Claude Desktop 入口：最小整合施工建議

狀態：唯讀調查與工單建議；未改產品、未跑測試／製作、未啟模型／provider／排程。供 Root 裁定後派 Codex Cloud。共享 revision94／check PASS；physical host 為 jcv-code-dev。

## 已核事實與交付限制

- 唯一已接受的 R2 程式起點為 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。main 有自身 dirty／runtime，不能當同版 source。M/X R1 都已 REJECT，候選未採，兩票 `remaining_same_ticket_source_fixes=0`；舊票與負件不重置。最新使用者授權新的跨介面施工，Root 應以新的具體整合方案／allowlist／命令預算登記，不把 M/X 候選整檔蓋回 accepted84。
- `runAuthorJob` 普通入口直接進 unlocked，只有 resume-authority 分支同取 production 與 worker mutex（author-job:409–417）。worker.lock 是可復用 persistent inode；`.production-tick.lock` 是 callback lock，不能當跨雲端 session 的持久 grant。
- author-job:821–825 在原 guard 內凍結，:930–939 隨即啟本地 launcher；目前沒有「原 producer 真準備、freeze、釋 per-E guard、停下來交給 native」的 public seam。`podcast-author-policy.mjs:12–16` 仍依歷史 cutoff 選 `claude-code`。單改 prompt 或 actor 都無法完成換主筆。
- web-session 的原 inspect/export/read/stage/lineage 都存在；raw3 的 r0 reservation 在交稿後建立，不能代前置 writer grant。`planCanonicalCutover` 明示 canonical_consumer_enabled=false；tick inbox 預設 DISABLED；原 inbox／delivery 沒有 web lineage 來源驗證。不能靠翻 boolean 或 copy raw3 接通。
- 本人已完成三步、私人 Drive echo16，已選原生排程＋手機、同時一 writer。原唯一 Code Cloud session 看得到兩筆 disabled remote triggers，但其本身沒有 Drive 工具，也無 Cowork Desktop 原生排程工具；舊 writer prompt 還綁 Mac 路徑。不可將這個 Code session 當已接好的 Desktop/Cowork 工作。
- 10/26 控制端 Browser Bridge extensionConnected=false／profiles=[]，只證此控制端沒有已登入 UI 連線。rclone 在該 PATH 找不到，也只限該 PATH。正式 auth／Bridge 唯讀已恢復，不重問登入、不推正式故障。

### 必須先解的時間約束

`inspectCoworkHandoff` 正常路徑要求真現在同日 active E、日期與週三／五一致；`runInboxJob:214–230` 再限當日 15–23。今天週一 10/26，24 小時期限在週二 10/27。原規則下，週三真 normal E2E 最早要 10/28 合法窗口；不能改 now、造 registry、拿已錄 EP66 改名證明提前完成。

三方應先裁定兩條驗收線：①週二前完成程式／同版 CI／Desktop 真檔案往返；②週三真當集自然窗口驗收。若週二前一定要真 future-episode 正常鏈，須另明確設計受控提前準備模式，保存真 observed_at 與 future air_date，各 consumer 同步驗此模式；它是新增產品語義，不能以 clock override 偷渡。這是需要及早揭露的產品時程限制，非主控外層 timeout。

## 三個施工責任，單一檔案只一 owner

### A：原 producer＋持久的寫稿前 ownership

Codex Cloud owner A 寫：

- `podcast/tools/run-podcast-author-job.mjs`／`.test.mjs`
- `podcast/tools/run-cowork-handoff.mjs`／`.test.mjs`
- `podcast/tools/lib/podcast-source-freeze.mjs`／`.test.mjs`
- `podcast/tools/lib/podcast-author-policy.mjs`；policy 測試沿既有測試或 Root 明列的新 test
- Root 若採新增單一共享 primitive，可明列 `lib/podcast-native-writer.mjs`／`.test.mjs`。此名稱是新設計建議，目前並不存在；先凍結輸入／回值／持久狀態 schema，再讓 B 接。

需求：以原 worker.lock inode 排序 grant 建立；在原固定 authority／subject 下持久記 owner、request、packet、狀態。controller 退出而 native 還在寫時 ownership 保留 UNKNOWN/BUSY，不能按 PID／年齡回收。相同 intent 重送回同結果；跨集、跨 session、其他 request 以及本地 author 都只能一 writer。原 producer 做原準備與 freeze 後停下來，native 模式本地 paid launcher 起跑計數必為零；native 真主筆才開始。供料的短 per-E guard 與整段雲端 ownership 分開，export/stage 仍遵原 GUARD_BUSY，不刪鎖。

freeze provenance 必須反映真 producer，不能把 controller 直呼包裝成 `claude-code-author`。正常 role 必須由原政策選路，而非測試注入 authorRole／actor。未知 owner／foreign release／錯包零 writer 起跑；完成或取消要由原 owner 可核原件才解除 ownership。

候選驗收命令（在 Root 新封 source 的實體樹，以下僅列既有測試入口，未執行）：

```bash
node --test --test-concurrency=1 podcast/tools/run-podcast-author-job.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs
```

另需新 API 的跨 OS process 正常競爭、controller crash、unknown 保 BUSY、原 owner exact complete/cancel；這些測試必使用真 persistent ownership 與真 worker mutex，不能把 runner double 的零呼叫當 native 接通。

### B：同一 lineage 進原 inbox／delivery

Codex Cloud owner B 寫：

- `podcast/tools/lib/podcast-web-session.mjs`／`.test.mjs`
- `podcast/tools/run-podcast-inbox-job.mjs`／`.test.mjs`
- `podcast/tools/run-podcast-delivery-job.mjs`／`.test.mjs`
- `podcast/tools/run-podcast-production-tick.mjs`／`.test.mjs`

可與 A source 並行，但只在 A 的共享 API/schema 封定後實接。B 不改 A 檔。與 calendar／X 的其他施工若同寫這些檔，必須併為同 owner，不能同時派票後由 Root 猜解衝突。

需求：原 web helper 在接收產物前核同 grant/authority/subject/packet；保原 immutable context/raw3、r0→唯一 exact-parent r1 與完整 journal。先由 `readNormalLineage` 驗回，將同 verified envelope/merged bytes 的來源關係傳至原 inbox transaction 和 delivery inputs。每個 consumer 都核來源，不能只在入口檢查一次後掉 binding；request_id 必符合原 regex，不修改 immutable derived 湊格式。歷史 context 與 current prior_adopted／brief 不相容時保候選拒收，不放寬 gate。原正常政策配合 A 允許合法 consumer 取 guard。

使用原採用交易、逐 target before/after、postcheck、rollback；源頭 r0/r1 不另買。資料／sourceEffect／calendar 的正常義務與 normal-flow owner 協調，B 必須消費真正 accepted K/private handle，不接受任意 callback 充 authority。加入 cutover 的 machine check 後才能讓正常 tick 選擇該入口，不能直接開舊 queue。

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/run-podcast-inbox-job.test.mjs podcast/tools/run-podcast-delivery-job.test.mjs podcast/tools/run-podcast-production-tick.test.mjs
```

Done 要原 public API 正常走完整 candidate→inbox→原 delivery adopt，同來源／grant／固定 cap；same intent NOOP，錯 parent／r2／source drift／partial 的下一實際效果 delta0。測試自己的兩 child reservation races 必有 deadline、finally kill/reap，不能 busywait 永不退出。舊 X final FAIL／無 footer 保原。

### C：transport／Desktop 接線，先取得真 provider metadata 再封 source

Root 沿已恢復 Bridge/operator 唯讀盤點正式端：既有 rclone binary/config 路徑、現有私人 exchange folder 及 owner、可用 public 命令入口。只記路徑／欄名與存在性，credential 留各端、不讀出／搬移。現 `ep65-distribution.py:282–380` 有有限 subprocess、copyto/lsjson/cat、whole bytes/SHA、uncertain write receipts；但 config/schema/封包名固定 EP65，不能直接改號當 generic C08。

若現有 headless provider 已具，用一個獨立 Cloud owner 交 generic packet/raw3 transport adapter（新增檔路徑由 Root 明列；EP65 原 entry/test 保護不改）。adapter 消費 A/B 凍結 API，以真 manifest 原件逐檔傳輸與下載 SHA 驗回，保 native IDs→packet paths mapping、provider unknown 不自動重送。不猜 new endpoint、credential、schedule CLI；Drive 文件不是 grant authority。

若正式仍無 headless provider，Root connected Drive 可做一次實際往返窄驗，但不能標無人值守／自然排程接通。這個 fallback 不需本人重做16checks，也不能被記為原生 account identity machine proof。

## 原生端唯一可能必須本人協助的事

需要對本人實際使用的已登入 Claude Desktop/Cowork UI 取得可操作入口，才能讀回／更新原生排程，並由本人讀到該次 run、在手機互動、作真採用取捨。先查現有已登入 UI／原工具可否接，缺這個最後能力才具體請本人開已登入桌面 app／提供控制連線；不重問三步、Drive連接或已發布事實，不要本人搬稿／算SHA／跑checker。

Code Cloud session 與 Cowork scheduled task 分帳；僅 Code session 原 trigger metadata無法代 Desktop native scheduling。新 Code 施工對話可多開，Claude 審核保原唯一 session 並只收摘要與真正關鍵差分。

Claude 內「本人確認」尚缺 server 可獨立驗證的 human receipt。不能用模型寫的 I approve、Drive actor、session URL 冒本人。施工期原主控真本人通道可用，但日常完成目標不應要求每集回 Codex 一次；需要三方針對原生可驗 metadata 先定可信採用入口。這與 writer grant 是兩個不同的接縫。

## 真正常流程與完工原件

1. 沿原 producer/registry owner 處理下一個真未錄集，實際 SOURCE_READY＋固定 authority 綁定；此刻主樹 auto ep64/SKIPPED 只是一份開發樹觀察。原有 `rollover-episode-registry.mjs --dry-run` 可先核合法順序；不能越集造 entry，正式 registry 的最新事實由原 owner 讀回。
2. native request → durable single-writer grant → 原準備/freeze → 完整 packet readback → 已登入 Desktop/Cowork 原生工具實讀 → 開始唯一稿件 writer；保每段真 observed_at、request/native run/packet、來源 SHA 與順序。
3. 三件原 UTF-8 raw：broadcast-script.md、title-and-description.md、candidate-review.md；作者真自審與四問 anchor。原程式做完整性／merge，不代主筆寫自審。
4. 原 transport 下載全 bytes → A/B 的同 grant/authority/context/receipt驗回 → 原 inbox → 原 delivery／review → 真本人採用 → 完整 check-recording-ready → 原 Notion 程式同頁全文讀回；錄音／發布是本人真動作。
5. 手機可讀可回覆、原生排程自然 run／通知送達分別取原件；settings enabled 或 run success 都不能代內容可錄或通知送達。

Root 每票封當前完整 source、執行版與原始 stdout/stderr/exit；Pi 審契約和 normal 原件，Claude 只做關鍵方案／差分跨模型覆核。同一整合樹跑既有四 required CI，GitHub PR/checks/原件鏈由 Root 更新。無需新增完整工作樹或重抄歷史集數；測試 runtime 只帶 closure 必需檔案。舊源票、UNKNOWN用量、r0/r1與73項原門保留。此計畫未聲稱 Desktop/native／canonical 已通。

## 本次直接實讀來源

- main `podcast/review/system-completion-2026-10-26/remaining-normal-flow.md`、`current-normal-source/receipt.json`。
- R2 `native-claude-entry-proposal-20261024/{proposal.md,owner-route-choice.json,transport-capability-readback.md,prewrite-grant-readiness/work-order-draft.md,prewrite-grant-readiness/root-readiness-disposition-20261025.json,same-session-schedule-detail/public-assistant-response.md}`。
- R2 `C08-native-web-20261024/remaining-native-web-work-order.md`、`C02-S2-root-pi-stdin-review/{root-final-source-disposition-20261025.json,M/run/report.md,X/run/report.md}`。
- R2 accepted84 的 author job:145–230/409–500/610–725/817–945、handoff:1–165、web-session:1–120/1060–1110及具名exports／reservation段、inbox:214–235及adopt/lineage搜尋、delivery exports/adopt入口、production tick:1–95、author policy全檔、production lock全檔、distribution:282–380、rollover args/讀回段。
- Graph inherited Tier Verify：jcv-podcast-temp-review generation2026-10-07T03:37:38Z，podcast/tools scope excluded；本輪以以上精確 source read/rg fallback，不重index、不用無結果宣稱缺功能。
