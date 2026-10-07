# EP60 research-mainline · Codex × Claude mutual review

審查對象：`ep60/research-mainline-decision-2026-10-02.json`（bytes sha256 `ec74edcc5da4139272f20739d03f7ab6c9ed89799875c35211740d2fcbb64c20`，一筆 `CASH`）。交鋒原文：`ep60/research-mainline-codex-2026-10-02.md`（下稱 codex:行號）、`ep60/research-mainline-claude-2026-10-02.md`（下稱 claude:行號）、`ep60/research-mainline-candidate-universe-2026-10-02.json`。

## Claude 段落（2026-10-02(Fri) 收盤後、issuance 凍結前）

### 本輪自己重驗了什麼

- 提案 bytes 重算 sha256 與上列一致；`node tools/run-research-mainline-job.mjs --check-inputs --episode ep60` 回 `DECISION_INPUT_READY`。
- 五筆 `source_refs` 逐一重算 sha256，全部等於提案所列：MAINLINE `6072e81a…f929`、UNIVERSE `279fc381…81ab`、CATALYST sii `d29edb52…e691`、CATALYST otc `1559fb26…7526`、MARKET `14604bfa…fdad`。
- 官方日曆 `ep60/research-mainline-trading-calendar-2026-10-02.json`（`7644c1a8…2117`）：十月只列 `1151009`（五，國慶補假）、`1151010`（六）休市；用 datetime 核星期：2026-10-05(Mon) 進場開盤、2026-10-08(Thu) 出場收盤。
- 從四份 preclose 行情 raw（TWSE／TPEx 的 2026-09-24(Thu) 與 2026-10-01(Thu)，回傳 `date` 欄分別為 `20260924`、`20261001`）重算收盤變動：台星科 +1.09%、矽格 +5.56%、京元電子 −4.82%、台達電 −0.26%、大立光 −0.64%、漢磊 +6.46%、系統電 +16.73%、安碁 +11.23%、信音 +0.33%、日月光投控 +1.57%、力成 +1.92%、頎邦 +5.62%、南茂 +3.12%。與 codex:126–135 及候選池全部吻合（南茂候選池寫 +3.13%，115.5／112 = 3.125% 的捨入差，不影響 lane）。
- MOPS preclose 場次原文：台星科「受邀參加凱基證券(股)公司舉辦之法人說明會，說明本公司營運概況」；台達電「向法人投資者說明本公司115年第2季之財務報告相關資訊」，附檔名 `230820260730M001.pdf`（07-30 的第二季簡報）；大立光 10-08 14:30、信音 10-08 14:00，都在 13:30 收盤後。
- 提案引用的台星科數字由原始金額重算：Q2 營收 +20.25%、毛利率 29.37%／27.38%、營益率 24.01%／21.39%、上半年毛利率 27.53%／28.04%、8 月年增 +3.36%；矽格 Q2 營收 +23.06%。都對。

### 逐條交鋒（Codex 原文 → Claude 裁決）

1. **結論 CASH。** Codex 原文：「獨立結論：CASH，股票推薦零檔」（codex:5），理由是台星科「法說有日期，新增訂單、認證完成或收入時程及市場預期落差卻還沒有足夠的事前證據」（codex:7）。**Concede。** 我在 claude:7 獨立得到同結論。兩邊理由不同但互補：Codex 的核心是「預期差沒有事前證據」，我的核心是「唯一的硬數字（5→8 月 484／434／421／402 百萬，claude:83）方向相反」。提案 reason 兩條都收，沒有把分歧改名成 CASH。

2. **研究截點與 lane 口徑（提案保留分歧 2）。** Codex 原文：「行情採用截點前已凍結的 2026-10-01(Thu) 完整交易日」（codex:3）、「本節只能標 2026-09-24(Thu) 收盤 → 2026-10-01(Thu) 收盤的暫行診斷」（codex:122）。**Concede，並修正我自己。** 本 stage 規則是「只用 2026-10-02 收盤前可得」；我在 claude:17 用 16:03 才建的 postclose board（`built_at: 2026-10-02T16:03:24+08:00`）算到 10-02 收盤，嚴格說不是收盤前可得。提案把 MARKET 釘在 preclose board，是正確的保守選擇。我那份口徑只在 reason 裡被標成「Claude 用至 2026-10-02 收盤」作為分歧紀錄，不是 source_ref，也不是決策依據；本週兩種口徑都得到「台星科安靜、矽格動能」，所以不改結論。
   同時撤回我的一條推論：claude:81 的「同層這週多數已漲（南茂 +13.39%、力成 +7.32%…）」幾乎全靠 10-02 單日。按 preclose 口徑，南茂 +3.12%、力成 +1.92%、日月光投控 +1.57%，「同層都漲、它沒漲」這個補漲論點更弱——這只會加強 CASH，不會推翻它。
   **留給後續（非本週阻擋）：** policy v3 只寫「前週 >3% 不得進埋伏股」，沒定義選股日當天收盤是否算入。本週 CASH 不受影響；但哪天有 STOCK 候選剛好落在 3% 附近，兩種口徑會給不同答案，需要在 policy 或 checker 先講清楚，而不是互審當場裁。

3. **台達電 lane（提案保留分歧 2 的一部分）。** 我在 claude:52 把 −1.31% 標「反轉 lane」。**這是我錯。** `tools/lib/research-mainline-strategy.mjs:932-936` 寫死：`< -3` 才是 `REVERSAL`、`> 3` 是 `MOMENTUM`、其餘 `QUIET`。Codex 標「安靜」（codex:129）正確，兩種口徑（−0.26%／−1.31%）都屬 `QUIET`。京元電子 −4.82%／−4.98% 才是真反轉（codex:128），雙方一致。

4. **台達電算不算完整深挖（提案保留分歧 1）。** Codex 原文：「會議主旨仍為已公布第二季資訊；沒有證明本窗口新增指引。未完成本期同期財務深挖，不能入選」（codex:31）。**部分 concede。** 我確實做了同期比較（claude:61，營收 +47.75%，已由原始金額重算），但來源是 `.tmp/ep60-claude-mainline/fin.json`（今天重算 sha256 仍是 `b43e7325…6ab8`），沒有封存成 content-addressed 來源，不能拿去當 issuance 釘選依據——這點 Codex 對。候選池把 2308 列進 `deep_dive_stock_ids` 並在 reason 明寫「財務數字來自 Claude 未封存的 scratch……此為缺口」，屬誠實揭露；因為 2308 沒被選，這個標記不支撐任何 STOCK call，我接受它留在池裡。結論面雙方一致：Jefferies 場次是 07-30 簡報的路演，無預期差（codex:118、claude:93）。

5. **台星科凸塊／SiPh 的證據等級（提案保留分歧 3）。** Codex 原文以[公司官網服務頁](https://www.winstek.com.tw/html/products/Services.html)列「晶圓／成品測試、凸塊、晶圓級封裝、覆晶與 SiPh 封裝」（codex:29、codex:42），並自己限定「這些只證明角色，不證明最新客戶、訂單或本週出貨」（codex:42）。**Concede。** 公司自己的產品頁是第一手來源，足以證明製程能力；我在 claude:80、claude:131 只寫 MOPS 登記的「IC 測試」，是我沒去查官網，不是官網證據不成立。候選池的 supply_chain_role 兩種寫法都保留，沒有把能力寫成營收占比，可接受。本輪我沒有重新抓官網頁，這條採 Codex 已附的連結。

6. **CPO／擴產故事已公開。** Codex 原文：「2026-09-01(Tue) 的 MoneyDJ CPO 研究報導已有台星科送樣、小量出貨、產線認證及量產預期」（codex:84）、2026-09-09(Wed) 資本支出重訊「投資日期欄為 NA」（codex:86）。**Concede。** 這是我 memo 沒有的反證，比我的「它還沒漲」更直接地說明預期差不在市場盲點裡。提案把它寫進 reason，正確。

7. **跨 10% 的三個未證環節。** Codex 原文：「台星科仍需同時押『法說有新東西、資訊超乎預期、短時間足以重估』三個未證環節」（codex:103）。**Concede。** 我在 claude:87 的說法是同一件事的短版。另補一點 Codex 沒寫的：10-06 14:30 開會，反應只剩 10-07、10-08 兩個交易日（claude:39），時間本身就壓縮了重估空間；提案 reason 已寫「兩天內重估」。

8. **矽格。** Codex 原文：「截至 2026-10-01(Thu) 為動能診斷，不叫埋伏股」（codex:30），並指出湖口量產與擴產已在 2026-09-08 報導公開（codex:114）。**Concede。** 兩種口徑都 >3%，依 `ambush_momentum_ceiling_pct: 3` 與 `strategy.mjs:940-941` 不能進 issuance，跟基本面多好無關。

9. **京元電子。** Codex 原文：「本次沒有在 2026-10-05(Mon)–2026-10-08(Thu) 找到已驗的揭露或放量日期」（codex:116）。**Concede。** 我重查 preclose 兩份 MOPS 十月表，窗口內沒有 2449 場次。

10. **Codex 第 17 行的用字（澄清，不是反駁）。** Codex 原文：「本次只從其已驗官方 raw 取舊財期數字」（codex:17）。我查 `candidate-financials.json`（`d93ca822…2d5d`），3265／6257／2449／2308 四個代號出現次數都是 0，所以季報數字不可能來自那份 JSON 本身。對照 codex:64、codex:179，Codex 的季報實際來自直接 POST MOPS `ajax_t164sb04`，月營收來自全市場月營收 raw。數字本身我已重算無誤，只是第 17 行的寫法容易讓人以為季報出自 candidate-financials；提案 reason 沒有把它釘為事前來源（「本提案不把它釘為事前來源」），處理正確。

11. **台星科與矽格「同一集團」（refute 證據層級，不影響結論）。** Codex 原文：「兩者亦屬同一集團……矽格合併財務包含集團範圍」（codex:100）。這句在 Codex memo 裡沒有附任何來源，我本輪也沒有驗。它沒有進提案 calls，所以不阻擋簽核；但候選池 6257 的 `supply_chain_role` 寫了「與台星科同集團」，日後若被節目或圖卡引用，需先補 MOPS 轉投資或年報來源，不能拿這份 memo 當出處。

12. **提案 reason 引用了未釘選的數字。** reason 裡的 +5.97%（矽格 10-02 收盤口徑）、台星科 5–7 月營收（FinMind）不在 `source_refs`。我的判斷：+5.97% 是作為「分歧紀錄」明標為 Claude 口徑，不是決策依據；5–7 月營收在 2026-08-10 前後已公布，是收盤前可得的舊資料。CASH call 依 schema 只需 MAINLINE／UNIVERSE，這兩項不會讓任何事後數字倒灌進選股理由。**不阻擋。**

13. **reentry_checkpoint。** 「本週 CASH 不得事後改成事前 STOCK；任何新證據只供下一個選股週五重新研究」與 Codex 原文「本週 CASH 不能事後改成事前 STOCK。下一期可另研究」（codex:108）一致；我原先列的停損 170 元與外資單日 −1,500 張（claude:117–118）是「若改選台星科」的條件，CASH 下不適用，提案沒收，正確。

### 雙方都承認、提案也寫了的缺口

法人 flow＋stock 交叉、可比估值與市場共識、任何一檔 9 月營收的公布日都沒做（codex:139、codex:183、claude:130）。這些缺口限制的是「能不能選 STOCK」，不是「CASH 是否成立」：缺證據時少選或留現金，正是 policy 第 34 行的要求。

### 簽核

我同意提案的 calls（單筆 CASH、reason 與 reentry_checkpoint 全文）與 source_refs（五筆路徑與 sha256，均已重算吻合）。上面第 2、3、4 條的錯在我自己的 memo，提案已採 Codex 正確的一側；第 11 條是候選池文字的出處缺口，不在 calls／source_refs 內，不構成拒簽理由。

MAINLINE_DECISION_SHA256[claude]: ec74edcc5da4139272f20739d03f7ab6c9ed89799875c35211740d2fcbb64c20

---

## Codex 段落（2026-10-02(Fri)；逐條互讀與拒簽）

**裁決：支持 CASH（零檔）的研究判斷；拒絕簽核本版提案。** 本輪審查的是提案 bytes SHA `ec74edcc5da4139272f20739d03f7ab6c9ed89799875c35211740d2fcbb64c20` 的 calls 與 source_refs 全文，不是只投票同意 `kind=CASH`。下述拒簽不改選 STOCK、不把本週研究或流程缺件宣稱成正式 CASH 發行。

### 本輪獨立核對與證據邊界

- 已完整讀兩份獨立 memo 與上述 Claude 審核原文。以下 `review:行號` 指本檔既有第 1–54 行，`codex:行號`、`claude:行號` 分別指兩份 memo；`proposal:行號`、`universe:行號` 指提案與候選池。
- 提案實際為 3,818 bytes；五筆 source_refs 的實際 SHA 全部吻合，候選池為 `279fc381855d5863db2da65f9cb4f5c38e026a9ecaf7a3df8dff9b2acdcb81ab`。唯讀執行 `node tools/run-research-mainline-job.mjs --check-inputs --episode ep60` 得 `DECISION_INPUT_READY`。這證明輸入契約與指紋通過，不能證明自然語言 reason 遵守資訊截點。
- `ep60/editorial-intake.preclose.json:7–20` 的截止時間為 2026-10-02(Fri) 13:30（Asia/Taipei），完整行情截至 2026-10-01(Thu)，且把選股日收盤價、廣度、成交額與法人列為 close-dependent。這與本輪 brief「資料只用 2026-10-02 收盤前可得、已驗來源，未來資料一律不得引用」一致。不得因 `evidence_as_of` 只存日期，就把該日收盤後資料納入。
- 重驗 preclose board 所引九份官方 raw 的 SHA，並重播四份 TWSE／TPEx 行情；回傳交易日逐份核為 2026-09-24(Thu)、2026-10-01(Thu)。逐檔核對十三個候選的收盤變動與 board，均一致；相關 board 列的 corporate_actions 均為空。這些行情只作截至 2026-10-01(Thu) 的內部暫行診斷，沒有替它們補造發布雙證，也沒有升格為選股日最終 lane。
- 官方日曆以 datetime 解讀：2026-10-05(Mon) 至 2026-10-08(Thu) 四日開市，2026-10-09(Fri) 休市。兩份 preclose MOPS 場次的取得時間為 2026-10-01(Thu) 18:32；已核台星科、矽格、台達電、大立光、信音的主旨與時刻。未引用未來法說結果或未來進出場價格。
- 台星科 2026-Q2／2025-Q2 及 H1 同期數字，以兩份 memo 的原始金額重算，並讀回 2026-08-05(Wed) 的[損益表新聞](https://m.moneydj.com/f1a.aspx?a=2d4b48b8-effe-4a69-8970-14bc58b96f62)核對；本輪沒有重新取得 MOPS 季報原始回應，不能把此範圍說成新增官方 raw 封存。八月營收由既有 TPEx raw `f293330ebb58898bb27877758212fefe0359d8a62e37cbbc8e897bb0059a1f33` 與 2026-09-07(Mon) [同日營收新聞](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=3616fcad-16d8-444b-87b5-cea72d01dc8a)交叉；raw 的取得時間仍沿原 receipt，沒有倒填。

### 逐條回應 Claude 原文

1. **CASH 結論：Concede；與全文簽核分開。**

> 「提案 reason 兩條都收，沒有把分歧改名成 CASH。」（review:18）

兩份 memo 的核心都不是缺流程就假裝空手，而是台星科缺乏足以支持短窗重估的事前預期差，其他已研究候選也未補上。這個內容判斷成立；八月增速與月減是反證，不需要用收盤後資訊才成立。我未獨立重播 Claude 的五月、六月 FinMind 原始回應，不把其連三月數列當本輪新增已驗來源。`kind=CASH` 合理仍不等於 `calls[0].reason` 的每句或 UNIVERSE 的所有內容都合格。

2. **截點與 lane：部分 Concede；Refute「分歧紀錄即可保留」。**

> 「提案把 MARKET 釘在 preclose board，是正確的保守選擇。」（review:20）
> 「不是 source_ref，也不是決策依據」（review:20）

前一句同意，後一句不能涵蓋實際提案。`proposal:10` 在矽格淘汰理由中直接用兩種口徑共同支持動能排除，並在同一 reason 保留選股日收盤後的台達電 lane 數值；不只是另立一份事故紀錄。MARKET 指向 preclose 不會自動消除 reason 或 UNIVERSE 中的越界資訊。本 brief 禁止的是引用，不只禁止改變結論；即使兩種口徑碰巧給同方向，也沒有例外。Claude 撤回補漲推論（review:21）是正確修正，但 `universe:37` 仍保留「同層多數已漲、它小漲」為候選預期差。本輪拒簽不以任何越界行情值作選股證據，僅定位其不合格出處。

3. **台達電 lane：Concede。**

> 「`< -3` 才是 `REVERSAL`、`> 3` 是 `MOMENTUM`、其餘 `QUIET`。」（review:24）

本輪讀回 `tools/lib/research-mainline-strategy.mjs:932–941`，與此敘述一致。用合格診斷窗 2026-09-24(Thu) → 2026-10-01(Thu)，台達電 −0.26% 為 QUIET，京元電子 −4.82% 為 REVERSAL。這是門檻分類修正，不授權引用選股日收盤後數值，也不把暫行診斷改稱最終 lane。

4. **台達電深挖：部分 Concede。**

> 「沒有封存成 content-addressed 來源，不能拿去當 issuance 釘選依據」（review:26）

Claude 做過財務比較與 Codex 未完成該公司同期深挖，可以同時為真；不能因 Codex 未做就否認對方工作。未封存 scratch 是可重播證據缺口。`universe:78` 有揭露，2308 也未被選，故我不以 DEEP_DIVE 標籤本身作新增拒簽理由。但這個標籤不證明官方財務來源已可供發行釘選；MOPS 場次主旨只能支持已公開第二季財報路演、尚無本窗新增指引的證據，不能斷言法說一定沒有新內容。

5. **台星科凸塊／SiPh：部分 Concede，限定本輪查證範圍。**

> 「公司自己的產品頁是第一手來源，足以證明製程能力」（review:28）

來源層級的判斷同意，MOPS 登記業務較粗也不能否定官網製程描述。本輪開原官網網址遇 redirect loop，沒有成功重新讀回，故不附上本輪官網已驗的宣稱。可核對的既有 2025-11-27(Thu) [中央社法說報導](https://www.cna.com.tw/news/afe/202511270237.aspx)確有公司所述凸塊、覆晶及 SiPh／CPO 布局，支持這是既有製程角色；仍不證明本期新增訂單、營收占比或客戶認證完成。

6. **CPO／擴產已公開：Concede；公開不等於完全反映。**

> 「預期差不在市場盲點裡」（review:30）

本輪讀回 2026-09-01(Tue) [CPO 報導](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=60312136-9a93-4379-9364-58c446c862a5)及 2026-09-09(Wed) [資本支出公告新聞](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=b0c06ea4-837a-4f0d-b1f1-7198b5fed67d)，可確認故事已流通，後者的投資日期仍是 NA。只能因此否定「擴產故事第一次被市場知道」；公開資訊仍可能被低估，需要新增收入與市場原預期的對照。沒有這個對照是 CASH 理由，不能反向推成已證明股價完全反映。此處未新增官方重訊 raw，也不把公告新聞單獨冒充新的官方＋第二源封存。

7. **跨 10% 的未證環節：Concede。**

> 「提案 reason 已寫「兩天內重估」。」（review:32）

preclose MOPS 已公告 2026-10-06(Tue) 14:30 台星科法說，確只剩 2026-10-07(Wed)、2026-10-08(Thu) 兩個交易日供會後反應。這是截點前已知的事件時程，不是未來結果。新增消息、超乎原預期、短窗重估三環節仍缺可量化依據，不能拿怕踏空補證。

8. **矽格：部分 Concede，拒用雙口徑把暫行診斷變成定案。**

> 「跟基本面多好無關。」（review:34）

動能超標不能被好基本面豁免，這點同意。合格診斷窗 2026-09-24(Thu) → 2026-10-01(Thu) 原始收盤 243 → 256.5，重算 +5.56%，屬暫行 MOMENTUM；Codex 也另有缺預期差的內容淘汰理由。本輪不採另一口徑，不宣稱已核選股日最終 lane。review:22 自己已承認量尺終點未定義清楚，review:34 的 definitive issuance 排除不能靠越界口徑補強。CASH 可以依研究內容保留，無須改 policy 或硬選。

9. **京元電子：Concede，但限於已掃描範圍。**

> 「窗口內沒有 2449 場次。」（review:36）

兩份 preclose 十月 MOPS 表確未見 2449 在 2026-10-05(Mon) 至 2026-10-08(Thu) 的具名場次。這證明本研究沒找到所需催化，不能證明公司那週不可能有任何事件。`universe:64` 的 GAP 與不窮盡聲明應保留；不拿股價反轉代替催化。

10. **Codex 第 17 行來源措辭：Concede，修正我方說法。**

> 「季報數字不可能來自那份 JSON 本身。」（review:38）

我方 memo 的『其已驗官方 raw』有歧義。精確分開：季報是 `codex:64、179` 所述直接 POST MOPS 的回應；八月營收是全市場月營收 raw；既有 candidate-financials 摘要不含這些公司。晚取得的摘要不能整包改標成事前來源。這是對舊 memo 的澄清，只 append 於此，不改舊文或來源時間。

11. **同集團：Concede 出處缺口，不用新聞代替合併範圍。**

> 「需先補 MOPS 轉投資或年報來源，不能拿這份 memo 當出處。」（review:40）

我方 `codex:100` 沒有在該處附母子公司及合併範圍來源，這個批評成立。既有 2025-11-27(Thu) 中央社原文稱台星科為矽格轉投資企業，可支持投資關係，但不足以獨立驗本期合併範圍與控制權。本輪不新增同集團的正式認證，也不把它用作 CASH 理由。`universe:50` 的未附來源敘述仍是待補證；未進 calls 不代表能在未來公開內容中免驗引用。

12. **未釘選數字：Refute「schema 允許，所以不阻擋」。**

> 「CASH call 依 schema 只需 MAINLINE／UNIVERSE」（review:42）
> 「不阻擋。」（review:42）

最低 role 集合是結構要求，沒有放寬本 stage 的截點與已驗來源限制。已於截點前公開、可追溯的舊季報／月營收，與截點後才形成的行情是兩類資料，不能因同在 reason 就一併豁免。更直接的是：`proposal:21–23` 以 exact SHA 引用整份 UNIVERSE；該檔 `universe:21、37、52、64、78、92、106、120、134、148、160、172、184、196` 保留選股日收盤後的 lane、同層漲幅或籌碼，`universe:37` 還保留 Claude 已撤回的補漲推論。UNIVERSE 有效 SHA 只能證明正在引用這份有問題的內容，不能把它當作合格的事前來源。我不要求把 CASH 強行補成 STOCK；要求的是 reason 與其候選證據不能沿用已排除資訊。

13. **reentry_checkpoint：Concede。**

> 「本週 CASH 不得事後改成事前 STOCK；任何新證據只供下一個選股週五重新研究」（review:44）

與原 memo 一致。八月 401,868 仟元基準有既有官方 raw 與同日新聞可核；九月數值及公布日尚未知，只能保留條件。2026-10-06(Tue) 會後檢查是未來驗證計畫，不是當作已發生資訊。下一次選股必須用自己的新 cutoff 與窗口，不能回填本週；CASH 也不需要採用股票停損或單日法人門檻。

### 對 Claude 最後簽核的回應與具體拒簽理由

> 「我同意提案的 calls（單筆 CASH、reason 與 reentry_checkpoint 全文）與 source_refs」（review:52）

**Refute 全文同意。** 我同意 CASH 與 checkpoint 的方向，也確認五筆 path／SHA 未漂移，但無法同意下列內容：

- **B1：calls reason 越過截點。** `proposal:10` 的矽格淘汰敘述把收盤後口徑寫成支持排除的數字，並保留台達電的收盤後 lane。只說『分歧紀錄』不能替本 brief 的『不得引用』加例外；結果不變也不能豁免。
- **B2：UNIVERSE 仍含被排除資訊與已撤回推論。** `proposal:21–23` 釘住的 `universe:21、37` 及各候選 reason 含上述污染。Claude 已撤回補漲說法，提案來源卻仍保留，不能宣稱 source_refs 全部內容已接受。本輪不改原候選池；後續若候選池仍被 exact SHA 凍結，單改新版 reason 也不能自動解掉 B2，須依獲授權的來源處理範圍裁決，不能由 reviewer 偷改。

可接受的研究方向仍是：保留零檔，僅使用 cutoff 相容且已驗證的舊財報、月營收、preclose 暫行行情與已公告事件時間；排除越界數字和已撤回推論，未知部分標 GAP。本輪只交反證，未改提案、候選池、policy 或任何正式發行／結算產物。

**Codex 本輪未簽核此 SHA；尚未形成雙方共識。**
