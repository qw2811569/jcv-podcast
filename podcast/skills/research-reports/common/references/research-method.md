# 研究方法（個股版與族群版共用）

本檔由 `jcv-self-media` 的 `research/PLAYBOOK.md` v1.10（2026-08-11（星期二））改寫成 Claude App 可執行的版本。
原則不變：**每個 Phase 都有出口檢查，「有寫規則」不算數，「能證明沒漏」才算數。**
改寫的地方只有工具：原本靠 Codex／Qwen 兩位外部審查、FinMind 付費 token、本機 validator；
App 裡改成「分開的覆核輪＋可選的跨模型複審」、免 token 資料抓取、skill 內附的 validator。

## 工作目錄

```
/mnt/user-data/outputs/<report_id>/        ← App 的輸出資料夾；不在 App 就用目前工作目錄
  INDEX.md               交付形狀（個股版／族群版）、版本、各 Phase 狀態、inclusion_policy（族群版）
  coverage.md            coverage matrix
  entity-map.md          母子公司、代號、廠區、關係企業
  pipeline/sources.jsonl claim ledger（機器讀）
  pipeline/sources.md    claim ledger（人讀，必有一行 `ledger_count: N`）
  pipeline/data-lock.json
  data/<代號>/           tw_data.py snapshot 的原始資料＋manifest.json
  model/                 dcf-input.json、dcf.py 輸出、verify_report.json
  corpus/                research.md、sector-overview.md、chips-momentum.md、premium-decomposition.md、reviews.md
  report.html  assets/   版面
  exports/               PDF、preview/、page-XX.png、render-qa.json
```
`report_id = YYYY-MM-DD-<代號…>-<英文 slug>`，例：`2026-10-30-3711-ase`、`2026-10-30-6862-3357-power-inductor`。

## 三套狀態詞（禁混用）

| 名稱 | 用在 | 允許值 | 傳播規則 |
|---|---|---|---|
| `phase_exit_status` | 每個 Phase 出口 | `PASS / ACCEPTED-PARTIAL / BLOCKED` | ACCEPTED-PARTIAL 必寫：缺什麼＋為何查不到＋哪些結論連帶降級＋何時補 |
| `coverage_status` | coverage matrix 每格 | `done / explicitly-unavailable / out-of-scope-approved` | 任一格 `explicitly-unavailable` ⇒ 該格所屬 Phase 至多 ACCEPTED-PARTIAL |
| `finding_status` | 覆核發現 | `open / resolved / accepted / deferred` | P0/P1 只准 `resolved`；P2 可 resolved／accepted／deferred |

## 橫切紀律（全程有效，違反就退回）

1. **不 solo。** 實質判斷（分級、估值假設、籌碼判準、族群成員納入排除、方法選擇、「本案不宣稱 X」的自我設限）**在定案前**送覆核，不是寫完才補審。
   - App 內的執行法：主筆、覆核 A、覆核 B 是**三個分開的回合**，各自重新讀原件，不得沿用主筆的中間結果。
     - **覆核 A（數字）**：主筆先交「錨值抽取範圍」（用哪份文件、哪一節、哪些欄位）；覆核 A 有權指定補抽欄位或另一份文件，主筆不得拒絕。覆核 A 自己從一手源重抓核心數字，列差異表、逐條附網址。
     - **覆核 B（找碴）**：寫反方論點、競品定位、分級是否過鬆、哪句話會害讀者誤判、該降級的理由。
     - 兩位意見相反時：`reviews.md` 完整保留雙方主張與證據，另立一段寫主筆裁定，說明**誰的理由對**，不是只說採用誰。重大事實雙方都無法驗證 → 不發布或標缺口，不由主筆投票。
   - **同一個模型分回合覆核，不等於跨模型獨立簽字。** 交付時誠實標示「單模型三回合覆核」。本人要跨模型簽字時，把 `review-packet.zip`（INDEX、coverage、ledger、data-lock、model/、corpus/、草稿 PDF）放到 Google Drive「開發回報」資料夾（ID `18LTnmpCZBtVqJeFlICmMrwHMfuhdg3uQ`），附一份 `開發回報-<report_id>-複審請求.md`，由開發機派其他模型複審。
   - 審查工具失敗（連不到、逾時）不等於能力不可得：至少換兩條路再試，仍失敗就標 `explicitly-unavailable`，在 `reviews.md` 列出試過的路與失敗訊息；不無限重試。
   - `reviews.md` 只准往後加，不改舊行；不得放密碼、token、本機絕對路徑、可辨識的自然人資訊。
2. **禁記憶數字。** 持股比例、股數、市佔、排名一律當「待驗」，實查最新申報文件。（教訓：記憶 51%，實查 46.64%，少數股權連鎖重算。）
3. **claim ledger 是可執行的合約**（schema 見下節），跑 `scripts/validate_ledger.py <工作目錄>` 必須 PASS。
4. **日期程式驗。** 完整日一律 `YYYY-MM-DD（星期X）`（短型 `（X）` 也可）；交付前跑 `scripts/validate_ledger.py --dates <產物…>` 與 `scripts/qa_report.py`，星期由程式算。來源只有月／季粒度時不猜日，寫「精確日未公告」。`reviews.md` 的舊內容豁免日期格式（它是歷史紀錄），其他規則不豁免。
5. **metric 六元組。** 關鍵數字綁 `主體範圍／指標／單位／分母／期間或時點／方法`，六元組不一致禁止同表比較或相加。營收、價格、出貨量、產能、持股不互相代稱；營收谷底≠價格谷底。
6. **交易生命週期。** 重大交易分 `intent / proposed / definitive / approved / closed / recognized`；未揭露的工具不得自行命名。
7. **data lock＋override。** `pipeline/data-lock.json`：
   `{lock_version, asOf, entries:[{key, entity, value, unit, source, asOf, methodology}], overrides:[{key, old_value, new_value, source, asOf, reason, affected_artifacts[], rerun_evidence}]}`。
   override 只追加不就地改；`overrides` 沒有也要寫 `[]`；**任何值變更＝全鏈重跑，`rerun_evidence` 空白＝沒重跑＝FAIL**。驗：`scripts/validate_ledger.py --datalock pipeline/data-lock.json`。
8. **衍生物禁新 claim。** HTML／PDF／摘要都是新的說法出口。排版或潤稿後比對底稿：新增的評級、門檻、催化、歷史類比不在底稿就刪掉，或先回灌底稿再過覆核。被更正的舊值全庫搜尋＝0，或明標歷史引用。
9. **數字敘事要重算。** 表格改了，正文每句含數字的敘述都要從鎖定輸入重算，不准只改表不改句。
10. **模型失準不刪頁。** DCF 或天地板離現價很遠，是「量出現在誰在定價」，是結論不是錯誤。

## claim ledger schema（`pipeline/sources.jsonl`，一行一筆）

- 必有欄位：`claim_id / type / entity / metric / unit / denominator / as_of / methodology / source_tier / url / publisher / published_at / accessed_at / origin_id / status / reviewer`。
- `type` 必為 `claim` 或 `event`；`event` 另加 `instrument / amount / conditions / stage / recognition`（stage 用紀律 6 的詞）。
- `source_tier`：`filing / company / official / media / estimate`；一手源＝`filing / company / official`。
- 第二個來源起放 `corroborating_origins: [{origin_id, url, publisher, source_tier}]`，不開新列。
- 狀態：`unverified` →`confirmed / corrected / refuted / not-adopted`。**`confirmed` 需要 ≥2 個獨立 `origin_id` 且 ≥1 個一手源**；同一新聞稿被 N 家轉載＝1 個 origin。單一來源維持 `unverified`，正文標〔單源〕。`corrected` 必填 `corrected_claim / verdict_ref`。
- `pipeline/sources.md` 是人讀版，必須恰好一行 `ledger_count: N`，N＝jsonl 筆數。
- 正文的說法分層逐條標：〔申報文件〕＞〔多源〕＞〔單源〕＞〔估計〕＞〔假說〕。

## Phase 0 · 盤點與範圍

- 先問本人有沒有既有研究可續建（有就先做舊值過期掃描）。
- **先分類交付形狀**（個股版／族群版，判準見 SKILL.md），寫進 `INDEX.md`。分不清就先問，不准自己選省工的那版。
- 建 coverage matrix：本人每句要求給 `req_id`，列 `req × 公司 × phase × coverage_status × 證據 × 產物頁 × 覆核者`，不留空格。
- 建 entity map：母子結構、代號、主要廠區、關係企業（實查最新年報）。
- 跑 `scripts/env_check.py`，把結果記進 `INDEX.md`。
- **Exit**：coverage matrix 初版＋entity map 落檔。

## Phase 1 · 產業層

- 七個面向：循環位置／供給紀律／需求結構／價格機制／競局與中國因素／估值脈絡／催化劑（含觸發條件）。個股版只做該股所在的產業段。
- 每個面向都用網路研究，並交覆核 B 挑錯。
- **Exit**：覆核 A、B 對產業層無 open P0/P1；ledger 起建且 validator PASS；產出 `corpus/sector-overview.md`。

## Phase 2 · 公司層四件套（每檔逐一，先於建模）

①技術／專利（申報文件、公開說明書原文，不用新聞轉述）②客戶具名證據與佔比（年報主要客戶表、對手公開說明書交叉）③集團持股結構（實查最新年報）④隱藏資產或母集團資源。「全球前三」類排名必找原始口徑。
- **Exit**：coverage matrix「檔 × 四件」全格 `done` 或 `explicitly-unavailable`（附查過哪裡）。

## Phase 3 · data lock＋模型

- 先鎖 `pipeline/data-lock.json`：股數（交易所最新值）、持股比例、少數股權、價格與日期、匯率、財報期間。
- 跑 `scripts/tw_data.py snapshot <代號> --asof <基準日>` 取原始資料；每個進模型的數字回寫 data-lock 的 `source`。
- 寫 `model/dcf-input.json`，跑 `scripts/dcf.py`（保守／基準／樂觀＋5×5 敏感度＋兩套算法對帳）。族群版所有檔共用同一組 `rules`。
- **驗證分四層報，禁止一句「全綠」**：①輸入新鮮度（對 data-lock）②公式對帳（兩套算法逐分吻合）③經濟假設（列出沒驗證的假設）④版面呈現（交給 render.py＋眼看）。教訓：用了舊股數時，兩套算法照樣逐分吻合、一起錯。
- **Exit**：`model/verify_report.json` 四層齊全＋`--datalock` PASS。

## Phase 4 · 消息面（合約經濟學）

- 不轉述新聞。每條重大消息拆：法律主體＋工具＋金額條件＋stage、單位經濟、對手選項（取消或遞延）、誰買單。
- **Exit**：每條重大事件以 `type:"event"` 進 ledger 且 validator PASS；結論餵 Phase 5。

## Phase 5 · 估值天地板＋溢價拆帳

- 選尺規則：盈餘乾淨且落在自身歷史 0.4–2.5 倍中位數帶 → 本益比；否則 → 股價營收比（價 ÷ 近 12 月營收）；再否則 → 股價淨值比。百分位用 floor 取值（`sorted[floor((n-1)*p)]`），不做線性內插。
- 河流圖窗口要列「應有／實有觀測數＋缺月清單」，股數調整與除權息事件逐筆列出。
- 現價遠超歷史帶時：換前瞻分母，並做三路收斂（河流高檔帶 × 合約供給由下而上 × 需求由上而下）。
- **溢價拆帳**：每個組件填 `共同分母 / 增量現金流機制 / 與誰重疊 / 打折（未揭露條款必扣）/ 開獎牌 / 撤銷條件`；組件相加或相乘後對總溢價，超出＝重複計價。
- **Exit**：覆核 A、B 無 open P0/P1；產出 `corpus/premium-decomposition.md`。

## Phase 6 · 籌碼＋量價

- 法人買賣超（股 ÷ 1,000＝張）、融資、外資持股比例、集保大戶。
- **窗口合約**：產物固定印「事件窗／事件前窗／5 日／20 日」起訖日＋樣本數；事件前後分開判讀。日頻取基準日往前 N 個**交易日**；週頻集保取起訖落在同區間的最早與最新兩週。長窗只能當「長期結構背景」。
- 單位逐值檢查（教訓：十倍錯）。外資持股比例變動 vs 盤面買賣超只做對帳說明，差額列候選原因〔待確認〕。
- 分點資料標〔網頁源·僅供方向〕；通道≠受益人。
- **判定詞用行為證據**：佈局＝法人雙手同向＋跨日庫存＋大戶集中度上升，三缺一不算；換手、回補、沖出各自寫出行為條件。集中度以「占集保庫存比例」為主、絕對股數為輔，兩者同向才認列。
- **Exit**：`corpus/chips-momentum.md` 落檔並被最終 PDF 引用；量價含量能倍數與 MA20。

## Phase 7 · 判讀框架（三層接力賽）

短期籌碼定價 → 中期財務接棒 → 長期基本面天花板。持不持股聽籌碼（MA20）／加不加碼聽財務兌現（開獎牌）／部位上限聽基本面（保守情境量下檔）。報告要有這一頁，寫明每頁工具管哪個決策。

## Phase 8 · 排版與 QA

- **進場條件**：coverage matrix 零空格（unavailable 已降級）＋頁面清單（頁 × req_id）完成。
- **8a 排版**：照 `references/design-system.md` 與 `references/report-rules.md`；頁數由內容決定，12 頁是慣例不是門檻。
- **8b 文案 QA**：數字、日期、公司名、表格、免責、說法標籤、法律狀態一律凍結，潤稿只准動白名單內的文字；禁句、讀心句、翻譯腔、命令句、頁題同構、「不是 A 是 B」連用超過兩次都要改。報告裡不得出現模型名或審查流程字樣（qa_report.py 會掃）。
- **8c 版面 QA**：`render.py` 的 error 必須是 0；再**逐頁眼看 preview**：封面、結論、估值三頁要能單獨被截圖流傳而不誤導（限定詞同頁可見、不可比指標不畫在同一連續尺、顏色不暗示樂觀是預期值、情境值標明非公允價值）。醜就是醜，不合理化。
- **Exit**：render error＝0＋模型字樣＝0＋三頁單頁流傳檢查過＋新說法比對＝0。

## Phase 9 · 歸檔與一致性

- **一致性檢查（寫完重抓重比）**：INDEX／報告／模型／PDF／ledger 的持股比例、股數、現價、日期、評級、版本逐值一致；被更正的舊值全庫為 0 或明標歷史（含敘事句）。
- **評分雙欄**：終評同時報「聲明範圍內」與「資料補齊後可達」，ACCEPTED-PARTIAL 的缺口不灌水也不隱藏。
- **收斂條件**：open P0/P1＝0 且 P0/P1 全 resolved、P2 全有終態、新說法比對＝0、一致性 PASS，才算完成。
- 把整個工作目錄打包 `<report_id>-corpus.zip` 一起交給本人；本人要求時才存 Notion（Notion 是發布索引，不是數字的權威來源）。
