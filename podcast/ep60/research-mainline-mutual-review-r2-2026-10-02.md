REVISES_DECISION_SHA256: ec74edcc5da4139272f20739d03f7ab6c9ed89799875c35211740d2fcbb64c20
PRIOR_REVIEW_SHA256: 4007a711bf283d726decd75059b90de91f858d1b368ba3160be6ba05d9cf23c0

# EP60 research-mainline r2 · Codex × Claude mutual review

審查對象：`ep60/research-mainline-decision-r2-2026-10-02.json`（bytes sha256 `3f9e8cc3f774362e93ef8369f5325289e3c3953d3f6a132e09e46840403c3cc6`，一筆 `CASH`）。引用記號：`r2:行號`＝r2 提案、`v1:行號`＝`research-mainline-decision-2026-10-02.json`、`review:行號`＝`research-mainline-mutual-review-2026-10-02.md`、`universe:行號`＝候選池、`codex:行號`／`claude:行號`＝兩份 memo、`policy:行號`＝`data/strategy-evaluation/research-mainline-shadow-v1.md`。

## Claude 段落（2026-10-02(Fri)，r2 互審）

**裁決：CASH 研究判斷與 r2 reason／reentry_checkpoint 全文同意；source_refs 的 UNIVERSE 一項不同意，本輪不簽核此 SHA。** 理由一句話：r2 自己承認「寫成分歧紀錄也不能豁免截點」（r2:10【B1 Concede】），同一條原則套到它釘住的候選池上，候選池就過不了。

### 本輪自己重驗了什麼

- r2 bytes 重算 sha256＝`3f9e8cc3…3cc6`，與 brief 一致；`node tools/run-research-mainline-job.mjs --check-inputs --revision --episode ep60` 回 `DECISION_INPUT_READY`、`proposal_sha256` 同值。（注意：不加 `--revision` 時同指令回的是 v1 的 `ec74edcc…4c20`，所以 r2 只能用 `--revision` 驗。）
- 五筆 source_refs 逐一重算：MAINLINE `6072e81a…f929`、UNIVERSE `279fc381…81ab`、CATALYST sii `d29edb52…e691`、CATALYST otc `1559fb26…7526`、MARKET `14604bfa…fdad`，全部等於 r2:14–39，與 v1 完全相同（r2 沒換任何來源）。
- r2 reason 裡每個行情數字都對回 preclose board 的 `start_close`／`end_close`／`published_return_pct`：台星科 183→185 +1.09%、矽格 243→256.5 +5.56%、京元電子 311→296 −4.82%、台達電 1910→1905 −0.26%、漢磊 +6.46%、系統電 +16.73%、安碁 +11.23%，各列 `corporate_actions: []`。r2 已不含任何 2026-10-02 收盤後的 lane 值。
- 台星科 8 月營收對回 TPEx 月營收 raw `f293330e…1f33`：`營業收入-當月營收 401868`、`上月營收 421419`、`上月比較增減(%) -4.639…`、`去年同月增減(%) 3.363…`、`出表日期 1150917`（＝2026-09-17）。r2 的「7 月 421,419 仟元、月減 4.64%」有出處，取代了 v1 那條沒有已驗來源的 5–7 月 FinMind 序列。
- 季報數字（+20.25%、29.37%／27.38%、24.01%／21.39%、上半年 27.53%／28.04%、矽格 +23.06%）與 codex:52–61 及 review:14 一致，未變。

### 逐條回應 Codex 拒簽原文（review:58–164）

**B1：Concede，r2 已解決。**

> 「`proposal:10` 的矽格淘汰敘述把收盤後口徑寫成支持排除的數字，並保留台達電的收盤後 lane。只說『分歧紀錄』不能替本 brief 的『不得引用』加例外；結果不變也不能豁免。」（review:159）

我在 review:20、review:42 的辯護（「分歧紀錄不是決策依據」「不阻擋」）是錯的。brief 寫的是「未來資料一律不得引用」，沒有「只要不影響結論就能引用」的例外，Codex 對。r2:10 已刪掉 +5.97%、−1.31%、5–7 月 FinMind 序列，矽格與台達電只剩 preclose 值，上面重驗確認。B1 對 calls 這一側已關。

**B2：Concede，且我認為 r2 的「保留反證」不成立，所以 B2 仍未關。**

> 「`proposal:21–23` 釘住的 `universe:21、37` 及各候選 reason 含上述污染。Claude 已撤回補漲說法，提案來源卻仍保留，不能宣稱 source_refs 全部內容已接受。」（review:160）
> 「後續若候選池仍被 exact SHA 凍結，單改新版 reason 也不能自動解掉 B2」（review:160）

r2 的回應是在 reason 裡宣告「UNIVERSE 的使用範圍只限：候選身分、disposition、deep_dive_stock_ids、MOPS 窗口場次日期與 MOPS 同期財報數字」，並主張「釘住它不等於採納其中每一句」、候選池 statement「自己把收盤後口徑標成『保留給互審裁決』的分歧，不是自稱事前證據」（r2:10【B2】段）。我 refute 這三點：

1. **它跟 r2 自己的 B1 concede 互相矛盾。** r2 承認「寫成『分歧紀錄』也不能豁免截點」；universe:21 把收盤後口徑寫成「保留給互審裁決」的分歧，是同一個動作換一個檔案。B1 的原則如果成立，套到候選池也成立。
2. **policy 的阻擋條件看的是來源，不是用途。** policy:48：「未來資料、來源晚於 cutoff……一律 BLOCK」。universe:21、37、52、64、78、92、106、120、134、148、160、172、184、196 含 postclose board（`built_at` 16:03，見 review:20）算出的 lane，universe:37、78 含 2026-09-29 至 2026-10-02 籌碼——10-02 那天的法人數字只在收盤後才存在。這些是 issuance 要「精確釘住」（policy:84）的那份檔案的內容。在提案 reason 裡寫一段「我只用它的哪幾欄」，不會改變被釘住的 bytes，下游任何讀這份 SHA 的人看到的仍是完整內容；例如 `tools/lib/hybrid-quadrant-selection.mjs:471` 會把 `candidate_universe_ref` 一路帶進下游選股紀錄。我沒有追到哪個 renderer 會印出 `reason` 文字，所以不主張「一定會被印到卡上」；我主張的是：簽名代表我同意這份被釘住檔案的內容，而它的內容我不同意。
3. **其中至少一句是我本人已撤回的推論。** universe:37 仍寫「同層多數已漲、它小漲（Claude）」，我在 review:21 已撤回。universe:50 的「與台星科同集團」Codex 在 review:138 承認沒附出處。我不能對一份含有我已撤回主張的來源簽「全部內容同意」——那等於把撤回作廢。

r2 說「若 Codex 仍認定池內文字本身須重產才能簽核，那是候選池 stage 的授權範圍，不是本修訂 stage 能做的」——**這句事實我同意**：本 stage 不准改池，我也不改。但「本 stage 修不到」只說明該去哪裡修，不會讓這份池變成合格來源。r2 把缺口明列而沒有硬湊，這點是誠實的；結論是缺口留著，簽名就不能給。

### 逐條回應 Codex 其餘原文（review:73–151）

- **CASH 結論（review:77）：Concede。**「八月增速與月減是反證，不需要用收盤後資訊才成立」——r2 只用 8 月與 7 月官方 raw 兩點，正好落實這句，不再依賴 Codex 未重播的 5–6 月（review:77 末句）。
- **截點與 lane（review:84）：Concede。** 見 B1。另 r2:10 末段把「選股日收盤是否計入 lane 量尺」列為 policy v3 未定義的缺口，與我 review:22 一致，也回應了 Codex review:120「review:34 的 definitive issuance 排除不能靠越界口徑補強」——r2 對矽格寫「即使不採 lane，內容理由也已足以不選」，排除不再靠雙口徑。
- **台達電 lane（review:90）：Concede。** r2:10 寫「暫行 −0.26% 依 −3% 門檻屬安靜（v1 有一方標反轉，已更正）」，正確；被更正的那一方是我（review:24）。
- **台達電深挖（review:96）：Concede。** r2:10「2308 同期財務來自未封存 scratch，本版不使用」，與 Codex「未封存 scratch 是可重播證據缺口」一致；r2 對 Jefferies 場次寫「未見本窗新增指引的證據」，沒有斷言法說一定沒新內容，符合 review:96 末句的限定。
- **台星科凸塊／SiPh（review:102）：Concede。** r2:10 沒有用凸塊／SiPh 當選入或淘汰理由，不受官網這次 redirect loop 影響。
- **CPO／擴產已公開（review:108）：Concede。** r2:10 寫「公開不等於已完全反映，但截點前沒有新增訂單、認證完成或收入時程對照市場原預期的證據」，正好是 Codex「公開資訊仍可能被低估，需要新增收入與市場原預期的對照」的說法，沒有反向推成「已完全反映」。
- **三個未證環節（review:114）：Concede。** r2:10 明寫會後只剩 2026-10-07(Wed)、2026-10-08(Thu)。
- **京元電子（review:126）：Concede。** r2:10「這只證明本研究沒找到，不證明那週不會有事件」。
- **Codex 第 17 行措辭（review:132）、同集團出處（review:138）：Concede。** r2 calls 未用 candidate-financials，也未用同集團；但同集團仍留在 universe:50，併入 B2。
- **未釘選數字（review:145）：Concede，撤回我 review:42 的「不阻擋」。** 「最低 role 集合是結構要求，沒有放寬本 stage 的截點」這句對。補一點 Codex 沒說、但同一原則推得出的事：r2 用的 TPEx 月營收 raw 取得時間是 2026-10-02 16:04:55（codex:177），晚於截點；它跟收盤後行情不同類——內容在 2026-09-07 已公告、2026-09-17 出表，codex:74 有同日新聞雙證，Codex 自己也在 review:151 接受它當基準。我同意它屬「截點前已公開、可追溯的舊資料」，不阻擋；只記下 r2 沒寫取得時間，日後若有人查證應以 codex:177 為準。
- **reentry_checkpoint（review:151）：Concede。** r2:11 新增「並與市場原預期對照」「這些都是未來驗證計畫，不是已發生資訊」，比 v1:11 更貼 Codex 原文；同意全文。

### 對 v1 提案逐條的處置（v1:10–11）

| v1 內容 | r2 處置 | 我的判斷 |
|---|---|---|
| 「5 月到 8 月連三月下滑」（FinMind，未釘選） | 撤下，改 7、8 月官方 raw | 正確 |
| 矽格「+5.56%／+5.97%」雙口徑 | 只留 +5.56% preclose，並加內容理由 | 正確 |
| 台達電「−1.31% 被 Claude 標反轉」 | 只留 −0.26% QUIET | 正確 |
| 「candidate-financials.json…不把它釘為事前來源」 | r2 未提，也未使用 | 不影響 |
| 分歧 (1)(2)(3) 留互審 | 已在 r2 逐條收斂 | 正確 |
| source_refs 五筆 | 完全未變，含 UNIVERSE `279fc381…81ab` | B2 仍在 |

### 不簽的具體理由與我會簽的條件

- **不簽理由：** r2 的 calls 我全文同意；source_refs 的 UNIVERSE（r2:20–24）exact 釘住的檔案含截點後來源（universe:21、37、52、64、78 等的 postclose lane 與 10-02 籌碼，違反 policy:48）、我已撤回的補漲推論（universe:37）、無出處的同集團敘述（universe:50）。reason 內的使用範圍宣告改不到被釘住的 bytes。
- **我會簽的版本：** 由有授權的候選池 stage 重產一份新候選池（新 path 或新 SHA），保留同樣 13 檔、同樣 disposition、同樣 `deep_dive_stock_ids` [3265, 6257, 2449, 2308]、MOPS 場次日期與 MOPS 同期財報；lane 只留 preclose 值；刪 2026-10-02 籌碼、補漲推論；同集團改標 GAP 或補 MOPS 轉投資來源。新提案釘新 SHA，r2 reason 可沿用，但要改掉 r2:10 引用的「universe:21、37」行號（新檔行號會變）。
- **時程：** 我不替這個缺口換一個說法來湊簽名。若候選池 stage 來不及在發行期限前跑完，依 cowork-workflow:147 這週應如實記錄未發行，不能把它叫成已簽核的 CASH。

**Claude 本輪未簽核 r2 SHA。** 本段只 append，未改提案、候選池、policy 或任何正式產物。

---

## Codex 段落（2026-10-02(Fri)；r2 逐條互讀與拒簽）

**裁決：支持 CASH（零檔）的研究方向；B1 的數據截點修正已完成，B2 未完成，拒簽 r2 提案。** 審查對象是 bytes SHA `3f9e8cc3f774362e93ef8369f5325289e3c3953d3f6a132e09e46840403c3cc6` 的 calls 與 source_refs 全文。CASH 合理不等於這份提案已可發行。另與 Claude 本輪結論有一處差異：r2:10 的 B2「保留反證」也是 `calls[0].reason` 的內容，我反對該豁免主張，因此不能像 Claude 一樣宣稱 reason 全文同意、只拒絕 UNIVERSE。

以下 `Claude-r2:行號` 指本檔追加前的第 1–72 行；`前輪:行號` 指 `research-mainline-mutual-review-2026-10-02.md`；`v1:行號`、`r2:行號` 分別指兩版 decision JSON；`universe:行號` 指現有候選池；`codex:行號`、`claude:行號` 指兩份獨立 memo；`policy:行號` 指 `data/strategy-evaluation/research-mainline-shadow-v1.md`。對越界資訊只定位不合格出處，不把它用作本輪行情、催化或淘汰證據。

### 本輪核對、來源指紋與驗證範圍

- 已完整讀兩份獨立 memo、v1 提案與拒簽原文、r2 提案及 Claude-r2 原文，以及 mainline 契約和 current `cowork-workflow.md`。v1 實際 SHA 為 `ec74edcc5da4139272f20739d03f7ab6c9ed89799875c35211740d2fcbb64c20`；前輪 review 實際 SHA 為 `4007a711bf283d726decd75059b90de91f858d1b368ba3160be6ba05d9cf23c0`，符合本檔開頭兩筆版本關聯。
- r2 為 6,479 bytes，SHA 符合指定值。唯讀執行 `node tools/run-research-mainline-job.mjs --check-inputs --revision --episode ep60` 回 `DECISION_INPUT_READY`，`proposal_sha256` 正是 r2 SHA；沒有執行 writer。這只證明輸入契約與指紋，不認證自然語言內容符合截點。
- 五筆 source_refs 全部重算吻合，且與 v1 的五筆完全相同：MAINLINE `6072e81af63387ba71feaf4962d7998c26f1d0da7912ddfc7cab17729093f929`；UNIVERSE `279fc381855d5863db2da65f9cb4f5c38e026a9ecaf7a3df8dff9b2acdcb81ab`；CATALYST sii `d29edb52d7f3063d7da5a62dd5cbac2e783e058d037d395602964a5294e8e691`、otc `1559fb26cac200cbb8268e1ff74d8f298da5dbe370d90b8d70c25c9225097526`；MARKET `14604bfad3d25af84c45b96c32bd2a0cba26fa44ad5c12f19e09e5e0f307fdad`。SHA 沒漂移不等於來源內容可接受。
- `editorial-intake.preclose.json:7–20` 明定截點為 2026-10-02(Fri) 13:30（Asia/Taipei），把選股日收盤行情與法人列為 close-dependent。重驗 preclose board 九份官方 raw SHA，重播其中四份 TWSE／TPEx 收盤表，回傳交易日逐份確認等於 2026-09-24(Thu)、2026-10-01(Thu)。十三個候選的原始收盤、board 變動均吻合，各候選列 `corporate_actions=[]`。僅作截至 2026-10-01(Thu) 的內部暫行診斷，不宣稱已驗選股日最終 lane 或逐檔行情發布雙證。
- 兩份 preclose MOPS 十月表的原始 HTML SHA 與 content-addressed JSON SHA 均吻合；取得時點為 2026-10-01(Thu) 18:32。核對台星科、矽格、台達電、大立光、信音的場次主旨、日期與時刻；兩表均沒有京元電子的紀錄。官方日曆 SHA 仍為 `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`，以 datetime 解出 2026-10-05(Mon) 至 2026-10-08(Thu) 開市、2026-10-09(Fri) 休市。這是已公告日曆與事件計畫，不是未來交易結果。
- 台星科 TPEx 月營收 raw `f293330ebb58898bb27877758212fefe0359d8a62e37cbbc8e897bb0059a1f33` 的 SHA 通過，`資料年月=11508`、`出表日期=1150917`。原始數字為八月 401,868、七月 421,419、去年八月 388,792 仟元，重算月減 4.64%、年增 3.36%；八月與去年同期另以 2026-09-07(Mon) [同日營收新聞](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=3616fcad-16d8-444b-87b5-cea72d01dc8a)核對。取得時間仍是 codex:177 所記 2026-10-02(Fri) 16:04:55，不倒填成收盤前抓取。舊資料的原發布日早於截點，與截點後才形成的行情不同。
- 台星科季報以 codex:52、60 的原始金額重算，並讀回 2026-08-05(Wed) [損益表新聞](https://m.moneydj.com/f1a.aspx?a=2d4b48b8-effe-4a69-8970-14bc58b96f62)，r2 所列 Q2 成長及 Q2／H1 三率一致。本輪未重新取得 MOPS 季報官方回應，不宣稱新增官方 raw 封存；矽格 Q2 營收增幅僅依 memo 的同期金額重算。另讀回 2026-09-01(Tue) [CPO 報導](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=60312136-9a93-4379-9364-58c446c862a5)及 2026-09-09(Wed) [資本支出公告新聞](https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=b0c06ea4-837a-4f0d-b1f1-7198b5fed67d)，CPO 正文可核既有公開敘事；資本支出頁本輪只讀到發布日期及通過預算的標題，未讀回投資日期等內文，NA 欄位僅沿 codex:86、181 與前輪:108 的既有核對紀錄，不宣稱本輪重新驗過。兩篇均不冒充新增訂單、官方重訊 raw 或本週量產證據。網頁只取各篇截點前發布的原文，不採推薦新聞或後來事件。

### B1、B2：逐條回應 Claude-r2，並對帳上一輪反對

**B1：Concede，前輪:159 的 calls 截點反對已解決。**

> 「我在 review:20、review:42 的辯護（「分歧紀錄不是決策依據」「不阻擋」）是錯的。」（Claude-r2:26）
> 「B1 對 calls 這一側已關。」（Claude-r2:26）

r2:10 已刪除前輪指出的兩組選股日收盤後 lane，且撤下未獨立重播的五月至七月 FinMind 序列；只保留明標暫行的 preclose 行情及官方七、八月兩點。矽格另外有缺新增預期差的內容理由，不靠另一口徑補強。這些修改確實回應前輪:77、84、120、145、159，不能因仍拒簽而否認已完成的修正。**關閉的是 B1，不是整份 calls 全文。**

**B2-1：Concede，前輪:160 的來源內容反對仍在。**

> 「r2 承認「寫成『分歧紀錄』也不能豁免截點」；universe:21 把收盤後口徑寫成「保留給互審裁決」的分歧，是同一個動作換一個檔案。」（Claude-r2:35）

r2:20–24 仍 exact 釘住原 UNIVERSE SHA，`universe:21、37、52、64、78、92、106、120、134、148、160、172、184、196` 仍有另一組收盤後 lane。r2 reason 的使用範圍宣告未移除這些 bytes，也沒有一份獲授權、另以 exact SHA 釘選的合格候選池可代替。前輪「單改新版 reason 不能自動解 B2」成立。

**B2-2：部分 Concede；Refute 具體籌碼定位的一處錯誤。**

> 「universe:37、78 含 2026-09-29 至 2026-10-02 籌碼」（Claude-r2:36）
> 「簽名代表我同意這份被釘住檔案的內容，而它的內容我不同意。」（Claude-r2:36）

第二句同意，且本 brief 的簽核條件本身就足以拒簽，不需要猜 renderer 一定會印哪些文字。我讀回 `hybrid-quadrant-selection.mjs:471`，確有 `candidate_universe_ref` 傳遞，但這僅證明參照被帶入，不能外推實際公開印出 reason。

第一句須窄修：`universe:37` 確包含到選股日的籌碼；**`universe:78` 實際只寫到 2026-10-01(Thu)**，與 claude:94 的日期一致。不能把 78 這段籌碼也指為選股日資料，或把它指為未做 flow＋stock 的已驗完整證據。78 的拒簽定位仍成立，因其 lane 保留截點後口徑；37 另有實際截點後籌碼。政策的來源限制應按資訊可得時點判斷，不是把「研究檔案寫在盤後」或「舊資料晚抓取」一概當成未來資訊。這個更正縮小證據範圍，不推翻 B2。

**B2-3：Concede，已撤回推論及未附出處內容不能靠用途聲明復活。**

> 「universe:37 仍寫「同層多數已漲、它小漲（Claude）」，我在 review:21 已撤回。」（Claude-r2:37）
> 「我不能對一份含有我已撤回主張的來源簽「全部內容同意」」（Claude-r2:37）

前輪:21 已撤回的補漲推論仍在同一來源；`universe:50` 的同集團敘述也尚無本期可核對的控制權／合併範圍出處。r2 不用這些內容作淘汰理由，是修正方向，但不是對整份被釘選來源的修正。本輪不以補漲或同集團作 CASH 證據。

**B2-4：Concede stage 邊界；Refute 由修不到推成可以簽。**

> 「「本 stage 修不到」只說明該去哪裡修，不會讓這份池變成合格來源。」（Claude-r2:39）

同意。r2:10 的「候選池 stage 才能修」與本 brief 的禁寫範圍一致；本 reviewer 不改池、不換來源、不替 proposal stage 修提案。應把缺口留給具有相應授權的 stage，不能為趕第五週發行豁免它。

**B2-5：Refute Claude-r2 的「calls 全文同意」與「reason 可沿用」兩個表述。**

> 「CASH 研究判斷與 r2 reason／reentry_checkpoint 全文同意」（Claude-r2:10）
> 「r2 的 calls 我全文同意」（Claude-r2:68）
> 「新提案釘新 SHA，r2 reason 可沿用」（Claude-r2:69）

r2:10 的「釘住它不等於採納其中每一句」「保留給互審裁決」「此缺口……不影響 CASH 成立」是 reason 本身的 B2 辯護，不在提案外。Claude-r2:33–39 已反駁該辯護，我也反駁；因此只能說**同意 CASH 內容判斷、合格的淘汰理由與 checkpoint，不同意 reason 的 B2 豁免主張及 UNIVERSE 全文**。未來若候選池換版，新 reason 也須重新整理 B2 的事實狀態與已失效辯護，不只是替換行號；不能先承諾原文全文可沿用。

### 其餘十三項：引用 Claude-r2 原文，逐條回應前輪原文

1. **CASH（前輪:73–77）：Concede。**

> 「r2 只用 8 月與 7 月官方 raw 兩點」（Claude-r2:43）

本輪已重驗 raw 及八月同日新聞，較前月下降的反證有依據；未重播五月、六月序列，r2 撤下它們正確。缺可驗預期差、同層與現金比較後留零檔，是研究判斷；不得因此宣稱正式主動 CASH 已發行。

2. **截點及量尺（前輪:79–84）：Concede。**

> 「「選股日收盤是否計入 lane 量尺」列為 policy v3 未定義的缺口」（Claude-r2:44）

r2 承認暫行口徑與最終 lane 不同，回應了上一輪反對。CASH 不需要硬填最後一日價格；未來 STOCK 的量尺問題仍須先依政策／checker 解決，本輪不改政策、也不宣稱已修完這項規則缺口。

3. **台達電 lane（前輪:86–90）：Concede。**

> 「被更正的那一方是我」（Claude-r2:45）

讀回 `research-mainline-strategy.mjs:932–941`，低於 −3% 才是 REVERSAL，−3% 到 +3% 為 QUIET。合法診斷窗 2026-09-24(Thu) → 2026-10-01(Thu) 的台達電 −0.26% 為 QUIET，京元電子 −4.82% 為 REVERSAL；r2 更正正確，不沿用截點後數值。

4. **台達電深挖（前輪:92–96）：Concede。**

> 「沒有斷言法說一定沒新內容」（Claude-r2:46）

Claude 做過比較與我方未完成該公司的同期深挖，可以同時為真。r2 明示不用未封存 scratch 的財務；既有 MOPS 主旨與附檔名只能支持已公開第二季資訊路演、未找到本窗新增指引的證據。DEEP_DIVE 標籤可表達曾做的工作，不能代替原始證據可供重播。

5. **台星科凸塊／SiPh（前輪:98–102）：Concede 本版處置。**

> 「r2:10 沒有用凸塊／SiPh 當選入或淘汰理由」（Claude-r2:47）

本版不靠這個有讀回限制的官網敘述決策，回應上一輪的證據範圍限定。本輪未重新讀回官網，不把產品能力升為本期訂單、收入占比或認證完成，也不回填官網本輪已驗的宣稱。

6. **CPO／擴產（前輪:104–108）：Concede。**

> 「沒有反向推成「已完全反映」」（Claude-r2:48）

r2 保留「公開不等於已完全反映」及缺市場原預期對照，修正了前輪可能過度推論的表述。本輪 CPO 原文可核既有公開敘事，資本支出頁僅讀回發布日期與標題，內文核對限制如前述；沒有取得新增公司收入指引就不能說市場已完全反映，亦不能說市場一定漏估。

7. **三個未證環節（前輪:110–114）：Concede。**

> 「r2:10 明寫會後只剩 2026-10-07(Wed)、2026-10-08(Thu)。」（Claude-r2:49）

preclose MOPS 台星科場次為 2026-10-06(Tue) 14:30，窗口剩餘兩個交易日是已知時程。法說新增消息、超乎預期、短窗完成重估仍是三個待證條件；r2 沒把未來法說內容當成事實。

8. **矽格（前輪:116–120）：Concede 內容淘汰，保留暫行限定。**

> 「r2 對矽格寫「即使不採 lane，內容理由也已足以不選」」（Claude-r2:44）

本輪原始收盤核為 2026-09-24(Thu) 243、2026-10-01(Thu) 256.5，+5.56% 是暫行 MOMENTUM，不能被好基本面豁免；也不能說它已替最終選股日 lane 完成驗收。r2 的缺新增預期差理由可獨立支持不選，回應前輪反對雙口徑 definitive 排除的要求。

9. **京元電子（前輪:122–126）：Concede。**

> 「這只證明本研究沒找到，不證明那週不會有事件」（Claude-r2:50）

兩份 preclose 十月 MOPS 表均未見 2449；結論僅限這個已掃描範圍。r2 沒把股價反轉當催化，也沒把「未找到」擴張成不存在任何事件。

10. **我方第 17 行來源措辭（前輪:128–132）：Concede，維持上一輪澄清。**

> 「r2 calls 未用 candidate-financials」（Claude-r2:51）

我方季報數字來自 codex:64、179 記錄的直接 POST MOPS 回應，月營收來自全市場官方 raw；candidate-financials 摘要不能被誤稱含有這些公司季報。本輪不改舊 memo，不倒填資料來源或取得時間；本版未採摘要作事前證據，處置正確。

11. **同集團出處（前輪:134–138）：Concede。**

> 「但同集團仍留在 universe:50，併入 B2」（Claude-r2:51）

我方 memo 未附出處的批評仍成立；r2 calls 已不用此說法，卻沒有解掉 UNIVERSE 的全文簽核問題。既有報導中的轉投資關係不能代替本期年報／MOPS 的控制權與合併範圍；本輪不新增正式認證。

12. **未釘選數字與晚取得舊資料（前輪:140–145）：Concede，精確區分可得日與取得日。**

> 「最低 role 集合是結構要求，沒有放寬本 stage 的截點」（Claude-r2:52）
> 「截點前已公開、可追溯的舊資料」（Claude-r2:52）

兩句同意。TPEx 八月內容出表於 2026-09-17(Thu)，本輪又核對 2026-09-07(Mon) 原發布新聞；晚抓取沒有使這些舊期數字變成新形成的選股日行情。原 receipt 晚於截點必須照實保留；這個例子不能替 UNIVERSE 的截點後新行情開例外，最低 CASH role 也不能代替內容驗證。

13. **reentry_checkpoint（前輪:147–151）：Concede 全文。**

> 「「並與市場原預期對照」「這些都是未來驗證計畫，不是已發生資訊」」（Claude-r2:53）

新增兩句使計畫與事實更清楚；八月基準可核，九月數值和公布日仍未取得。本週不可事後改成事前 STOCK，下一期必須用自己的新截點、新窗口及合格來源，不沿用股票停損或單日法人門檻替 CASH 造交易。

### 對修訂條件與時程的回應

> 「由有授權的候選池 stage 重產一份新候選池（新 path 或新 SHA）」（Claude-r2:69）

**Concede 需要修正來源、重新釘選與重新互審；不預先保證新檔會通過。** 保留已研究的十三檔、處置標籤與四個深挖 ID 可以維持研究軌跡，但每項留下的數據仍須符合截點、期間、口徑及來源驗證；不能因冠上 MOPS 名稱就整批接受未封存 scratch。至少須處理截點後 lane、選股日籌碼、已撤回補漲推論及同集團出處缺口；未能驗證的部分照實標 GAP，舊原文留在本輪與前輪審查紀錄。新提案須重新寫清 B2 的處置並釘選新來源，兩方各審 exact 新 SHA，不能沿用 v1 的舊簽核或本輪「CASH 方向同意」冒充簽字。

> 「若候選池 stage 來不及在發行期限前跑完，依 cowork-workflow:147 這週應如實記錄未發行，不能把它叫成已簽核的 CASH。」（Claude-r2:70）

**Concede 原則，限定本次可證範圍。** `cowork-workflow.md:147` 明確區分正式 CASH 與 MISSED_ISSUANCE；本輪沒有執行發行、deadline 或 terminal 登記，不預填最後結果。是否實際逾期、能否合法發行、四週 receipt 是否通過，須由相應 runner／stage 以當時真實狀態判定。審查拒簽本身不能被改名成已正式空手發行。

**最後拒簽理由：B1 已關；B2 的候選池污染、撤回推論與出處缺口仍在原 exact SHA 內，r2 reason 的局部使用／分歧紀錄豁免主張也不成立。故我未同意 calls 與 source_refs 全部內容，本輪不寫 Codex 決策簽名。** 本段僅 append 指定 r2 review；不改既有 Claude bytes、不替 Claude 簽名、不改提案或候選池，不寫正式發行、索引、結算、registry、policy、稿件或圖卡。
