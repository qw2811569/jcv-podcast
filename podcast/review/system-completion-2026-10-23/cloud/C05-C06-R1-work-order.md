# C05／C06 唯一 R1：修復三個已證 consumer 反例

**執行任務：在下列 exact seed 的六檔候選上，直接實作 counterexample R1／R2／R3 的定點修正與行為測試，交可回收 diff。** 你是同一張工單的單一 Codex Cloud owner，不另派模型／下游 agent。root 填完整 base 後才派送；收到已填 pin 的工單就進入實作，不能只交設計、空 diff 或把 launcher 回傳當完成。

## 0. 固定來源、seed 順序與 ownership

- `ROOT_BASE_SHA=PENDING_ROOT_PUSH_PIN`；branch `p3/system-completion-20261023`；native env `6ad1968ccfd48191988f35f28ba7b8a8`。root 稍後提供新的完整遠端 40hex SHA；不得用舊 base `ec73290b`、本機／branch 最新 HEAD 或短 SHA 替代。
- 原實作 subject 是真 native task `task_e_6adafedba91483239d1262b665d5c493`，原 Pi thread `ffc1e903-d327-45d2-b82a-cfa01d4f074d`，decision **REJECT**。必讀同目錄 `C05-C06-pi-review.md/json`、`C05-C06-pi-review/G1.mjs/G2.mjs`、結果與原工單。Pi JSON SHA `47ced07729441152233423414d30e0a8d119d64c0b7478c46cbf8e747475848e`。
- **先驗 root base → 驗 full seed → 套 seed → 驗六個 after pins → 才修。** seed 是 `podcast/review/system-completion-2026-10-23/cloud/C05-C06-native-diff-terminal.stdout`，必須 **53596 bytes**、SHA256 **`117a603e946fb4b5030993fd343edaddc28e5ac58607581b00515bfbde6ba72b`**。它是原六檔完整實作差異，不是此次修正 delta，不能省掉或套兩次。
- Cloud 隔離 checkout 起點必須是 root 指定完整 SHA／tree；名字叫 work 可接受。若 branch 已前移，只可在乾淨隔離 checkout 定位該 exact commit。取不到 commit、有他人 dirty、seed 缺件／SHA 不符、pre-seed 不符 `C05-C06-recovery.json` 的六個 `before_bytes/before_sha256`，留原錯誤 `BASE_PIN_MISMATCH`／`SEED_PIN_MISMATCH`，不得 reset 別人的檔、3-way、忽略 patch reject 或猜另一版。
- **僅在 Cloud 自己的隔離工作樹**以 `git apply --check --whitespace=nowarn <seed>` 後套同一份 seed；立即逐檔重算下面 after pins，存 source-seed receipt。若 base 已含 seed 或套後不符，停止並具名，不做第二次套用。這不是對 controller/integration 的 apply 許可。

套 seed 後、開始 R1 前必須完全匹配：

| path | bytes | SHA256 |
| --- | ---: | --- |
| `podcast/tools/build-cowork-brief.mjs` | 151679 | `c685423c794e7a0be7809f65c67c64c31b1be010cac0224a3ef2ba21e4e24f79` |
| `podcast/tools/build-cowork-brief.test.mjs` | 248365 | `32cfb3d79fa9ca0c45a35ca55d4436b9c76c394f078b7657ea278e073be7e2ba` |
| `podcast/tools/check-industry-q4-due.mjs` | 3240 | `4479cf15350f6a170ef66e79038c592ceb7a758d8cf14cc415257aab1c5a4391` |
| `podcast/tools/industry-q4-binding.test.mjs` | 14335 | `d3785cd87414a8f27d02710b5d6d558bdcb6ed85bd54cf657b37d3b699ff6096` |
| `podcast/tools/run-podcast-author-job.mjs` | 86125 | `c45b3506c504d848e87aa1a64440e2d0118f0bc6787211cd5bf3fa4778daddb3` |
| `podcast/tools/run-podcast-author-job.test.mjs` | 139873 | `cfbc9628d5e6de5b7c43a91db2c9d772ea7390a53e4fe90370b984628945e33e` |

只有下列六 source/test 可修改，沿原單責任、不膨脹：

1. `podcast/tools/build-cowork-brief.mjs`：Q4 adoption/industry inputs 與其實際 brief section/projection 的同責任小函式；保留 currentResearchReceipts／策略 adapter 其餘既有語意。
2. `podcast/tools/check-industry-q4-due.mjs`：既有 T−1 consumer，與 Q4 resolver 共用原料／日期驗證。
3. `podcast/tools/industry-q4-binding.test.mjs`。
4. `podcast/tools/build-cowork-brief.test.mjs`。
5. `podcast/tools/run-podcast-author-job.mjs`：僅 ensurePublicContext 的 inner/outer payload identity 與既有 retry/refresh 邊界。
6. `podcast/tools/run-podcast-author-job.test.mjs`。

你不是唯一在 codebase 工作的人；共用 builder 按 R1 → R2 → R3 序列修，不與別人平行共寫。不得改 `public-release-context.py`、`lib/podcast-author-context.mjs`、brief/schema/checker、curriculum/state/Q4 真資料、strategy/lineage/index/calendar/policy、P1/P2、已錄 EP65／任何正式原件、voice/cost/C02/C08/Permit/SOURCE28/B3native。不得造新 platform／rank／TTL／policy，也不改模型預算／attempt/window 計算、鎖或原 R056/transcript authority。

新報告／小型可重跑 probe 與 stdout/exit 只可寫 `podcast/review/system-completion-2026-10-23/cloud/C05-C06-R1/`，累積 regular-file bytes **≤1MiB**；原 seed／Pi 原件／失敗輸出皆唯讀。six code/test diff 不算此 evidence cap；大 raw／node_modules／原 packet 不得複製進 evidence，改引用 exact path/SHA。

## 1. Counterexample R1：T−1 與 resolver 必須驗同一原件

原 Pi G1：synthetic W08／2026-10-28，合法 baseline；只改 `review/synthetic-opportunity.json` raw bytes、保留 reviewed result 宣告舊 SHA。真 T−1 CLI `--episode ep67 --today 2026-10-27 --root <scratch>` 回 exit0／Q4_RECHECK_READY，真 resolveIndustryInputs 卻回 `industry_q4_recheck source SHA 漂移`。source 是 checker:43–48 與 builder:607–614。

修復要求：

- 在既有六檔中抽取／重用同一個 Q4 adoption 原料驗證路徑，兩 consumer 都檢查 exact result path、raw refs、SHA（及既有 bytes 欄位）、安全 root/regular file 與 day cutoff；不得讓 checker 只驗 shape/flag。重用既有安全 reader，不能用任意 path allowlist 或各寫一套不一致的驗證。
- T−1 不呼叫整個 brief builder，也不要求當天 post-close witness；只驗當時可得的當週 adoption。不能以把 T−1 永遠 NOT_APPLICABLE、取消 READY／刪 adoption refs、放鬆 resolver，來消除表面不一致。
- W04 原 due/結果／歷史 frozen readback 不回套新前向資料需求；對 forward provisional research 不讀尚未產出的 adoption 造成循環。

必做行為：同一合法 fixture 真 CLI exit0＋真 resolver 接受且 source pins 相同；對同一 raw SHA drift、missing/壞 ref、安全路徑負例，**兩 consumer 都拒且無被測 read 操作寫入原件**。另外 T−1 tomorrow/future/day-cutoff 負例要一致拒。測 actual argv/exit/error 與 raw before/after，不能只測共用 helper 的 boolean。

## 2. Counterexample R2：同週、真日期星期、證據與 adopted 投影

原 Pi G1 已證：W08/CCL 把 due 改 `2026-09-29(Tue)`、result.as_of 改 `2026-09-30(Wed)`，沿 W04 rulers 並 `source_refs:[]` 仍取得 currentRulers、T−1 READY；`2026-10-27(Fri)` 的錯星期也接受。這是 resolver/CLI 穿透，**原 Pi 沒有證成 writing end-to-end**。另現 industryWeekSections 仍把前向 W08 寫成 provisional／9月排程截點，不能只修 gate 而漏真 brief 語意。

修復要求：

- 使用已有 curriculum air_date、原 T−1 語義與 result.week/sector，而非讓 adoption.due 自由倒退。驗 date 真存在、YYYY-MM-DD 與 weekday 一致（包括 due/result/傳入 cutoff）；forward due/result 必屬該目標週的既有截止關係，`as_of` 不早於合法 due、不晚於真 consumer asOfMax。不得新增7天/30天 freshness TTL、rank 演算法或市場日曆政策。
- Forward adopted 的 source_refs 必須非空、合法、能重開 exact bytes；來源與 result/target week/cutoff 的對應按既有原件欄位驗，不能只有一個 adopted flag／改 week、as_of label 就把 9月舊結果當新週證據。不能依 rulers 數字剛好相同就推定新舊；要看原 source、取得／資料日期及 reviewed result 的真對應。缺可驗日期／refs 時明確 gap/reject，不私造裁示。
- 保留原 distinct researcher/reviewer、review PASS、ranking[0]／sector／三把尺與停用格規則；不發明新評分、重新排序或把舊 cash_valid_through 延用到當週。
- 只有通過同一已驗 adopted proof，q4Plan／industryWeekSections／完整兩 phase brief 才以該 result 的日期和來源表達 adopted/current rulers；不要仍顯示舊 q4.as_of 的9月「本週採用」。未驗 adopted 的 research 仍可進 provisional，currentRulers 為 null、明示待研究；不先要求研究已完成才讓 research 啟動。IMAP deferred 不帶排名。

正測：以現有 normal full Wednesday fixture 補足 legitimate synthetic 同週 raw/result/refs（不是抄 W04 rulers 冒新證據），真 resolver＋T−1 CLI＋**真 buildCoworkBrief／check-cowork-brief／authorContext** 研究與寫稿兩 phase，都可見相同採用日／source SHA／當週語意；只驗 sections helper 不夠。W04 既有結果保持原義／pins，provisional research 可產製，IMAP deferred 不升排名。

反測：原 9月 relabel＋empty refs、單獨 empty refs、wrong weekday、無效日期（如2/30）、錯 week/sector、自審、future/cutoff、raw/result drift，逐一在真 consumer 拒或維持未採用。完整 brief/context 不得輸出 adopted priority 或 current rulers；不得用手造 brief／checker ok:true 替真 consumer 簽字。fixture 若缺正常 financial/market 或 bound 方法資料，沿既有完整 shape 補 synthetic **輸入**，不得刪 context refs、stub market 分支或放寬 gate。

## 3. Counterexample R3：驗 outer receipt 以外的 cached body

原 Pi G2 是有界 defensive input：外層 ep56／window16:30／attempt1 與檔案 SHA 正確，body 卻是 ep54／2026-09-11 的公開 metadata。真 runAuthorJob 接受，capture spy0、model spies2，兩提示收到 FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL 並視為 reused。這不主張普通 producer 會生成此不一致 state，也不把 fixture lifecycle inspector 當真 brief/checker proof。

修復要求：

- 先讀既有 producer 的 **實際** body 契約：`public-release-context.py:build_context` 回 episode、air_date 與公開內容 metadata；window/attempt 原由 author consumer 管，原 capture body 不必自帶新 window 欄位。別要求一個真正 producer 從未輸出的欄位，讓正常 capture 永遠 stale。
- Cached body 中已存在的 episode/air_date/current cutoff／captured time 與 current registry/receipt 必須一致，window/attempt 若有 inner binding 就與 outer/current 對上；缺少足以證明當輪的 binding 不能只憑 outer SHA 宣稱 fresh。必要時在 ensurePublicContext 內以 additive consumer-owned receipt identity 凍結此次真 capture 的 window/cutoff 關係；不改 Python producer，不把 consumer checked_at 冒公告/原 capture 時間。
- 舊版缺 inner binding、跨集／跨 cutoff、無效／未來 capture、矛盾 window body：按現有可用語義 refresh，或精確 stale/unavailable。無論選哪條，都不能把不一致舊內文以 current/fresh/reused 資料送入模型。fresh capture 本身也要驗，不能 refresh 後又接受相同 foreign payload。
- 同 episode／相容 attempt／同必需 window 的合法 exact retry 兩 phase仍只 capture一次，重用時保留原 captured_at；phase不同不能自動新增抓取。跨必需 window 走原 refresh，失敗誠實 unavailable/stale，保留原 capture bytes、model usage history前綴／額度，不能 reset retry或多叫模型。**不要發明TTL／新window排程或把 public metadata 不足升成新內容政策。**

正測：用 canonical producer-shaped synthetic body（episode/air_date/cutoff/可驗 capture identity 合法）真 runAuthorJob 同窗兩 phase capture1、writing reused、timestamp不改；跨窗 refresh 成功與失敗都回真狀態且 history保全。native upstream/模型均0，只有現成 I/O capture/model spies。

反測：重播原「matching outer＋foreign inner」精確反例，再涵蓋同集錯 air_date/current cutoff、inner window矛盾（若提供）、future/malformed capture；期待不傳 foreign/stale **為本輪有效**、必有新capture或明確 stale/unavailable/拒絕，不能只是 helper說 false。刷新又回錯集的 body仍不得成為有效來源。不要一律封全部public context來湊綠。

EP65 必保留：**真 inspectCoworkHandoff＋真 author**，recording-completed marker存在、recording-binding缺席，仍 RECORDED_PROTECTED，capture0／model0／原 fixture files全SHA不變；published 保護、selected actual／R056／previous Friday 母體與 freeze 不放寬。

## 4. 既有 GAP 另外保存，不能用本次三點修復升格

### EP64 exact source retrieval：由 episode65_state／root 提供

真 EP64 v3 CASH issuance SHA `274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24` 仍為 CASH1／STOCK0、9refs：global MAINLINE、UNIVERSE、兩個 CATALYST、MARKET、CODEX_MEMO、CLAUDE_MEMO、r2 MUTUAL_REVIEW、CALENDAR，完整 refs/SHA在原工單／issuance。

本 R1 不代抓正式或重新搜尋原件。Pi當時在指定packet/local canonical取得8/9，未取得這份MARKET的exact bytes，**不能寫成正式原件不存在**。episode65_state已封 `C05-C06-retained-ep64-source-retrieval.md/json`，本輪狀態 **ENTRYPOINT_NOT_RETAINED**：remote request=0、download/raw=0；舊native metadata於2026-10-23 12:45:16+08:00明列 target exists=true、**1741145 bytes**、SHA `0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6` exact，只因當時per-file 1MiB限額未留base64。這證明該時點存在及其指紋，不提供本輪exact bytes。

**具名正例缺口：EP64_NINE_REFS_POSITIVE_UNPROVEN／ENTRYPOINT_NOT_RETAINED。** 現成caller/auth入口尚未恢復；root另從P2真source核實 `/api/terminal/create`，但沒有發任何正式請求，這不擴本Cloud網路／P1/P2／operator-terminal範圍。Cloud不能代試route、登入、借credential或呼叫正式端；不得drop9refs、從metadata重建原文或把缺入口改報來源不存在。

retrieval receipt pins（root可連同新base帶入；若尚未帶入，以本單準確摘要保留未證，不連線補查）：md 5304 bytes／SHA `2c8c83565eba193333e045610e44e52cab485c50364ec69b98f9057a51f9721c`；json 9858 bytes／SHA `d6a71998da3559b2a8c187ccefafe1a4bdaa7b6d5ead845235d9a9bbce74dd0f`。只引用，不重複封存大raw。

strategy checker先前第一錯誤是fixture closure少 `ep52/definition-lock.json`，**不是EP64被判不合法**，另有ep62 settlement/raw缺件。只有root之後另提供已核metadata身分、bytes=1741145與上述SHA的exact source/closure，Cloud才可將唯讀原件放進offline fixture，沿真strategy authority→build/check/context驗；否則分列入口未留存、`EXACT_BYTES_NOT_RECOVERED`與`HARNESS_CLOSURE_MISSING <path>`。不得縮index、重製metadata、stub checker或改發行／原calendar／policy。

這些具名缺口不阻止修R1/R2/R3；它們限制EP64正例與整包驗收。不得因三點綠便宣稱EP64完整bridge、raw已取回或正式來源已接。

### Prior-debt production producer 仍未接

原人工 prior-debt SHA `ad45ab3477b5edae92cb2941f53f36b5366a2359dff10450d536096f55c462dd`。已有 reader `currentResearchReceipts → forecast.previous_review_ref → previous_review_context`，但未提供 canonical production producer／metadata權威，typed evidence_kind/research_date/source refs 的真傳遞也未證。保留明確 `PRODUCER_NOT_CONNECTED`／`REMAINING_GLUE` 與exact caller/file依賴，不以 fixture塞 previous_review_ref說整條接完，不造 owner PASS，不在這輪順手造 producer/新ledger/第七source。EP65 actual仍GAP，DRAFT/RSS/Notion/staged不升actual。

## 5. 實跑、原件保全與交付

- 原 review的三direct suites exit1／134 tests／pass95／fail39，含缺ajv及 reviewer初版Landlock未允許/dev/null的EACCES。這些是**已知harness限制，不等同產品回歸，也不等同通過**。用Cloud已有可用依賴／既有Node入口實跑；不npm install、不外連、不修改source去繞harness。若還缺dependency/OS sandbox能力，保留真正stderr/exit和 `ENVIRONMENT_BLOCKED_NOT_RUN`，不能寫passed。
- 原 probes `G1.mjs/G2.mjs/sandbox.py` 為只讀範本。要重跑時先將小腳本複製到 **同深度**的新 `cloud/C05-C06-R1/` 或獨立/tmp；明列新輸出路徑／必要harness path調整與SHA，勿直接跑原路徑（它會覆寫Pi result/stdout）。勿跑原 seal.py、勿以舊recovery pin要求「修後source不變」。snapshot對象分清：sixsource預期改動；Pi原件、runtime/data/policy/locks與其他worker資料不可改。新/tmp fixture不冒native。
- 測試不得只鏡像實作：R1用同一raw漂移對真CLI與resolver；R2用真完整brief/checker/author投影檢查有效日期與來源；R3用outer合法inner矛盾的input實測真正author模型提示／capture次數。原G1/G2可作同點replay，但報告必分清resolver局部、author orchestration fixture、完整brief鏈三種證據，不能互相冒充。
- 被測 production consumer、strategy checker、market material分支不可mock；僅在 I/O 邊界spy/stub公開capture、模型、upstream/通知/SSH transport，真外請求與模型必為0。所有可寫fixture只在/tmp；runtime原件不改，P1/P2 checkout不碰。

限自有三 direct suites（不是full npm/CI）：

```sh
node --test --test-concurrency=1 podcast/tools/industry-q4-binding.test.mjs podcast/tools/build-cowork-brief.test.mjs podcast/tools/run-podcast-author-job.test.mjs
```

先針對新增case定位，再完成上述 direct suites。長命令分段回報／等待不超60秒；保留 stdout/stderr/exit與0真外請求計數。不可用語法檢查或未執行單元替完整行為測試。

### 有限預算與 Done

原實作＋Pi獨立review已完成；**本票就是唯一一次 targeted fix（修正輪次R1；反例ID為R1/R2/R3）。** 在同一Cloud實作中只修三點與其必要test/projection，不拆每點一輪、不叫新模型、不派新票。修後交root／原Pi做一次同點反證；仍RED或缺件則定點交接，不再自動第二輪修正。

必交 `cloud/C05-C06-R1/` ≤1MiB 內的result md/json、小probe及原stdout/exit；列 root base/tree、53596-byte seed receipt、六 after-seed pins、six final pins、R1delta與完整diff的SHA與路徑。**完整可回收diff相對ROOT_BASE含R0 seed＋本R1；另給R1-only delta／明確起始pins，不能只回其中一份冒完整。** native task/READY/status/full diff由controller回收，不merge/push/deploy，不替rootGit/index收版。

分項Done：三RED精確反例均被真consumer擋、合法同窗／同週正例仍走通，W04/provisional/EP65守門不回歸，真日期與source/current投影不矛盾，direct suites在可用環境實跑且原stderr/exit可驗。整包Done另需EP64九refs／strategy closure／完整brief鏈及prior-debt真producer；後兩者仍缺時結果必標 **THREE_COUNTEREXAMPLES_FIXED_WITH_NAMED_REMAINING_GAPS** 或精確partial，不得寫整包接受／native／formal／今日可錄。

拒收：只改計畫／prose、只改測試期待、helper-only、always reject/always stale、T−1假READY／NOT_APPLICABLE、刪refs或不驗源、捏新TTL/rank、cached foreign body仍作有效資料、改policy/已錄/模型額度、把harness未跑當pass、Pi原件覆寫、超六source或evidence1MiB、偷補prior-debtproducer／EP64來源。

回滾：只交可逆的sixsource/test R1差異與seed/current pins，由root選擇撤本R1或撤整票；不reset共享branch、不revert他人、不刪raw/新研究/錯誤receipts／cache歷史、marker、freeze、鎖與model usage。保存原Pi REJECT與全部原反例；必要時交具名 `CONTRACT_AUTHORITY_REQUIRED`／`REMAINING_GLUE`，不能靠放寬舊權威變綠。
