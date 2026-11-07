# 週五流程與固定單元防漏（L3，同 head Claude 審查與 CI 分帳）

本人 2026-11-06(Fri) 授權的窄票，base `release/p3-drive-flow-v3`。目標為 2026-11-11(Wed) app 可自行檢查固定單元、2026-11-13(Fri) 雙階段放料。只交分支與 draft PR；正式切換、timer 安裝與工具上 Drive 均未執行。

## 第四輪現況（取代下方舊輪的時間與行為摘要）

依 [Claude 七項退修](https://github.com/qw2811569/jcv-podcast/pull/118#issuecomment-6686574305)，從 `7f1024acb51ae7fa31201d26b00341af6203d80a` 窄修；本輪 exact head 仍需 Claude L3 複審，舊 head 的接受不代本輪簽核。

1. 18:40 若 fri-1 缺檔，或 STOPPED 於 prepare／method_preflight 且無 upload evidence，以 fri-2 持久 key、獨立 `-first` run 作完整 feed 1，並記 `fallback_first`。保留 fri-1 原 bytes；upload／未知及身份錯誤仍停。late first readback recovery 有 feed 1 正件與 key/feed 不符負件。週五 STOPPED 寫 P1 協調檔，透過既有 `sendOpsAlert` 走已啟用通道；無通道及 timeout 個別記錄，不冒稱已通知本人。
2. 週五首批 15:35–16:00：核心齊即交，否則五分鐘重讀，16:00 用最近完整 snapshot 交 partial，無原件停止。SOURCE_CHANGED_DURING_READ 僅 closed exact witness 可重讀；任意前綴、未 closed 及傳輸錯誤仍停。補料與 late first 沿 18:40–19:35。
3. 週三恢復 `boundCount>0 && (coreReady||deadlineReached)`、必要 brief／required raw 與 anchor；有其他材料但缺 brief 仍停止。新增預告／行事曆缺件不改週三狀態，保留具名 gaps。正負矩陣與真 reader→wait→builder 原流程一併驗。
4. 週五研究告警改 16:00，週三仍 16:30；還原整合測試至原 15:20，另驗 15:20、15:59 無研究截止告警，16:00 有。
5. 新版 `check-fixed-units-v1.0.1.py` 使用 canonical 單元最短長度（持倉 4，其他 8）、末層 heading 排除、本人／法人持倉區分、佔位／圖片排除、來源節範圍跳過。舊 v1.0.0 原件保留，打包器輸出新版本。closed schema 同步允許並驗正整數門檻；method source manifest 只重新釘選已改 canonical 的 hash，三份規則 body／ledger 分帳，真漂移拒絕測試保留。
6. START-HERE 顯示 snapshot 的實際台北日期、星期與時間；不再印排程檢查時刻。
7. mirror／weekly service 候選還原 MemoryHigh=1G／MemoryMax=2G，移除 NODE_OPTIONS；feed 保留 3072 MiB heap 與 4G，真 WS 101 MiB 測試續驗。installer 補既有通知程式的三個必要檔。

本機 `test:ci` 895/895；focused builder／reader 39、wait 21、Friday 15、原 cycle 33、原料事件／多程序 route 33、schema 20、固定單元／打包 7、安裝 1、來源驗證 28、資料 75、weekly 21、runtime 3 均通過。EP68／EP69 無誤報；EP70 仍缺兩段。runtime 465 筆 hash 無差異。開發中 schema、舊時間斷言與 line-number 失敗 log 保留在本機 round4 evidence；修正後的結果分列，不把先前失敗改成成功。

開發機 evidence：`/home/chenkuichen/app/jcv-podcast/.tmp/friday-flow-20261106/round4/`。CI 依 push 後 exact head 原生結果記 PR 回覆／協調檔；本機綠不代 CI。未連正式機、未部署／merge／安裝 timer、未寫 Drive／Notion、未動 codex-p3-*。本輪 token／費用來源未提供，記 unknown。

## 來源與施工入口

- [app 流程定案](https://drive.google.com/file/d/1zQ4N12xvnWNOuzywEcol6Uv-pRcjknSe/view)、[漏段原單](https://drive.google.com/file/d/1h1jDO3ZO2ZtfraIQMGjVYTNkDlEnAsX4/view)、[開發端接受回覆](https://drive.google.com/file/d/11gXfWQ0ZkKjIQ-mO0GZwAnIezL55Vh_L/view)，均本輪唯讀讀回；回覆附的金融數字未採為本票行情驗證。
- 手動放料參考：開發機原件 `.tmp/feed-capacity/friday/ep70-materials/report.md`、`../early/findings.md`；無 brief、預告與行事曆缺件、zero-model uploader 缺口分帳。
- 開工 shared check revision 123 PASS，metadata 確認 jcv-code-dev／serious-courage-498515-g0。`take codex:01a1b0a9-ec6d-72e1-aaf6-757d8b5d1871 P3` 回 idle/no_due_independent_order；本票依本人明示 brief 在指定 feat 分支施工，未冒領其他 session 或重設帳本。
- codebase-memory `jcv-podcast-tools-release-v3` generation 2026-10-30T22:35:53Z；prepare/cycle 已漂移，card-materials/mirror 在舊圖缺失，已改讀本分支原碼；圖譜未拿來代證新接線。四 repo Claude 最後實質訊息已依 JSONL 內 timestamp 核讀，P3 19:41 的同一任務裁示與 Drive 原件一致。

## 實作與界線

1. 唯一固定單元清單在 `tools/episode-types.json` 的 `fixed_units`，START-HERE 與純 Python 工具共讀；原三段骨架、正式 `friday-fixed-units.mjs` 母體／marker／行事曆與其他 gates 保留。app 工具只找段落與定位原句，不代資料正確、逐條問責或可錄驗收。`package-fixed-units.py` 僅輸出已提交 canonical 原 bytes 與 source commit/SHA，不另抄一份權威。
2. 第一屏列本集單元、具名缺件、上一同型集預告與下週行事曆；不依賴 brief/card-template 完整。reader 的不存在 brief 以 absence anchor 釘住，跨批次若出現立即拒絕；存在原件的容量、SHA、身分與隔離檢查仍保留。
3. 週五 15:35 第 1 次、18:40 第 2 次；研究告警截止 15:20。每次獨立持久 key，第二次需重新驗第 1 次完整收據，固定集數，停止／未知不得自動重送。舊單階段同日狀態必先讀回，不用新 key 重設額度。週三時間維持 15:35–16:30。
4. 第二批扣除首批 source paths；已交而改變的 bytes 列警告、不覆蓋、不改名，涉及研究來源則保持 research gap。另建 `START-HERE-EP<N>-feed-2.md`，首批 note、method 與卡料保留；packet 原五欄必填，僅週五容許整數 feed_number=1/2。`delivery.json` 不變。START-HERE 明示 16:30–17:00 錄音與補料用途；已錄版本不回改。
5. 第二次 preflight 與 immediate-before packet SHA 必須等於首批 packet，已換集／phase 變更一律停止。既有 F1（唯讀核對到外部 mutation 之間無 CAS）仍是限制；事後 verifier 能拒絕壞收據，不宣稱能回復外部 mutation。
6. 週五缺 brief 或必要原件時只交 `READY_PARTIAL` 的現有原料，另有 `research_ready=false`、`core_gaps`；只有 registry／字型不交空包。週三仍等待原 16:30 截止點，屆時才允許現有原件 partial。這沒有復活舊 fallback，也沒改主線研究帳本、run-slot、研究策略或正式可錄 gate。
7. MI_MARGN 與 TPEx 融資保存官方 raw/meta，全回應逐列核目標日、有限非負餘額；18:10 起依持久 backoff 重試至當晚 23:40，成功停、到期留 failure meta，舊日失敗不改成新日成功。既有 mirror timer 候選延至 23:40，未安裝。其他既有來源排程／上傳語意保留。

## 尚缺的上傳依賴

今晚既有固定 AppServer 已回 `file_uri must be a connector file reference object returned by a fetch/upload action`；證據在上述手動放料 report 的 material-upload／upload-schema-probe。只有互動工具的 local-path uploader 實測成立，排程尚無「無模型、本機檔案 → connector reference」已驗入口。

本分支對融資檔保留 pending，寫 `margin-upload-blocked.json` 與 `ZERO_MODEL_LOCAL_FILE_CONNECTOR_REFERENCE_UNAVAILABLE`，不建立融資 upload intent、不以模型繞接、不報送達。其他既有非融資資料沿原 uploader。融資下載通過不能代抓取→Drive→app 全流程完成。這是具名依賴；需 uploader owner 提供入口後另接原件與逐份 raw readback。

## 驗收與接續

真資料 fixtures 為 Drive raw EP68 r3（27188 bytes）、EP70 r4（20188 bytes）、EP69 r2（13683 bytes），ID／SHA 見 `tools/fixtures/fixed-units/provenance.json`，未改舊集原件。預期 EP70 具名缺兩段、EP68／EP69 0 誤報；只提單元名稱、空標題、註解及來源表反例均不得冒正文。

本機 test:ci 892/892 通過；初輪通知 deadline 的負件與 15:20 邊界 fixture 修正保留。本機測試含 reader→wait→builder 的原流程、分批傳輸與 absence drift、兩階段／UTC／持久狀態、首批完整 event receipt 再驗、第二批同集／immutable 限制、融資錯日／空資料／非有限餘額／到期／成功停與無模型阻點、安裝候選的 committed bytes 隔離。CI 新增同一組測試並在 Python 3.13 跑 app 工具。manifest 須重算到 0 筆不符，合併前以 exact head CI 與獨立 Claude 原件驗收。

未測／未宣稱：正式 VM 安裝、自然 timer、Drive 新工具送達、app 真容器執行與本人採用、融資自動上傳、Notion 或錄音／發布。待 reviewer／CI 通過後由主控接部署授權與 app 工具交付；週五主線暫停及逐字稿 app 校對仍另票。PR #117、EP70 稿／圖卡、已安裝 timer、codex-p3-*、.tmp/sat-* 均未修改。

CI 原生阻點：PR #118 首次 run 42216021539 的 fast queued，P3 runner 空；既有 jcv-ci-wake.service 連續 gcloud rc=1。對 jcv-ci-1 的具名唯讀 describe 證實 joyce.lee@cctech-support.com 需重新驗證，非互動 refresh 回 `Reauthentication failed. cannot prompt during non-interactive execution.`。沒有改 credentials、timer 或 CI 路由；須原帳號恢復後讓原流程接續，未以本機綠代 CI 綠。

測量：本票模型 token（input/cached/output）與費用以 launcher/native usage 為準，未提供者記 unknown。固定試點測試的開始、結束、耗時與證據存本機 `.tmp/friday-flow-20261106/`；新 brief 後未向本人追加人工依賴。


## Claude 初審退件與修正

獨立 Claude Opus 5.5 對16f58f83回 CHANGES_REQUESTED，六項負件保留於本機 claude-review.json，沒有改成通過。B1週三保持原等待窗，新增「有其他原件但缺brief」到16:30才交的真builder測試；B2採官方唯一信用交易統計表，實取2026-11-05(Thu) MI_MARGN raw重複欄名回歸（Moli僅有DOM，未給raw body，改既有官方Transport）；B3最後一分鐘含秒數仍抓；B4分階段key恢復及packet對號；B5逐行分類與新工具登記，舊斷言保留；B6章節範圍、具體段落線索、命中類型、H1／待補／code排除，以及開獎與大小事互斥。EP68／EP69零誤報與EP70兩段缺漏繼續驗。

M1第二批明示沿首批卡料；M2同slot第二批失敗時允許mirror保留同日首批、下一自然slot仍拒舊資料；M3只有已closed且具名的absent-brief drift可沿原五分鐘／原截止點重讀，其他未知傳輸錯仍終局停止，失敗stage原件保留；M4恢復晚間正式選股尚未生成不能當已有的提示。短持倉句與打包器committed-bytes／SHA／dirty拒絕也有回歸。修訂版必須另綁新head複審；初審不代最終accept。


剩餘操作限制：feed仍沿既有同一oneshot。若首批長到跨18:40，systemd可能不再啟第二次；沒有second state不能算補料完成，不補寫DONE、不刪鎖。正常時長與自然兩階段送達須部署後另驗。本票未新增常駐模型或更換scheduler。


## 第二輪：Bridge 初始 snapshot 連線上限

依 [Claude 同 head 退修](https://github.com/qw2811569/jcv-podcast/pull/118#issuecomment-6685610688)，只補這項連線限制。掃描本 repo feed／mirror／weekly／install 的 `.mjs`、`.py`、`.sh`、`.service`，唯一 WebSocket 建構點為 `lib/drive-session/bridge-exec.mjs`；mirror／weekly 的官方抓取使用 Python HTTP，installer 封裝既有程式與 service 模板，沒有另藏 WS 入口。

Bridge `maxPayload` 設 1 GiB，reader 呼叫 Bridge 子程序明帶 `--max-old-space-size=3072`。feed／mirror／weekly 的候選 `env -i` 入口也明帶同值 `NODE_OPTIONS`；mirror／weekly 候選 memory limits 對齊 feed 的 3G／4G，避免 cgroup 仍把 3 GiB heap 壓在 2G 內。只改分支模板，未安裝、重啟或更動現有 timer。既有終端輸出 18 MiB 限制、收據、重試與排程語意未改。

新增 loopback 真 WS 101 MiB 初始 snapshot：舊預設重現 `WS_ERR_UNSUPPORTED_MESSAGE_LENGTH`；新設定執行完整 shipped Bridge client 的 constructor／queue／event／receipt，觀察 `session:close` 與 exit 0。fs／DNS／登入與 terminal-create 在隔離測試內提供 fixture，未讀主機憑證、未連正式機；WS 使用已安裝 Playwright 所含 ws。三個模板的 `env -i` 另以真 Node V8 heap readback 驗 3072 MiB。

本輪本機 `test:ci` 894/894、Bridge／reader focused 10/10、runtime manifest 3/3 通過；wait／cycle／Friday／installer／mirror／weekly 回歸均通過。原始 log：開發機 `/tmp/friday-r2-{ci,bridge,manifest,regressions}.log`；runtime manifest 全檔重算 0 不符，feed／mirror／weekly source manifests 仍由 installer 依 committed bytes 產生。

舊 head CI run 42222628085 的 G15 `friday-release-route.test.mjs:103` 已失敗（actual 多出 locked／unlock），本輪不跨 scope 修改該斷言或鎖行為；新 head CI 狀態另記交接。Claude 必須複審本輪 exact head，不能用前輪評語代簽。本輪 token／cached／output 與費用來源未提供，記 unknown；沒有追加人工介入、模型派工或正式操作。
