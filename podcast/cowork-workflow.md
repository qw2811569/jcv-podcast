# Cowork 固定交接入口

## 2026-10-30 Drive 候選稿的現行 writer（R074）

本人選 Claude app 直接寫同一 Notion 節目頁；VM 程式只依 outbox 收件存原 bytes、做錄前檢查，不能對這條流程呼叫 Notion client。Claude app 以編號最大且三稿完整的輪次更新受管理正文；較新 partial 要明列缺件，不把不同輪混成完整稿。每輪先讀回頁名與正文範圍，只替換受管理正文，頁尾圖卡區及本人新增內容保留；寫入結果未知先讀回，owner 改動衝突停寫，不重建整頁。來源對照中標「不念」的文字及 `〈〉` 不進朗讀正文。Notion 完成須有同輪真頁面讀回與連結，程式收件或機械檢查不代證。

下方 2026-09 舊 Code delivery job／sync 工具的 Notion 操作段落是歷史流程說明；對 Drive 候選稿不再授權為 writer。正式機是否已停舊 writer、Claude app 是否已安裝新 Skill，須各憑 runtime／UI 原件核對，不能由文件變更推定。

## 週三／週五改由本機 Claude Code 主筆（2026-09-17～2026-09-18 架構修復）

自 2026-09-18(Fri) 起週五、2026-09-23(Wed) 起下一個正常週三，研究、整稿、標題敘述與內容自審由 **本機 Claude Code CLI** 主筆。Cowork 的雲端排程保留為唯讀回報，**不取 guard、不寫 staged／review／inbox、不呼叫主筆流程**；VM 即使恢復也不改變這項分工。週三原生 Artifact 仍保留同一份 private Artifact 與讀回契約，但改成獨立後置 lane；Artifact 暫時不可用時只記 `pending native artifact`，不阻擋研究、腳本、圖卡或錄音。

- Code 用本機排程在週三／週五 16:30 啟動、18:30 補跑；原料尚未就緒不消耗主筆輪次，由本機補查。Claude 透過既有 `scripts/launch-claude.sh --local` 的非互動 `--print` 執行，不使用 Cowork VM。週三 Artifact 若要更新，另由可用的原生能力後置處理，不把 TTY 可用性混進主筆 gate。
- 主筆當版達 `SELF_REVIEWED_DRAFT`（或同版 NOOP）且正常釋放 guard 後，author trigger 立即呼叫既有錄前 delivery；不再等下個十分鐘圖卡 tick。delivery 仍取同一把 `production-tick` 鎖；若圖卡 tick 已持鎖，原 tick 的 30 秒檢查或下一輪定時重試接續，不能並行重叫 reviewer。缺稿、主筆失敗或 guard 未釋放不啟動這條捷徑。
- 執行器核對當日 exact registry 集號、來源及錄後保護，持有同集 writer guard 涵蓋整輪子程序。Claude 在這把鎖內讀原件、研究與成稿，不另搶鎖或釋放執行器的鎖。只有確認子程序已結束才正常釋鎖；不按 lock 年齡搶占。
- 原料只讀已驗 brief 的 path／SHA／bytes；consumable:false 不開啟，不重抓行情、不跑 research prepare。研究階段同交週五兩份事件檔，由既有 writing prepare 成對驗收及升格；不等整稿完成才發現缺件。
- **自審由實際主筆 Claude 填寫**，Code 不代簽。所有 style、writing、Friday event、recording-ready 檢查保留；變更稿件就重簽真實當版 SHA。SELF_REVIEWED_DRAFT 不等於可錄、Notion 或圖卡完成。
- 本人已確認互審安排：**Codex 做跨模型獨立反證；另一個 Claude session 做第二讀**。同模型的新 session 有第二讀價值，但不標成模型獨立反證。現有互讀、修訂、驗收及輪次限制保留。
- 本段描述舊本機主筆 lane：Code consumer 的既有收據照實保留；Drive 候選稿改按 R074 由 Claude app 寫 Notion、VM 收件及錄前檢查。週五三組圖卡另線製作，不阻擋主筆交稿。缺來源或需追加查證時列明缺口，不因換工具而編造資料。
- `tools/lib/podcast-author-policy.mjs` 是程式端主筆路由；guard CLI 的 Cowork actor 在生效週三／週五會被明確擋下。這是同一工作帳號下的協作責任檢查，不冒稱 OS 權限隔離，不能只靠 VM 故障防雙寫。

先前免 VM inbox 方案**未驗收、未啟用**；不要使用 `cowork-inbox-handoff.md` 的草案交正式稿。原生雲端排程不改，已錄 EP55 不追改。本機 Claude CLI、來源、排程是否真的於下一輪完成，依實際回執各自回報。

## 排程責任（2026-09-11 事故修復）

- T-1／錄製日入口以正常週三、週五日期逐集初始化：只建立下一個集號，沿用 registry 最新已發布集作回顧來源；不把已錄或製作中冒稱已發布，不在前一集當天提早切 active。跳週、停播或例外排程仍要明確處理。`ensure-production-episode.mjs --check --today YYYY-MM-DD` 可事前演練，排程在既有 producer lock 內用 `--write`。
- EP53+ 原料唯一 writer 是 post-close raw-first。舊 17:15 recording-refresh 的排程與入口已移除；由 postclose 負責更新 pack，避免兩個 collector 同時寫入。
- 研究交接、稿件、圖卡是分開的完成狀態。週三兩組、週五三組都必須列出；有核定資料的出圖可自動執行，缺編輯判讀則明確交 Code 處理。任何缺一組的狀態都不能宣稱全部交付，圖卡也不阻擋研究交接或錄音。
- `com.jiucai.podcast.cards` 已由 G15 退休；release 只接近期 owner／app 集的機械入帳與欠卡巡查，圖卡由 Claude app 製作，逐組 QA／實際交付仍分帳。歷史已完成收據與 legacy issuance／settlement 原件保留供既有 reader，不以停排程改寫歷史發行或製造 CASH。
- 另裝獨立 `com.jiucai.podcast.mainline-deadline`，每週六 00:05、00:35、01:05、01:35 只呼叫同一 preflight／漏發登記；不等 Friday 主筆模型完成，也不拿 card worker lock。與十分鐘 tick 搶同一 append-once 登記時，輸家短暫等正式結果並複驗，不把正常鎖競爭誤報成失敗。此 job 只補研究流程漏發的事實紀錄，不能替主筆選股；Mac 關機／睡眠或原料被擋仍需具名回報。
- 週五 release 補跑不只限當晚：若台北週六 00:00–02:00 已有同集研究主線的正式 issuance 或通過 checker 的 `MISSED_ISSUANCE`／其他 terminal 登記，`com.jiucai.podcast.release` 才能補齊 release 原料供卡片接續；未登記或 checker 未過仍不得補跑。研究 writer 中途停在需人工處理的 state 時，preflight 要通知實際卡點，不得只重複「尚未發行」。這兩條是流程接線，不把漏發說成主動 CASH，也不延長新的選股期限。
- 除上列隔日凌晨已登記漏發的有限窗口外，圖卡窗口過後，未有當版完成回執的排程仍回報 `REPAIR_REQUIRED`，不靜默當 `NOT_DUE`，也不新開繪圖輪次。EP60 起另一個窄例外是：若週五卡在期限前已有雙方接受草稿且發行收據進入 `PREPARING`／`PROMOTED`／`FROZEN`，逾時後可沿同一收據續跑確定性升格及尚缺的當版唯讀簽認；不重畫、不重選股、不扣新輪次，producer 仍檢查未完成發行是否已越過首個交易日開盤。沒有該收據或來源損毀照原規則停下。EP60+ 週五兩輪自動額度用完而 canonical 尚未寫入時（例如 15:00 第一輪只畫得出另兩組、20:00 後唯一一輪族群表態草稿被退），人工補救只接受**草稿**：Code 定點修草稿（card-data 維持 `draft=true`），兩方在 `data/card-jobs/ep<N>/manual-claude-review.md`、`manual-codex-review.md` 各自對同一版簽 `CARD_SUBJECT_SHA256`、`CARD_SOURCE_SHA256`、`CARD_DRAFT_PROJECTION_SHA256`；下一個 tick（期限前）或 `--verify-reviewed ep<N>`（期限後）由 runner 寫 content-addressed 的 `draft-acceptance-manual-*.json`，走與自動輪相同的 producer 升格、兩份唯讀當版復核、來源 transition 與 gate。不買第三輪繪圖，也不讀自動輪的 REJECT 原文；缺任一行、兩方不同版、簽後來源／卡面／投影漂移或 canonical 已被手寫一律不升格。升格一旦開始，後續 tick 只續同一份接受收據。任何 EP60+ 週五「已驗收」都須發行收據最後一筆為 `FROZEN` 且來源 transition 記錄的正是兩份升格後復核，人工簽名不能替代。EP58 起，Code 補齊必需卡組、兩方當版簽名及四個 gate 後，可用 `node tools/run-podcast-card-job.mjs --verify-reviewed ep<N>` 對明確集號做唯驗收補對帳；此入口直接比對已消費 brief 的凍結原料及方法快照，不拿 release 後的 current brief 冒充當時版本。結算後可重算的 `selection_validation_report` 若改版，須由現有原料重新計算驗過、在收據列原版／現版 SHA，再由兩方簽當版圖卡來源；其他非方法 brief 原料漂移一律阻擋。補驗前基準與當版不同的任何卡片來源（新增、換版、刪除），兩份審核各須逐檔列 `CARD_SOURCE_CHANGE_ACK: <podcast-relative path> <current sha256 或 DELETED>`；只有逐位元組驗過的 brief 原料、方法快照、重算報告與 index 驗過的 settlement 可免列。基準缺席時不推定「無變動」，須對當版未受上述機械驗證的來源逐檔簽認。只簽總來源 SHA 不夠；補驗後的來源基準不因一次 gate 失敗或 producer 持鎖失效。這只更新圖卡 job 回執，不冒稱貼文發布或錄音完成。
- 圖卡模型成本另看同一 `latest.json` 的 `model_usage_history`：逐次記當輪 log 區段、耗時與可讀到的 CLI token／成本回執，跨退件輪保留。逾時或缺回執標未知，不寫零成本；此收據用於找重工，不替代實看圖、來源與卡面 gate。
- EP60 起週五已發行卡的快速 `--check` 除來源、卡圖與雙方簽名，也比對當版來源對齊、製程、視覺收據及兩份升格後審核原文的 exact SHA；任一被改就不回 `ALREADY_VERIFIED`。快速檢查仍不是重跑全部 gate；正式升格與修復驗收仍跑原 gate，不用快速狀態取代。
- 圖卡 `sets[].status=PRESENT_UNVERIFIED` 僅是「四張檔案與必要來源在不在」的盤點欄，不能拿它推論審核結果；驗收只看外層 `CARDS_VERIFIED`／`ALREADY_VERIFIED` 搭配同版來源、成品 SHA、兩方簽名及 gate 回執。不要再在 `deliverables.json` 手填第二份 `card_review_status`，避免舊句子與真正收據互相矛盾。
- 系列 `covered` 只代表該主題已有公開逐字稿可證明講過，不代表研究驗收通過。finalize 依實際 published、同集 transcript、口播 anchor 與 SHA 記進度；缺漏的歷史研究欄位照留 pending，不能事後編造通過。錄前 `--check` 與這個已播進度用途分開。

EP53 起採以下分工。EP52 pilot 原交付與驗收保留在 `ep52/cowork/review.md`，已錄稿與績效不追改。集數／日期只認 `episode-registry.json`，產業進度只認 `data/industry-map-series-state.json`。

**2026-09-12(Sat) 本人口吻校準 B＋C（歷史分工）：** 當時由 Code 提供原料、核對主題，Cowork 依根目錄規範寫稿、標題敘述及自審；該分工已由 2026-09-17～18 的本機主筆架構取代。現在新 session 沒有先前對話，一律以綁定檔為準，不得宣稱依原對話口吻。不重新做口吻選單或重寫舊集測口吻。Code 負責圖卡，收到真實音檔再做逐字稿與短影音段落標示。主題核對留在既有 editorial-thesis 或同集 review，不另加作者鎖或新 JSON 審批系統；尚未確認的候選題不當成已核准題。

每階段讀序：research 先本檔 → `editorial-method.md` → 根詞庫及回看規範 → brief列出的研究讀序與原料；writing 先本檔 → 根詞庫、回看規範與 `voice-profile-奎叔.md` → 下方步驟5a稿錄回看 → 已驗研究包與寫稿讀序。詞庫的當集新詞／主題標籤不是選題指令，當次主題仍認已確認交接。回看規範裡「更新詞庫／D區」的舊操作不直接執行：v2候選在E區，D區是歸屬備查；本集候選留 `cowork/review.md`，Cowork在下一輪綁定前維護詞庫與回看規範，不中途改已綁SHA。

稿錄落差是人工核對的候選，不能直接當「拒唸」。曾自發使用足以推翻全面禁語，卻不一定證明「稿子從沒寫過」；歸屬以成對工具列出的集數為證。「老實說／坦白講」依本人裁示可自然使用；C區不整批自動升error。**2026-09-12(Sat) 本人已裁示：口播稿不放免責聲明，免責保留在 Podcast 節目描述。** 主筆不在開場、正文或收尾補免責套句；Code 不因口播缺免責判紅，描述仍保留原有免責檢查。後續集數適用，EP54 與已錄稿不回改；其餘標語不隨免責一併增刪。

三項明確裁定：第一段無三分鐘／900字硬上限，依完整盤因與下週情境估時；週三固定族群定調，至少兩個不同維度的當期數據支持，不足明講「這週沒有主軸」，週五不套用；正文不必顯示`MUST-SAY`標籤，缺標籤不能判紅。詳細門檻依`production-guideline.md`的族群榜LOCK，程式完整性檢查不代替敘事與事實審核。

EP55 起，口吻檢查接在 writing staged 驗收內，稿件與標題敘述都檢查。明文禁用的雙破折號、「那我就要問了」、框架開場與本人拒用的「各位好／我手上」會列出檔名、行號並擋下；**公開口播稿粗體是error**，標題敘述的粗體只列排版review。每千字粗體／慣用句密度、每萬中文字口吻詞次數與重複句式會自動印出供主筆自審；密度維持review，不設定「湊幾次就自然」的門檻。已標記的內部備查與 HTML 註解不算公開文字。程式不禁止全部否定句，也不要求 MUST-SAY 標籤。現在由本機 Claude Code 在自審前先跑 `node tools/check-cowork-style.mjs ep<N>/cowork/staged/broadcast-script.md ep<N>/cowork/staged/title-and-description.md`，再通讀全稿；正式 writing check 會再驗一次。EP54 以前的已交稿不追溯改寫。

**2026-09-10(Thu) 使用者再裁決：** Codex＋Claude Code 先完成課程、月份安排、每週三主題及研究資料，再交 Cowork 寫稿、自審與回報。月份課表依產業波段機會研究排定，節目照表講深；課表有問題由 Code 修正，不能請 Cowork 代排或由稿件繞過。完整研究標準依 `editorial-method.md`〈週三產業接棒研究〉。25 週現有安排尚待逐月核對催化、相對候補、價格及進退依據，不因有月份表就視為完成布局研究。需調整時由 Code 在新一輪原料凍結前更新未播課綱及供料、驗證一致性；Cowork 回報發現的缺口，不負責重審或重排課表。**本輪更正分工，沒有宣稱逐月課表重審或自動改課表已完成。**

以下圖是 2026-09 本機主筆流程的歷史接線；Drive 候選稿的現行接線見開頭 R074，不能照此圖啟動程式寫頁。

```text
Codex＋Claude Code：產業機會研究 → 月份課程與週三安排 → 研究交接
Mac 定時程式：T−1 原料 → 錄音日差分、計算與來源驗證 → 供應上述交接
完成交接後 ├→ 本機 Claude Code 解讀、廣播稿、標題敘述、自審及回報 → podcast 同步程式（delivery job／sync 工具，Claude 或 Codex 執行）同步 Notion
           └→ 程式產固定數字圖；Codex＋Claude Code 敘事與互審
真實音檔到位 → Codex 逐字稿／Notion／短影音段落、標題與貼文
```

詞庫讀取包含 G 區的逐條寫稿裁示及 G6 效力邊界，不能只讀 B／C 詞彙。本人最新原始裁示決定口吻與節目取捨；濃縮摘要不擴大原裁示，不覆蓋資料誠實、成對歸屬、來源 SHA 與寫入責任。G 區已將編輯補充與本人原意分開；其餘衝突按 G6 留同集 review 交 Code 處理。

## 程式交原料

同一支 `tools/post-close-trigger.sh` 承接前一日 preclose 與當日盤後；時段見 `tools/com.jiucai.podcast.postclose.plist`。時間到了仍驗 registry、交易日與來源，不把缺件寫成完成。

- EP55 起，週三／週五的 research 與 writing brief 都實際綁定九份方法原件的 path、SHA 與 bytes：本檔、`production-guideline.md`、`ep-planning-checklist.md`、`EPISODE-PLAYBOOK.md`、`card-format-system.md`、`short-video-tagging.md`、`handoff-gate.md`、`voice-lexicon-奎叔.md`、`pre-write-transcript-review.md`。缺檔或版本改變會由現有 brief checker 驗出，不以文字引用代替交付。各階段讀序與舊分工覆蓋關係寫在 brief 的 `source_policy`；下游文件是協作參照，圖卡／逐字稿／短影音仍由 Code 負責。消費中的來源不自動重建；EP54 舊 brief 保留。

- 週二／週四凍結最新完整交易日的 `editorial-intake.preclose.json`；重跑保留原件。錄音日另寫 `editorial-intake.postclose-delta.json`。錯過窗的人工接續走既有 late-start，保留後見性。**R059（2026-10-07 本人裁示），EP≥62 起僅週三**：候選事前性與公開市場回顧分開；late-start 的 frozen 原件、gap、captured_at 與 lost_capability 保留，排除 air-date 的限制只屬候選來源，不再限制第一段。正常 preclose＋delta 即使未改 thesis，第一段仍須更新。
- 週二每週對帳單另走[自動出圖](episode-workflow.md#每週對帳單自動出圖)，不等稿件或音檔；[固定入口](每週對帳單.html) 顯示最近交付與本輪狀態。
- 週三 EP≥62 的 research／writing brief 由 `tools/lib/wednesday-market-projection.mjs` 共用 resolver 強制選定第一段公開市場投影：本集 air-date 已驗 `market-pack.json`，或既有同日 recording profile；另須本集正式 `sector-board.json`、完整本週 sessions 與前週末交易日 baseline。窗口、價格／法人日期及原件 path／SHA／bytes 綁進 brief，不讓主筆選昨日或 breadth-only。來源未齊回未就緒，已就緒／已綁來源消失、損壞或漂移 BLOCK；已消費 brief 不無聲刷新，需受控新修訂、更新受影響 research／audience／rundown／第一段並重簽同版互審。官方雙市場休市以末個完整 session 投影、air-date session N/A，不造當日 row。EP61 已錄不倒改，Friday N/A。
- 週三 15:01、週五 15:30 啟動研究 raw／checker，兩天均在 16:00、17:00、17:30、18:00 補跑未成功交接（2026-09-11 修訂；17:00 格 2026-09-24 加：EP55–57 三集當日 TWSE T86 個股法人在 16:00 都還取不到，16:48–17:12 間的非排程補跑才取到，原 16:00→17:30 空窗讓無人值守時主筆要等到 17:30 後才有原料）；自 2026-09-18 起由本機 author runner 承接 16:30／18:30 主筆窗口，Cowork 排程只讀回報。補跑沿用同一支 trigger：沒有合法當日 witness 就重收；合法 witness＋brief 只重驗不重抓、不換 witness；合法 witness 但 brief 與 staged 皆缺才補交接。brief 已存在就只重驗，即使交接收據缺失也不重建。已改用 late-start 候選底的週三，補跑只驗 late-start（2026-09-30 修正：原本補跑仍硬驗 preclose，EP59 的 17:00／17:30／18:00 三格都空轉）。研究不等 renderer。`RECORDING_DATA_READY_RELEASE_BLOCKED` 可表示圖卡刻意未執行，不能宣稱 release 完成；圖卡改由獨立 `podcast-card-trigger.sh` 消費原料，週三兩組、週五三組完整驗收。
- `prepare-cowork-materials.mjs` 重用完整研究候選池；週三承接產業同層、持倉與追蹤，週五尚無研究池用 intake 聯集。補件只擴充研究範圍，不更動正式選股池。
- 週三 brief 另綁三份課程原件：`data/industry-map-curriculum.json`（25 週機械課表）、`industry-map-roadmap.md`（散文課綱）、`產業地圖/data/valuation.json`（估值三把尺原件）。目前程式供應哪一格教材由 **air_date 查課表**決定，不由「下一條沒講過的鏈」推導；`data/industry-map-series-state.json` 只能忠實複述課表那一格，chain 與用途對不上就 fail closed。課表沒有這一週、課表與 roadmap 逐格比對不過、或 `valuation_scope` 用了估值原件沒有的標籤，brief 都不產出。這是現有供料限制；當週實際選題優先權依本檔開頭的當季機會原則，不預選市場結論。
- EP53 起的正式週三，research 與 writing brief 同時綁定 [產業接棒研究](產業地圖/research/sector-relay-top3/README.md) 的五份小型原件：研究入口、60日比較報告、相似背景報告、資料品質修正、驗收收據（`industry_relay_*` roles）。缺件、驗收未通過、報告與驗收 SHA 不符或驗收日晚於播出日，交接就停下；不把舊數字換標成本週行情。歷史 replay 不額外綁這五份報告；它仍讀現行編輯規範，屬流程重播，並非時間盲測。週五保留原 calls／原窗口，不混算產業60日排名。每週沿用封存研究，更新當期市場與產業證據；不為寫稿重跑整份回測。
- 財務、兩週價量法人、原始法說 PDF 與新聞來源清單放在 `ep<N>/editorial-intake-sources/research/`；原件按 SHA 存 `data/raw/` 去重。**2026-09-11(Fri) 本人裁定：程式只收集原件與來源，不做 OCR／逐頁辨識；PDF 由主筆自行閱讀、辨識圖表並研究（舊分工時由 Cowork 閱讀）。** 自動供料不等待文字提取，原件未辨識須如實標示，不能把頁數未知寫成零。缺項明列 gap；保留來源日期、真實取得時間與截點。
- 財務材料交付不代表每檔每個指標齊全。先看 `candidate-financials.json` 的財報傳輸摘要及逐檔 `gaps`：`MOPS_TRANSPORT_EXHAUSTED` 表示單季表未取得，不能用累計值或別期數字代填；已交接版本不為補件擅自換 SHA。凡用來支撐獲利改善／預期差的主角及關鍵同業，仍須滿足 `editorial-method.md` 的同期間營收、毛利率、營益率比較，缺證據就定點補官方原件或移除該主張。比較財報保留個別／合併口徑標示，不同口徑不直接排名。例行錯誤與恢復界線見 [EP54 恢復紀錄](review/ep54-postclose-recovery-2026-09-11.md)。
- 行情覆蓋另外加入截點前已揭露的持倉，避免有研究候選池時漏掉交易段所需個股；ledger 的 SHA／bytes 一併綁定。只擴行情，不改財務候選、正式四象限名單或推定本人後續交易。
- 單季／累計、法人股數／真實金額、未還原 OHLC／權息報酬分開。PDF／RSS 取得時間不能冒充歷史公告；主筆引用 PDF 數字須核對原頁、單位與期間。新聞標題與來源摘要是線索，引用完整觀點時再補讀原文。

本機唯一研究準備命令：

```bash
node tools/run-cowork-handoff.mjs --episode auto --phase research --mode prepare
```

prepare 負責抓原始資料與 PDF；正式排程不做 PDFKit／Vision／OCR，原始 PDF 直接交本機 Claude Code 主筆閱讀。**本檔所稱 Cowork VM 是 Claude Desktop 的隔離 Linux sandbox，不是專案的 GCP VM。**自 2026-09-18 起 Podcast 主筆、原料 prepare、圖卡與 check 都不依賴前者；Cowork VM 不跑原料 prepare、不裝套件、不重抓整包。新版本產好才交接，消費中不改已綁 raw／witness／registry。check 是唯讀驗收。跨機發布段落的 `--vm` 只指已授權的 GCP publisher，兩者不可混稱。

**EP58 起同集方法版固定。**本機主筆在讀 research brief 後、呼叫模型前，把該 brief 已驗的寫作方法原件存入 `ep<N>/cowork/method-snapshots/`，並以 `source-freeze.json` 綁定；後續 writing、圖卡、audience 與錄前驗收讀當集快照。根目錄方法檔日後更新只影響下一集，不能讓已消費的同集回溯變紅；行情、交易、持倉與當集研究仍照各自的即時來源契約，不借方法快照凍結。快照、manifest 或 source-freeze 缺損須判紅，不能退回讀新版根檔。若本人要當集改規範，先留裁決與受影響交付物，再由 Code 受控重綁並重簽當版自審；不得只刪 `source-freeze.json` 或任一快照繞過檢查。

週三追蹤池的 producer 在 Mac 驗 canonical 後凍結 `data/cowork/tracking-universe.snapshot.json`；Cowork consumer 只驗掛載內該份 snapshot 的結構、內容 hash／bytes、metadata 及原 brief 的來源 receipt，不再要求 VM 掛載外的父目錄。研究綁定後的新追蹤池變更留給下一輪 prepare，現有 research check／writing prepare／writing check 指令不變，無需新增資料夾授權。

EP53 起的正式週三 research prepare 已接好：當日 witness 通過 → `prepare-industry-map-week.mjs --prepare --write` 讀課表與上集進度 → 當週材料 → research brief。課程進度擋住時，後面的供料就停止；已有 research brief 或 staged 研究稿時，重跑 prepare 會保留原來源並提示改用 check。接續錄音、replay、writing 與週五路徑不自動刷新週三課表。

## Cowork 每次怎麼做

生效週三／週五由本機 Claude Code 依以下內容規範作業；writer guard 由本機執行器持有，主筆不重取。Cowork 兩種 slot 都只讀回報，不執行以下寫入步驟。Artifact 不在主筆 guard 內。

固定工作資料夾：`/Users/chenkuichen/app/test/docs/self-media/podcast`。

**EP54 起採自主整稿（歷史分工，現行執行者已改為本機 Claude Code）。** 每次先讀本檔與 `editorial-method.md` 的〈EP54 起：最後整稿責任〉；舊 Scheduled prompt 中的步驟清單是入口捷徑，不代替此 current 契約。自主權限是已交接主題內的補讀、敘事取捨、章節銜接與整集自審；課程、月份與每週三主題由 Codex＋Claude Code 先做好。自 2026-09-18 起由本機 author runner 執行，不靠 Codex 每次開對話補寫作指令；Cowork 只讀回報，不寫入主流程。

本機 author runner 在 guard 內用 `node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode status` 查目前缺件；由 Claude Code 自主做到 `SELF_REVIEWED_DRAFT` 或明確外部阻礙。Cowork session 只讀回該狀態，不取 guard、不寫 staged／review／inbox。此命令只讀、不叫模型、不重抓原料：缺研究由本機主筆處理、來源錯誤交程式修，不在 VM 改 source。`SELF_REVIEWED_DRAFT` 只代表三份 staged 與當版自審證據已交，**不等於 Code 互審、Notion 或正式可錄**。同版完成才 NOOP；有 Code 新反證由主筆整合後重新審全稿，不拿舊 PASS 提前退出。不要無限輪詢同一外部缺件；留具體缺件供 18:30 補跑續接。

讀 registry 核對錄音日後，鎖定本輪 exact `ep<N>`；guard 與後續寫入都沿用這個集號，不在途中重新用 `auto` 選集。取得 guard 後再次核對 registry，active 或日期若已變動就釋放本輪 guard 並停止，不跨集續寫。任何 review／staged 寫入前，先取得涵蓋整輪 AI 工作的 writer guard（非作者批准）：

```bash
# 2026-09-18 起週五、2026-09-23 起週三 Cowork 不執行此區塊；本機主筆的 parent 已持鎖，child 不重取。
node tools/cowork-session-guard.mjs --episode ep<N> --acquire
# 核對輸出的集號與本輪 exact ep<N> 相同並保存 token；先看 status 與新反證，當版已自審且無新問題才 NOOP。
# 該 NOOP 只涵蓋研究與稿件；週三 Artifact 改走後置 lane，不回頭取得主筆 guard。
# 整輪成功、缺件或錯誤退出時，最後只釋放本輪自己取得的 guard：
node tools/cowork-session-guard.mjs --episode ep<N> --release --token <本輪token>
```

BUSY 或其他 acquire 失敗只在本次 Scheduled session 回報，不寫共用 review。guard 跨 shell 呼叫保留，不能只鎖 handoff CLI 的幾秒；不靠 mtime、45 分鐘或任意超時搶占。正常 release 以 atomic rename 封存至 `.session-lock-released/<token>/owner`，保留該輪原件，不依賴 Cowork 掛載可能拒絕的 unlink；封存不等於內容已驗收。中斷遺留 guard，由 Codex 確認原 session 已停再處理。`cowork/` 若尚未由原料程式建立，先回報缺目錄，不假造 brief。

EP55 起，writing prepare 成功與正常 guard release 後，程式自動對帳 `.tmp/post-close/cowork-handoff-latest.json`；不用 Cowork 手改收據。看現況請讀 `current_delivery_state`／`current_observed_at`，原 `status`／run_id／exit code 只描述研究原料那一輪。對帳比對當版稿件、標題、研究、自審及交付回執；Notion 只列本地同步宣稱是否還綁當版，遠端讀回仍另計。對帳失敗不影響已完成的釋鎖，也不自動重抓或改稿。兩個收據 writer 共用短鎖，舊原始 bytes 與索引保留在 `.tmp/post-close/cowork-handoff-history/`，此處是工作回執，清理暫存時應保留。Code 必要時可用 `node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode reconcile` 補對帳；加 `--dry-run` 只讀，`status`／`check` 也保持只讀。這項對帳不判定可否錄音，不以缺少已錄音檔綁定阻止錄音。

1. 讀 registry 取 exact active episode、air date、slot；只處理 planned／in_production，且今天 Asia/Taipei 日期等於 air date、slot 為週三／週五。其餘只回報跳過，零檔案寫入。尚未到原料排程時間屬等待供料，不能當成未來必定缺件；到約定交接時間才驗是否準時。
2. 讀該集 `cowork/brief.research.json`，跑 `node tools/check-cowork-brief.mjs --episode ep<N> --phase research --check`。本機 Claude Code 主筆若由 `run-podcast-author-job.mjs` 呼叫，先由程式對原 brief 逐筆驗 path／SHA／bytes，再讀該輪綁定 SHA 的 `data/author-jobs/ep<N>/context-*-research.json` 語意視圖即可；它保留 `source_policy` 與逐筆可消費狀態，原 brief 仍是唯一權威，遇來源疑點才定點回查，勿把兩份全文重讀一遍。這項減少重複閱讀的例外不更改本檔的 research／writing 方法與原料讀序。缺件只在同集 `cowork/review.md` 留具體缺件與真實時間，等程式補交。
3. 原料只讀 required inputs 與 `consumable:true` 的 optional；同集 review 可讀寫作協作紀錄，EP54 起另可依 brief 明示路徑讀前集編輯回饋。回饋不充當市場原料，新增證據仍須可追溯。人設、外部觀點、已驗教訓用法依 `editorial-method.md`；來源政策與 headings 依 brief。原料個別缺口先縮題，選有證據且可驗的主張。
   週三的研究名單由程式取聯集：當週課綱格的同層席位（reviewed chain 檔）＋該格 `valuation_scope` 的公司＋跨鏈／復盤沿 `revisit_of` 保留的歷來比較對象＋持倉揭露 ledger＋追蹤池＋既有研究候選池。既有候選池**不會**取代課綱同層，兩邊都要在。聯集去重後供應本輪資料，只是研究原料，不改正式選股池、不新增成交。brief將**本週預排比較素材**與**歷來比較備查**分開列；後者不叫本週固定段，不要求全部口播。當週實際主角和同層比較以Code採用的具名主張為準。沒有 reviewed chain 檔的週次仍照樣供料，不借別條鏈的教材身分頂替。

   海外同業（AMKR、MU、000660.KS 這類非四碼代號）留在 `external_peers`，附官方 IR／來源參照與缺口，**不進台股財務 collector、不當台股、也不從持倉推導**；要用海外數字請讀官方原件，或依 `tools/fetch-us-market.py` 的 expect／date gate 另抓。估值停用格在研究包逐家**逐尺**點名，公開口播不逐家宣告缺資料：`company.status=ready` 只代表這家有部分材料，不代表 PE／PB／PS 三把尺都能畫位置（真資料裡 2317／6274 的 PS、3363 的 PE 就是停用的）；缺一把尺不得拿那把尺說話，也不得因此當整家沒資料。

4. 寫 `cowork/staged/research-pack.md`，附傳導、具名同業排序、驗證期間與反證；留下上次教訓、本次採用、下次驗證。跑 research check。
   週三依 `editorial-method.md` 的產業接棒規範解讀已綁研究：先回收原主線，再說當期證據如何影響判斷及觀察條件。研究包保留原分母、樣本範圍與未驗證部分；廣播稿著重當週判斷，不念工程測試數，也不把探索樣本說成全市場勝率。若 Code 安排由伺服器轉向封裝，交接必須已有本月催化、相對理由、同層受惠者、價格期待及進場／失效條件；主筆將理由講清楚，不以月份名稱代替理由，也不由十一月財報回看安排推論伺服器只能十一月買。缺上述依據時回報 Code 修訂上游，不自行換題、不偷改已凍結資料。
5. Code 雙方反證與主筆回覆只落同集 `cowork/review.md`。例行 audience 自行沿 canonical，無額外作者鎖；停止點依 `editorial-method.md`。本機 Claude Code 主筆交完整 staged 與全稿自審，Code 反證平行進行；尚未收到時標待互審，不停止成稿，也不宣稱可錄。重大的新反證若改變開場或主角，主筆重排整章，不逐句拼貼。Cowork 不取得 guard、不寫 staged／review／inbox，只讀回報缺件與狀態。
   **5a 前先核對公開延續。** 本機主筆入口自動跑 `python3 tools/public-release-context.py --episode ep<N>`，把當次 Firstory RSS 與 @jiucaivoice 已知公開貼文網址、可讀 caption 存於 `data/author-jobs/<ep>/public-release-context-attempt-*.json` 並記 SHA，再交同一次研究呼叫；研究已完成而直接寫稿時也自行讀回。將實際讀到的上架說明、這集要新增的判斷及 IG 尚不能核對的部分寫在研究包；**上架說明不是實際口播**，需以已驗逐字稿另核。不能把本機圖卡或未上架稿當公開版本。公開 IG 個人頁未必列出最新單篇；貼文 caption 可讀不等於卡面圖片已讀。若要以本機圖作為已公開卡面，須在發布確認檔的 `verification.local_images` 留下每張圖的 `{"path":"ep<N>/...png","sha256":"64 位小寫 SHA"}`，且由實際發布時核對那一版；開稿當次還要重算逐張 SHA 相符。這項要求**不授權事後拿現在的 PNG 倒填舊回執**；舊回執沒逐張證據就只認公開 caption，標明卡面未核對。新增或更正舊集發布回執會改變來源快照，相關圖卡任務須重新驗收，不得沿用先前 PASS。工具不宣稱涵蓋所有貼文。公開來源暫時不可讀不擋寫稿，但要記 gap；只有本集必須以某篇公開卡為開獎母體而無法查到具體版本時，才請本人補該篇連結，不再籠統問是否上傳圖文／音檔。Firstory RSS 的音檔 enclosure 可用於錄後逐字稿，**音檔網址不等於本輪聽校**；錄前不以本人重傳音檔為前提。這份當次讀回是 brief 以外的可追溯編輯脈絡，**不是凍結行情原料**，不取代已綁的市場、持倉或 calls。週五開獎仍認 brief 指定的上一個週五，不把 RSS 最近週三當開獎母體。
   **5a. 寫稿前先回看實錄，週三與週五都做。** 跑 `python3 tools/script-vs-delivery.py --latest-before ep<N>`，它選本集之前最近一集「已有逐字稿且有可比稿件」的集號；也可確認檔案後跑 `python3 tools/script-vs-delivery.py <實際集號>`。不以N−1代替查找，不拿未錄稿或歷史replay冒充實錄。把實際比對集號、稿與逐字稿路徑及四項結果（生活開場或直接進盤／跳過候選／自己加的候選／數字對不上）濃縮三到五行寫進本集 `cowork/review.md`，再讀研究包寫稿。第一項只入 review 記錄，不用來預測或決定本集開場（見 `pre-write-transcript-review.md` 第一步表格）。開場一律固定招呼語「大家好，歡迎收聽韭菜之聲，我是奎叔。」再直接進主命題，生活開場留本人臨場決定；不虛構本人生活或反應。缺檔、工具失敗或ASR不可靠只記缺件與原因，繼續寫稿，不升格為錄音blocker。
6. 跑 writing prepare，交同一 staged 目錄的 `broadcast-script.md`、`title-and-description.md`；EP54 起再依方法檔通讀全稿並寫當版 `cowork-self-review`，最後跑 writing check。標題檔用 `## 推薦標題`（`EP.<N>｜` 前綴）及 `## 節目描述`，兩段有正文；描述依 voice profile 的 4–6 行鉤子原則。
   **只改口吻的修訂**：修前保留一份本次原稿，交付前跑 `python3 tools/voice-edit-verify.py <原稿> <修訂稿>`。阿拉伯數字、中文數字、標題結構、event marker任一不符，該版不得以「只改口吻」交付；需要改事實或結構就回整稿研究／自審程序，不能偽稱口吻修訂。原始stdout與exit留同集review；唯一 `cowork-self-review` 必須附 `voice_revision: {baseline_path, baseline_sha256}`，指向同集cowork內的原稿，正式writing check會重跑比較，不只採信文字PASS。數字集合通過仍不能證明公司名稱、正負方向或數字所指對象全未變，最後要通讀兩稿核對語意。
   口播交付前用聽眾視角快讀：專有名詞首次出現，先講「做什麼、解決什麼問題」，再用一句白話說原理；海外公司首次出現要交代掛牌市場、與台股同業的比較用途。正文直接講研究判斷、條件與下一個驗證事件，刪去「所以我不填日期」「不是看誰比較大」等編輯旁白。已有量產的公司／平台與待驗的新產品或擴產項目分開，不能把後者的進度套到整家公司。
   R059（2026-10-07 本人裁示）：EP≥62 週三第一段依 brief 的 `wednesday_market_projection` 說明「大盤週報和本週族群榜算到十月X日收盤」（月份依實際日期）；用到較早法人時，在該處說法人截至哪天。日期必須在公開正文，heading／comment 不算；指數與具名強弱數字須對上同版市場 pack／正式榜，不能只換 as-of 標籤。沒有改 thesis 也照樣更新；休市明說錄音日休市與最後交易日，已錄／已發布內容保留。
   週三交稿再逐項核對可直接念的固定單元：第一段有「大盤週報＋本週族群榜」，第二段有「每週對帳單＋當週主題」，第三段有本人確認的「持倉動作」。族群榜須有當期正式榜的具名強弱代表與判讀，不能只在內部表格或研究包出現；當資料只有個股排行／官方分類分布時，照該口徑講，不包裝成整條族群的績效前三。教學案例不能冒充全市場榜。EP60 起 writing check 與錄音 gate 共用 `tools/lib/wednesday-sector-board.mjs`（EP60–61 只讀當版正文與正式榜；EP62 起另跑 R059 投影的既有 full checker）：段落標題不算內容；第一段正文要有獨立起點句（如「接著是本週族群榜。」，錄音頁會自動成為標題）或下一層標題，這段正文點到正式榜強勢與弱勢代表各至少一檔，並有至少兩個當期數據，證據不足就明說這週沒有主軸；第二段正文要講到「每週對帳單」。圖卡不因此成為錄音 blocker。
   **每週三、週五的交付都包含 Notion 稿件、標題與敘述，不等音檔。** 按下方〈Notion 是每集交付入口〉由 podcast 同步程式同步（Claude 或 Codex 執行）；staged check 通過只代表本機檔完成，未有 Notion 讀回證據就回報「稿件已交、Notion 待同步」，不能省略此項。
7. 僅限週三、且在主筆交付之後：直接請具備原生能力的 Claude session 依 [`wednesday-artifact.md`](wednesday-artifact.md) 建立或更新那一份 Artifact，回填實際 ID／連結、版本／更新時間、Only you 與正文讀回結果；不以 Desktop 對話、GUI／AX、解鎖或目視側欄為前置。此項與稿件各記各的完成狀態——研究／寫稿已是 current 版本而 NOOP 時仍可補完這項；失敗只記 `pending native artifact`，不擋錄音也不冒充完成。Artifact 更新不得回頭取得本機主筆 guard；是否可以 NOOP，依契約的三條件（同一集數與播出日＋全部來源識別＋本輪原生身分／分享／正文讀回相符）判定，**不得只看「本週更新狀態＝complete」**。週五不做。

   整季教材依 [`industry-map-roadmap.md`](industry-map-roadmap.md) 的 25 個週三安排（到 2027-02-24(Wed)），機械欄位以 `data/industry-map-curriculum.json` 為準，兩份由 `tools/check-industry-map-curriculum.mjs` 逐格比對；每週更新當週內容並保留所有未來週，不把 Artifact 縮回單集。當週投影要含該格的估值三把尺（`valuation_focus`／`valuation_scope`／`valuation_gap`）；停用格逐家點名，且**不得寫「利多已反映幾成」**——本專案沒有具名未來共識 EPS。25 週裡有四種沒有 reviewed chain 檔的週次（跨鏈回訪、年末復盤、學員動手課、兩條支線），它們有估值資料但沒有教材，要照實講。價格與持倉追蹤延續原計畫，條件到位才調整；已錄進度仍只認實錄——**只有 `covered` 算教完**（要 published actual transcript 與口播 anchor），`deferred` 記的是未完成的原因，它會擋住後面的課綱格，也不會讓整季變成 COMPLETE。整週停播目前會停下並列出缺課，**尚無自動順延機制**；屆時須先處理課次與日期的重排，僅改 `revisit_of` 無法解開，也不可補造已講紀錄。

```bash
node tools/run-cowork-handoff.mjs --episode ep<N> --phase research --mode check
node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode prepare
node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode check
```

writing prepare 不抓市場原料，只驗研究與來源再綁 writing brief。EP55起，週三／週五均自動執行步驟5a的唯讀稿錄比對，印出 `COWORK_TRANSCRIPT_REVIEW_READY` 或 `GAP`；本機主筆讀實際結果、寫三到五行摘要與採用理由，程式不代寫個人反應。來源或 staged 研究改了就重綁；已完成的同一 current 版本重跑只驗，不重寫研究與稿件。兩型都須核對 Notion 交付回執是否對應目前稿件與標題來源；缺件以 podcast 同步程式補同步（Claude 或 Codex 執行）。週三 Artifact 另走步驟7後置 lane，不再與主筆 guard 綁在一起；週五不做 Artifact。例行 writing 無人工 audience 前置，仍不代替實質互審。

本機 author runner 若研究已交、但 writing prepare 失敗或中斷，保留同集交易 marker、原研究與獨立的待補旗標，不因殘留的 `brief.writing.json` 看似完整就進寫稿。同一 16:30／18:30 窗內最多再補跑一次純程式 prepare，不重叫研究模型；18:30 新窗仍須先重跑 prepare，成功才可叫寫稿模型。若只是暫缺來源，回 `WAITING_SOURCE` 並於下個 tick 重驗；研究狀態實質漂移則回 `PREPARE_RECOVERY_BLOCKED` 交 Code 查原料，不能單獨刪 marker 或改 state 讓它越過 prepare，也不把補跑變成第二次研究模型呼叫。

**週五事件檔（EP54 起）：研究產出 → Code 升格 → writing。** 自 2026-09-18 起由本機 Claude Code 主筆在 research 階段把事件裁決交成同一 staged 目錄的 `event-review-verdicts.json`（`friday-event-review/v3`）與 `event-forward-register.json`（`friday-event-forward/v1`）；Cowork 不寫這兩檔，只讀回報狀態。內容規則與 `tools/check-friday-events.mjs` 相同（source_register 綁上一個 Friday 的 register path＋SHA、prior_view／date／linked_call_id exact 沿用、雙證來源與日期），只是這時還沒有口播 marker 可對。EP58 起「上一個 Friday」＝ registry 中 air_date 早於本集、最近且非 cancelled 的 Friday；它還不是 published 就 BLOCK，不退回更早已發布的集（EP57 以前維持製作當時的 `previous_published_episode` 鏈，不追溯）。published 由 post-close 開頭的 `tools/sync-published-registry.py --write` 以 Firstory RSS 對帳，只改 RSS 證實那集的 status；對帳失敗只告警、照常收料。本機 author runner 在研究模型前先用同一規則解出來源並寫進 prompt；解不出就 `WAITING_SOURCE`、零模型。writing prepare 會在綁 brief 之前跑 `tools/promote-friday-events.mjs`：兩檔一起通過才整對 exact bytes 升格到 `ep<N>/` canonical；缺件、只交一半、來源 SHA 漂移或內容不過驗都 BLOCK 且不憑空生成；已有合法 canonical（含 root 手寫）直接沿用，內容不同不覆寫、已錄／已發布集不動。同版重跑是 no-op。這不是新的人工關卡：口播對齊仍在原本 recording-ready 的 check-friday-events 驗，主筆不寫 canonical。

研究帳的上一期事件仍須逐件完整結算，`broadcast` 則由主筆按「是否改變當前判斷」選 `true`／`false`；沒有新結果的事件可留在 JSON、不得為填時長逐件重講。`broadcast=true` 的口播只須有可核對的實際結果與當前判斷，不把 `prior_view`、`taiwan_market_implication` 四欄研究表硬唸一遍；`broadcast=false` 不留口播 marker。下一週事件的 forward register 仍照既有規則驗，不受此放寬。

**週五來源分流（G15）。** `podcast-mainline-preflight-trigger.sh` 與其排程已退休；postclose 在原 producer lock 內事前宣告 exact Friday route。app 週沿官方日曆與 raw 原料交給 Claude app，release 不等 legacy 發行，也不代做 Q1／入帳／發布決策。歷史研究主線 STOCK／CASH、四週回顧、issuance／settlement 及 MISSED 原件仍由既有 checker／compute 讀取；保留 mainline-deadline 的歷史逾期告警，不把研究歷史改成 app 發行。

**EP86 起（2027-01-01，policy v4）：「偷偷埋伏」改由寫稿端選股，程式只核對與入帳。** 舊版由 `run-research-mainline-job.mjs` 呼叫 Codex＋Claude 的做法已自排程路徑移除（舊檔僅保留供 v3 以前歷史驗證）。自 EP86 起，寫稿端（claude.ai 寫稿對話或排程任務）將選股名單寫入當輪 `candidate-review.md` 的 `## 偷偷埋伏` 段落；程式排程 `run-research-mainline-weekly.mjs` 改叫 `run-research-mainline-writer-picks.mjs --scheduled`，不呼叫任何模型。台北週五 18:00–21:04（例：18:30、20:10）只執行核對；21:05–23:59（例：21:10）核對通過且「本人說好」不是「還沒」才發行 `research-mainline-shadow-issuance-v4` 入帳；其他時間不做事。解析、六件核對與漲跌重算委由單檔工具 `podcast/app-tools/ambush-picks/ambush-picks-v1.0.1.py`（一律帶 `--全套`，料來自 `podcast/tools/build-ambush-data.py` 產出的 `podcast/data/ambush-data/<收盤日>/`），圖卡 `card-data.json` 對照僅提醒不擋。每次執行都會原子重寫白話結果檔 `podcast/data/ambush-results/<ep>.md` 供寫稿端讀取；未過、缺稿、輪次未齊、料抓不到或發行失敗才發 Telegram 通知（同內容去重），通過或正常發行保持安靜。21:10 之前 preflight 與 release 均不通知「研究主線未發行」。舊集（EP50–EP85）的規則與歷史說明維持不變。

## Notion 是每集交付入口（以下為 2026-09 舊本機流程，Drive 候選稿以 R074 為準）

2026-09-09(Wed) 使用者明示：**稿件、標題與敘述都要放 Notion**。EP53 起每週三／週五均適用，取代舊文件「主持人臨時要求才同步錄前稿」的安排；錄後仍依真實音檔校正同集頁面。當輪已綁的 `episode-workflow.md` 等原料保留，不為這項交付規則重綁整包。

- **本機 Claude Code 交內容；Notion 由 Claude Code、Codex、Cowork 共同維護（本人裁示 R052，2026-10-01）。** 各用自己的連線、不互抄憑證（`docs/decisions/2026-10-01-notion-joint-maintenance.md`）。主筆交付後在同集 review 留同步需求與目前兩份來源；同步前仍由**非主筆**的一方驗內容（主筆是 Claude 時由 Codex 驗，審稿規則不變），驗過後由 podcast 同步程式（錄前 delivery job；錄後 sync 工具）同步並留回執；Claude 或 Codex 都可執行程式，但任何一方（含 Cowork）都不以 connector 直接寫集數頁。要改集數頁，就由 Code 審核後改該程式讀的來源檔（錄前 delivery job：`draft.md`、`title-and-description.md`；錄音稿同步：`cowork/staged/` 的 `broadcast-script.md`、`title-and-description.md`；逐字稿同步：逐字稿來源與 corrections）再跑程式；程式不讀 review 裡的修改請求。只有 delivery job 持 production lock，sync 工具只在該集沒有 job 執行、也沒有排程時手動跑（程序規則，不是程式保證）；程式寫入用的是本機 Notion 憑證，執行者不讀、不印、不轉存 token；尚無回執時保留「Notion 待同步」。既有同版本 NOOP 也要檢查此項，不能只回本機連結。
- **同一集只用同一頁。** 位置沿用 Notion「主題與內容」資料庫 `2f241c31-5276-80b9-aacb-dec0a438b0a8`。錄音頁同步（delivery job／錄音稿同步）先用本地 receipt 裡的頁 ID，沒有才 live 搜尋確認；確定沒有才建立。逐字稿同步（`tools/sync-transcript-to-notion.mjs`）不搜尋也不建立，必須用 `--page-id` 指定既有頁。逐字稿工具第一次同步某頁時（`data/notion-sync-state.json` 沒有該 page ID），只會印 `live_drift=UNKNOWN`，不會擋（`sync-transcript-to-notion.mjs:1440-1445`）。這時必須先不帶 `--apply` 跑一次，並 fetch 該頁，人工確認頁尾沒有本人手改，確認後才能 `--apply`。這是程序規則，不是程式保證。頁名用推薦標題，正文依序放節目描述、分隔線、完整三段口播稿；內部備查另收，不混進上架描述。不另建只有標題的頁面。2026-11-21 本人裁示：週三那一集的頁由正式機程式週二先建（標題 `EP.NN｜` 開頭）並寫頁底週二對帳單，Claude app 週三沿用這一頁接著寫、不另建，找不到才照原流程建（細節見 `podcast/method/app-writing-rules.md`〈週三節目頁與週二對帳單〉）。
- **同步前後都讀回。** 先核對 exact 頁名、集數與現有 blocks，窄改本輪負責的區塊；保留作者手改及未知區塊。更新前比對上次回執的頁名／區塊內容，出現外部改動就保留並列出差異，不能拿剛讀回的現況當成「未被改過」的證明。完成後重新 fetch，核對全文、順序、區塊數與唯一性。
- **2026-09-12(Sat) 本人裁示：Notion 保持閱讀版。** 每集「整理註記」欄不填製作／審核紀錄；ASR 疑點表、稿錄回看、SHA、驗收與同步回執只留本機同集檔案／review，不寫進 Notion 正文或其他摺疊區。錄後逐字稿只加短影音標題、時間起訖及結束標記；不另放「辨識疑點與核對紀錄」「短影音標題與貼文」區，也不附前3秒字卡、主角／答案／收尾評語或內部剪輯刪除線。原話與時間碼保留，辨識不清仍可在該字句最小標示，不把未核對數字冒稱已確認。標題敘述、原稿與作者手改保留；社群貼文、剪輯說明與本機標註版仍可另存供後製使用。同步操作者從本機版本投影閱讀版，不能把內部 renderer 的整份輸出直接貼上；驗收核對全文順序與成對短影音標記，並確認沒有上述整理區塊及欄位內容。此條向後適用所有集數，不代表歷史每頁已批次清理。
- **回執以程式狀態檔為準，review 只引用；三支工具的欄位不同（下列是主要欄位，不是完整 schema）。**
  - 錄前 delivery job：寫在 `data/delivery-jobs/ep<N>/latest.json` 的 `recording_version`，欄位有 Notion URL／page ID、`script_sha256`、`title_sha256`、`projection_sha256`、`readback_sha256`、`readback_at`、`layout_version`；另外還有 `ep<N>/cowork/delivery-receipt.json`。
  - 錄音稿同步：寫在 `ep<N>/cowork/staged-notion-sync.json`，欄位有 page URL／ID、受管理 block IDs、`projection_sha256`、`readback_sha256`、`readback_at`。
  - 逐字稿同步：寫在 `--out-dir` 的 `notion-redo-summary.json`（page ID、canonical 路徑與統計、改動與備份），以及 `data/notion-sync-state.json`（`canonical_sha256`、`live_tail_sha256`、`synced_at`）。讀回後的頁面與 block 狀態寫在 `--out-dir` 的 after snapshot（`snapshot()`，`tools/sync-transcript-to-notion.mjs:901-902`），但**沒有明確的讀回時間**：`synced_at` 是讀回之後寫 sidecar 的時間，不等於讀回時間。
  - 三者都有 page ID 加上來源或投影 hash；明確的讀回時間只有兩支錄音頁程式有，逐字稿工具目前沒有，它的收據只能寫「已讀回、時間未記錄」（補 `readback_at` 列入改進項）。同集 `cowork/review.md` 只引用或摘要這些回執。Cowork 要收到符合 decision §5 的回執（有 page／block ID 與讀回時間）才回報「Notion 已同步」；逐字稿在補上 `readback_at` 之前，只能回報「逐字稿已寫入並讀回，讀回時間未記錄（收據未完成）」，不說「已同步」；來源改版即需再次同步。同一頁保留既有修訂，不重建新頁。
- **可見與可錄分開。** 使用者要求先看時可同步已審 staged 工作稿，Notion 狀態標「草稿」及尚待的錄前驗收；`recording-ready` 通過才可標可錄。Notion 同步本身不更動 canonical、已凍結 raw、registry、持倉或已錄進度，不等於公開發布。下方〈2026-09-30 單審先交可錄頁〉是未授權實驗、預設關閉，不改變這條：同版完整 `recording-ready` 通過才可標可錄；程式仍不寫 Notion 狀態欄。

### EP55 起的 Code 錄前交付 consumer（歷史流程，非 Drive 候選稿 writer）

`tools/run-podcast-delivery-job.mjs` 接在上述既有十分鐘觸發器。本機 author runner 必須已驗當版為 `SELF_REVIEWED_DRAFT`，Code 才短暫取得同一個 writer guard 核對版本；BUSY 等下一次，不搶鎖。模型只讀互審期間釋鎖，只寫 Code 工作目錄；不再等待 Cowork 18:30 修稿。採用／回填 review／Notion 前再取鎖並重驗當版。Claude Code 第二讀、Codex 跨模型反證與 Codex 互讀整合只處理當版；需改內容時由本機主筆整合並重簽，不在後面偷偷拼稿。Cowork 只讀回報，不是修稿者。

互審退件若真正欠缺只有本人能回答的交易事實或取捨，reviewer 在既有裁決 JSON 可加一個 `owner_question` 短問句；現有通知把問句放在下一步前面，Code 接到後一次向本人核對，不讓問題埋在長篇反證裡。已綁本集裁示不重問，可由資料查證或主筆修稿解決的問題不填；此欄不是新作者鎖，也不放寬持倉揭露或 recording-ready。`owner_question` 沒有填時，普通退件仍由本機主筆修稿。

兩方接受後，程式將staged稿件／標題／研究exact bytes接到canonical，僅補缺少的Code支持檔。既存canonical、已綁原料或本人手改有衝突就保留原件並報待修；不touch檔案假造研究時序。原 `check-recording-ready.mjs` 真正通過後才同步Notion。圖卡不列入這條錄前gate。每集最多兩輪付費互審；同版Notion故障只重驗與續同步，不重做研究或重叫模型。

**2026-09-17 重試與回饋修正：** 任一方明確退稿後，`WRITING_REVIEW_REQUIRED` 加 `awaiting_revision:true`；相同來源與自審指紋後續輪詢只等待，不重叫模型。現在由本機主筆依具體反證整合、重簽後，由既有 checker 核對新版；上限仍是每集兩輪，不隨改版重置。額度用完時 `next_action` 與同集 review 明寫交 Code 檢查，不自動擴大費用。模型／傳輸失敗仍以原本兩輪上限重試。原始反證存 `data/delivery-jobs/ep<N>/latest.json` 的 `error`／`review_issues` 及當輪 reviewer 原件；寫進 review 的 Code 回饋反引號編碼為 HTML entity，避免自審解析器將 self-review 範例當成新的機械契約，每行另加引用前綴供人閱讀。延後釋鎖的回饋也走相同規則。

**2026-09-30 單審先交可錄頁：未授權實驗，預設關閉（同日 P0 封存）。** 當天一度寫成「EP60 起、本人裁示」：Claude 初讀 ACCEPT 就把當輪快照稿送 Notion 錄音頁並通知「可錄稿已交」，Codex 跨模型反證、最後互讀與完整 recording-ready 排在後面。這沒有本人裁示，不得稱「本人裁示」或「EP60 起啟用」。本人尚未決定可錄門檻要單審還是雙審；不論選哪個，都要同版完整錄前 machine gate（`check-recording-ready`：持倉、日期、來源、固定單元等）PASS 才可標可錄，而實驗分支只跑週三固定單元檢查，照現況不能上線。程式上只有直接 import `runDeliveryJob` 並傳 `unauthorizedSingleReviewRecordableExperiment: true` 才會走這條分支；CLI、launchd、production tick 都不傳，也不讀環境變數。production 維持上文雙審順序：主筆 `SELF_REVIEWED_DRAFT` → Claude 第二讀 → Codex 跨模型反證 → Claude 最後互讀 → 採用 → 同版完整 `check-recording-ready` → Notion 唯一錄音版；production 通知不會出現「可錄稿已交」或「錄音不受互審影響」。背景：EP55–59 只有 EP56 走到 DELIVERED（播出日 23:53），主持人一直拿暫存稿錄；慢有多個主因——上游原料晚、作者研究／寫稿耗時、互審串行且會失敗——不只互審後置（EP59 實測時序見報告 §2）。同日已接上 production 的其他改動：Claude 初讀退稿後的修訂版，Claude 只重審差異、Codex 仍全稿；當版被具體退稿時 author runner 同一窗內可補一次修訂呼叫，第二筆退稿才交 Code；Notion 上的 staged 頁停在較早投影時，正式採用不覆寫該頁、fail closed，Code 具名通知新舊投影與差異，落後的是交付時序，不歸主持人。本人錄完的停止檔存在時，`run-podcast-delivery-job.mjs --check` 唯讀回 `RECORDED_PROTECTED`，原 `latest.json` 狀態放 `history_status`。報告：[review/ep59-opus-max-three-line-closure-2026-09-30.md](review/ep59-opus-max-three-line-closure-2026-09-30.md)。

**2026-09-23 EP57 減時修正：** 人工 `run-podcast-delivery-job.mjs --repair`（任何會叫模型的執行）與排程 tick 共用 `data/.production-tick.lock`（`tools/lib/production-lock.mjs`）；鎖被持有時 exit 75、不叫模型、不搶鎖。Claude 第二讀結束後，付費 Codex 前程式先驗 memo 存在、輸入未在第二讀期間改版，並把 memo 逐 byte 複製成 proposal 的 `research-claude.md`（Codex 不再手抄）。週五事件檔適用與否由 registry `slot_type` 決定並寫進 `latest.json` 的 `event_files`；週三 reviewer brief 明寫 N/A，不得以缺檔退件。`research-claude.md` 的 1800 字上限是寫稿前研究 memo 的內容規範；交付 lane exact 採用的寫稿後審查原文（evidence 驗過 exact 與雙簽）只守 600 字下限，其他檔上限不變。報告：`review/ep57-production-latency-repair-2026-09-23.md`。

**本人已錄完、音檔尚未交付：** Code 收到本人直接確認後，可留 `ep<N>/cowork/recording-completed.json`（`host-recording-completed/v1`，集號、播出日、原話與實際觀測時間）。這是可信工作區的停止訊號，不是音檔 binding、身分認證或稿件 SHA 驗收；Cowork 不自行建立、修改或移除。當日 status 回 `RECORDED_PROTECTED`，錄前 delivery 不再採用稿件；聲明壞掉回 `RECORDING_STATE_BLOCKED`，保留原件交 Code 檢查。日期不符仍回 `SKIPPED`／`NOT_DUE`，同樣不執行錄前交付。research／writing prepare 的 writer 入口和各步驟前也會因任一錄音聲明或 binding 存在而停止；唯讀 check 可保留診斷。此保護不禁止工具外的人工編輯、不代稱全檔不可變；收到音檔才接既有錄後流程。已錄 EP55 的歷史退稿／驗收缺件不倒填成功。

這條新流程的實際順序是**本機 Claude Code 研究與成稿 → Codex 跨模型反證＋Claude 第二讀 → Code 錄前交付**。Code 本輪後補支持檔，不冒充寫稿前的研究。EP55+錄前驗收讀交付收據的`post-writing-mutual-review`：核對當版來源／自審內容指紋、完整採用集合、反證與第二讀原文及實際執行順序；搬檔產生的mtime不能代替這些證據。壞收據直接擋下，不能退回舊mtime檢查蒙混；字數、口吻、段落、行情、事件、週三固定單元等原有檢查仍全部執行。沒有新consumer收據的既有編輯路徑保留原規則，EP54及更早不追改。多模型與程式只能證明版本與程序一致；內容好不好仍由實際讀稿反證，不能用兩個名字或自評分數保證品質。

進度與崩潰續接存 `data/delivery-jobs/ep<N>/latest.json`，不是暫存；Notion回執仍在同集review引用該檔的受管理block IDs、來源SHA與讀回時間。Notion操作者是Code程式（delivery job），直接啟動本機設定的`notion` stdio MCP，憑證不外流；依R052，Claude或Codex都可執行此程式；集數頁不以connector直接寫（含Cowork）；要改內容就審核後改來源檔再跑程式，程式不讀review裡的修改請求。先查是否已有同集頁、讀exact頁與blocks，成功後再讀回全文及順序；網路中断可按已知前綴續接。已存在但無本機歸屬回執的頁、本人手改、已交版本又改稿，保留原件並交Code核對，不能建立第二頁或自動覆蓋。`--check`只讀工作狀態，不能當Notion現場讀回。程式測試與手動空跑不等於2026-09-16實際無人值守成功；A 裁決檔綁定依 R042 提前接入 EP55 起兩集型兩階段；C 熟研究包仍等那輪證據後才實作。

模型耗時與成本另看 `data/delivery-jobs/ep<N>/latest.json` 的 `model_usage_history`：每次呼叫各記實際耗時、可讀到的 token／成本回執；重試與修訂不覆蓋舊輪。CLI 沒回執時只記耗時，不推算 token；此統計不代替內容互審。

## Code 雙方接什麼

Codex＋Claude Code 擁有上游規劃責任：研究產業機會、互審課程月份理由、安排每週三主題並完成研究交接；不能只等主筆成稿再反證。沿既有課綱、研究 memo、`editorial-debate.md`／`editorial-thesis.md` 保存安排与採用理由，不新增平行課表。交接後雙方各讀原件做稿件反證，互讀與採用結論集中同集 review；主筆回報上游問題時由 Code 接回處理。內容驗收後接 audience、research／rundown／draft，跑原 recording-ready。主筆與 Cowork 都不能直接改 canonical draft、title、calls、持倉或成績；Codex 驗收後接正式檔，主持人錄音決定實際口述。

圖卡數字可先做，共用判斷承接同一採用 thesis；三系列仍按原窗口與固定版型。標題、圖卡待修不擋錄音，音檔與稿不同時再校正文案。持倉只承接已綁 `holdings-source.md` 中本人確認的事實，研究 memo／同業名單不能新增成交。產業地圖只有 published actual transcript 與 anchor 才能 finalize；教材順序不能當買點。

**流程覆核的讀取範圍：** Code 派覆核任務時，要求依本檔「每階段讀序」將 research／writing 兩條完整走完，涵蓋 brief 綁定的方法、口吻校準原件與完整裁決紀錄，以及 `voice-profile-奎叔.md`、`audience-and-tone.md` 等其餘已綁方法來源，並檢查 `tools/build-cowork-brief.mjs` 的實際注入文案。以當版 `required_inputs` 為清單逐份核對，尚無新集 brief 時查 builder 的綁定宣告；不得把固定五份檔名當成完整覆核範圍。索引轉述、原規範、注入文案與 gate 有矛盾時交 Code 修正，不更改原生排程或已凍結 brief。

**Code 核心回歸入口（2026-09-15）：** 修改研究交接、稿件驗收或結算接線後，在 self-media 根目錄跑 `npm run test:podcast-runtime`。固定清單維護於該 repo 的 `package.json`，包含 `compute-verdicts.test.mjs` 與 brief／交接／staged／交付檢查；不再靠每輪手挑163或242項。完整 `npm test` 原本也涵蓋這些測試，核心回歸是較小的固定集合，不能冒稱全套或自然排程成功。fixture 另以 Node ESM parser 檢查全部靜態 import／re-export 的傳遞依賴，漏 transport 或 threshold 會有具名負例；不以 skip 或放寬斷言處理缺件。此為 Code 測試作業，不加進主筆寫稿排程。

**R042 完整裁決讀序：** 2026-09-14 本人裁示 A 先做；EP55 起在原九份補綁原件之外，新增 `decisions/owner-rulings.jsonl` 為 `owner_rulings`。research／writing 都在讀詞庫及其餘方法規範前讀此已驗原件。只有 `owner_words_verbatim: true` 且沒有 `source_type` 才能引用為本人原話；無 `source_type` 的 false 是所選選項，有 `source_type` 的是推定、更正或協作提案，不得引用為本人裁決。沿後續 `supersedes` 查更正，不回寫舊行，也不因舊行仍標 current 而忽略更正。本人裁決在適用範圍內優先於舊規範轉述，但不能放寬資料誠實、來源驗證及未授權寫入；有衝突在同集 review 留裁決 ID 與採用理由。SHA 變動須重建下一輪 brief，不在消費中改原件；C 維持原排期。

## 每週學習怎麼留下

**2026-09-13(Sun) R036 編輯歸屬：** `voice-lexicon-奎叔.md`、`pre-write-transcript-review.md`、`tools/script-vs-delivery.py`、`tools/voice-edit-verify.py` 與 `tools/voice-lexicon-attribution.py` 由 Cowork 維護。Codex／Claude Code 只提反證與修訂工單，不直接編輯這五份檔案；綁定、測試、gate 與錄後接線由 Code 維護。工具缺陷交 Cowork 修正後，由 Code 重跑驗收。

**2026-09-14(Mon) 本人單次例外授權：** 本輪由 Claude Code 窄修 `script-vs-delivery.py` 的 `paras()` 長串與短尾斷句缺陷，Codex 獨立驗收；不擴大到其他口吻工具或詞庫，修畢維護歸屬仍按 R036。工具 SHA 改變後，以同版工具重算累積時序再比较，不把算法造成的段數改變當成寫稿進步。詳見 [本輪互審及修正狀態](review/long-term-memory-2026-09-14.md)。

**最終版本責任適用雙方：** 任何改動使 script SHA 改變，舊自審即失效；最後改稿者須對最後交付版重新審核、重簽，不得沿用舊 SHA 的通過紀錄。已錄 EP54 保留原件與 drift 紀錄，不倒填歷史。

**本人新目標：** 觀察固定 `cover < 0.35` 的「本人自己加的段數／實錄千中文字」是否下降，不再以提高稿件口吻密度作成效目標。比較必須使用同版工具、相同語料篩選與分母；EP55 收到實際音檔並產逐字稿後才回報，不在寫稿完成時代算。

當前待 Cowork 處理的工具反證與裁決歸屬更正見 [`review/voice-memory-cowork-followup-2026-09-14.md`](review/voice-memory-cowork-followup-2026-09-14.md)。候選時序以 `cleaned_metrics` 為比較依據，外層 raw 欄位只供重現舊 CLI；勿混用兩版分母或名次。

**2026-09-14(Mon) 錄後詞彙歸屬：** `tools/build-transcript.mjs` 每次寫出 `ep<N>-逐字稿.md` 後，自動跑 `tools/voice-lexicon-candidates.py ep<N>`，只產 `data/voice-lexicon-candidates/ep<N>.json`。既有逐字稿補跑用同一 Python 命令，不重轉音檔。`--check` 只計算不寫。結果含截至本集的成對語料來源 SHA／bytes、監測詞的稿／錄次數與例句、達標候選、未達標理由，以及累積段數時序。訪談未分講者、上架音檔未分廣告、錄音 binding 顯示稿已變動者不進歸屬；缺稿留 GAP，其他執行錯誤明報，不阻斷已完成逐字稿或錄音。

候選門檻：稿出現至少三個不同集數且實錄零次；或成對語料稿零次且自發至少三集。**只產候選，不自動寫詞庫、不自動新增 error 禁詞。** 本人明定可用的詞不能由統計翻成禁用。主筆回看最新已有實錄時，也讀該集候選檔的相關例句與趨勢，在同集 review 留採用／拒絕理由；缺候選只記缺件，不為寫稿重跑原始研究。核可後由 Cowork 維護根詞庫，仍須排除 ASR、漏錄、引用別人與舊稿版本的影響；已有本人裁決者不重開選單。原檔不可靠時不核准。

時序同時保留既有下四分位候選、固定 `cover < 0.35` 的段數、每千中文字比率與平均覆蓋率。下四分位不能當跨集進步 KPI，段数是句讀切分而非語意段；資料不證明因果，也不把本人有價值的臨場補充當錯誤。觀測限監測詞與可比語料，不宣稱自動學會全詞庫；新發現詞可用 `--terms-file` 明示加入觀察，入庫仍人工核可。候選檔是可變編輯回饋，不插入本輪已凍結 brief，不改既有研究 prepare/check。

**2026-10-03(Sat) 前集逐字稿權威（D-v2 第 4 項）：** `build-transcript.mjs` 寫出 `ep<N>/transcript-receipt.json`，`review_status` 一律為 `asr_draft`。逐字稿 lane 的產出方在同一 lane、Notion 同步前跑 `node tools/select-prior-transcript.mjs ep<N> --list`，列出候選 path／SHA／bytes／provenance／review_status，交由非產出方檢視 exact bytes 與來源 receipt，再以 `--path --sha256 --reason --by` 明文選定，`--by` 填實際選擇者，作為下一集的前集實錄。週五集的這份選定同時是下一個週五 brief 的 `parent_friday_transcript`（上週五開獎實錄），所以週五逐字稿有候選卻沒選定，下一個週五的 research 一樣停止；研究凍結後寫稿沿用研究那一筆，不補挑。EP61 起 research brief 沒有選定就停止並印出候選與上述指令；選用 `asr_draft`／`unknown` 合法，不表示已人工聽校；`human_reviewed` 須另附含 `TRANSCRIPT_SHA256=<同一 sha>` 的審閱證據。選定後讀回 authority generation／selected path／SHA／bytes／review_status，核對選擇收據，再讓下一集 research 凍結該份來源；writing 沿凍結 bytes 消費，不隨新 ASR 改換。選擇收據已寫出、pointer 未建立時，以同一指令重跑；僅在原選定來源及審閱證據仍通過 exact-byte 驗證時補完，驗不過保持 pointer 不動並回報。已選定後若要換，rebind 尚未實作，停止並另提 rebind，不手改 pointer、不刪收據。權威選擇失敗須明報，不得把它說成下一集已可消費。

EP55 起，research prepare 在既有入口自動產製 `cowork/shared-research.json`，research／writing 兩階段都實際綁定 `shared_research` 的 path／SHA／bytes；後續 check 只讀該集副本，不回頭讀 latest、不要求 Cowork 取得掛載外的看板原件。這份共用研究由產業地圖的具名公司／主張、看板具核對日與來源的公司分類、投資方法教訓分類及選股結果報告中的所有案例機械投影；各筆有原研究日、可用日、來源與狀態，歷史資料不稱為當期行情。今天重新整理的檔案不能倒填成過去已知；需要回放就讀當時凍結版本。原件不改，EP54 與歷史 replay 不追綁。

研究先按本集公司與問題讀相關記憶，檢查原理由、當期新增證據及反例，再形成新判斷。`source-verified` 只複述原研究標籤，不代表本次重新查證；`open` 教訓與歷史排除案例不能變成正式規則或新勝率。將採用的 record ID／版本 SHA、本集如何使用、未採用理由與下一驗證點，留在既有研究包與同集 review；原 `cowork-self-review.lessons` 照用，不新增作者鎖。Code 檢討確認後仍追加原 error ledger，下一輪 producer 自動收取，不能讓模型自行修改舊主張。看板透過既有私有 research store 讀同版本投影；發布失敗另外記 `data/shared-research/publish-receipt.json`，不拖住已備妥的錄音原料，也不把本機生成稱為線上已讀。

同次 prepare 也重建課程的資料包與備查來源，沿用同一版本；課程原估值日期、教學選股與買賣条件不會因此自動更新。缺失或損毀的研究來源單獨列 gaps，其他可用研究照交；已凍結副本若損毀則停止使用該份，不偷換最新版。私人持倉與原 error ledger 的自由文字不跨產品轉送，不能把報酬輸贏或私人交易塞進通用知識。

跨機發布走既有 SSH 的 `publish-shared-research.mjs --vm`，由 VM 現行 API 的環境載入私有 research store，憑證不搬到 Mac。`data/shared-research/publication-authorization.json` 控制這份研究投影的外送；本人於 2026-09-13 明確核准共用研究投影與程式送至自己的 `34.80.207.76` VM，因此已啟用。授權不涵蓋私人持倉、音檔或憑證。未授權時仍只留 `AWAITING_UPLOAD_AUTHORIZATION`，本集本機原料照常產製；授權與正式發布成功分開判定，後者須有同 SHA 的遠端寫入及讀回回執。

方法只維護在 `editorial-method.md`。原 calls 與窗口不改，程式結算後由本機 Claude Code 主筆解釋、Code 雙方驗反例；正式採用教訓由 Codex 去重追加 `review/error-ledger.jsonl`。EP54 起 brief 明示前一已發布集的 review 位置，主筆讀最近自審與下一驗法，取用身份與原句留本集 review；Cowork 只讀回報缺件，不是內容主筆。這份可變編輯回饋不綁進凍結 raw，避免前集追加交付回執讓下集卡死。普通編輯改善可自主試用，不等人每集轉貼；仍須用本集原句與後續實錄驗證，不能拿前集 review 當行情或交易證據。完整結果／分母看結算與 `selection-validation-report`，錯誤帳不是勝率表。

`review-error-ledger.mjs` 只是提醒工具，沒有補帳／reconcile 功能，跑過不代表新教訓已登錄。流程教訓不計投資失準；Q1 絕對報酬不偽填 `benchmark_adj:true`。Friday EP54 起由同一 prepare 產 selection-validation。策略改動仍守原四週檢討、新 policy 向後生效。

## Scheduled 固定任務指令

保存的舊 prompt 透過「先完整讀 current 本檔」承接週三／週五改由本機 CLI 的裁定。生效兩種 slot 的 Cowork 不啟動寫稿、不取得 guard，改讀本機主筆回執並回報。下列引文是舊設定紀錄，不代表已修改遠端任務。自然排程完成須有下一輪真實收據。

正式任務為 `韭菜之聲｜週三週五研究與寫稿`（`trig_01MdbaS6jd2FfFLD9NXCPvp5`），已綁定上述本機資料夾，使用 Opus 5。台北週三／週五 **16:30 開始、18:30 補跑**，UTC cron 為 `30 8,10 * * 3,5`。維護這一個任務，現有每日盤中／盤後任務不動。每次是全新 session，任務已保存完整指令，核心如下：

> 每次先完整讀 current `cowork-workflow.md` 與 `editorial-method.md`；核對日期與 registry、鎖定本輪 exact 集號。週三／週五由本機 author runner 取得 guard、以已驗 brief 自主研究、整稿、標題敘述與全稿自審，依既有 check 續作到 `SELF_REVIEWED_DRAFT` 或明確外部缺件；Cowork 只讀回報，不取寫入鎖。Code 反證平行，主筆整合結構修訂；當版無新反證才 NOOP。週三 Artifact 是獨立後置 lane，Notion 與學習紀錄仍依 current 契約，個別回報完成範圍。

⚠️ 上面保存指令靠開頭的「先讀 `cowork-workflow.md`」承接週三 Artifact 後置 lane。2026-09-07(Mon) 已依使用者要求，由 Claude 原生 CLI 建立 Artifact 並用原生工具讀回正文；固定身分與回執見 [`wednesday-artifact.md`](wednesday-artifact.md)。Artifact 的排程更新與主筆 runner 分開驗證；Artifact 暫時不可用時只記 pending，不以 HTML 冒充，也不阻擋腳本、圖卡或錄音。

Artifact 需要原生工具時，使用真實 TTY 執行 `bash scripts/launch-claude.sh --local --interactive <brief檔>`（workspace 根目錄），請 Claude 更新契約中的同一原生連結。一般 `--print` 屬 SDK 模式，Artifacts 預設關閉；該模式缺工具不表示 Claude 無法建立。無需把 Artifact 能力當作主筆 runner 的前置條件，也無需 Desktop 對話或 GUI。 [官方 CLI Artifacts 說明](https://code.claude.com/docs/en/artifacts)。

本機讀取能力以 Desktop 建立時的 folder／device 授權與讀回為準；遠端模式不能假設讀到 Mac。建立後須讀回任務與時間／資料夾，再驗真實任務交付，本機 tests PASS 不算 Scheduled 成功。[官方排程說明](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork)。

**2026-09-10 實測：** 同一正式任務仍綁本機 podcast 資料夾，原生介面明示 Requires this computer；Mac 與 Desktop 必須可用。原生 API 改 prompt 回 needs_device_approval，改由 Desktop 的 View scheduled task → Edit 僅更新 Instructions，Save 後已全文比對，Cowork 另以原生工具獨立讀回。相同任務的 Run now 冷啟動已讀 current 契約並正確走非錄音日 SKIP；這不是週五完整交稿驗收。各 session 提供的 Projects／Artifacts／memory／connectors 不同，不能由某模式缺工具推論整個帳號做不到，也不能由設定 connected 推論已完成操作。現況、官方來源、保存讀回与真事件待驗項集中 [錄後自主協作稽核](review/cowork-autonomy-2026-09-09.md)。

既有集接續只由操作者明示 `--resume-recording`，保留原 run 與真實驗收時間。EP52 pilot 已於原 review 封存；版本前進後不重跑舊 brief 的 current 驗收、不倒填日期或 receipt。

### 用舊交易日實跑除錯

使用者要求歷史重播時，先在 `.tmp/friday-replay-<id>/docs/self-media/podcast` 放實體 tools 與必要原件；不複製音檔、不改正式 registry／預測／持倉。行情依歷史交易日重抓，`replay-receipt.json` 釘住原 preclose 與真正重抓的 postclose SHA、bytes、真實取得時間。這是流程驗證，不能當成事前選股回測。

只在該隔離 root，用明確 `--episode ep<N>` 加 `--replay` 跑原 handoff 的 research prepare/check、writing prepare/check；guard acquire 同樣加 `--replay`，release 仍只認本輪 exact episode＋token。禁止 `auto` 選錯集、禁止與 `--resume-recording` 混用；正式 root 不能使用 replay，隔離 root 遺漏旗標會擋下。只讀 brief/staged checker 依已驗隔離回執重建模式，不必另加旗標。

研究資料分清交易日、發布日與取得日：滾動 RSS 過濾後零篇會列 gap，由執行回放的研究者查當時可驗的原文；重抓的法人修訂、後來新增的法說簡報不可偽裝成當時已知。兩週個股原料由 prepare 自動補 cache 再投影，不靠先前人工跑過。實跑產出和雙方反證放同一隔離 root，正式排程與正式交付不受這次重播影響。

## 歷史驗收

2026-09-08(Tue)、2026-09-09(Wed) 兩次驗收原文已整節移至 [review/cowork-workflow-acceptance-2026-09-08-09.md](review/cowork-workflow-acceptance-2026-09-08-09.md)，屬當時紀錄，非現行契約。
