# C05／C06：三個既有 consumer 的序列接線工單

狀態：**EXECUTE_IMPLEMENTATION_NOW**。你現在是單一 Codex Cloud 工程 owner，立即執行以下六檔有界程式實作與直測；不是寫計畫或再派工。root已核完整遠端pin。本票合併C05-L1/C06-L1/C06-L2，禁止你另叫模型或派下游agent。

## 來源與開工條件

- `SOURCE_BASE_SHA=ec73290ba667d5dfaa6628ea28c4aaa46f10b555`。此完整SHA已由root實際push；本票prompt由controller傳入，不要求工單自己位於其自指commit。branch `p3/system-completion-20261023`；既有已驗 native env `6ad1968ccfd48191988f35f28ba7b8a8`，本次未查環境或啟動 CLI。
- root 已回報 accepted C03 窄 source commit `a39a8dca5592ffdce754f7662ac97a8fda86f8f8`（未宣稱 live）；下面列實讀當下 source SHA。此短 SHA 只作依賴背景，不能取代 root 待填的完整 40hex base。不得從 launcher、本機 HEAD 或最新 branch 猜 base。
- 必讀 `desktop/C05-C06-current-consumer-audit.md/json`（相對本目錄上一層）；JSON SHA `f53f6a4b826044ce1a94e5881b8acc88563d06e53ab6181c61bd026df4ab3352`，包含兩個舊盤點 probe 的完整 source/stdout。那些 probe 沒有跑 production brief checker，不能代替本票驗收。
- 開工先讀 repo AGENTS／共用 context 並 check PASS、INDEX／podcast INDEX／當集原 brief，再定位既有 workflow／editorial-method／playbook／transcript 與策略權威。不得操作外部 P1/P2 checkout、VM、Notion、正式資料或通訊。
- root 已在 preflight 與本檔填完整 base，並確認已 push；Cloud 起始 source 必須等於該 pin，且 accepted C03 來源完整。若branch pointer前移，僅允許先把乾淨Cloud工作樹定位到指定完整SHA，記錄實際checkout和tree；不得改用新head猜基準。指定commit無法取回或有他人dirty，留BASE_PIN_MISMATCH停止。Cloud branch名稱work可接受，完整commit/tree必須吻合。
- 正式 EP66 身分來自保存的 native packet（2026-10-23／fri／in_production），不是 integration active EP62 或 main active EP64。root 必須指定下一個未播的 curriculum air_date／week 與 current registry receipt；不得自行猜下一集號。研究接線可以用明標 synthetic 的未播週 fixture，不能把 fixture 當採用決議。

## 單一 owner／精確 ownership

你是唯一的這張 Cloud 工程 owner，但不是唯一在 codebase 工作的人。不要 revert 他人、覆寫 dirty 檔或接管其他票。共用 `build-cowork-brief.mjs` 必須由你 **依 C05-L1 → C06-L1 → C06-L2 序列** 修改、逐段保存差異及測試結果；禁止分給同時改 builder 的多條對話。

| 可修改檔 | 限定責任 |
| --- | --- |
| `podcast/tools/build-cowork-brief.mjs` | 僅 `resolveQ4WeekAdoption`／`resolveIndustryInputs` 對應週次採用、`currentResearchReceipts` 既有 strategy adapter、既有 prior-review/debt input binding 與必要同檔小函式。不得重寫其餘 producer／gate。 |
| `podcast/tools/check-industry-q4-due.mjs` | 沿既有 T−1 checker 接同一週次判準；不加 timer、服務或另一判準。 |
| `podcast/tools/industry-q4-binding.test.mjs` | 上述週次判準的真 resolver／checker／CLI 正反例。 |
| `podcast/tools/build-cowork-brief.test.mjs` | 三段橋接到真 builder／checker／author context 的 fixture 與反例；保留歷史測試。 |
| `podcast/tools/run-podcast-author-job.mjs` | 僅既有 `ensurePublicContext` 的 receipt identity／retry／refresh 判別及同責任小函式。不得改模型預算、attempt/window 計算或其他 scope guard。 |
| `podcast/tools/run-podcast-author-job.test.mjs` | 真 author orchestration 的 capture/model spies、缺件與 retry/window 行為。 |

**只有以上六檔可出現在 code diff。** `check-cowork-brief.mjs`、`lib/podcast-author-context.mjs`、schema/vendor validator、策略／lineage／Friday authority／transcript authority、`public-release-context.py` 及所有正式 policy/data 都唯讀。既有 authorContext 已能傳遞 contract 語意，不改它另造 projection。若真 production 接線需要第七檔或 helper、新 flag 的呼叫端、schema／handoff／connector，交具名 `REMAINING_GLUE <file:symbol>` 設計與負例，由 root 決定；不得偷擴 ownership，也不得只有新 helper/未呼叫入口就宣稱已接。

禁止新研究平台、選股器、排程器、debt service/ledger、手動逐集上傳流程；不改 voice、cost、C02 日曆碼／發行、C08、Permit、SOURCE28、B3native 或 U27 的 Claude web connector。不得改任何 v1/v2/v3 policy、strategy 門檻／窗口／評分或本人 ruling。U27 仍以 Claude web 為主要入口，本票只修其共用資料 consumer，不能添桌面／Mac folder 前置門檻。

## 共同日期、權威與保全規則

1. 每個選定 ref 綁 exact episode、registry air_date／selection_date、source path／SHA／bytes、來源時間與 evidence kind；日期要可解析、不能晚於消費截點。區分資料日、取得日、研究日、公告日與預定窗口，不以系統今天替代全部欄位。T−1 只能接受當時已存在的結果，不用錄音日結果回填昨天。
2. W04／已播 W05–W07、所有已錄／已發布資料與 source-freeze／method snapshot 保持原 bytes。新 reader 不把新 freshness 要求回套到 frozen 歷史讀回；既有 bound source 的 exact SHA 仍是原權威。原 4 日動能、45 日 chain、IMAP ready/deferred、selected actual、R056 等判準皆不改。
3. EP65 已錄／已發布保護沿真 marker／registry 契約；`recording-completed.json` 存在但沒有 recording-binding 時也要保護。測真 author consumer，model spawn/capture spy 0、原 state/marker/freeze SHA 不變。不得刪 marker、補造 binding／actual 或靠放寬 EP65 guard 開新集。
4. 不刪鎖、不重設 model usage／attempt／retry，不藉接線增加模型輪數。所有測試使用新 `/tmp` fixture；模型、RSS／公開頁 capture、FinMind、官方行情、SSH／通知 transport 在 I/O 邊界 stub/deny 並記次數，實際外部請求必為 0。不可 stub 掉被驗的 builder／checker／strategy authority／author consumer。
5. 接受的 C03/O2 raw→event 語意綁定、`research-news/v1` envelope、完整 context refs、兩市場材料分支及 recorded 保護不得回歸。不要再執行封版 C03 獨立 probe，也不覆寫其 RED／正向 fixture 收據；本票沿真既有 full fixture，不能重犯漏 material 分支後刪 context refs 來湊綠。

## 序列 1：C05-L1 前向週次採用與到期檢查

現在 `resolveQ4WeekAdoption` 對 W04 有 result/date/ranking/三把尺/獨立反方檢查；W05+ 只允許 provisional，`currentRulers:null`。`resolveIndustryInputs` 與 T−1 checker 只會讀 W04 result。工程改動是讓 **下一個未播週** 依既有結果形狀取到該週已審結果，由 builder 與 checker 共用；保留 W04 的原路徑與相同結果。

- 先定位既有每週資料可支持的 result locator、due、week/sector 與源 refs；沿 W04 `as_of/decision/ranking/researcher/cross_model_review/valuation_three_rulers` 原意建立前向相容讀法。可在 synthetic fixture 表達新的週次 binding，不能修改真課表、series-state、Q4 JSON 或捏造 adopted 內容。
- root 另提供／核可真同週機會比較、不同研究者與反方採用、結果路徑與 source SHA。9/30 `as_of`／`cash_valid_through` 只能歷史背景，不產生本週順位或現金指令；不要自行發明 freshness 天數、排名規則或 owner 決議。
- **研究不得循環卡死**：未採用的研究可讀 provisional／既有材料，明示沒有 adopted priority／current rulers，允許研究產出同週結果；writing／錄音要提出「已採用」主張時才要求合法同週 adopted proof。不得要求第一次 research brief 已有它尚待產製的結論；IMAP deferred 不帶排名。更不能以取消 writing 證據門檻解除循環。
- T−1 走同一 resolver，依當週已宣告 due 與顯式 today，驗 registry identity／真日期；保留 W04 `2026-09-29(Tue)` 歷史與非適用分支。不加 scheduler、不借 post-close witness 冒 T−1。

正測：W04 原 frozen 結果/歷史 brief 一致；未播同週合法 adopted result／refs 由兩 phase 真 brief 到 author view；T−1 真 CLI 同判準；provisional 研究可進且 adoption 缺口可見；IMAP deferred 無排名。

反測：只改 adopted 旗標、舊 9/30 現金文字、錯 week/sector/date、未來資料、result/raw SHA drift、同作者自審都拿不到 writing 採用；T−1 不接受明日結果。缺採用只影響對應主張，不造成 research 的先有雞蛋門檻。已播／已錄／pending/actual 不回填。

## 序列 2：C06-L1 真 issuance 到既有 brief 的窄 adapter

`currentResearchReceipts` 現在只有 forecast 的 `selection_policy.hybrid_selection_authority.q1.issuance_ref` 宣告後才觸發。它要求 dated episode-local MAINLINE、每 role 一筆及 v1 mutual basename，與真 producer 不相容。只修此 adapter，**先用現有 `checkResearchMainlineStrategyState`／issuance validator／lineage／Friday authority 證明原來源關係**，不改這些權威來適應 adapter。

EP64 retained 原件：`podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/research-mainline-shadow-issuance.json`，9475 bytes、SHA `274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24`。它是 `research-mainline-shadow-issuance-v3`、strategy_id `research-mainline-shadow-v1`、selection_date `2026-10-16`、sequence 7、status FROZEN、**CASH 1 筆／STOCK 0**。execution 原定 10/19 開盤→10/23 收盤；settlement_ref 缺件不能倒推未發行，也不以 CASH 補出股票。原件有以下 9 refs，不是舊測試的五種唯一 role：

| role | canonical path | 原 SHA256 |
| --- | --- | --- |
| MAINLINE | `data/strategy-evaluation/research-mainline-shadow-v1.md` | `6072e81af63387ba71feaf4962d7998c26f1d0da7912ddfc7cab17729093f929` |
| UNIVERSE | `ep64/research-mainline-candidate-universe-2026-10-16.json` | `697756278f8d994b2a4c0b9d21354d0fbc25607ff78d9f39fa384acfc3d4388d` |
| CATALYST | `ep64/editorial-intake-sources/preclose/mops-conferences-sii-202610.json` | `a7d0a138d1603fff93bd1746586e9682ca86244f4beb01795e701922dc418f42` |
| CATALYST | `ep64/editorial-intake-sources/preclose/mops-conferences-otc-202610.json` | `58dcb677f431a9b55e9f4cb730fe57e33002afccf370917f1408d5e7ae6a6da3` |
| MARKET | `ep64/editorial-intake-sources/preclose/sector-board.preclose.json` | `0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6` |
| CODEX_MEMO | `ep64/research-mainline-codex-2026-10-16.md` | `e3e989caa2966d4d9157238e4ac827db91ef3afefa1430cc85a9d27d70d8c3f8` |
| CLAUDE_MEMO | `ep64/research-mainline-claude-2026-10-16.md` | `bfd5ca88b53eedf14d4b29e5558fbd2efc93f4af1edc9f889b7c0bd4c93466e1` |
| MUTUAL_REVIEW | `ep64/research-mainline-mutual-review-r2-2026-10-16.md` | `00b7ebacf38de3092c2cb7a9a3d36bd7060703eb345acc19aacbdb0de749d679` |
| CALENDAR | `ep64/research-mainline-trading-calendar-2026-10-16.json` | `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117` |

- 來源由保存 packet 映回 fixture 的 canonical podcast root，exact bytes 不改；global MAINLINE 只能是 existing strategy contract 允許的那一份，不能把 `data/**` 開成任意 allowlist。同 role 的兩個 CATALYST 必須都保留，去重用實際 role＋path／內容身分，不用 role 一筆限制抹掉來源。r2 必須對上原 proposal SHA／真正簽核關係，不只放寬檔名 regex。
- policy_ref v3、index entry、issuance SHA、universe、calendar、memo／review 身分均沿既有 validator，原 v2/v3 lineage 及 STOCK deep-dive membership 不變。CASH 是主動零檔，與缺 issuance、缺 settlement、process terminal 三者分開；無 issuance 保持 GAP 或既有已驗 terminal，不能猜 CASH／回退 scanner Q1／固定追蹤九檔。
- 10/23 臨時休市不授權本票改已發行 EP64 execution 或原 calendar bytes／SHA，不能改成 10/26、補假 row 或補報價。若既有 authority 因缺閉市採用／fencing 而無法合法讀回，交原具名錯誤及 C02 依賴，不在此票重寫 policy/日曆。
- 真資料正測不能只把 EP52 fixture 檔名改成通過。用 retained EP64 形狀／原 sources 串完整 normal financial/market/history context，以真 `buildCoworkBrief` → `check-cowork-brief` → `authorContext` 證明來源可達。check strategy 不可換成 `ok:true`。不足原件時列 `MISSING_RETAINED_SOURCE <path/SHA>`，不自簽合法。

正測：上述真 v3 CASH 九 refs 完整收綁到真 brief/checker/context，歷史 policy/readback 保持原義；另有合法 STOCK fixture 僅能取原 deep-dive 成員、v2/v3 合法 lineage 及歷史 brief 語意不變，current issue 與上一 Friday 母體分開。

反測：跨集／錯 selection_date、issuance_ref 或原 source SHA drift、錯 r2 proposal/signatures、calendar/index/policy lineage drift、合法 role 配任意路徑／symlink 都拒絕；不丟 CATALYST/MARKET/CALENDAR/r2 或縮回九檔來通過。缺 issuance 不變 CASH；缺 settlement 不擋對合法原 issued evidence 的 research 讀回，也不稱已結算。

## 序列 3：C06-L2 欠帳綁同一 brief；公開讀回標明新舊

既有 `resolvePriorActualTranscript`／parent Friday disposition／frozen calls 已有來源權威；本輪 `review/ep66-recording-2026-10-23/prior-debt.md` 是人工原件，SHA `ad45ab3477b5edae92cb2941f53f36b5366a2359dff10450d536096f55c462dd`，不是 machine-approved actual 或正式結算。現 `ensurePublicContext` 只憑 prior path/SHA 重用，沒有當輪 identity 檢查。

- 在既有 brief input registration 綁 root 指定的當集 previous-review/prior-debt 結果與它真 refs；來源 episode、evidence kind、研究日／cutoff、source SHA 與缺件處置須可追。research/writing 讀同一已綁版本，不另建 debt store。以現有 generic authorContext 真讀回證明可達；只加 prompt 提醒不算接線。
- canonical review locator、核可 receipt／metadata 若在現有資料中未有明確權威，請列出目前可用的確切檔／既有 entry point 與最小 binding 提案；root 需確認此人工稿如何成為被審來源。可以做好六檔內的 typed consumer/fixture，但不能自造 owner PASS、把 source-manifest 存在冒成內容簽核，或把未被 production 呼叫的 optional helper 簽為 Done。
- EP65 actual 缺件要顯式 GAP；DRAFT、RSS description、enclosure、Notion／staged 均只保留各自 evidence kind，不升為已說逐字／已校對。最近有 actual 的 Wednesday 可作 prior actual，**不能取代 previous Friday 原 calls/issuance 母體**；R056 publication-only covered、selected transcript 與 frozen snapshot 規則不改。禁止補造本人舊判斷／成交或將 pending 改完成。
- `ensurePublicContext` 使用既有 ep、attempt／合法 retry lineage、window 身分與 receipt 原 capture 時間。只有同 episode／同必需 window／相容 attempt 的 exact retry 可憑完好 ref 重用，明載是 reused 及原 checked/captured 時間，不把本次檢查 SHA 的時間當重新抓取。phase 改變不自動多抓一次；是否需新窗口按既有 window/phase 需求，不自行發明 TTL 或每日排程。
- 跨 episode/window、不可相容 attempt 或該輪明確要求新讀回時，走既有 publicContext capture；失敗保留 unavailable／stale 及原 receipt，不默默把舊 cache 說 fresh。不得因 capture 失敗重設 model budget／加模型重試或清歷史。對 freeze 後研究來源漂移仍拒；public metadata refresh 不能重選 actual、重綁 frozen source 或偷刷新已錄集。

正測：真既有已審欠帳／原 refs 在完整兩 phase builder/checker/context 可達；EP65 actual-missing／DRAFT-public-only 區隔；同 window exact retry 的 capture spy 不增加、model history／attempt 不重設；跨必需窗口新 capture 或顯式 stale/unavailable，原 capture 時間保留；model stub 指令可看見對應來源，沒有真模型。

反測：description/enclosure/Notion/staged 冒 actual、跨集欠帳、latest Wed 偷換 previous Fri、source-freeze 後 drift、舊 cache 冒當輪新讀均拒或精確降級；invalid receipt 不依名稱放行。記錄 public capture 與 model spies、state before/after SHA。已錄 EP65 stop marker 無 binding／published 仍 0 capture、0 model、0 state mutation。

## 驗證命令、交付與有限預算

Cloud 實作限一次；三段序列完成後，root／獨立 reviewer 作 **一次整包 review**。若有可定位 RED，最多 **一次整包 targeted fix**（不是三段各一輪）；收到精確反例才修。其後仍 RED 就保存反例與 named remaining，不再自派、不加迴圈、不拆新平台。controller已保留前次零diff原件，這是唯一一次修正派工；你須交真source diff/直接測試或具體阻擋，不把沒有差異當Done。不要再傳派工建議；不呼叫新的Cloud模型。

只跑 owned direct suites（可按新增 test-name-pattern 先定位，再完成這三份 direct suite；不得 full npm/CI）：

```sh
node --test podcast/tools/industry-q4-binding.test.mjs
node --test podcast/tools/build-cowork-brief.test.mjs
node --test podcast/tools/run-podcast-author-job.test.mjs
```

測試內必要真 CLI（均用獨立 scratch root、顯式日期，非正式 current root）：

```text
node podcast/tools/check-industry-q4-due.mjs --episode <fixture-ep> --today <fixture-T-1> --root <scratch>
node <copied-tools>/build-cowork-brief.mjs --episode <fixture-ep> --phase research --write --podcast-dir <scratch>
node <copied-tools>/build-cowork-brief.mjs --episode <fixture-ep> --phase research --check --podcast-dir <scratch>
# writing 同入口；authorContext 與 runAuthorJob 走真函式，capture/model/transport 只在 I/O 邊界 spy/stub。
```

若 import.meta 實體 root 影響 producer，按既有 full fixture 的方式做 byte-identical tools copy，不向真 root 落材料；不可刪 context refs、手造 checker 允許結果或 stub 被測 consumer。每一正反例保存實際 argv/exit/stdout/stderr、source/raw before/after pins、capture/model/upstream spy 及真返回內容；只有 schema pass、測試 exit 0 或 prompt 存在均不算行為證明。

Cloud 最終回報單一可回收完整 diff／commit（只六檔，不 merge/push/deploy），逐段結果、exact base/head/diff SHA、三份 direct suite 原 stdout/exit；fixture provenance 與未滿前提另列。測試收據可放 Cloud response／附件供 controller 收回，不增加第七個 code/report 檔。不得偽稱 native source 已擴充／正式 EP66 已錄好或欠帳已結清。

**Done 必須同時成立**：三個既有 production consumer 可達而非 helper-only；真 producer-shaped/CASH/r2、同週採用、欠帳／window 正反行為都有證據；W04/已播/EP65/frozen/C03 累積權威不回歸；六檔 scope、0真外請求／模型／正式寫入、own suites 通過，root/獨立 review 接受 exact diff。真同週採用原件或人工欠帳核可未提供時，可交工程 fixture 結果與精確未接點，狀態必為 bounded partial，不能簽「整包完成／正式可用」。

**Reject**：只改 prose／狀態、跳過真 checker、廣開 path/role、刪 refs、無 caller 的新入口、改 immutable policy/已播/錄音 marker、偽造同週採用／actual／settlement、研究循環門檻、公開 cache 假 fresh、增加重試額度、越六檔或拿 local fixture 冒 native。

**Rollback**：交六檔 patch 的可逆差異；root 只移除此票候選碼與 test，不 reset/revert 共用 branch 或他人修改。保留新研究、review／capture／失敗 receipts、原 sources/index/calendar／frozen method、model attempt/usage 與鎖，不刪資料來「還原綠燈」。

## 仍由原權威／root 決定的界線

- root 指定完整遠端 base、當次 current registry pin、下一個未播課表 date/week；本地 EP62/64 不作 native current。
- 真同週機會比較、獨立反方採用與 canonical result/due/source locator 由原研究／課表 owner 決定；Cloud 只能接工程契約，不能用 synthetic PASS 冒裁示。
- manual prior-debt/previous-review 的 canonical locator、evidence metadata、誰已審與可用範圍由原編輯／root 確認；缺 actual、公開版本／settlement／事件全文仍按原權威 GAP。
- 既有 author window 身分可作工程 freshness key；若產品要更頻繁重讀／新 TTL 或超過現有 source/budget 範圍，留具名需求給原 owner，不在本票自行加。U27 web connector 與任何第七檔 caller/glue 另由 root 分派。
- strategy／日曆／R056／transcript 原權威不相容時，具名 `CONTRACT_AUTHORITY_REQUIRED`／`REMAINING_GLUE`／缺原件；本票不造簽核或以放寬 validator 解決。

## 實讀 source pin（root push 前的審查快照）

| path | bytes | SHA256 |
| --- | ---: | --- |
| `podcast/tools/build-cowork-brief.mjs` | 148281 | `b96e2042b0ad7e1df0ef2226d9233b7bf8ca26119637b9efd450ac716c9f66aa` |
| `podcast/tools/check-industry-q4-due.mjs` | 2913 | `5abae4158890eb107fb59b7a92650eef4e07aa89347e636afbae4b4117ed1ed5` |
| `podcast/tools/industry-q4-binding.test.mjs` | 12163 | `8f52a21683229c5392ac246154fae3958813d1a90625e8c33d1bde988953704c` |
| `podcast/tools/build-cowork-brief.test.mjs` | 244490 | `85d7c82e5506976b0fd11ba7ec16532c9eb14e52c234d06bf709c9967db1ac91` |
| `podcast/tools/run-podcast-author-job.mjs` | 85357 | `20356d2b5cabce5cc6108587c9e77a09a0aedec2c217f245577eef71390bd57f` |
| `podcast/tools/run-podcast-author-job.test.mjs` | 137774 | `7ed30f62c73833e54c8562a2d636d37e248815290baac1f8895be40d4cc284d1` |

`lib/podcast-author-context.mjs` 唯讀 pin `29d7e14a8b91cb381dc12f7b9a9a1011d3163ebc5591c99fab15e9468db1eda3`。codebase-memory generation `2026-10-07T03:37:38Z`，tools scope excluded/not_tracked；本工單依 audit＋fresh source/fixture 兩組局部只讀檢視，不以 graph absence 推全 repo absence。這次沒有執行 suite、模型、network 或 native 操作。

## Root 本輪具體輸入與限制

- native registry原件：`podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/episode-registry.json`，8035 bytes／SHA `b8d019b3214b32d8739e1607db63b7ab8ef3bb1c905b6c3055b8daf6b167078d`；active EP66、10/23 fri in_production、EP65 published。根目錄舊registry不得被當成本日正式身分。
- roadmap已有下一個未播課表W08／2026-10-28(Wed)／CCL provisional；native registry尚無EP67，所以**不指定/建立正式下集號、不改原registry**。工程採用測試可用明標synthetic W08/10-28 row和既有adopted結果形狀；真當週採用證據仍缺，provisional不可給當週排名。缺此證不阻你完成resolver及來源拒收工程，不得因此捏造採用。
- `review/ep66-recording-2026-10-23/prior-debt.md`允許作**contextual historical source review**，不是actual/正式結算/本人PASS。其較早快照的「交易待本人」「穩懋是否改期待核」已被本輪本人U26與官方IR讀回更新，不能讓舊快照覆蓋新來源。保留原bytes，不把reviewed_at當原capture時間。
- canonical prior-review producer/locator若現有通道沒有權威，先在六檔內交具體可達consumer與明列GAP，報告精確需要哪個原producer輸出/metadata；不要新增ledger、假metadata、無caller helper或要求主持人每集搬檔填JSON。該項可partial，其餘兩段不能因此不做。root將按實際diff判定接回原研究階段的最小餘項。
- 當週日期/採用與manual review來源只是輸入權威缺項，並非授權修改policy、歷史、增加TTL/attempt或變更R056。
