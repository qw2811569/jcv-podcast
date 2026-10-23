# C05／C06 既有 consumer 盤點與最小接線工單

**結論：保留既有課表、全市場原料、研究主線與前集來源權威；只需三張有界接線票，不重建平台。** 課表確實自動進 brief／author context，但 W05+ 缺當週採用路徑；週五已能從追蹤池外供料，主線 issuance 到 brief 卻有真契約不相容；前集 actual／calls 與公開 metadata 已有 consumer，手寫 previous-review／prior-debt 尚未形成明確綁定。

本票只讀 source，執行兩個局部 probe，沒有模型、network、正式操作、Git mutation、程式或 policy 修改。完整 argv／exit／stdout／stderr、兩段 probe source、來源前後 SHA、逐項 source 行號與完整工單見 [JSON](C05-C06-current-consumer-audit.json)。兩個 harness exit 0 代表觀測成功，不是整套系統／正式可錄通過。U27 已選 **Claude web 為主要入口**；桌面保留相容，本票不加 Mac folder 或前端門檻。

## 現況必須分開讀

| 資料根 | 實讀結果 | 可推論範圍 |
| --- | --- | --- |
| main 本地 registry | active EP64 | 本地快照，不能當正式 current |
| integration 本地 registry | active EP62 | 本輪 source／probe 根，不代表正式 registry 回退 |
| EP66 packet 保存的正式原件 | active EP66；2026-10-23／fri／in_production；80 個原件 | 與 root 的正式事實相符；本票未重新連正式查 live |
| main 本地 series-state | 已有 EP51/53/55/57/59/61/63；EP53/55/57/59/63 的研究仍 pending；EP61 是 extended／maintain | 和 integration 只到 EP59 的版本不同，不能互相覆寫 |
| main 與 integration 的課表／Q4 | 課表 SHA `aac8792e…`、Q4 SHA `e49e4a7e…` 相同；W05–W08 仍 CCL provisional，Q4 `as_of`、`cash_valid_through` 都是 9/30 | 是歷史排程／研究提案，不是今日選股順位或今日現金指令 |
| EP64 真 issuance | `CASH` 一筆、股票 call 0；原件 SHA `274f3f13…`；settlement_ref 未補 | 主動零檔與漏發分開；不改 v3 原觀察窗，不用後來上漲回寫 STOCK |
| EP65 actual | packet 明列 GAP，DRAFT／Notion 文字沒有 actual 或 ASR provenance | 不稱已逐字聽校；RSS description 只證公開文字 |

main series-state SHA `7a2ab8de…`，integration 是 `68a7b6e6…`。本輪 P1 的 `4/25 covered／next W05` 特別限 **integration 的本地舊 state**，不外推 main 或正式進度。

## 哪些已接上，哪些仍靠文字或缺件

| 路徑 | 真 producer → consumer | 狀態／限制 |
| --- | --- | --- |
| 週三排課 | `run-cowork-handoff.mjs:236–259` → `prepare-industry-map-week` → materials／shared research → `build-cowork-brief` | 已自動；按 registry air_date 找課表格，不因今天熱門股自行換題。研究改變時先改未播課表及依據，已播保留。 |
| 當週研究 | `prepare-industry-map-week.mjs:651–738` → 錄音 commands 的 `--check` | current prepared entry 要 ≤4 日動能、非 pending 觀點、反證／checkpoint／draft anchor；chain baseline 另有 45 日門檻。這些不是 Q4 當週採用證明。 |
| 產業排名供料 | `industry-map-binding.mjs:18–110`，EP63+ Wednesday ready／deferred → brief | 已有同日 20/20 repriced 與 receipt／SHA 邊界；另有 earlyMismatch invalidation／已錄更正路徑。它會讀遠端及寫 latch，本票沒有執行。不要重建另一個市場排名入口。 |
| Q4 採用 | `build-cowork-brief.mjs:463–489`；T−1 `check-industry-q4-due.mjs:30–47` | W04 有日期、三把尺、獨立反方採用驗證；W05+ 只允許 provisional 然後 return。到期工具只處理 W04。未見 `cash_valid_through` 的 production freshness gate。 |
| author 語意視圖 | `podcast-author-context.mjs:225–255`，由 `run-podcast-author-job.mjs:912` 產生、研究／writing 各自使用 | 已接；保留原 brief 為權威並轉出語意。不是新的選題器。P2 小 fixture 只證新綁語意可沿既有 projection 傳遞，沒有認證 production brief。 |
| 週五研究主線 | `run-research-mainline-job` → calendar／index／policy preflight → Codex/Claude 獨立 memo → paired universe+proposal → 同 proposal SHA 互審 → issuance／index journal | 已有真程式。v2/v3 窗口、四週 review、重試與 revision、23:00 停啟模型／當日截止均沿原 lane。沒有固定 tracking 9 檔限制。 |
| 全市場到候選原料 | `resolveMaterialCandidates` 取 current universe，否則取 intake candidate_union＋市場 top/bottom＋tracking，另加明列補件 | 已有；P2 用 EP66 保存原件得到 **81 檔＝追蹤 9＋池外 72**。這是原料覆蓋，不是 81 檔全深查或當週採用排名。 |
| universe／選擇 | `validateResearchMainlineCandidateUniverse:769–899`／`loadDecisionInputs:353–409` | 兩市場＋MOPS_WINDOW／SUPPLY_CHAIN_PEERS、至少 2 候選／1 deep dive、STOCK 必在深挖集合；禁止聲稱窮盡全市場。EP64 真原件為 17 候選／2 深挖。原料→memo 的查證仍依 prompt／研究者，不等於全市場自動選完。 |
| issuance 後續權威 | `friday-selection-authority.mjs:95–124` → `prepare-friday-release.mjs:196–225`／hybrid Q1 | 已有 exact index／issuance／policy 權威。沒有 issuance 不能猜 CASH，也不能退回 scanner Q1；process terminal 另有合法分支。`selection-validation.mjs` 是另一路 shadow warning 實驗，不能替代此主線。 |
| 主線→brief | `build-cowork-brief.mjs:906–949` 的 `currentResearchReceipts` | **靜態契約缺口**：forecast Q1 宣告 issuance_ref 才觸發；現有固定 role／日期檔名不相容真 issuance。需窄 adapter，不需新策略。 |
| 前集 actual／上個週五 | `resolvePriorActualTranscript:655–738`、`parentFridayTranscriptDisposition:1398–1455` | 已有明文 transcript authority 與凍結 SHA；最近有 actual 的前集可向前回找，和上個 Friday calls／actual 分開。缺件保持 absent／GAP，不用 draft 代 actual。 |
| 公開延續 | `public-release-context.py:53–90,287–365` → author `ensurePublicContext:761–783` → research／writing prompt | 已自動讀公開說明／已知 IG；明標 `audio_transcribed_this_run:false`。既有 receipt 只按 path/SHA 重用，無 current-window TTL；SHA 完整不等於剛重新讀回。 |
| previous-review／prior-debt | 本輪已有 `review/ep66-recording-2026-10-23/prior-debt.md` | 有人工原件；在本票檢查的 production tools 中未找到明確 literal producer／receipt binding。prompt 有回收要求，不能據此宣稱程式已逐項讀取／結案。 |

P1 真 consumer 觀測：`--status ep59` 誠實列出 covered-with-pending；Q4 resolver 接受原 9/30 Q4 作 W05、W08 provisional，`currentRulers:null`；把 W08 旗標改 adopted 反被拒。因此缺口是「前向採用流程」，不是少一句提醒。W04 原判準有檢查，不應刪掉。

主線到 brief 的 source 級反證：真 EP64 issuance 有 canonical 全域 MAINLINE、兩筆 CATALYST、MARKET、CALENDAR，以及 `research-mainline-mutual-review-r2-2026-10-16.md`；現 bridge 卻要 dated episode-local MAINLINE、單一 role、v1 mutual basename，並沒列後三種來源。**本項未做第三個執行 probe**；工單正測須直接覆蓋真 producer shape，不能只換測試檔名。

## 最小工單（由 root 決定派工；本票未實作）

三票共用 builder，應在 C03 exact handoff 後依序接線；不要讓多人同時改同段。每票只跑 own direct suites；真 native readback／整合 CI 由 root 另依 accepted exact tree 處理。

### C05-L1：前向週次採用與到期檢查

**Owner／檔案**：課表與 brief owner；只改 `tools/build-cowork-brief.mjs` 的 Q4 resolver／industry inputs、`tools/check-industry-q4-due.mjs`、`tools/industry-q4-binding.test.mjs`。

**Deps／工作**：先有下一個未播 air_date 的真機會比較與不同研究者／反方採用原件、原料 SHA／日期，並核 current registry／IMAP ready 或 deferred。沿 W04 既有 result／review 形狀，為未播 week 選對同週結果；不從本地 EP62/64 猜正式集號。研究可帶 provisional 候補與 gap，writing／錄音中的已採用主張要有當週證據；9/30 cash rule 不延用到本週。擴既有 T−1 checker，不加 timer／平台，不改 W04／已播 W05–W07。

**正測**：W04 原件照舊重驗；真未播週 adopted／來源／日期一致時，同結果入兩 phase brief 及既有 author view；provisional 可研究但不冒充已採用；IMAP deferred 不帶排名。

**反測**：只有舊 9/30、只有 adopted 旗標、錯 week/sector、未來原料、來源漂移或自己審自己均不能取得 writing 採用；不回填舊 pending／actual。

**Done／Reject／Rollback**：一份同週採用被既有 producer/checker 共用、own tests 過且歷史 SHA 保全才完成。只改 prose、先擋研究造成循環、放鬆日期或改已播史即拒。rollback 只移除此候選碼差，保留新研究／失敗收據，不 reset freeze／舊 state。

### C06-L1：真 issuance source_refs 到既有 brief 的窄 adapter

**Owner／檔案**：主線→brief adapter owner；只改 `tools/build-cowork-brief.mjs` 的 `currentResearchReceipts` 與 `tools/build-cowork-brief.test.mjs`。

**Deps／工作**：以真 issuance／universe／index／calendar／memo／r2 原件及既有 strategy checker／lineage 為權威，按合法 role＋path＋SHA 綁定。保留合法重複 CATALYST；global MAINLINE、r2、MARKET、CALENDAR 都須按既有 contract 查證，不改成任意路徑 allowlist。不重寫 81 檔材料聯集、研究策略、發行／結算或評分。

**正測**：真 v3 CASH refs（global MAINLINE＋2 CATALYST＋MARKET＋CALENDAR＋r2）經真 build/check brief 到 author context；STOCK 仍只取合法 deep-dive；v2/v3 舊 policy 與歷史 brief 同義。

**反測**：跨集／錯日期、錯 issuance_ref、原件 SHA／r2 簽核／日曆漂移、同 role 任意 path 均拒；無 issuance 仍精確 GAP 或已驗 process terminal，不能轉 CASH／scanner／固定九檔。

**Done／Reject／Rollback**：直接真 producer-shaped fixture 證上述 bridge 可用且 own tests 過；丟掉來源、擴全域讀路徑或改 policy/issuance/index 就拒。rollback 只還原 adapter/test candidate，保留原件與負例。

### C06-L2：前集欠帳進同一份 brief，公開讀回標明新舊

**Owner／檔案**：前集延續 intake／author owner；只改 `tools/build-cowork-brief.mjs`／test 的既有欠帳來源 binding，及 `tools/run-podcast-author-job.mjs`／test 的 `ensurePublicContext`。`author-context` 已能轉送語意，不用另造一套。

**Deps／工作**：沿既有 per-episode previous-review／本輪 prior-debt 結果與真 source refs，綁來源集號、evidence kind、日期及 SHA；由兩 phase 看同一版本，不新開 debt service／ledger。公開讀回 key 要分 current episode／attempt/window，重用舊 receipt 時明示；需要當輪讀回則更新或照實 unavailable/stale。R056、實錄選定、Friday 母體與原 author 額度／重試不變；不新增每集請主持人複製上傳的流程。U27 web connector 的接線不在此票。

**正測**：真已審欠帳原件與 calls/issuance 同版入 brief/view；EP65 actual 缺件仍 GAP，DRAFT／description 可作編輯背景但不變實錄；同窗 exact retry 可重用，跨必需窗口有新 readback 或明確舊／缺狀態。

**反測**：RSS enclosure／description／Notion 文字／staged 不可升 actual；最新週三不能替代前個週五；freeze 後 source drift、跨集或把舊 cache 說成當輪新讀均拒／顯式降級，不能補造本人舊判斷。

**Done／Reject／Rollback**：真既有欠帳 receipt 被機械綁定，actual-missing／public-only／cache-window tests 通過才完成。只加提示段、新平行 ledger、要求逐集上傳或將 pending 填完成即拒。rollback 只撤前向 binding/cache-key 碼，舊 authority／context／attempt 歷史保留。

## 證據範圍與保全

codebase-memory generation `2026-10-07T03:37:38Z`；工具 scope excluded/not_tracked，state metadata 已變，故 material claims 都用 fresh source／rg fallback。這是有界盤點，不以 graph 無節點宣稱全 repo 沒有能力。

本輪兩 probe 都零模型／零 network；P2 author view 只是小 fixture 的語意 passthrough，未跑 production brief checker。IMAP mismatch／public-release live capture／model writer／正式 source 沒有執行。政策 v1/v2/v3、評分與已播歷史皆未改；不以目前 81 檔或 17 檔當今日投資建議。新建文件只有本報告與 JSON。

JSON SHA256：`f53f6a4b826044ce1a94e5881b8acc88563d06e53ab6181c61bd026df4ab3352`。全部 source proof 逐檔完整 SHA 與 probe 前後比對在 JSON；封存時重驗相同。
