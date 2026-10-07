# EP48《大小事後來呢》carrier policy refresh — R1 唯讀稽核

REVIEWER: Claude

日期：2026-08-24 · scope：`ep48/上週大小事開獎`（公開系列名《大小事後來呢》） · 模式：read-only，未 render、未 commit、未 push、未 publish，除本檔外未寫任何檔案。稽核對象＝brief 列出的 current bytes，未沿用任何舊輪 PASS。

---

## 1. SHA-256 重算（12/12 相符）

`shasum -a 256`，路徑相對 `docs/self-media/podcast/`。

| 檔案 | 期望（brief） | 實算 | 結果 |
|---|---|---|---|
| `ep48/上週大小事開獎/EP48-上週大小事開獎.html` | `2eec7c2b…f2d8` | `2eec7c2b5b254082092de8d4ae944a887df2ac9cf619373b560c39686a90f2d8` | ✅ |
| `…-01-cover.png` | `7bfc089a…b6c1` | `7bfc089a39eb1e61340d80df567b22a0ede9b5442f2a7cae0b8aa2462d60b6c1` | ✅ |
| `…-02-review-1.png` | `2f8e0157…ade5` | `2f8e0157bd0bab5ad001e455a6a96e119fdbcee42cce785163052a278e81ade5` | ✅ |
| `…-03-review-2.png` | `b5b29f35…4a91` | `b5b29f35b308093c7372e21128647f8b0f12d0f1580d06a46c9defacd2074a91` | ✅ |
| `…-04-review-3.png` | `2459d090…6748` | `2459d09069b298619753a1bf9b6b6900c0891100fa63427487d0e82f86218748` | ✅ |
| `…-05-review-4-close.png` | `f3193998…5bcd` | `f319399e4897cd5c76cbdd1ebc079029db69ba372e4b49b54ce960ec5bb0bcd9` | ✅ |
| `ep48/上週大小事開獎/editorial.json` | `33820ced…e5ff` | `33820ceda9d81c1ee6ca7f139edc43843f7b2c88db6bcc165f6542a0cb33e5ff` | ✅ |
| `ep48/上週大小事開獎/calendar-feed.json` | `3aec081e…8cc3` | `3aec081e9a66742d0f78a7df7eab771f944ca1414738c0d4f7591cef418cc12c` | ✅ |
| `ep48/上週大小事開獎/calendar.json` | `2c3efbb8…3fad` | `2c3efbb8187422f0dba425a71df46b5fd2efb540183fc7940d969603bc93afad` | ✅ |
| `ep48/上週大小事開獎/card-data.json` | `e93b4c8f…b708` | `e93b4c8f400c92ca9841a44105b30625c5ea2d6437b1e101c3e7f11117b708f4` | ✅ |
| `card-format-system.md` | `9dc1e87b…a19c` | `9dc1e87b86e10d247d0c8a0748339921940b208387dc4d4269abd77a00a19cbb` | ✅ |
| `ep48/audience-brief.json` | `f8571448…490d` | `f8571448e06faeb3476a7c38b552f83a9e0d613268c290c17a6548138297490d` | ✅ |

補強證據（brief 未要求，我加驗，因為檔案 hash 只證明沒人動它、不證明畫面由這份資料產生）：

- **像素層**：`ffmpeg -f rawvideo -pix_fmt rgba` 解碼後 SHA-256，5 張全數等於 `card-render-receipt.json` 記錄值（`cc1fe46b…` / `8f13f966…` / `e35d866d…` / `603ae233…` / `b0921c1c…`）。PNG 重壓縮不會製造假綠。
- **可重現性**：`buildWeeklyTaiwanWatch(loadWeeklyTaiwanWatch('ep48/上週大小事開獎'), {requireApproval:true})` 在記憶體內重算出的 `card-data.json` 與磁碟 **byte-identical**；`renderWeeklyTaiwanWatchHtml(cardData,{reviewStatus:'approved'})` 重算出的 HTML 與磁碟 **byte-identical**（`reviewStatus:'pending'` 不相等，證明 approved 狀態也被綁進 bytes）。整條 feed → calendar → editorial → card-data → HTML 對 current bytes 是封閉的。
- **live gate**：`validateWeeklyTaiwanWatchInputs(..., {requireApproval:true})` 對 current bytes PASS。

---

## 2. 逐張視覺（5 張 1080×1080 全部親眼看過）

PNG IHDR 逐檔實測皆為 `1080 1080`。

| # | 卡 | 裁切／溢位 | 換行 | 同層級字級 | 判定 |
|---|---|---|---|---|---|
| 01 | cover · `ADI 財報超預期，股價卻收跌` | 無。主標兩行落在版心內，浮水印 `韭菜之聲` 在 footer 上方低透明度帶內，未壓字 | 主標於「，」後斷行，語意完整 | kicker 27／scope 34／range 24 為刻意層級差，非同層級跳動 | ✅ |
| 02 | 後來呢 1/4 · 奇鋐 | 無。**四列** detail 仍未擠壓 | 「一週反應」自然折兩行，未斷在數字中間 | 四列 detail 正文肉眼等大；`目前判斷` 只有橘色左條，無放大 | ✅ |
| 03 | 後來呢 2/4 · ADI | 無 | fact 折兩行，`43 億美元。` 完整落第二行 | 三列等大 | ✅ |
| 04 | 後來呢 3/4 · Fed 紀要 | 無 | 「盤面反應」兩行、「目前判斷」兩行，皆未溢出格線 | 三列等大 | ✅ |
| 05 | 後來呢 4/4 · 外銷訂單（深色收尾） | 無。深底 `#23201B`＋奶油字，footer 兩段左右對齊 | 主標 `訂單創高，別把 61.9% 外推` 單行不擠 | 三列等大 | ✅ |

**字級的 computed 證據（brief 指定 28px／35.84px／900、label 15px／400）：**

我沒有重新 render，改用兩條互相獨立的路徑確認：

1. **CSS 特異性推導（讀 current HTML bytes）**：`.event-card.dense .detail-text{font-size:22px}` 特異性 (0,3,0)，被 `html[data-series="weekly-event-review"] .event-card .detail-text{font-size:28px;line-height:1.28}` 特異性 (0,3,1) 覆蓋 → 28px；28 × 1.28 = **35.84px**；`.detail-text{font-weight:900}` → **900**。label 走 `.detail-label{font-size:15px}`，未宣告 font-weight，`.detail`／`.card` 均無 font-weight，繼承 body 預設 → **400**。`data-series` 屬性確實寫在 `<html>` 上。五張卡的 `.detail-text` 全數命中同一條規則，因此卡內與卡間都不可能忽大忽小。
2. **runner 有牙**：`tools/render-weekly-taiwan-watch.mjs:128` 在**截圖之前**呼叫 `assertEventReviewDetailTypography(typography, card.index)`，量測來源是瀏覽器 `getComputedStyle` 的 `.detail-text`／`.detail-label`（同檔 `:124-125`），期望值釘死在 `weekly-taiwan-watch-render.mjs:3-12` 的 `28px / 35.84px / 900` 與 `15px / 400`。同一個 render 迴圈還先驗 `boundingBox` 必須 1080×1080、並掃 `.top/.series-row/.chapter/.cover-scope/.clock/h1/.fact/.watch-box/.detail-grid/.detail/.detail-text/.known/.foot` 的出界與 `.detail`／`.watch-box` 的內部 scroll 溢位，任何一項失敗直接 throw、不會產出 PNG。current PNG 存在且解碼像素等於 receipt，代表這些斷言在產出這批 bytes 的那一次 render 通過。

兩條路徑一致，且都對 current bytes 成立。

---

## 3. 載體邊界（禁自稱／禁輸贏包裝）

對 `EP48-上週大小事開獎.html`、`card-data.json`、`editorial.json` 三份 current bytes 逐檔 grep `我`、`我們`、`開獎`、`命中`、`勝率`、`猜對`、`押`、`賭`、`對答案`、`幾勝`、`幾敗`、`上週大小事開獎`：**全部 0 命中**（含只出現一個字元的 `我`／`押`／`賭`，非只查詞組）。5 張 PNG 逐張看過，畫面上也沒有這些字。

對照 canonical `card-format-system.md` §4.2 與 `CARD-CARRIER-01`：

| canonical 要求 | current 實況 | 結果 |
|---|---|---|
| 固定系列名＝`大小事後來呢`，只進 top bar／系列 pill | top bar `韭菜之聲 EP.48 · 大小事後來呢`；封面 pill `大小事後來呢`；內頁 pill `後來呢 N/4` | ✅ |
| 封面主標必須是本期已驗證的具體衝突，禁拿系列名充當大標 | `ADI 財報超預期，股價卻收跌` — 具名主體＋可驗證反差（財報優於預期／當天 −0.89%） | ✅ |
| 內頁 section tag＝`後來呢 N/M` | `後來呢 1/4`～`4/4` | ✅ |
| 主判讀框 label＝`消息之後` | 四張內頁皆 `消息之後`（封面用 `消息後來呢`，canonical 只約束內頁） | ✅ |
| 立場欄 label 固定 `目前判斷`，且恰好一個 | 四張各一列，`weekly-taiwan-watch.mjs` `stanceIndexes.length !== 1` 即 throw | ✅ |
| 每頁順序＝事實 → 價格／盤面反應 → 目前判斷 → 下一個公開檢查點；檢查點可獨立成列，也可寫在判斷句內，不硬湊第四列 | 卡 02「下一個檢查點：下週看賣壓是否延續」／卡 04「下一個條件：先看下一份通膨數據」為獨立列；卡 03「先看下一季營收能不能跟上」／卡 05「下一期續強，才算行情延續」寫在判斷句內。canonical 明文允許後者 | ✅ |
| 判斷不得只寫裸的偏多／偏空／中性 | 四句都帶對象與依據（除息不是主因／需求強但股價沒買單／通膨沒下來前不把降息當主線／買盤不夠全面）；`EVENT_REVIEW_BARE_RATING` 對裸評級 throw | ✅ |
| detail 正文同字級同行高，`目前判斷` 只能用橘色左條、不得放大 | `.detail.stance{box-shadow:inset 8px 0 0 var(--orange)}` 只加左條；builder 另擋 `detail.hero === true` | ✅ |
| 公開用語禁 `開獎／對答案／命中／失準／勝率／說對／說錯`，不放分數與分母 | grep 0 命中；卡面無任何分數／分母 | ✅（但見 §6 findings-2） |
| legacy slug `上週大小事開獎` 只留在資料夾與檔名，不得進公開文案 | 目錄名與檔名保留 slug；HTML／card-data／editorial 內文 0 命中；5 張 PNG 畫面也沒有 | ✅ |
| Podcast carve-out：口播仍自然用「我」，carousel 規則不外溢 | 見下 | ✅ |

**Podcast 沒有被動到（實證，非聲明）：**

- `recording-binding.json.targets[]` 的四份文字 target `draft.md`／`title-and-description.md`／`rundown.md`／`research.md`，SHA-256 逐檔與綁定值相符，**零漂移**。
- 口播稿仍大量使用第一人稱：`draft.md` 115 個「我」、`ep48-逐字稿.md`／`ep48.txt`／`ep48.srt` 各 167 個。沒有被改成無主詞。
- mtime：口播稿最新為 `draft.md` 2026-08-23 19:13，全部早於本次 carousel 產出（2026-08-24 11:45–12:31）。
- gate 邊界有雙側 mutation witness：`tools/lib/weekly-taiwan-watch.test.mjs` 的「去自稱 gate 只綁 weekly carousel scopes，不外溢到 Podcast」同時斷言 `weekly_taiwan_watch=true`／`weekly_event_review=true`／`podcast=false`；另有 9 個 mutation 分別把「我」塞進 cover.question／footer_right／headline／chapter／time_label／watch／footer_note／detail.label／detail.text 驗紅。我獨立重跑 `node --test tools/lib/weekly-taiwan-watch.test.mjs`：**33 pass / 0 fail**。
- `recording-binding.json.post_record_adaptations[0]`（scope `上週大小事開獎`，accepted 2026-08-24 11:48:45）以 `claim_mode: semantic_adaptation_not_verbatim` 明文記載「口語保留第一人稱、卡面直寫目前判斷」是同一判斷的載體轉譯，不宣稱逐字一致；其 6 筆 `current_targets`（5 PNG + HTML）與磁碟 **逐檔相符**。這正是本次 refresh 該有的錄後 adaptation 收據。

---

## 4. 來源與文字重複

**來源鏈**：`editorial.json` 八個 `evidence_claim_ids` 全部在 `calendar.json` 解析得到，每個 claim 至少兩個 `source_ids`（雙證）。卡面 footer 的「官方：…｜交叉：…」不是手打，是 `sourceLabels()` 由該卡 claim 的 `source_ids` 依 `kind==='official'` 機器導出。抽驗 `CNA／Focus Taiwan` 確認是 `focus-taiwan-export-orders-20260820` 的 `citation_label`，不是憑空多掛的來源。

**數字實算複核**（用 `market-pack.json` 的 index_close／index_change_pts 獨立重算，非抄卡面）：

- 2026-08-20 加權 `214.39 / 44719.35 = +0.479%` → 卡面 **+0.48%** ✅
- 2026-08-20 櫃買 `5.17 / 384.79 = +1.344%` → 卡面 **+1.34%** ✅
- 2026-08-21 加權 `290.55 / 44933.74 = +0.647%` → 卡面 **+0.65%** ✅
- 2026-08-21 櫃買 `−2.69 / 389.96 = −0.690%` → 卡面 **−0.69%** ✅
- 內部一致性：`−10.79% − (−1.26%) = −9.53pp`，與卡面「少 9.53 個百分點」相符 ✅

誠實邊界：`−10.79%`（3017 還原總報酬）與 `−1.26%`（加權報酬指數）的原始序列來自 FinMind，repo 內沒有封存 raw 快照，因此我**無法從 artifact 獨立重算這兩個數**，只能確認其宣告來源存在於同一份 `calendar.json` 且兩數彼此自洽。這不是我驗過的數字，是我查到出處的數字。

**重複**：builder 已有四道 exact-dup 斷言（同卡 detail label 不得重複／同卡 detail text 不得重複／watch 不得跨卡重複／detail text 不得跨卡重複），對 current bytes 全數 PASS。

**HTML 與 card-data 的文案差異不是漂移**：卡 03 fact 在 card-data 是「調整後 EPS 3.45 美元」、HTML 是「調整後每股盈餘（EPS）3.45 美元」，來自 renderer 的 `plainLanguageMachineCopy()` 白話展開（同函式另處理 FOMC／CPI／Wyoming）。已確認是 render 期決定論轉換，HTML 仍能從 card-data byte-identical 重算。

---

## 5. 已發布的《下週族群風向》未被動到

`published-calls.json` 凍結值 vs 現況磁碟，逐檔實算：

| 檔案 | 凍結 SHA-256 | 實算 | 結果 |
|---|---|---|---|
| `EP48-下週族群風向.html` | `bfb6dd13…60e4` | 相同 | ✅ |
| `…-01-封面.png` | `40651d8a…d84d` | 相同 | ✅ |
| `…-02-上週開獎.png` | `9e0b89f9…6992` | 相同 | ✅ |
| `…-03-籌碼矩陣.png` | `a5804276…a8e6` | 相同 | ✅ |
| `…-04-排行.png` | `adacb4dc…80bd` | 相同 | ✅ |

5/5 零漂移。另註（不影響本判定）：該檔 `published_urls: []`、`published_at: null`，依 `CARD-STATE-01` 狀態機這批實際處於 **SEALED** 而非 `PUBLISHED(v1)`；`recording-binding.json.out_of_scope` 也明載此系列是錄後追加素材、不由音檔背書。無論如何，bytes 與凍結紀錄完全一致。

---

## 6. Findings（皆非本 scope 的 BLOCK；逐條寫清楚為什麼）

**Finding 1 · 卡 02 footer 的大盤口徑數字沒有對應的 claim 綁定（traceability，非數值錯誤）**

卡 02 印出「大盤口徑：加權報酬指數 −1.26%」與「比含息大盤少 9.53 個百分點」，兩者都需要加權**報酬**指數序列。但卡 02 的 `evidence_claim_ids`＝`index-futures-settlement` ＋ `avc-ex-dividend-and-return`，其 `source_ids` 聯集為 `taifex-2026-calendar / barits-2026-settlement / twse-ex-dividend-20260822 / twse-market-20260819 / …0820 / …0821 / moneylink-avc-20260804 / finmind-price-3017`，**不含 `finmind-index-taiex`**。因此機器導出的 footer 裡那個「FinMind」指的是 3017 個股價格序列，讀者順著 footer 走不到報酬指數。`finmind-index-taiex` 確實存在於同一份 `calendar.json`（掛在卡 04／05 的 `taiwan-index-response`／`market-index-window`）。

不判 BLOCK 的理由：來源存在、數字彼此自洽、沒有證據顯示數值有誤；且 canonical 自己把 `CARD-CLAIM-01`（卡面每個結構性宣稱必須指名可驗欄位）標為 ⚠ **planned**、沒有 runner。修法要改 `editorial.json` 的 `evidence_claim_ids`，那是 production artifact，本輪唯讀不得動。建議下一輪把 `finmind-index-taiex` 補進 `avc-ex-dividend-and-return`，並讓 footer 重新導出。

**Finding 2 · §4.2 的公開用語禁詞沒有 runner，是純人審保證**

`card-format-system.md` §4.2 明訂公開用語禁 `開獎／對答案／命中／失準／勝率／說對／說錯`。我在 `tools/lib/weekly-taiwan-watch.mjs`、`weekly-taiwan-watch-render.mjs`、`weekly-taiwan-watch-visual-lock.mjs`、以及 `ep48/上週大小事開獎/shot.mjs` 都找不到對應的 lexicon 斷言（`tools/lib/audience-tone-contract.mjs` 的 `PERFORMANCE_SIGNAL` 是另一條 tone gate，不涵蓋這組詞，也不綁 `weekly_event_review`）。current bytes 由我 grep 確認乾淨，但**沒有東西擋下一集回歸**。§4.2 本身沒有把它寫成 live LOCK，所以不算文件說謊；依 §Z.3 第 2 條它應被標成 `planned`。這是 gate 缺口，不是本批 bytes 的缺陷。

**Finding 3（相鄰 scope，不影響本判定）· `每週台股大小事` 的錄後 adaptation 收據已過期一輪**

`recording-binding.json.post_record_adaptations[1]`（scope `每週台股大小事`，accepted 2026-08-24 11:48:52）的 6 筆 `current_targets` 與磁碟**全部不符**——該系列在 11:48 蓋章後又於 12:29 重出。`audience-tone-signoff.json` 也還釘著它的舊 HTML（`c7a43527…`，磁碟為 `610667e4…`）。我這個 scope（`上週大小事開獎`，11:48:45 蓋章、檔案 11:46）6/6 完全相符，不受影響。這條寫下來是因為同一份綁定檔被兩個 scope 共用，讀的人容易把「binding 存在」誤讀成「binding 對每個 scope 都成立」。

**Finding 4（程序面觀察）**

- `card-process-receipt.json` 中 `上週大小事開獎` 的 `CARD-COPY-04` note 寫「五張 current PNG 逐張讀過」，但同筆 `audited[]` 只列出 01／04／05 三張。收據列舉與敘述量詞不一致（`CARD-PROC-01` 只要求 `audited[]` 是真實存在的路徑，三個路徑都存在，故 gate 仍過）。
- 同筆 `audience.next_public_checkpoint` 寫的是流程描述（「下一期接續前一週發布的《每週台股大小事》…」），不是帶日期的公開檢查點；對比同檔 `每週台股大小事`（`2026-08-26(Wed) 20:30`／`2026-08-28(Fri) 收盤`）與 `下週族群風向`（`2026-08-28(Fri) 收盤由 EP50 逐檔開獎`）明顯較弱。`CARD-AUD-01` 只驗四欄非空且不得是 episode 值的空白／標點變體，故 gate 仍過。
- `audience-tone-signoff.json` 目前是**未填模板**：`reviewers: []`、`checks[].decision` 全為 `pending`、`finding` 全為 `__FILL__`、`voice_05.reviewer_receipts: []`。它釘住的 `上週大小事開獎/EP48-上週大小事開獎.html`＝`2eec7c2b…` 正確，但這份檔案不構成任何簽核，別把它讀成「已簽」。
- 卡 04「盤面反應」的文字 `2026-08-20(Thu) 加權 +0.48%、櫃買 +1.34%；2026-08-21(Fri) 加權 +0.65%、櫃買 −0.69%。` 完整包含卡 05「盤面反應」的整句 `2026-08-21(Fri) 加權 +0.65%、櫃買 −0.69%。`。builder 的跨卡去重是 exact equality，包含關係抓不到。兩張卡談的是不同事件、共用同一個交易日的盤面反應，內容正當，但連續兩頁逐字重現同一句，讀起來像複製貼上。屬文案觀察，非規則違反。

以上四條都不改變 §1–§5 的任何一項判定，也都不是「錯誤數值印給使用者」類；我把它們寫進本檔而不是留在腦子裡，是為了讓下一輪有具體錨點可接。

---

## 7. 判定

**PASS**

本輪對 brief 列出的 12 份 current artifact 逐檔重算 SHA-256，12/12 相符；五張 1080×1080 逐張親眼看過，無裁切、無溢位、換行語意完整、同層級字級一致，detail 正文的 28px／35.84px／900 與 label 15px／400 由 CSS 特異性推導與 render 期 `assertEventReviewDetailTypography` 斷言雙向確認；公開 HTML／card-data／editorial 對「我／我們」與輸贏詞彙 grep 全數 0 命中；系列公開名為《大小事後來呢》、legacy slug 只留在目錄與檔名、封面主標是本期具體衝突；四張事件頁各有恰好一個「目前判斷」與可公開驗證的下一個檢查點，形式符合 canonical §4.2 允許的兩種寫法；`CARD-CARRIER-01` 的 Podcast carve-out 完整，口播稿 hash 零漂移、第一人稱原封不動，雙側 mutation 33 pass / 0 fail 由我獨立重跑；已發布的《下週族群風向》5 個 artifact 與凍結紀錄逐檔相符、未被修改。

因此本檔**可作為 current event carousel 的錄後 semantic adaptation review evidence**：`recording-binding.json.post_record_adaptations[0]`（scope `上週大小事開獎`、`claim_mode: semantic_adaptation_not_verbatim`）所綁定的 6 筆 `current_targets`，即為本輪逐檔驗過的 bytes，其「口播保留第一人稱、卡面直寫判斷」的載體轉譯主張與 canonical §4.2 及 `CARD-CARRIER-01` 一致，可據此進入後續發布流程。

§6 的四條 finding 一併記錄在案，未被折抵為 PASS 的一部分。
