# C08：寫稿前單一 writer 接線草案

**目前沒有可直接給原生 Claude 使用的全域 request→grant/BUSY public API。** 可沿用既有 OS mutex、packet、raw3、lineage 與採用交易；它們尚未接成前置 grant。本文件是 `READINESS_DRAFT_NOT_DISPATCHABLE`，只補原 native proposal 的具體缺口，不授 source、測試、排程、模型、provider、服務或額外輪次。

本人已選「原生排程＋手機互動，同時只一個製稿工作」；`owner-route-choice.json` 覆蓋原 proposal 的「入口待選」歷史文字。Cowork 每 run 可新 session，不等於可有第二個 writer。沿用原唯一 Claude Code 開發 session，不另開 Claude／Pi／Cloud。本輪只靜態讀 RootR2 accepted HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；不是 M/X 尚在製作的新 source 讀回。

## 現有 public 接縫與 ownership

路徑前綴除另註外為 `podcast/tools/`；精確 source/blob/SHA、已讀區間見 `input-pins.json`。

| 接縫 | 真回值／原件 | 可復用與限制 |
|---|---|---|
| `run-cowork-handoff.mjs`：`inspectCoworkHandoff`、`buildCoworkHandoffPlan`、`executeCoworkHandoffPlan` | inspect 回 `episode/air_date/state/read_only/errors/next_action`；plan 回 `episode/steps`，execute 真逐 step 執行後回原 plan | 是 producer 準備／checker，不是 grant；不能把執行整個 author job 當「只供料」。 |
| `lib/podcast-source-freeze.mjs:25–70`：`freezeResearchSources` | 收 root/episode/entry/windowId/attempt、caller 的 safeFile/fingerprint/record 等；已有合法 freeze 回 false，新建回 true。寫 `E/cowork/source-freeze.json`，並可能寫 bound method snapshots | caller 原本在 guard 內、模型前呼叫；函式自己不取鎖、不回 owner handle。receipt 的 `created_by` 固定 `claude-code-author`，不能從 native controller 直呼後冒真 producer provenance。inspect 只驗既有 freeze。 |
| `lib/production-lock.mjs:8–57`：`productionLockPath/withProductionLock` | `data/.production-tick.lock`，`wx` 寫 PID；busy 回 `{busy:true,lock,holder}`，成功回 `{busy:false,lock,value:await fn()}`，finally 關 fd／unlink | 是既有 tick/delivery 的 callback mutex，不是可跨 app session 保存的 grant/token。正常 `runAuthorJob` 不普遍取它；不可只持此鎖便聲稱擋住本機主筆，也不應為整段手機討論長擋 delivery。 |
| `podcast-friday-author-trigger.sh:7–16`；author-job `withAuthorWorkerLock:165–181` | 共用 `data/author-jobs/worker.lock` persistent inode；trigger 持 fd9 的 flock/lockf；私有 JS helper 持 fd、`flock -n -E 75 3`，busy 為 `AUTHOR_WORKER_BUSY`，finally close，不 unlink | 這是可沿用的跨集 author mutex。JS helper **未 export**；public `runAuthorJob:409–417` 只有 resume-authority 分支自取它，普通 API 直接進 unlocked。沒有 request/packet/native owner、持久 grant 或跨程序完成協定。 |
| `cowork-session-guard.mjs:121–150,200–228`：`acquireGuard/releaseGuard` | `E/cowork/.session-lock/owner`，acquire 回 `{episode,token,lockDir}`；release 要 exact E/token 並封存自己的鎖 | 是 per-E staged writer ownership，不是跨集 writer grant。`actor:'cowork'` 仍受原 author role 禁止；不能 actor 改叫 code／claude-code 繞過。 |
| `lib/podcast-web-session.mjs`：inspect／export／read packet | inspect `SOURCE_READY` 的 core 綁 E/date/slot、兩 brief、freeze、method manifest、research stage、全部 required sources；export 回 `PACKET_STAGED/packet_id/episode/file_count/manifest_path`；read 回驗過每件 bytes/SHA 的 manifest | export 仍須 enabled、合法固定 authority；輸出 `OUT/E/packets/packet_id/{manifest.json,files/...}`。未取 writer mutex。guard 存在就 `GUARD_BUSY`，所以不能長持 per-E guard再直接 export/stage。 |
| 同檔 `stageWebNormalRaw3/readNormalLineage` | stage 成功為 `CANDIDATE_STAGED_FOR_REVIEW`（含 resumed、revision、raw3_digest、context_digest、budget_consumed、receipt），完成重送為 `NOOP_SAME_INTENT`；read 為 `LINEAGE_READ` 與 reservations/receipts/completed/journal | raw3 在產稿後才輸入；不是 prewrite reservation。額度／原件固定在 A，不在 OUT。API 沒有 grant 參數；requestId 可空，不能宣稱所有既有 derived envelope 都可直接進 inbox。 |
| `run-podcast-inbox-job.mjs:214–360`：`runInboxJob` | 只讀當日 15–23 active E 的 `E/cowork/inbox/<request_id>.json`；回 status/requests，個案為 ACCEPTED／WAITING_GUARD／拒絕；收據在 `inbox-receipts/<id>/`，含 before/after/result/postcheck；transaction 是 `E/cowork/inbox-transaction.json` | 真既有 staged adoption，guard 在交件 preflight 後才取。驗 current brief、prior_adopted、checker、own transaction；**未驗 web grant／固定 lineage**。productionTick 的 inbox 仍預設 DISABLED，不能啟舊 queue充作 native 接通。 |
| `run-podcast-delivery-job.mjs:157–189,800–822`：`deliveryProposal/deliverySubject/adoptDelivery`、`runDeliveryJob` | proposal 綁每 canonical target 的 source/before/after；subject 綁 inputs＋proposal；adopt 同步核完整集合後寫 `E/<canonical file>`，無 grant 回值 | 真 canonical consumer 在互審同 subject、來源、snapshot、guard、drift／financial 等原 gate 後才呼叫 adopt。它與 inbox 都尚無 web lineage binding；不能從 raw3 直接呼叫 adopt。 |

## 必須補齊的有限接線；不是現有 API 宣稱

1. **同一全域 writer ownership，先於任何 native 寫稿。** 以原 worker.lock inode 作本機排他 primitive，先核真 active subject、入口選擇與 immutable packet，再對同 request 回同一結果；另一 request／session／集數或本機 author 只能 BUSY，零模型起跑。grant/BUSY 是需求詞，現有函式沒有這個 native status 契約。既有 callback lock不足以處理「P3 process 死了、雲端 Claude 還在寫」：尚缺持久 active ownership／unknown 收據及原 owner 的完成／取消核回；未知時保 BUSY，不能按年齡或 PID 回收後重買稿。不得讓 Drive JSON、session URL、模型自述或 owner token 副本自行授權。
2. **供料鎖與整段寫稿鎖分開。** global writer ownership 期間，原 producer 只做必要準備／freeze／checker，短持並釋放自己 per-E guard後才走原 web inspect/export/stage；不能忽略 GUARD_BUSY、刪鎖或注入 checker。若原 producer 不能停在 freeze 後、不續啟 `launch-claude.sh`，該 public seam 就是 missing；不能執行完整 runAuthorJob 再聲稱沒有第二個 writer。native route 的正常 policy 尚未落地，須讓本機 author 真不被選中、合法 Cowork consumer 能取 guard；不能用 injected authorRole／actor override 代替。
3. **request／grant 的原 headless transport 尚缺。** 既有私人 Drive app 往返與 16 checks 保留完成；它不是 VM provider credential，也不是 request queue。原 transport readback 只列 EP65 Rclone port，未證 C08 generic request/read-grant port；本輪未重新探測 provider／安裝狀態。沿原 transport/provider 查明可用 headless 公開入口與有界收件後才接；無 port 就 WAITING。不得搬 app OAuth/cookies/token 到 VM、借其他 checkout credential、造新登入站、任意執行器或第二 authority；不因 schedule run 已開始便允許寫稿。
4. **產物沿原 lineage 到原 consumer。** 固定 A 由既有 resolver 推導。`A/E/normal-lineage/subjectId/` 保 `subject.json`、`contexts/<digest>.json`、`blobs/<sha>`、`reservations/r0|r1.json`、`revisions/rN/raw/<raw3>`、`derived/{review.merged.md,envelope.json}`、receipt 與 append-only journal；receipt 綁 authority/subject/packet/context/reservation/envelope/raw3/parent/同 r0→r1 cap。先由 readNormalLineage 驗回，再把同一已驗 envelope／merged bytes 的來源關係帶入既有 inbox 採用及 delivery inputs；原 API 尚無這個跨 consumer 回執。inbox 的 `<id>` 與 envelope winner request 必須符合原 REQUEST_ID_RE，不能改 immutable derived 來湊格式。歷史續接的 envelope 也不免 current brief/prior_adopted gate；不再合法就留候選，不能放寬 consumer 或另起額度。`planCanonicalCutover` 仍是 WAITING、binding 明定 canonical_consumer=false；不得翻 boolean冒接通、重 provision 或改舊 anchor。

## 原 allowlist、最小 hunk 與先後順序

原 C08 R2 接受的是六 paths：`lib/podcast-web-session.mjs`、其 test、`lib/podcast-source-freeze.mjs`、其 test、`run-podcast-author-job.mjs`、其 test；這是歷史 source 接受範圍，不是本草案重開票／重置 budget。原工單明禁 inbox／launcher／config 等外檔。native proposal 本身只授 metadata，尚未授新的 product allowlist。

| 待核 hunk | 精確位置／必要 ownership 決策 |
|---|---|
| 前置單一 writer 與供料停點 | author-job 私有 worker-lock、public dispatcher、freeze→runner 呼叫點；freeze 既有回執 provenance。兩檔與 handoff 均屬 **M 首票 allowlist**，先收完整 native／review／實際 pins，再由 Root 指名沿其最終版本接，不回舊84重寫；本輪未另查 M live status。 |
| native 正常 role 選路 | 現 `lib/podcast-author-policy.mjs:12–16` 仍由 cutoff 選 claude-code。這是原六檔外的精確缺口，須 Root 另具名同原功能之 owner／既有 tests；先評估改正常 policy即可沿用未改 guard，不能先增加 guard/callee票。trigger 與 production-lock 優先原件復用，沒有自動取得修改權。 |
| packet／lineage／canonical 連接 | web-session 與 delivery 各 source/test 是 **X** 本次唯一 allowlist。X 明文不做 native schedule／Drive／request-grant／canonical 啟用。**要等 X 完整收件並封 post-X bytes** 才能改這兩檔；保其每群 fresh、真 K ownership、typed cause、own cleanup、cap 與 historical context。不得把本草案塞進 X 首票或平行寫同檔。 |
| 真採用入口 | `run-podcast-inbox-job.mjs` 是明確外檔；需要同 lineage consumer 前置與正常 role，原六檔未授。Root 須決定具名交接到原 consumer 與其既有 test；不得另寫 shadow inbox、直接 copy raw3 或自建 canonical writer。delivery 優先沿原 API，不為 grant 另複製一套採用。 |
| 原 headless transport | 未證 C08 public port，不能在本草案猜 new file/flag/API/credential。先交精確 provider 缺項；未具備就不能派可宣稱閉環的 source 票。 |

現在可獨立核需求／provider metadata；**不能在 M/X 未收件前派重疊 source**。Root 收件後再封唯一 actual candidate、必要 allowlist、normal proof、預算與原 Pi review；本草案不代裁定任何新 round。

## Done／拒收／保全

後續若獲授權，須有真 native request→先取得 P3 grant→才開始原生寫稿的順序原件、全域跨集及本機／native 雙 OS 競爭只有一 writer、BUSY 的零模型 counter；crash/unknown／錯 packet／foreign release／換 session／重送不重買、exact-parent r1與 r2 拒絕原件。正常件須同 packet 全 source readback→真 raw3→同 authority/context/reservation/receipt 驗回→原 inbox 交易／互審／canonical consumer，逐段保存輸入／輸出／owner／PID／時間／bytes/SHA/inode／真回值。schedule 與手機可讀可回覆須有原生收據；不能拿 local fixture、prompt 自述或 app Drive 成功代替 global grant／provider／canonical 接通。

本人採用仍循原案：施工期真本人原通道，日常 Claude 內 human-confirm 的 server 可驗回執仍是另一個已列缺口，不由 writer grant 代簽。完整 recording-ready／Notion 同頁讀回／原92與43rows／同版CI／native/formal等門不縮。

缺 global owner／provider／consumer 任一段即具名 WAITING，不增模型工作、不啟 canonical。拒收 actor override、翻 binding flag、新 authority、覆舊 source/證據、把後置 r0 reservation 說成前置 grant。rollback 只不採新候選；既有 packets、reservation/context/raw/derived/journal、鎖與 unknown/負件全部保留，不按時間刪鎖、不 reset cap、不碰已錄集。

本輪 0產品修改／0測試或probe／0模型或遠端。codebase-memory generation 2026-10-07 的 coverage 對此 RootR2 路徑為 outside_project，故採上述有限 direct-source fallback，未 reindex、未對全 repo 宣稱不存在。共享 revision89/check PASS；必要 pins 隨附，未讀任何 credential 值。
