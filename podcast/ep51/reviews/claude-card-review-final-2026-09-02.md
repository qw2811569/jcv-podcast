# EP51 兩張 IG 卡 · 獨立 hostile review（Claude · 2026-09-02）

五個 SHA-256 全吻合；brief 三份 canonical_refs 亦與實檔一致。1080 原圖與 240px 兩種都實看。

**機器狀態（實跑取真 exit code，更正 brief 前提）**：`lint-deliverable`×2 PASS、`verify-weekly-scorecard --episode ep51` PASS（官方價 9/9 match）；`check-card-qa ep51` **exit 1**（`fc-scan ENOENT`，環境缺件非卡缺陷）；`check-card-process ep51` **exit 1**（`沒有 card-process-receipt.json — 2 個系列都沒有製程紀錄`）；`check-audience-tone --phase handoff` **exit 1**（缺 signoff）。

## 1. 可讀性

**對帳單：可公開。** 上/下空白 255/240px＝§4.6 鐵則 1 限動安全邊界；內部最大空白 37px、無 overflow、footer 三行完整（原圖確認，鐵則 10 過）。240px 只讀得到標題與股名輪廓，屬 9:16 既有性質，EP49 同構。

**族群榜：不可公開。** 縮圖兩缺陷：(a) `.pct s` 僅 23px（數字 46px），240px 下 −12.3/−13.1/−15.5 讀成正數；(b) 實測 y=1410–1768 空白 358px（1080 基準 179px，佔卡高 16.6%）。浮水印壓到內容但 4.5% 可接受。

## 2. 宏捷科註記：有價值，留

`115.5→123` 裸價 +6.49%，加回 1.68 元＝ +7.95%。不寫這行，讀者對不上看盤軟體。舊「單次殖利率 1.42%」分母是除息前收 118、與報酬分母 115.5 不同，屬 §13G 製程中間值，移除正確。冗餘僅在頂列已寫「除權息還原」；要更緊可只留 `除息 1.68 元`。

## 3. 五個 badge：與 ledger 一致

以 `effective_date` 解析至 2026-09-01：2356/2376/3231 承 EP33/EP43；8046、8086 由 `*-reentry-2026-09-01` 翻持倉。卡面 5 個＝data JSON `disclosure.markers` 5 個，逐一吻合。兩筆事實日晚於前期截止 2026-08-25，不觸發鐵則 6 的 `更正｜`。Watch/Radar/觀察中/候補區已清除，資料層 `status_label:"Watch"` 未外洩。無「追蹤名單當持股績效」。

## 4. 族群榜：主結構過，tag 欄失守

十檔 bars 都在，數字與 `sector-board.json` 逐檔吻合；`2026-09-03(Thu)` checkpoint 與 brief 該 scope **逐字相同**。但 10 檔中 **9 檔 `leader_topic_basis=official_industry_fallback`**，印官方產業碼；僅欣興是 `curated_topic_taxonomy` 的 ABF載板 → 同欄混兩套分類。EP49 全是產品層（VCSEL／PD／AOC 等）。誠實邊界：本卡有 bars，**不構成 §H 字面 FAIL**，踩的是第 83／108 行意圖與下述 CARD-AUD-01。

## 5. 四 gate finding

**對帳單**｜COVER-02：無收據，四行具名 finding 零；第 104 行獨立封面未補（EP49 亦然，既有欠帳）。COPY-04：`.discipline` 屬 §13F 豁免的規則定義句可留，但與 `.lg1` 的持倉／已下車定義重複；footer ① 少鐵則 6 逐字要求的「進出與停損紀律見本集 Podcast」。COPY-05：卡面無製程用語、forbidden_words 0 命中，唯一問題是無收據可綁。AUD-01：四欄語意逐項對得上卡面，但無 receipt、無兩名 reviewer、無 signoff，gate 未成立。

**族群榜**｜COVER-02：無收據；`.chap` 從結論退回問句（EP49「五檔光收發同向，前七仍分散」與 `data-claim` 逐字相同；EP51「這三天還站著的是誰」），違第 82 行「一句主結論」。COPY-04/05：`.quote .h`「強勢股各自表現，**不把零散漲停硬湊成族群**」後半在解釋本卡判定機制，命中 §13G 與 §13F(2)；EP49 同版位無 `.h`，本集新增。AUD-01：**實質不符**，見 B5。

## 6. 判定：BLOCKED

**B1 四個 MANUAL·收據 BLOCK gate 未跑**｜`ep51/card-process-receipt.json` 不存在（另缺 `audience-tone-signoff.json`）｜§Z.2 中 COVER-02／COPY-04／COPY-05／AUD-01／PROC-01／PROC-02 全以收據為執行機制，無檔＝六條零紀錄。

**B2 正負號縮圖消失**｜族群榜 HTML `.pct s{font-size:23px}`，W1–W3 三列｜§H「重要數字和狀態用大字」＋「縮圖看不懂等於沒過」。

**B3 雙尺度 bar 無標示**｜強勢列 `width:100.0%`（晶宏 +31.44）與壓力列 `width:100.0%`（藥華藥 −15.53）並存，legend 只解釋顏色｜讀者以長度判讀會得「藥華藥跌幅≈晶宏漲幅」。

**B4 底部 358px 空白且 `.boundary` 整欄缺席**｜族群榜 HTML 無 `.boundary` 元素（CSS 有、card-qa `annotation_selectors` 也列了）｜§H「底部不可留大空白」＋第 81 行「至少三欄：噴上來的族群／為什麼噴／後續力道」。EP49 以 `.boundary`「產品交集與價格同向；客戶／訂單未公開」同時解掉兩條。

**B5 tag 欄與 brief 宣稱不符**｜卡面雙鴻＝`其他電子`；brief `current_conflict` 寫「散熱」、payoff 承諾「辨認**產品**與族群」｜CARD-AUD-01 要求四欄與卡面一致，此為實質不符。修法：補 taxonomy topic membership，或改寫產品層 tag。

## 7. 非阻擋建議

1. `.chap` 改回主結論；`board.claims[0].text`「本週全市場四個大類還站得住」目前只活在 `data-claim` 屬性，讀者看不到、也無 gate 釘它。
2. 刪 `.quote .h` 後半。
3. 族群榜 `<div class="card">` 少 `editorial` class（EP49 為 `card editorial`），約 25 條放大字級規則整組未生效，`.tg` 停 16px、`.foot` 14px 貼 `annotation_min_px` 下限；亦是空白偏大成因。
4. 對帳單 footer ① 補回停損紀律句；`.discipline` 與 `.lg1` 擇一。
5. 南電、宏捷科 badge 旁加 `進場 2026-09-01`。南電 2026-06-30 起已下車、09-01 才回補，+30.53% 累計幾乎全在無部位期間；EP49 標「已下車」反而擋住誤讀。
6. 族群榜數字無 `%`，對帳單有，單位呈現不一致。
7. sector_board `required_phrases`（本週族群榜／價格前段／壓力端／全市場普通股／非投資建議）全是版面常字，未釘本週主張、主標或 checkpoint；實測 5 條有 3 條在 EP49 卡上同樣命中。EP49 釘的是主標與 checkpoint 原文。`required_full_names` 仍釘十檔，非零鑑別力，但主張層無守衛。
8. render scale 不一致（族群榜 2160＝2x、對帳單 1080＝1x）；weekly_scorecard scope **完全沒有 `font_size` 設定**，最小 13px 無任何字級 floor。
9. 依鐵律 18，日後宣稱 `check-card-qa` PASS 需附驗證環境（本機缺 `fc-scan`）。
