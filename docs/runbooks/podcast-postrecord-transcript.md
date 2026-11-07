# 正式端逐字稿與開發端 app 校對 relay

2026-11-07(Sat) 本人指定 PR #117 改用 app 校對。正式機不呼叫模型；逐字稿仍是程式寫 Notion 的唯一例外。其他候選稿正文維持 Claude app 單 writer。這是 draft 候選工程，未部署、未安裝 timer、未啟用開關；本機 fixture 不證明正式原音、Drive、app、通知或 Notion 已完成。

`run-postrecord-transcript.py --tick`：RSS prove → 正式本機 offline large-v3／OpenCC s2tw → 封存校對 input／request／instructions → `WAITING_CORRECTION` → 固定 inbox proposal → `validateProposal` → bundle → builder／projection／consumer-check → 時段外 append-only → 獨立 fresh 全頁 readback。

`run-postrecord-correction-relay.py --config <開發機設定>`：Bridge list → 每個檔案上傳 Drive 並核 metadata／原 bytes SHA → requests 開單 → 既有 `launch-claude.sh --local <brief>` 呼叫指定 RemoteTrigger 一次 → 後續 tick 讀 answers → 原 bytes 送正式指定 inbox。開發 relay 不寫 Notion、不改正式 worker state、registry 或帳本。

## 開關及入口

`deploy/podcast-local.production.example.json` 的 `enabled`、`correction.enabled`、`notion_append_enabled` 全為 false；`correction.route` 預設 `app`。ASR-only 可另案只開 enabled，校對未開不得開 append。開關變更不改 generation 或清除次數。

`deploy/postrecord-correction-relay.example.json` 的 enabled=false；folder ID 留白，部署主責須讀回現行 data-cache／requests／answers 三個不同資料夾，再填入本機設定。測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV` 明確拒絕。relay service／timer 只是候選檔，timer 無 Install target，不會自行啟用；需部署主責另案 start。CLI 會先驗開關與目的地，關閉時不建任何 transport。

正式 worker 的 `verify_runtime` 照舊驗 host、設定與 manifest/source/model SHA。正式 entry 只接受 app 路線。`correction.launcher_argv` 保留作離線／手動備援 seam，預設空值，不依賴 P2 尚在施工的受限 launcher；正式 runtime 明確拒絕 route=launcher。

節目專名唯一清單為 `podcast/data/transcript-proper-names.json`，包括「估值三把尺」。worker vocabulary、references 與固定 validator 都從同一檔取用。stock-names.json 仍供公司名；Notion names-reference 可 GET 原頁口播稿當不可信參照，失敗記 reference_gap，不改稿或重建頁面。

## Durable 交接與防重送

正式每集沿 native worker.lock，保留 source／RSS／audio／ASR 身分與 generation。新 request 位於 `podcast/data/postrecord-jobs/ep<N>/<generation>/correct-*/`，state 的 correction_exchange 綁 request_id、三個檔案的 bytes／SHA、截止時間與 `<generation>/correction-inbox`。waiting stage 每次續原目錄、同 attempt，不重轉 ASR、不重建 request。

`postrecord-correction-inbox.py` 是封閉 Bridge endpoint：固定正式根目錄、live metadata 身分與 host，只有 list／receipt 唯讀及 deliver。caller 不可指定路徑或程式。deliver 只在該集等待校對時建立 inbox 的 proposal.json／receipt.json，沿 worker.lock；先 fsync bytes 再 atomic link，絕不覆蓋。相同 bytes 重複交件只讀回既有收據，不同 bytes 拒絕。relay 發生未知結果不會自動再次 deliver。

開發端 state_root 每集一份持久 state，另有全局 flock。同集不能換 request/generation 重置 wake 次數。Drive folder、每份材料、REQ、wake、delivery 都先記 intent，完成後才記 receipt；Drive put 每份核 parent／name／MIME／raw SHA，不用預覽文字代證。若 process 在 intent 後死亡或 transport 沒回明確收據，狀態留 `<OP>_UNKNOWN`；重啟／換 session／後續 timer 不重送。

unknown 只能由主控讀回原件另案恢復；本候選沒有自動清狀態、重送或「當作失敗」的恢復開口。delivery 的 unknown 可用同一 Bridge endpoint action=receipt，帶 episode／request_id 唯讀核現存收據，不能因無收據就推定從未寫入。Drive unknown 要唯讀查同父同名原件；wake unknown 查原 launcher／app trigger 原件。

預設同集 max_wakes=1。只有已收到明確非200的 `WAKE_FAILED`，且部署設定已核 max_wakes>1（硬上限3），才可由 operator 明確執行 `--retry-wake ep<N> --expect-request-id <原request_id>`，仍須超過 wake_interval_seconds（至少600秒）；timer 不會自動重叫，unknown 永遠不能走此開口。

app 等待上限預設3600秒（60–86400）；formal 和 relay 都會具名停止並告警。Bridge 預設只在 Asia/Taipei 週三、週五18:00至隔天12:00前讀取，時段外完全不連線；兩次讀取至少隔600秒，成功、失敗及中斷的 intent 都保留 next_read_at。`bridge_poll` 可設定 timezone、weekdays（Python：週一=0，預設[2,4]）、start_hour、end_hour 與 interval_seconds（至少600）；timer 候選也只在上述時段每10分鐘觸發，改時段須一起調整候選。Bridge 連續3次失敗才停 BRIDGE_READ_EXHAUSTED，READ_OK 將 attempts 歸零。答案唯讀失敗仍至少60秒後才接續，累計最多3次。mutating intent 的未知不走唯讀重試。

## 驗證、失敗與寫頁

app 只建立指定 answers 名稱的 `asr-correction-proposal/v2` JSON，不碰 Notion／inbox／method／outbox。REQ 只放本集與三份材料，特別覆蓋 instructions 中無工具環境的末句：准許讀指定 Drive 材料並建立答案，其他校對約束照舊。

formal 收 proposal 原 bytes 後才跑固定 validator；跨集、schema 壞、截斷、全退或比例不合法，都停 `CORRECTION_INVALID_PROPOSAL`，保留失敗 validation／proposal，禁止 builder 和 Notion。未等到 app 停 `CORRECTION_APP_TIMEOUT`；relay 對應 APP_TIMEOUT。錯誤沿既有 sendOpsAlert／postrecord-boundary notify，relay 另寫協調檔；通知也先持久 unknown，未知不重發，明確 send_failed 最多3次。通知接受不代表本人已讀。

同一 protected sequence 可留在短修字片段內，例如「準不準蓋→准不准蓋」。render 後整個 cue 的數字、日期、買賣、否定等 protected literals 序列仍須完全相同；「一下→以下」「震惡→正二」繼續退回並保留標記。數字疑似聽錯（「四五倍」對稿「十五倍」）不改，但規則要求 uncertain。unresolved 候選與理由只存私有收據；Notion 只含原話與固定待確認標記。

其他門檻及人工 builder 相容性沿原校對：最小片段、cue 邊界、完整覆蓋、變動率、禁止新增 exact-dedupe collapse。builder 只套固定封存 bundle，不套整份原稿。不覆蓋原集 transcript／authority／本人修改。

週三／週五 Asia/Taipei [13:00,22:00) 仍記 DEFERRED_RECORDING_WINDOW；各 stage／apply 前計算剩餘上限，不夠就延後，不扣 dispatch。ASR／build／projection／writer 均沿既有 bounded stage。Notion 必須重新核原頁、bundle／原文／timing／projection、create-only prefix snapshot；apply 後另開新目錄全頁讀回，僅 synced 且 canonical／prefix 相同才記 NOTION_READBACK_VERIFIED。API 非原子 CAS，仍須同頁單 writer。

## 另案部署與驗收

正式交付檔：`podcast/tools/run-postrecord-transcript.py`、`postrecord-correction-inbox.py`、`asr-correction-instructions.txt`、`lib/asr-correction.mjs`、`podcast/data/transcript-proper-names.json`，及更新的 `deploy/vm-runtime-manifest.json`。正式既有 ASR／builder／projection／append-only 閉包仍照 manifest 供應。設定／manifest pins 必須同代更新；保留舊 state 負件，source_changed generation 不自動遷移。

開發機交付檔：`run-postrecord-correction-relay.py`、`postrecord-correction-inbox.py`（只引用共用本機 I/O helpers，不呼叫 formal CLI）、`lib/postrecord-relay-bridge.mjs`、既有 `lib/drive-native-adapter.py`／`lib/drive-session/readonly-apps-client.py`、package.json／package-lock.json（明列 ws dependency）、relay service／timer／設定候選。relay 與 feed 的 bridge-exec 共用 `lib/drive-session/bridge-transport.mjs`，snapshot 上限1 GiB；feed installer 同時封裝核心，feed 原有憑證入口不變。relay 的 Bridge credentials 僅從本機 EnvironmentFile 注入，匯入共用核心不讀 P1 .env、不搬任何正式憑證。沿既有 app-server 原生 Apps tools，不開模型 turn 做 Drive I/O。

只有開發機可跑 relay；CLI 核 host，Bridge 再核正式目標 IP／遠端 metadata。正式機只部署正式閉包，不安裝模型 launcher 或 relay。部署須先同 head CI、獨立覆核與另案授權，再依 backup→stage→pin→verify→rollback。正式整條 RSS 原音→本機 large-v3 s2tw→app→原 bytes inbox→固定 validator→Notion 全頁 fresh readback 尚待另案驗收；本輪不要求本人重定已裁示的 app 路線。尚需本人決定的只有正式部署／啟用時點，以及是否提高預設一次叫醒上限；未裁示前全部保持關閉／一次。
