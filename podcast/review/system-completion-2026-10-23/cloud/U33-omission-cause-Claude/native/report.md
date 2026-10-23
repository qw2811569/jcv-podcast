# U33 稿後疏漏原因調查｜Claude 獨立純讀 audit

- 身分：真 Claude Cloud 獨立原因調查者；本報**未讀** Pi 本次 U33 原因結論，不代 Pi 簽字，未派任何模型或 agent。
- exact base：`6c350ddb185153c313fa5bfd311a895189ecdf83`（= `origin/p3/system-completion-20261023` 當下 head，committed 2026-10-23T17:47:37+08:00）。inline manifest 54 個 required source pin 以 `git cat-file -s` + `git show | sha256sum` 逐一核對：**54/54 bytes 與 SHA 全符**。歷史稿 pin 兩組（92401742 MD 11081B `46a5eef9…`／TXT 10608B `c094f27b…`；935ca7fd MD 13775B `d3ab6503…`／TXT 13302B `f6a0a158…`）亦全符；935ca7fd 本地缺 object，以 `git fetch origin 935ca7fdd6519c7078eec7e8de5385e585119613` 從本 repo origin 補取（非外部研究）。
- 讀取範圍：本 repo Git／原件／程式；1 個 offline probe（見〈Probe 1〉）。0 network 研究、0 FinMind／ASR／IG／Notion／模型呼叫；source／產品／稿／Skill／canon／requirements／C08 0 改動。
- U33 原話的「重大疏漏」本報按時序界定為 **U30（上週五誰先表態五檔未開獎）＋U31（IG 公開卡面）＋U32（已結束的 GTC Berlin 未進本集）**；U34／U35 是寫作深度指示，於第 5 因附帶處理，不倒用事後 R073。

## 一頁結論

1. **U30 的漏不是「資料沒到」，是交接把「不能判中」改寫成「不能點名」。** Claude 研究 memo 已逐檔算出五檔走勢（`research-claude.md:38`），prior-debt 也列表（`prior-debt.md:18–28`）；但 editorial-direction（`:17`）、主筆工單（`ep66-author-work-order.md:9`）與 R1 工單第 2 項（`ep66-author-R1-work-order.md:17`「五未公開calls不補念」）一路把 `published_at=null` 解讀為「沒有公開證據→口播不提」。這與現行程式契約（`lib/friday-fixed-units.mjs:155–158` 每一檔都要點名；`run-podcast-author-job.mjs:390`）及正式前例（EP56 `published_at=null` 六檔，EP58 staged 稿六檔全點名）相反。`published_at=null` 是 EP46–EP60 每個週五的常態，不是「未發布」證據。**已證。**
2. **程式其實抓到了，但手動路徑沒有停止點。** 主筆 R0 真跑 `check-friday-fixed-units.mjs`，得 `BLOCK: 第二段漏開獎：台表科、勤誠、弘塑、達發、至上`（`author-result.json` 8c606df 版），卻被歸為 `known_blocks` 的「intentional…per owner/Pi boundary」，與「誰先表態掃描檔缺」這種輸入缺件放在同一桶；R1／I2／U29／U35 均未重跑（`author-result.json:147` `not_rerun_in_R1`）。Probe 1 證明 current 6c350 稿仍有同一條 content issue，且 R1 之後另多一條未被觀察到的「第一段行事曆」content issue。**已證。**
3. **正式交接物（brief／verdicts／publication 狀態／research-news）在本次實走路徑全部不存在**，五檔與當週新聞都沒有被任何程式物件「帶著走」到主筆：`ep66/cowork/brief.*.json` 不存在（`ep66-production-preflight.md:24`），80 檔 packet 無 `verdicts.computed.json`、無 `publication-confirmations`、無 `research-news.json`；公開讀回程式首次執行在 owner 抱怨之後（`lookup-receipt.json` at 08:56Z）。**部分已證**（正式主機上 EP64 publication-confirmations 是否存在未取得）。
4. **U32：沒有任何一步檢查「本集主題主角在本週窗口內發生了什麼」。** 第二段題目的三個主要來源發布日 8/06、8/11、10/15，全部早於 10/16 基期（`sources.json`@92401742 `official_web_sources`）；稿件自己問「八月就有消息，為什麼這週才值得講？」（MD:31），答案用的是窗口前的 OCP 10/15 與下週法說。GTC Berlin keynote 10/21、10/22 wrap（Pi 報告 `report.md:43–44` 引 root 已核）落在 10/16–10/22 窗口內。EP64 前瞻事件登記只有兩件 MOPS 公司事件；研究派工措辭為「廣搜下週公司事件」（preflight:48）。**鏈已證；「若正式 research-news 有跑就會抓到」是假說。**
5. **自審與獨立互審驗的是形狀與「有沒有說過頭」，沒有驗「該講的有沒有講」。** `cowork-editorial-review.mjs` 只驗 SHA 與四問 anchor 子字串存在（`:11, :62–72`）；四問自答把「上週公開事件」列為已涵蓋（candidate-review §8 L126）；Pi 原件審查只核「不判全中，處理正確」，未問「五檔有沒有點名」；R065（EP64 是本人「換新挑法提升勝率」首個 live 週）在所有研究／方向／工單中 0 次出現。**已證（就所列原件而言）。**

**最小改善方向**（不另造 schema／ledger／提醒平台）：把 `check-friday-fixed-units` 的 input／content 兩類在 CLI 層分開並讓 content issue 不能被「known/intentional」帶過（C06/C14）；正式 brief 的 parent call 列在 `published_at=null` 時仍以 `data_pending` 帶入、公開狀態三值化（C06）；研究／self-review 加一個由程式從既有 `sources.json`／research-news 日期算出的「主題最新原件早於窗口」旗標，交 AI 做窗口內查證（C03/C04/C05）；修訂輪次的 check 結果綁稿 SHA，不得沿用舊 known_blocks（C14）。細節見各因。

## 本次實走路徑 vs 正式程式路徑

**正式程式路徑（本次未執行）**

`prepare-cowork-materials.mjs:305` → `collectResearchNews`（`collect-research-news.mjs:397`，DEFAULT_SOURCES 中央社／經濟日報兩 RSS `:21–25`＋stock-id FinMind 補充 `lib/research-news-sources.mjs:94`）→ `build-cowork-brief.mjs`（`researchNewsReceipts:1105`；`resolveFridayCallSources:805–821` 要 `verdicts.computed.json` 的 `parent_population=ep64/published-calls.json`；`previous_review_ref:1001–1009` 綁 prior-debt）→ `run-podcast-author-job.mjs`（`ensurePublicContext:776` 跑 `public-release-context.py`；prompt `:382`、`:390` 要求上週五每檔點名）→ `check-cowork-staged.mjs:195`（`inspectFridayFixedUnits`）→ `check-recording-ready.mjs:17,120`（同一 inspect）。

**本次實走路徑（manual Cloud）**

80 檔 packet（`packet/source-manifest.json`，formal-native 擷取＋local-review；`gaps` 列 settlement/forecast/event-follow-up 等缺）→ 兩條獨立研究（Codex 本機 `research-codex.md`，12:55；Claude Cloud `research-claude.md`，WebFetch 全擋、SEARCH_EXTRACT_ONLY）＋`prior-debt.md` → root 寫 `editorial-direction.md`，Pi `ACCEPT_EDITORIAL_DIRECTION`（`pi-editorial.md`）→ root 手寫主筆工單（e1de7dc 13:22）→ Claude R0（1b80c5d9，回收 8c606df 13:58）→ Pi 原件審查＋桌面建議反證 → R1 工單 → R1（f0cb4e9f）→ I2 → U29 → **92401742（16:20:44+08:00，交本人那版）** → U30–U32 owner 原話 → U30 audit（08:49Z）、公開讀回（08:56Z）、IG Cloud（09:00Z，CONNECT 403）→ U33 原話（09:04:48Z）→ Pi GTC 研究（09:03Z 讀官方）→ U30–U35 補稿 935ca7fd（09:39:19Z）→ 6c350 採用相同 bytes。

兩條路徑在本次唯一交會點是：主筆 R0 在 sandbox **手動跑了** `check-friday-fixed-units.mjs` 與幾支 lint；`check-recording-ready`、`cowork-self-review` JSON、brief checker 均未跑（`author-result.json` `not_run`）。因此**不能把正式 gate 當成本次已保障**；同時正式路徑的缺口（例如 research-news 只兩 RSS）**不是**本次直接原因，因為它根本沒執行。

## 五個 material causes

### 因 1：交接把「公開版本未核→不判中」擴張成「不點名」（U30／U31）｜已證

- **trigger**：packet 內 `ep64/published-calls.json` 五列 `published_at=null`、URLs/versions 空，`frozen-calls.json:3` 寫「FROZEN — 尚未對外發布」。
- **應有行為**：EP61 起正式契約要求上週五 published-calls 每一檔在第二段點名，「失準更要講」（`lib/friday-fixed-units.mjs:155–158`；`run-podcast-author-job.mjs:390`）；canonical 開獎母體是 brief 的 `parent_published_calls`（`editorial-method.md` 開獎節，`@0842469` L148 同義）。公開版本未核只影響「能否判中／失準」，不影響「點名原方向＋已核走勢＋判定待正式結算」。
- **實際行為**：
  - `research-claude.md:38` 已逐檔算出（以價格指數暫代報酬指數並寫「暫列中」——這是另一個過度判定，正確地被擋）。
  - `prior-debt.md:18`「檔名不能代替公開證據」並列表 `:22–26`，只說「不發中／失準判決」。
  - `pi-editorial.md:37`「EP64五calls仍不得判中」——Pi 的界線是**不判中**。
  - root `editorial-direction.md:17`「五筆缺公開證據不念中獎／失準…缺件留待核，不把施工說明塞進長篇口播」；主筆工單 `:9`「開獎段可保留原公開承諾**已能核**的事實，其餘寫進review欠件」；R1 工單 `:17`「**五未公開calls不補念**／不判全中」。到這一步「不判」已變成「不念」。
  - R0 起每版稿五檔名稱出現次數皆 0（8c606df、2cfadc6、2cf7435、20847e4、92401742、6c350dd 逐版 grep）。
- **反證核對**：
  - `published_at=null` 是常態：本 repo `ep46～ep60/published-calls.json` 全部 `published_at=None`、URLs 0；只有 ep40/42/44 有值。EP58 staged 稿（`ep58/cowork/staged/broadcast-script.md:39–45`）對 EP56 六檔（頎邦、漢達、原相、嘉澤、立隆電、台燿）全點名並結算，而 `ep56/published-calls.json` 同樣 `published_at=None`。→ 「null＝未公開」不是系統語意。
  - 可能的對立依據 R005（2026-09-11「開獎只帶有戲的兩三檔」，status current）：本次所有交接都沒有引用它，引用的理由一律是「缺公開證據」；且它管的是帶部位，不是母體點名。故不採為原因，但列為 Pi／root 討論時須明確處理的規則衝突。
  - R065（2026-10-11，「我就是要換規則，提升勝率」；自 EP64 live）使 EP64→EP66 是新挑法第一次對獎，本人關注度最高；但 research／direction／work orders／reviews 0 次提及（僅出現在 packet `ep64/biaotai-legacy-comparison-issuance-disposition.json`；`owner-rulings.jsonl` 不在 packet methods 8 檔內）。
- **三欄**

| 當時已有規則 | 真 caller 是否消費 | 可驗反例 |
|---|---|---|
| `friday-fixed-units.mjs:155–158`；author prompt `:390`；C06 計畫原文「漏到期承諾…均退」（`@0842469` plan C06） | 正式路徑 `check-cowork-staged:195`、`check-recording-ready:120` 消費；本次手動路徑只在 R0 手跑 CLI，結果被交接覆寫 | EP58 對 EP56（null）全點名；Probe 1 positive control：插一段只點名＋「要等結算再講」即消除漏開獎，不需判中 |

- **責任邊界**：主要在 **manual controller 交接合成**（root direction／工單）；Pi 審查與主筆照做是延續而非起點；資料取得失敗（IG 429／CONNECT 403）發生在之後，不是此因。不是「AI 不夠用心」：主筆有跑 checker、有記 BLOCK，只是被工單授權略過。
- **最小改善（程式主導）**：
  1. `podcast/tools/check-friday-fixed-units.mjs:29–31` 目前把 `inputIssues` 與正文問題全印成 `BLOCK` 同一 exit 1；lib 早已分開（`friday-fixed-units.test.mjs:201` 測過）。CLI 改為分印 `INPUT_GAP:` 與 `CONTENT_BLOCK:`，exit code 分流（例如 input-only 與 content 不同碼）。這讓「漏開獎」無法再和「掃描檔缺」同桶歸為 formal 欠件。
  2. 不新增欄位：手動路徑交件收據（現有 `author-result.json`／`repair-result.json`）若保留 `CONTENT_BLOCK`，必須附 `owner-rulings.jsonl` 既有 id；沒有 id 的 content block 由 root 驗收時直接退。這是 controller 驗收規則，不是新 schema。
  3. AI 仍負責：五檔各自原方向、判準、走勢與「待結算」的口播說法（R005 取捨亦由 AI＋本人裁示）。
- **正例／反例（測試）**：在 `lib/friday-fixed-units.test.mjs` 增一組最小 fixture：calls 列 `published_at:null`、`published_urls:[]` → 不點名＝`漏開獎`（反例）；點名＋「待結算」不含判定＝PASS（正例）；CASH 主線 0 檔不能吞掉另五列（反例）。只看欄位存在或 marker 存在不得算成功。
- **完成線／回退**：source＋direct test 綠 → 同樹 CI → 手動 Cloud 路徑與 formal writer 各一次真跑 CLI 讀回分流輸出。公開母體仍未核時保持 `U30_PUBLIC_MOTHER_UNVERIFIED`，但不再允許「不點名」。回退只撤 CLI 輸出分流，lib 判定不動。

### 因 2：程式訊號被看見、被歸桶、且修訂後不再重跑｜已證

- **trigger**：R0 sandbox 真跑 `node tools/check-friday-fixed-units.mjs ep66 --script …/broadcast-script.md`，exit 1，stdout 兩行 BLOCK（掃描檔缺；第二段漏開獎五檔）（`author-result.json` @8c606df）。
- **應有行為**：content BLOCK 修稿或取得裁示；每次稿件 SHA 改變重跑。
- **實際行為**：`known_blocks` 寫「intentional: … not voiced per owner/Pi boundary」；candidate-review §7 第 3 項（`candidate-review.md:108`）「`check-friday-fixed-units.mjs` 因此 BLOCK，為有意保留，不為 checker 放寬原標準」——沒有放寬 checker，但覆寫了它的結論。R1 工單要求「不重跑完整 suite」，`author-result.json:147` 記 `not_rerun_in_R1`；I2／U29／U35 收據只重跑 style／lint／humanizer／repetition。
- **新發現（Probe 1）**：R1 第 6 項（`ep66-author-R1-work-order.md:21`）刪掉「下禮拜沒有公布期限」等句後，第一段「營收／財報」「國際大事」兩句失去 checker 要的同句時間錨點（R0 有「下禮拜」「下禮拜三」，R1 起只剩中文數字日期）。92401742 與 6c350 都多一條 `第一段下週行事曆沒交代：營收／財報、國際大事`，**從未被任何收據觀察到**。這可能是 checker 對中文數字日期的漏判（`CALENDAR_ANCHOR` 只認阿拉伯數字 `\d{1,2}\s*月`），也可能是真的回歸；兩者都需正式判定，但無論哪一種，都證明「修訂不重跑」讓訊號失聯。
- **三欄**

| 當時已有規則 | 真 caller 是否消費 | 可驗反例 |
|---|---|---|
| `check-friday-fixed-units.mjs` 檔頭即寫明：為手寫／快速稿旁路而設（EP60「本人在錄前連罵四次才補齊」） | R0 手跑一次；R1 起 0 次；recording gate 因 formal tree 不存在未跑 | Probe 1：current 6c350 仍有兩條 content issue |

- **責任邊界**：checker 本身有效（lib 分開 input／content）；缺的是 CLI 呈現與「修訂必重跑」的交接紀律。不是外部服務失敗。
- **最小改善**：沿現有收據（`author-result.json`／`repair-result.json`／ticket receipts），每輪修訂必附對**當版稿 SHA** 的 `check-friday-fixed-units` 真 argv／stdout／exit；`known_blocks` 必須帶產生它的稿 SHA，SHA 改變即失效。正式路徑已有 `check-cowork-staged:195` 對 staged 實跑，不另造。中文數字日期是否應被 `CALENDAR_ANCHOR` 接受，交 C14 以真 EP 稿正反例判定，不在本報改。
- **正例／反例**：current 6c350 稿＋injected EP64 母體 → 兩條 content issue（反例，Probe 1 已得）；同稿只補五檔點名 → 只剩行事曆項（Probe 1 positive control）。完成條件是「修訂收據的 check 綁新 SHA」，不是 checker exit 0。
- **完成線／回退**：手動路徑交件無當版 SHA 的 fixed-units 收據即停在 root 驗收，不進錄音；不重設 attempt／nonce，不改既有收據。

### 因 3：正式交接物在本次路徑不存在，五檔與公開狀態沒有程式載體｜部分已證

- **trigger**：preflight 12:40 快照「canonical `ep66/cowork/brief.research.json`、`brief.writing.json`均不存在」（`ep66-production-preflight.md:24`）；packet `gaps` 列 `ep64/research-mainline-shadow-settlement.json`、`ep64/forecast.json`、`ep64/event-follow-up.json` 等不存在；packet 無 `ep66/verdicts.computed.json`、無 `ep*/publication-confirmations/`、無 `ep66/editorial-intake-sources/research/research-news.json`。
- **應有行為**：`resolveFridayCallSources`（`build-cowork-brief.mjs:805–821`）會讓五列以 `verdicts.results` 形式（可為 `data_pending`）進 brief，主筆不能「看不到」；`public-release-context.py:154` 從 `ep*/publication-confirmations/*.json` 取已知 IG 網址；`ensurePublicContext`（`run-podcast-author-job.mjs:776`）在 research／writing 前各跑一次。
- **實際行為**：五檔只以 packet 原檔＋人工 prior-debt 表格存在；`prior-debt.md` 當時沒有 producer binding（`desktop/C05-C06-current-consumer-audit.md:37`「未找到明確 literal producer／receipt binding」）。公開讀回程式第一次跑是 08:56Z（owner 抱怨後），以 packet 為 root，`local_confirmation_directory_in_packet:false`、IG `HTTP 429`、`known_posts:[]`（`lookup-receipt.json`）；Cloud IG 讀取 `CONNECT 403` 未抵達 IG（`EP66-U30-IG-Claude-readonly/result.md`）。
- **反證**：C05-C06 R1 之後 current source 已有 `previous_review_ref` 綁定（`build-cowork-brief.mjs:1001–1009`）與 public-context cache key（`run-podcast-author-job.mjs:776–815`）。**這是 07:29Z 之後的 source，且在 APPLIED_NOT_ACCEPTED 狀態**（`C05-C06-R1-root-recovery.json`），不代表 EP66 當次被執行或供料。
- **負向傳遞**：429／401／CONNECT 403／packet 無 confirmation 只能寫成 `UNVERIFIED_LOOKUP_FAILED`，不得推為「未發布」或「帳號沒給」。目前資料模型 `published_at`（`check-card-source-alignment.mjs:1336` 以「null＝未發布」驗出圖前狀態）與公開事實分離，`null` 同時代表「尚未發布」與「已發布但未回填」——這個二義性正是交接誤讀的土壤。
- **三欄**

| 當時已有規則 | 真 caller 是否消費 | 可驗反例 |
|---|---|---|
| cowork-workflow 步驟 5a 公開延續先讀（`cowork-workflow.md` 5a）；brief 綁 parent calls | 本次 0 次在寫稿前執行；packet 未帶 confirmation | EP66 公開讀回（08:56Z）在寫稿後；IG 403 是 transport 拒絕 |

- **責任邊界**：packet 組裝（root/controller 手動）＋正式路徑未跑；IG 讀取失敗是外部服務／代理，不是本人未發文。**仍缺**：正式主機 `ep64/publication-confirmations/` 是否存在、EP64 當時公開卡面原件。
- **最小改善**：在既有 C06-L2 綁定（不另造 ledger）上：parent published-calls 每列帶入 brief／author context，公開狀態三值：`confirmed`（有 confirmation 或讀回卡面 SHA）／`unverified_lookup_failed`（429/401/403/packet 缺件，保留具名原因）／`not_published_confirmed`（有正向撤回或未發布證據）。只有第三值可免點名；前兩值都要點名＋待結算。手動 packet 組裝時，publication-confirmations 與 public-release-context 結果列為必帶原件，缺就寫入 packet `gaps`。
- **正例／反例**：既有 `build-cowork-brief.test.mjs`／`run-podcast-author-job.test.mjs` 增：null＋429 → `unverified_lookup_failed`、仍出現在 author context（正例）；null 被映成「未發布」→ 退（反例）；cache 舊讀回冒稱當輪新讀 → 退（C05-C06 audit 已列）。
- **完成線／回退**：source＋tests → 同樹 CI → formal writer 一次真 brief 讀回五列；在此之前 EP66 保持 `U30_PUBLIC_MOTHER_UNVERIFIED`。不重綁 frozen 原件、不改 EP64 issuance。

### 因 4：沒有「主題主角本週窗口內事件」檢查，GTC Berlin 未進本集（U32）｜鏈已證，RSS 是否會抓到為假說

- **trigger**：本集第二段選定 800V／台達電／光寶；主角平台 NVIDIA 在 10/21 GTC Berlin keynote（11:00–13:00 CEST＝台灣 17:00–19:00）、10/21 發布 DSX POD 新聞稿與技術長文、10/22 活動 wrap（Pi `report.md:23,43–44`，keynote／wrap 由 root 已核，Pi 未重開）。全部在市場窗口 10/16→10/22 內，研究截點 10/23 12:55 前已發生約 40 小時。
- **應有行為**：既然稿件自己提出「八月就有消息，為什麼這週才值得講？」（92401742 MD:31），研究或主筆應以窗口內原件回答，並查題目主角在窗口內有無新發布。
- **實際行為**：
  - 第二段三個主要來源：NVIDIA 8/11、Wolfspeed–光寶 8/06、台達 OCP 10/15——**全早於 10/16 基期**（`sources.json`@92401742 `official_web_sources`）。答案用窗口前的 OCP 與窗口後的法說（MD:51）。
  - Codex 研究 8 個 primary URL 無一在窗口內（`research-codex.md:71–82`）；Claude 研究網路全擋、只有搜尋摘錄（`sources/source-receipt.json` network_limitation），選題是組裝利潤率而非 800V。
  - preflight 對研究線的派工措辭是「廣搜**下週**公司事件、上下游和同層peer」（`ep66-production-preflight.md:48`）——前瞻，沒有「本週已發生」。
  - EP64 前瞻事件登記只有 `honhai-kgi-investor-meeting-20261020` 與 `win-semi-q3-conference-20261023`（packet `ep64/event-forward-register.json`），EP64 draft／研究主線三檔 grep GTC／輝達／黃仁勳 0 命中（僅限 packet 這幾檔，不推全 repo）。`friday-fixed-units.mjs:27` 的「國際大事」詞表只有總經事件，沒有產業大會。
  - Pi 接受編輯方向時讀了 NVIDIA 8/11 全文（HTTP 200），也未查窗口內 NVIDIA 新聞。兩條獨立線＋Pi 同時漏，表示這不是單一作者疏忽，而是**流程沒有這一步**。
- **關於「只有兩個 RSS」**：正式 `collectResearchNews` 本次未執行，故不是直接原因。它的固定來源是中央社財經／經濟日報兩 RSS（`collect-research-news.mjs:21–25`），FinMind 補充以台股 stock-id 為鍵（`lib/research-news-sources.mjs:94–99`），brief 只驗 provenance／shape（`build-cowork-brief.mjs:1105–1150`），沒有「主題主角」鍵。台灣財經 RSS 在 10/21–22 是否有黃仁勳柏林報導——**未驗，假說**。即使有，也只是線索；**增加 RSS 數量不能作為成功條件**。
- **三欄**

| 當時已有規則 | 真 caller 是否消費 | 可驗反例 |
|---|---|---|
| editorial-method「新增用途」「同一舊數字這次的新用途」；cowork-workflow「PDF／RSS 取得時間不能冒充歷史公告」——**沒有**一條要求查主題主角的窗口內事件 | 無 producer、無 checker；全靠研究 AI | 92401742 sources.json：第二段最新原件 10/15 < 基期 10/16；稿件自問「為什麼這週」 |

- **責任邊界**：事件時點（10/21 歐洲時間、與研究同步窗只差 40 小時）＋研究派工措辭只寫前瞻＋兩研究線 AI 語意漏判＋Pi 方向審查未補。程式無法判斷「哪個事件重要」，但可以判斷「引用原件全部早於窗口」。
- **最小改善**：
  1. （程式）在既有 sources.json／research-news 出口加一個推導旗標：第二段主張引用的 primary 來源若**全部**發布日早於 `market_as_of` 窗口起點，self-review 與 Pi 方向審查必須看到 `TOPIC_SOURCES_PREDATE_WINDOW`，由 AI 回覆「窗口內已查什麼、查到／查無、日期」。這是從現有日期欄位算，不是新 schema；「查無」也必須附查詢時間與管道，否則保持旗標。
  2. （程式＋AI）C05 的前瞻事件登記沿既有 `event-forward-register` 加入「主題主角的產業大會／平台發表」列（GTC、OCP、Computex 等），由研究 AI 提名、程式只驗官方 URL 與日期；到期時自動成為下一集 `event-review` marker 義務（現有 `friday-fixed-units.mjs` marker 機制即可消費）。
  3. （AI）研究派工模板把「本週已發生、與本集主角相關」與「下週」並列。
- **正例／反例**：92401742 sources.json → 旗標成立（反例，現成 fixture）；6c350 sources.json 有 10/21 DSX 來源 → 旗標解除（正例）。只多加 RSS、只多一欄位、旗標存在但 AI 回覆無日期 → 不算成功。
- **完成線／回退**：旗標只進 review／brief 提示，不卡錄音；若誤報率高，回退只撤旗標計算。事件登記擴充需原研究線 owner 同意，不改已播主張。

### 因 5：自審與互審驗的是形狀與過度宣稱，不驗承諾回收與本人關注｜已證（就所列原件）

- **trigger**：每輪都有主筆四問、Pi 原件審查、root targeted verification。
- **應有行為**：editorial-method 四問的 `promise` 要回答「本集承接上一個週五的什麼承諾」；互審應檢查遺漏而不只過度。
- **實際行為**：
  - `lib/cowork-editorial-review.mjs:11` 只有 `promise/sequence/listener/delivery` 四 key，`:62–72` 驗 anchor 原文存在於稿中、`:40–51` 驗 sources SHA——**形狀與當版一致性**，不驗語意覆蓋。
  - candidate-review §8 第 4 問（`:126`）自答「上週公開事件、研究主線現金…都在」，同節第 7 節卻列五檔為欠件。四問 PASS 的形狀與漏回收並存。
  - Pi 原件審查（`pi-script-review-native.json`）：「五calls不判全中，處理正確」——審的是不過度判定。
  - 獨立文案反證額度 1/1 在 R0 後用完（R1 工單：「獨立文案反證已用1/1」），之後各輪是窄修，沒有人再問「本人這週最想聽什麼」。R065 首個 live 週在交接中 0 次出現（見因 1）。
  - U35（同業／過往比較、瓶頸前後）：寫稿當時已有 `editorial-method.md:46`「還要比同層的客戶結構、產品純度、產能瓶頸…」（@0842469 已存在），舊稿第二段有同層里程碑比較（台達展示 vs 光寶元件資格），但沒有「過去 vs 現在的瓶頸→改變」。R073 是 10/23 事後新增，**不倒認為當時已有同一條規則**；本報只把它記為語意互審的同類缺口，不另列原因。
- **三欄**

| 當時已有規則 | 真 caller 是否消費 | 可驗反例 |
|---|---|---|
| 四問（`editorial-method.md:180`@6c350；寫稿時 @0842469 為 L170）；C06「漏到期承諾…均退」 | `validateCoworkSelfReview` 只驗形狀；手動路徑連這支也未跑（`author-result.json` `not_run`） | candidate-review §8 L126 與 §7 L108 並存 |

- **責任邊界**：程式能保證的只到「有回答、anchor 真在稿中、SHA 當版」；「回收是否完整」可部分機械化（因 1/2 的 fixed-units 名單），「本人關注與敘事取捨」只能 AI＋本人。
- **最小改善**：不改四問 schema。由程式在 self-review 時把 `inspectFridayFixedUnits` 的 content issues 與 `TOPIC_SOURCES_PREDATE_WINDOW` 旗標原文**附在**四問旁（既有 review 檔），讓 `promise` 的回答必須逐條處置這些機械清單；互審工單模板固定加一問「本集漏了什麼該回收的承諾或本週已發生的主角事件」，並列出近期 owner-rulings 中 scope 涵蓋本集的條目（R065 這類）。AI 負責回答與取捨。
- **正例／反例**：92401742 candidate-review §8 → 有 content issue 卻四問稱「都在」→ 退（反例）；6c350 版四問若仍不處置五檔 content issue → 退或具名裁示。
- **完成線**：C14 正式驗收以「真原句＋來源＋機械清單逐條處置」為證，不以四問欄位存在為證。

## 未採用的解釋（反證）

- **「來源只有兩個 RSS，所以漏」**：正式 news producer 本次未執行（packet 無 research-news；preflight brief 不存在），不能當直接原因；且兩研究線都有網路／搜尋管道。保留為因 4 的次要假說。
- **「使用者沒發 IG／沒給帳號」**：無證據。08:56Z 程式讀回 IG 429、09:00Z Cloud 代理 CONNECT 403 均是取得失敗；R065 證明 EP64 卡面是本人親自要求的 live 產品。
- **「AI 要更用心」**：主筆有跑 checker、有寫欠件，是交接授權略過；兩條獨立研究＋Pi 同時漏 GTC，屬流程缺步。
- **「Pi 已簽字所以安全」**：Pi 的界線是「不判中」，被交接放大；且本報未取得 Pi 本次 U33 結論。
- **R005「只帶兩三檔」**：交接未引用；與 EP61 起 fixed-units 每檔點名規則衝突，需 root／本人裁示，不由本報判。

## Probe 1（唯一 offline probe）

- **要反駁**：(a)「程式抓不到這個疏漏，或 BLOCK 只因輸入缺件」；(b)「點名五檔就等於判中」。
- **argv**：`node probe1.mjs /home/user/jcv-podcast <scratchpad>/probe1/fixture <scratchpad>/probe1/empty-podcast-dir`；cwd＝session scratchpad（repo 外）；Node v22.22.0；exit 0；stderr 0 bytes；stdout 1326B SHA `51dd8877…`。
- **方法**：import 既有 pure helper `loadEpisodeContract`（types 用 repo `tools/episode-types.json`，registry 用 packet formal-native）與 `inspectFridayFixedUnits`；以 `inputs` 注入 packet 的 EP64 calls／events，biaotai 不注入（空 temp dir → 刻意的 input issue）。三個 fixture：92401742 MD、6c350 MD、92401742＋一段只點名、不判定的 synthetic positive control。
- **結果**：old 與 current 皆 `content_issues`＝[行事曆缺營收／財報、國際大事；第二段漏開獎五檔]，`input_issues`＝[掃描檔缺]；positive control 漏開獎消失，只剩行事曆項。→ (a)(b) 均被反駁。exit 0 只表示 probe 跑完，**不是任何稿件 PASS**。原始檔在 `probe1/`。

## 映回原 16 包（不改原計畫、不開 I3）

| 包 | 本報採用建議 | owner／依賴 | 驗證出口 | 先後 |
|---|---|---|---|---|
| C06 | 因 1：fixed-units CLI 分印 input／content＋null 母體正反測；因 3：在既有 C06-L2 綁定上 parent calls 帶入＋公開狀態三值 | 前集延續 owner；依 C05-C06 R1 被 root 接受 | `lib/friday-fixed-units.test.mjs`、`build-cowork-brief.test.mjs`、`run-podcast-author-job.test.mjs` 新正反例；formal writer 一次真 brief 讀回 | 1 |
| C14 | 因 2、5：修訂收據 check 綁稿 SHA；中文數字日期錨點判定；正式驗收以機械清單逐條處置＋真原句 | root＋Pi＋原 owner | 同樹 CI；staging／手機只驗呈現，不倒灌錄音門 | 2（依 C06） |
| C03 | 因 4：research-news／sources 日期推導 `TOPIC_SOURCES_PREDATE_WINDOW`；**不以 RSS 數量為完成** | C03 owner；依現有 4487b6f3 接受版 | collector／brief direct tests；真抓取讀回另驗 | 3 |
| C04 | 因 4、5：研究派工並列「本週已發生」與「下週」；窗口內查證回覆含日期與管道 | 研究主筆＋獨立反證 | 下一真集 research memo 原句 | 3 |
| C05 | 因 4：event-forward-register 擴產業大會列（官方 URL＋日期驗證） | 原研究線 owner | 到期後 `event-review` marker 被 fixed-units 消費 | 4 |
| C15 | EP66 現況：6c350 公開正文仍不點名五檔（Probe 1），保持 `U30_PUBLIC_MOTHER_UNVERIFIED`／`…TAIEX_TOTAL_RETURN_MISSING`／`…FORMAL_WINDOW_SETTLEMENT_MISSING`；是否改為「點名＋待結算」需 root／本人決定，本報不改稿 | root＋Claude 主筆 | root 決定後由主筆票處理 | 依 root |
| C00／C01（索引） | 交接模板禁止無 owner-ruling id 的 content block 略過；手動派工沿用 author prompt 相同文字 | root／controller | 工單原文 | 與 C06 並行 |

**不採**：新提醒平台、新 ledger／schema、把生活故事格式變硬門、以新增 RSS 數量或 timer active 宣稱改善、把 release／圖卡門倒灌錄音。

## 仍缺／未驗

- 正式主機 `ep64/publication-confirmations/` 與 EP64 當時公開卡面原件（U30 外部缺口未解）。
- 台灣 RSS 在 10/21–22 是否報導 GTC Berlin（因 4 假說）。
- `CALENDAR_ANCHOR` 對中文數字日期是 checker 漏判還是應視為稿件回歸（因 2）。
- Pi 本次 U33 獨立結論與反證（root 之後交回同 case）。
- 本報未跑 full tests、未跑任何 production 入口；未讀 root 對 GTC keynote 時間的原始 web 收據，只引用 Pi 報告的承接記載。

本報完成只等於 **Claude 獨立原因 audit 已交**；不等於 Pi 簽字、改善已實作、全系統驗收或 U30 來源缺口已解。
