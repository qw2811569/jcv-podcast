# P3 腳本、程式與 Claude 桌面協作契約

狀態：`DESIGN_READY_FOR_ROOT_REVIEW`。這輪完成既有能力追查與可派工契約；桌面原生接線、手機操作與正式製作均未驗收。

## 結論與固定界線

最終日常入口應由 Claude 桌面承接主持人的兩句口令與內容討論；程式負責取料、版本、接續、檢查、採用與交付。開發代理可暫代操作，但不得成為每集必需的人工搬檔員。腳本／Skill 說明方法與交付格式，不能代替程式權限與真收據。

本輪候選來源為 `/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022`、HEAD `ee1f967dab3a0c369d6616fac52178a30d437eaf`；開發 host 為 `jcv-code-dev`，共用環境 revision 84、check `PASS`。只讀候選程式與原規範，文件寫入本目錄；未操作 VM、模型、Notion、正式資料或已錄稿。來源雜湊見 [source-proof.json](source-proof.json)。

- 現行 `cowork-workflow.md` 開頭與 `.claude/skills/podcast-episode/SKILL.md` 仍指定 **Claude Code CLI 主筆、Cowork 排程只讀**。使用者此次要求形成後續桌面版本的目標；不能僅修改文字就讓當前 frozen tree 同時多一位 writer。
- 已有 B 臂真原件收件、正常 A 稿捕捉、候選互審、雙 gate、本人選稿、受控採用及 Notion 全文讀回程式。應接好既有 producer／consumer，不另做平行的內容後端。
- 現有 flow、intake、consumer、review tick、Skill 與 export 契約多處硬綁 `ep65`／`2026-10-21`／`wed`。桌面常態使用需要另版的集號契約；不以改日期、偽造 registry 或刪停止檔重開 EP65。
- [原生展示 Artifact](https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC) 已有 private Version 1 發布與 bytes 讀回收據；`nativeViewerBrowserTested=false`。其按鈕只改展示狀態。這份 native 發布證據不含 runtime、登入、收件、採用或手機實測。
- O3 的 A/B 獨立研究輸入是後續版本。現有 A 捕正常 author 原件、B 收 app 原件的路徑保留；不得移動目前 CI 凍結版或用換包重置額度。

## 三方如何配合

| 層次 | 主責與產物 | 不可代行的責任 |
|---|---|---|
| 腳本與 Skill | repo canonical 定研究、口吻、三段稿、自審與原件格式；包內方法 snapshots／references 綁同一版。桌面使用已安裝且驗明版本的 Skill。 | Skill 存在、模板填齊或自述 PASS 不等於檢查／內容審核完成。 |
| 程式 | 收來源與日期、核 bytes/SHA、前集承諾與事件差分、凍結原料、工作狀態、重送去重、修訂限額、真 gate、本人 nonce、採用交易、Notion 讀回及錄後保護。 | 不憑關鍵字宣告訂單確定，不自行改已採用產業論點，不替主持人填交易、選稿或發布。 |
| Claude 桌面 | 讀真原件、補讀 PDF／官方資料、提出可反駁主張、比較候補與現金、解釋技術／訂單到營收獲利的傳導；在授權題目內整稿、標題敘述、自審、回應具體反證；用白話解釋卡點與下一步。 | 不把可見預覽當原 bytes，不代算不可驗 hash，不假裝跑 CLI，不代簽獨立 reviewer，不取得正式 writer 憑證或替本人確認。 |
| 主持人 | 確認真交易與持倉事實、提出編輯偏好、以當版兩鍵選稿、實際錄音、確認錄完、逐次決定對外發布；一次完成帳號／資料夾授權。 | 不長期負責每集複製、上傳、比 SHA、跑 checker、重送已交件或判斷哪個機械步驟可續。 |

選題責任要分開：桌面可參與新研究與節目主張選擇，承接當季課綱與原件，提出維持、修正或撤回的理由；未播課題真需變更時先修上游再寫稿。正式 research-mainline 選股的兩份獨立 memo、issuance、交易事實與採用權限沿原 policy，不能因桌面加入而與節目 A/B 共用其中一方的結論。

## 已存在的程式接續鏈

以下是**目前候選版本的真入口**，供 operator／後續 adapter 呼叫。`ROOT` 是該入口已核定的 `podcast/` physical path；凍結包、SHA、Skill、host 與維護 reference 來自真設定，不以示例值實跑。現版 EP65 只供唯讀查證，mutation 指令不能對已錄 EP65 執行。

| 步驟 | 真入口與回執 | 程式已能做什麼／界線 |
|---|---|---|
| 查現況 | `node podcast/tools/ep65-flow.mjs status --root ROOT`；`data/ep65-flow/{config,state}.json` | 回候選全文、前版、diff、checks、selection、缺件、`appIntake` capability；snapshot 固定 `recordingReady:false`、`publicationAllowed:false`。未初始化回明確三項缺件。 |
| 比較意圖 | `prearm`／`prearm-status`；`data/ep65-flow/prearm.json` | T−1 只登記比較意圖；正常 delivery 在錄完保護之後停止自動採用 A。不是建立真包或啟動作者。 |
| 凍結包與設定 | `init --root ROOT --package-directory RUN --package-sha SHA --skill-sha SKILL_SHA --operator-config CONFIG` | 每次 load 重驗 `ep65-package-proof.py`、native chain 與方法；config 初次固定。`writer`、`consumer`、`appIntake` 要首次合法配置，不能 null-init 後偷改。 |
| A 原稿 | `capture-author --root ROOT --revision 0`；`author-capture/`、`author-receipts/` | 只捕 `data/author-jobs/ep65/latest.json` 與 current staged 真原件，同包 brief／輸出 SHA 全驗；同版 NOOP，不重叫 author、不重置本人 r1。 |
| B 三原件 | `ep65-app-intake.py prepare` → `receive` → `ep65-flow.mjs register --candidate MANIFEST` | 保存 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md` 與 submission 原 bytes，r0→r1 一次；回 `RECEIVED_UNREVIEWED`，不是可錄。 |
| 可信線上收件 | `ep65-flow-adapter.mjs --root ROOT` 的 stdin/stdout v1；operation `receive_app_candidate` | 已有 `ep65-app-receive.mjs` 在 flow lock 內呼叫同一 Python prepare→receive→register；回傳原件 hash、subject、收據。P2 server 必須先驗 SSO／Origin／CSRF，server 才設可信 env／actor；body 不能自封身份。 |
| 候選互審與 gate | 正常 `run-podcast-delivery-job.mjs` → `runEp65CandidateReviewTick`；`prepare-workspace`／`gate --arm A\|B` | 既有 tick 依當版 self-review、在場子程序與已用輪次續接原 reviewer；真互審後用原 style＋完整 `check-recording-ready.mjs` 寫 `gates/<arm>/<run>/receipt.json`。不接受外送 PASS JSON。 |
| 本人選稿 | operation `propose_selection` → `confirm_selection` | 兩稿皆當版真 gate 才能提案；五分鐘 actor／subject／payload 綁定的單次 nonce。換稿、focus 或重出卡使舊 gate／nonce／selection 失效。 |
| 真採用 | 明配 consumer 的本人確認可自動接 `adoptCandidateTransaction`；operator 另有 `adoption-plan`／`adopt-selection`／`rollback-adoption` | flow lock＋production lock＋guard 下，用原 `adoptDelivery` 採用 canonical、staged 與雙審證據；root 完整錄前 gate 紅就回退。`adoption-current.json` 是 ADOPTED／ROLLED_BACK／RECOVERY_REQUIRED 的權威之一。未明配回 `NOT_ADOPTED`。 |
| Notion | adapter `deliverSelectedResponse` → `completeSelectionNotion` → `syncNotion` → 既有 `syncRecordingNotion` | 本人確認且 ADOPTED 後，離開 flow lock 再進既有同步；當版採用、canonical exact、root READY、writer host 授權及遠端全文讀回均要通過。回 `notion.status:DELIVERED`、URL、readback SHA／時間，失敗不推翻已採用事實。 |

手動收件的實際參數如下；這些應封裝給程式，不能成為主持人的每集操作手冊：

```bash
python3 podcast/tools/ep65-app-intake.py prepare --package-dir RUN --package-sha SHA --skill-zip SKILL_ZIP --skill-sha SKILL_SHA --submission-dir ORIGINALS --revision 0 --app-session-url REAL_CHAT_URL --visible-model VISIBLE_MODEL --exported-at REAL_ISO_TIME
python3 podcast/tools/ep65-app-intake.py receive --package-dir RUN --package-sha SHA --skill-zip SKILL_ZIP --skill-sha SKILL_SHA --submission-dir ORIGINALS --output-root INTAKE
node podcast/tools/ep65-flow.mjs register --root ROOT --candidate INTAKE/r0/manifest.json
```

線上收件 input 既有固定欄位為 `revision,expectedRevision,expectedContentSha,packageSha,idempotencyKey,appSessionUrl,visibleModel,exportedAt,draftBase64,titleBase64,selfReviewBase64`。程式已驗 strict Base64、UTF-8、容量、r1 的 current parent 與同包身份。它仍把平台來源標為 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；session URL／可見模型自述不是獨立原生執行證明。

正常 delivery CLI 只接受 `--check`／`--repair`，不是任意 `--root` 的遠端 dispatch API；正式 executable 由同版 release 決定。author trigger 在 `SELF_REVIEWED_DRAFT`／同版 NOOP 後立即接 delivery；原十分鐘 tick 作 retry。桌面交件不能另建立無限重叫模型的巡查器。

## 桌面通道的可用設計

第一個交付是本帳號的原生 capability receipt，再確定一條可支援的通道。產品文件不能取代本帳號、app 版本、計畫、組織設定及工具權限實測。

1. **優先驗桌面已授權資料夾**：程式把同版 frozen package／必要原件送到一個專用交換區，桌面只讀該版原料並在隔離 outbox 留三原件與完成清單；傳輸程式收原 bytes 後呼叫現有 intake。桌面看不到正式 canonical、憑證或 writer 目錄。Mac 交換區與 VM `ROOT` 是兩個 host，必須以已驗的 transport receipt 連接，不能拿同名路徑當共享磁碟。
2. **帳號有已驗 connector 時**：只暴露讀 frozen package、讀 status、提交三原件／補讀請求等窄工具；沿既有 P2 身份／P3 consumer，不另開匿名 HTTP writer。Artifact 若可使用該 connector，可作桌面視圖；手機本人確認仍要實測原 actor／nonce 鏈，不能借模型 tool call 代按。
3. **啟動方式須原生證明**：可沿帳號已具備的口令、固定 project／Skill、原生 scheduled task 等入口驗工作接續。尚無證據證明「VM 程式可用外部 API 任意啟動該桌面 session」；不編造 Anthropic API。若現帳號缺這種啟動能力，採已驗口令／原生排程與程式收件即可，狀態須分開顯示「待桌面開始」與「程式失敗」。
4. **每集交付免搬檔**：一次設定後，以新未錄集連續跑兩次資料交接；主持人只下口令、討論內容、確認事實與選稿。若仍要每集下載 zip、上傳三檔或複製 JSON 才能續接，桌面常態可用驗收不通過。暫時人工救援要有明確救援收據，不能升格為 Done。

官方資料現列：桌面可透過已授權 folder 讀寫；本機檔案與 local connector 需要該桌面 app 開啟，跨裝置續接也受這個條件限制。官方亦說功能正逐步推出，不能套用舊 Cowork sandbox 快照。[Cowork 入門](https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork)、[各裝置能力](https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile)。

官方 Skills 安裝走帳號 `Customize > Skills` 的 Skill package；本 repo 的 `.claude/skills/` 檔案不能單獨證明桌面帳號已安裝或會觸發。[Skills 使用方式](https://support.claude.com/en/articles/12512180-use-skills-in-claude)。

官方 Artifact 支援已連 app／custom connector，但需帳號工具授權；每動作都需批准的 connector tool 不能用於 Artifact。該功能頁明列 web／desktop，手機不從桌面支援推定；展示 HTML 的 fetch、localStorage 或按鈕數量也不構成這種能力。[Artifact 工具與 connector](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them)。

## 身份、版本與錄完保護

全鏈身份至少包含 `episode/air_date/slot, packageSha, method/SkillSha, arm, revision, parentSubjectSha, contentSha`；採用再綁 peer subject、雙 gate receipt、本人 actor／nonce、完整 canonical preimage。O3 輸入解耦後再加獨立的研究輸入身份；兩臂不能以相同結論代替獨立研究。

- 題目與新證據的討論先產補讀／上游修訂請求。來源尚未合法納入同包時，桌面不悄悄改數字；新來源使既有 gate／nonce／selection 失效，也不增加全文修訂額度。
- 手機編修稿與標題／自審合計仍 r0→r1 一次；本人編修說明不冒稱模型自審。換 session、換 project、重新上傳、換包或再起稿都不重置輪次。
- `recording-binding.json`、`cowork/recording-completed.json`、registry 與既有 writer／transaction 的保護優先。`RECORDED_PROTECTED` 與歷史 REVIEWING 分開顯示。已錄 EP65 只做唯讀回歸；沒有 binding 不能倒填已音檔綁定或已發布。
- 收到「錄完了，該收尾」先綁本集真音檔；binding 已存在只准 `--verify`。漂移停止，不改稿後重綁。錄後轉最終逐字稿、圖卡、shorts 與 handoff；`recording-ready`、`release-ready`、`published` 各有出口。

## 斷線、重試與額度

| 情況 | 恢復規則／顯示 | 不通過的行為 |
|---|---|---|
| 桌面關閉／本機 folder 失聯 | 保留 package／subject／原件；顯示待桌面連線。連回後讀真狀態及完成清單，再續未完成步驟。 | 重抓另一包、重新 r0、每 tick 多啟一個作者。 |
| 收件回應遺失 | 同 actor＋同 request digest／idempotency key、同來源／config/state preimage 的合法重送沿原收據；現有 intake exact 重送為 NOOP。 | 內容不同沿同 key、換 key重置額度、把 `uploaded:null` 說成沒寫。 |
| `.writer`／guard／子程序仍在 | 持久保留 protocol／owner／done；同身份有界續接。活子程序走 `REVIEW_PROCESS_WAITING`，下一 tick 查。未知 pending／state 已提交而 done 未完成需保留診斷。 | 按 PID、mtime 或年齡刪鎖；聲稱現有 lock 是通用 crash recovery。 |
| 採用部分失敗／外來修改 | 既有完整備份與全組 preimage 先驗；可安全恢復才回退。外來修改或備份不符保留 guard，`RECOVERY_REQUIRED` 交 owner。 | 回退蓋掉本人後改的稿、只回退半組、移除保護檔強行綠燈。 |
| 採用成功、Notion 回應失敗 | 顯示 ADOPTED／Notion FAILED 分別狀態；合法同版重送接既有 sync／讀回，不重採用、不重產稿。 | HTTP 200 或 page URL 就稱全文已交付；模型／connector直寫集數頁。 |
| 額度、超時或第二次修稿 | 顯示該臂已用／剩餘與確切等待原因；可取得 usage 記實值，未知記 unknown。沿原輪次停點，具體缺件交 owner。 | 新任務名、新稿、第三條 deadline 產稿路徑或換包另開預算。 |

既有 `ep65-distribution.py` 已可 configure／prepare／upload，並做 exact bundle、固定目的地及 remote bytes 校驗；其 live 回傳仍為 `UNATTESTED_*`、`live_verified:false`。它可成為後續 transport 的基礎，不能把設定成功或該回傳當作本帳號 Drive／桌面已連通。桌面路線仍須 native 讀取、原件回寫及重收證據。

## 可派工施工單

這些是後續新版本的精確責任與檔案清單，尚未改 producer。`DT0→DT1/DT2→DT3→DT4→DT5`；DT6 可與 DT2 平行，DT7 在最終 tree 合流。Root 為整合與收據唯一簽收人；Pi／Claude 按原分工獨立審，不以派工完成當產品完成。

| ID／owner／依賴 | 精確檔案與交付 | 正例／反例與 Done |
|---|---|---|
| DT0 桌面能力；桌面接線 Codex＋主持人帳號 owner；無程式前置 | 本目錄 `native-capabilities.json`、`native-capabilities.md`（待產）；核 OS／app版本／帳號計畫／session模式／Skill／folder／connector／Artifact工具清單與原生收據；不收憑證。 | 真桌面讀一個隔離 nonce 檔、真寫另一個 nonce 檔，program讀回 bytes；重新連線再讀。未授權 folder、關閉 app／撤權拒絕，正式樹不變。Done 是選定一條真支援通道與讀寫收據；僅官方文件／CLI缺工具／mock退件。 |
| DT1 集號與兩臂身份；P3 flow工程 owner；DT0輸入＋root核定新未錄集 | 新增 `podcast/tools/lib/comparison-episode-contract.mjs` 及 `.test.mjs`；調整既有 `ep65-flow.mjs`、`ep65-app-intake.py`、`ep65-app-receive.mjs`、`ep65-package-proof.py`、`ep65-candidate-consumer.mjs`、`ep65-candidate-review.mjs`、`ep65-selection-delivery.mjs` 與各原測試；export模板 `podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py` 由同owner明列是否改版。 | 新未錄集照真 registry／slot／method初始化；EP65 v1保留唯讀相容。跨集／錯日／錯型／錯parent／已錄／首次config不齊均拒絕；不把替換所有ep65字串當泛化。Done 含精確向後相容與負例，原freeze不變。 |
| DT2 桌面主筆／Skill；內容與桌面owner；DT0、可與DT1平行 | 後續版 `podcast/cowork-workflow.md`、`podcast/editorial-method.md`、`podcast/EPISODE-PLAYBOOK.md`、`.claude/skills/podcast-episode/SKILL.md`、`.agents/skills/podcast-episode/SKILL.md`；新 `podcast/skills/desktop-writer/SKILL.md`、`references/source-manifest.json`、`references/delivery-contract.md` 與封包builder `podcast/tools/build-desktop-writer-skill.py`／相應測試。 | 兩句口令判當集，桌面真讀包、自審、交三原件；來源不足回具體缺口。未安裝Skill、舊版references、看不到bytes卻填hash、author與桌面雙寫、借新session第二修稿均退件。Done 含帳號安裝版本讀回與原生觸發；repo文件存在不算。 |
| DT3 自動交件通道；P3 transport owner；DT0選路＋DT1/DT2 | 新 `podcast/tools/podcast-desktop-transport.mjs`、`.test.mjs`、`podcast/tools/podcast-desktop-transport-config.schema.json`；沿既有 `ep65-distribution.py`、`ep65-app-receive.mjs`、`ep65-flow-adapter.mjs` 及原測試；host-local設定不進git。需要P2接線時只用原owner已批准adapter，精確P2差分由該owner另交，P3不改外部checkout。 | 發送同包一次，桌面outbox三原件完成後自動進原intake；重連／重送不重開r0。半檔、壞UTF-8、錯actor／Origin／CSRF、任意path／root／script、錯包、第二r1、異key重送均擋。Done 是兩集連續不人工複製上傳且有端到端收據。 |
| DT4 當版接續／額度／卡點；P3 orchestration owner；DT3 | `podcast/tools/run-podcast-delivery-job.mjs`、`ep65-candidate-review.mjs`、`ep65-writer-lock.mjs`、`podcast-recording-deadline.mjs`、`report-podcast-production-cost.mjs`、`lib/production-ops-projection.mjs` 與各既有測試；deadline與O1 owner共用一份差分，不雙改。 | 桌面交件後原tick接真review/gate；待B／待本人／已採用／Notion失敗各自續接。deadline不得生第三稿；斷線／busy／活子程序／額度耗盡不多呼叫。Done 含原身份重試、未知費用顯示、普通排程一次真接續與負收據。 |
| DT5 桌面與手機採用／錄後；P3驗收owner＋P2原owner；DT4及同版CI | `ep65-flow-adapter.mjs`、`ep65-selection-delivery.mjs`、`ep65-candidate-consumer.mjs`、`lib/notion-recording-delivery.mjs`、`lib/recording-state.mjs`、`bind-recording.mjs` 及原測試；本目錄 `native-acceptance.md`、`native-acceptance.json`（待產）。 | 真桌面起稿→程式收件→真雙review/gate→本人真手機選稿→採用→隔離Notion全文→實音檔binding／verify→錄後。nonce過期／重點／採用漂移／Notion斷線／已錄再編修均負驗；真人按鍵不可由fixture代替。Done 含設備原生讀寫、P2身份、bytes與protected SHA、staging停服／TERMINATED。 |
| DT6 O3獨立研究輸入；研究owner＋flow proof owner；DT0，另版 | 新 `podcast/tools/lib/comparison-research-input.mjs`、`.test.mjs`；既有 `prepare-cowork-materials.mjs`、`prepare-shared-research.mjs`、`ep65-package-proof.py`、`ep65-app-intake.py`、Skill builder及proof測試；未改現在freeze。 | 共同原件／可重算事實先凍結，A/B各自消費且不讀對方稿或研究結論；新來源使舊gate失效。不同包假同包、方法漂移、換包重置額度、共用正式選股memo均退件。Done 含同版原料雙臂真輸出與proof，不把並行時間加總成節省。 |
| DT7 合版與關帳；root；全部對應施工項 | `.github/workflows/podcast-ci.yml`、`deploy/vm-runtime-manifest.json` 由root單一整合；原construction plan的C1/D1/D2/Z0 ledger與本目錄收據連結，不平行另立完成率。 | exact final tree一次完整required CI→同artifact staging桌面/手機→正式已授權窗→自然接續。不同tree綠燈拼接、舊CI升格、demo冒runtime、正式npm/build/test或測試VM留開退件。Done 分別簽工程、CI、staging、native、當集可錄、錄後可發布；任一缺件具名等待。 |

回退共同原則：各工單只撤自己的新設定／adapter release，保留候選、原始三件、submission、方法、額度、鎖與既有稿件；不得把服務切回不相容的舊 mkdir-lock 版本後刪持久 `.writer`。未具體通過 DT0 的 native 通道不進正式部署。

## 原生驗收必填項

- [ ] 記錄桌面app／OS／帳號功能、project、已啟用Skill版本與交換區真physical path；只放非秘密讀回。
- [ ] 真桌面讀同包至少一份原件與PDF原頁，正確說出日期／數字／限制；原生產三檔，program核完整bytes，不以畫面copy代替。
- [ ] 程式收件、review、gate與nonce全鏈對同subject；桌面能說明「卡哪一步、誰接、下一合法動作」，主持人無需跑命令。
- [ ] 本人手機登入、讀兩份全文／diff、看1080與240預覽、做一次修訂、兩鍵選稿；真actor、nonce、重點去重、超時與撤權均留原生收據。
- [ ] 採用後canonical／staged／雙review exact；Notion逐段全文與順序／標題／集號讀回，不以頁面建立成功代替。
- [ ] 關桌面／斷網／傳半檔／response遺失／busy各一例；重啟後同原件、subject、r1用量、採用事實與鎖保全，沒有重生作者或第三稿。
- [ ] 真音檔綁定後桌面、HTTP、operator、tick、deadline均阻止錄前重寫；發布另收本人當次決定與公開證據。
- [ ] staging同版驗收後停P3測試服務、收VM `TERMINATED`與其他repo保全；正式另依D2完成，native部署成功不冒稱今天稿件可錄。

本輪未執行上述native驗收，所有checkbox保持未勾。本帳號桌面app／Skill安裝／folder掛載／connector工具與權限、原生啟動方式、手機Artifact連線及兩集免搬檔交付，都是未驗項；不能以開發CLI、官方功能頁或展示Artifact補簽。

## 來源與追查完整性

來源行號只作這次固定版本的審查定位，不是新增canonical規則：

| 來源 | 本輪直接核對的證據 |
|---|---|
| `podcast/cowork-workflow.md` 開頭與「Cowork 每次怎麼做」；`.claude/skills/podcast-episode/SKILL.md` 13–35；`editorial-method.md` 27–29 | 現行主筆／排程角色、語意與機械責任、兩句口令與方法權威。 |
| `ep65-flow.mjs` 92–158、284–348、401–405、446–470、723–968、970–1047 | EP65硬身份、同包proof、capture、snapshot、修訂、雙gate、本人nonce／採用／Notion。 |
| `ep65-app-intake.py` 129–213、242–367；`ep65-app-receive.mjs` 25–117 | Skill方法比對、三原件／r1 lineage、自述來源、既有可信HTTP收件與不可變收據。 |
| `run-podcast-delivery-job.mjs` 269–337、925–945；`ep65-candidate-review.mjs` 168–249；`podcast-friday-author-trigger.sh` 23–35 | 已錄優先、正常tick捕A並續候選review／gate、CLI真參數、原即時接續與retry。 |
| `ep65-candidate-consumer.mjs` 55–59、96–179、183–208；`ep65-selection-delivery.mjs` 33–56；`ep65-writer-lock.mjs` 37–107 | 採用／回退／錄完保護、Notion自動讀回接線、有限同身份lock恢復。 |
| `ep65-distribution.py` 159–169、247–281、359–405 | exact凍結包傳輸骨架、未attest/live未驗與不確定遠端寫入。 |
| `podcast/review/workflow-optimization-2026-10-23/recommendations.md` O3；`docs/superpowers/plans/2026-10-20-p3-completion.md` A2／D1／D2／D3 | 不重複平台、原生收件先驗、另版輸入解耦與原施工驗收DAG。 |
| `product-walkthrough-2026-10-23/how-to-use.md`；`root-native-publication-acceptance.json` | 展示用途與private V1 native bytes收據的實際界線。 |

已先用 `codebase-memory` Verify 路徑：`list_projects`／`index_status`／schema／EP65 symbol searches，並對17條來源及相關scope跑 `check_index_coverage`。圖譜 generation `2026-10-07T03:37:38Z`；EP65 tools與`.claude` excluded，其他規範metadata_changed／not_tracked，候選worktree未獨立indexed。因此本報告材料主張全部回到指定候選或main-local的原碼／文件讀取，不把空圖譜當不存在能力的證據；沒有重建巨大snapshot。
