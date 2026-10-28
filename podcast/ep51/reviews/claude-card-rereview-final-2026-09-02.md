# EP51 兩張 IG 卡 · post-fix current-bytes 複審（Claude · 第二位獨立 reviewer · 2026-09-02）

六個 SHA-256 實算全吻合。`audience-brief.json` 三份 canonical_refs 亦實算吻合，族群榜卡 `data-audience-sha256=06c4cd…` 等於 brief 實算 SHA。1080 原圖與 240px 縮圖兩種都實看。

**驗證環境（鐵律 18）**：node v24.13.1｜playwright 1.62.1（repo 內 node_modules）｜fc-scan 2.18.2 `/opt/homebrew/bin`｜macOS 26.4。全部在 repo 內跑，無外部 venv。

**機器狀態（實跑取真 exit code）**：`check-card-qa ep51` **PASS**（上輪的 exit 1 是缺 fc-scan，補 PATH 後兩 scope 全過）｜`lint-deliverable`×2 PASS｜`verify-weekly-scorecard --episode ep51` PASS｜`check-sector-board ep51` PASS｜`check-card-process ep51` exit 1（receipt 未建，本輪依 owner 決定排除）｜`check-audience-tone ep51 --phase handoff` exit 1（缺 signoff，非本輪範圍）。

**額外 witness（本輪新做）**：用 `--out-dir /tmp` 重跑 `gen-sector-card` 與 `gen-weekly-scorecard`，四個產出物 **HTML 與 JPG 都 byte-identical**（`77a0a6c3…`／`b8aac875…`／`8379ea42…`／`b997dec9…`）。意義：current bytes 出自產生器、沒被人手改過，產生器內的斷言真的跑在這批 bytes 上。

## 1. B2–B5 逐一關閉

**B2 縮圖正負號**｜關閉。`.pct` 已無 `<s>` 小字，符號與數字同 44px。產生器新增 `unreadable_returns`：逐列斷言 `.pct` 文字符合 `^[+−]\d+(\.\d+)?%$`，拆成小字或掉符號會紅。實測 `[]`；240px 放大後三列減號清楚，灰色與上七列橘色是第二道辨識。

**B3 雙尺度 bar**｜關閉。`data-bar-scale="absolute-return-shared"`、`data-bar-scale-max="31.4"`；`bar_scale_errors` 逐列重算 `|raw|/max`，我獨立重算十列全中（藥華藥 15.53/31.44=49.4%）。footer 明寫「條長＝同一尺度的絕對漲跌幅 · 橘強灰弱」，被 `required_phrases` 逐字釘住。

**B4 底部空白與 `.boundary` 缺席**｜關閉。`.insight` 已存在，含 `判讀｜十檔產品分屬不同子鏈；價格同向不等於同一主線。` 與 `驗證點｜2026-09-03(Thu)…`。像素掃描實量：`foot_bottom_gap` 58px（1080 基準），最大內部空白 58px，上輪是 179px。

**B5 tag 與 brief 不符**｜關閉。十檔 `data-business-tag` 全是產品層且與 `sector-board.json` 的 `product_tags[].label` 逐檔相等；雙鴻由「其他電子」改為「散熱模組」。九檔 evidence 為公司官網 `official_url`，且 `supports_public_label` 必須等於公開 tag；欣興為 `curated_taxonomy`。card-qa 另把「其他電子／電腦及週邊設備／通信網路／電子零組件／生技醫療」與舊問句「這三天還站著的是誰」列入 `forbidden_words`，是可反證的回歸守衛。

## 2. 族群榜（`ep51/本週族群榜/EP51-本週族群榜-2026-09-02.{html,jpg}`）

主標從問句改成主結論；副標兩行點名前段與壓力端；十列名稱、tag、bars、百分比、footer 四格與 checkpoint 在 1080 都讀得完整；`櫃` 標記與 `security.market` 十檔全對；`published_return_pct` 與卡面 raw 值全等，turnover 全過 5,000 萬門檻。240px 讀得到主標、股名與百分比，tag 與 footer 讀不到（annotation 本質，EP49 同構）。`判讀` 那行沒有把子鏈硬拼成主線。**可公開。**

## 3. 每週對帳單（`ep51/每週對帳單/EP51-每週對帳單-2026-09-01.{html,jpg}`）

宏捷科列下方**已完全沒有小字**（HTML 該處為空、1080 原圖 crop 確認）；抬頭仍有「除權息還原」。九檔累計／本週與 data JSON 逐值相等；`6 紅 3 綠 / 8 紅 1 綠 / 最強 緯穎 +41.86 / 最弱 宏捷科 −26.01` 我獨立重數一致。五個 `持倉` badge（緯創／技嘉／宏捷科／英業達／南電）＝ `disclosure.markers` ＝ ledger 以 `effective_date ≤ 2026-09-01` 的解析，三方逐碼吻合，無 `已下車`。footer `.lg1` 已補「進出與停損紀律見本集 Podcast」，`.lg2` 覆蓋鐵則 6 第二行。`layer_overflow: 0`、`legend_bottom_gap: 250`、上下 ink 邊界 255／254px，footer 四行完整未切。**可公開。**

## 4. 四 gate 的 final finding

**族群榜**｜COPY-04：舊 `.quote .h`「不把零散漲停硬湊成族群」整塊移除，current 全文無疊格言、無對仗句對、無自我表態；`判讀｜／驗證點｜` 是標籤非導語。無命中。COPY-05：footer 的「同一尺度的絕對漲跌幅」「流動性門檻後排名」屬 §13.5F 豁免的方法小字（口徑），非 §13.5G 的機制推導；卡上無「尺」「改法」類語言。無命中。COVER-02：主標已是本期具體結論而非題材分類，且被 `required_phrases` 逐字釘、舊問句進 `forbidden_words`；卡面條件成立，四行具名 finding 只能在 receipt 補。AUD-01：override 四欄與卡面逐項對得上，`next_public_checkpoint` 與卡面 checkpoint **逐字相同**。

**對帳單**｜COPY-04：`.discipline` 與 `.lg1` 各定義一次「持倉／已下車」，屬 §13.5F 豁免的規則定義句，重複是冗餘不是違規。無命中。COPY-05：抬頭三件（隔日開盤起算／重複點名只算最早那次／除權息還原）是口徑非製程；「本週報酬已含息」「單次殖利率」「pp」已進 `forbidden_words`，實掃 0 命中。無命中。COVER-02：系列固定標＋`.summary` 承載本期利害，卡面條件成立，具名 finding 待 receipt。AUD-01：四欄與卡面一致（九檔＋五 badge、8 紅 1 綠與兩極值、雙欄報酬＋badge 揭露、2026-09-08 收盤）。

## 5. 判定：**PASS**

## 6. 非阻擋建議

1. `rows_headroom: 0`、`vertical_slack_px: 7.78`：對帳單再加一檔就撞 layout gate。fail-closed 會 throw、不靜默，但 EP52 前要先調 row 高或 layer padding。
2. `THUMBNAIL_MIN_TYPE_PX` 的 floor 幾乎等於本卡實測值（business_tag 4.0 vs 4.00、checkpoint 4.2 vs 4.22、boundary 3.5 vs 3.56）。它是 regression ratchet，**不是可讀性 oracle**：4px 的 tag 通過不代表看得懂。要當可讀性證據需另建違規 fixture。
3. product_tags 的 evidence guard 住在 `gen-sector-card.mjs`，不是獨立 `check:*`。本輪靠 byte-identical 重生證明它跑過；日後手改 HTML，只剩那五個 forbidden 分類名擋得住。
4. evidence 只驗 https、domain 與 `supports_public_label` 相等，**沒有實際抓網頁**，是宣稱不是抓取；欣興只有 `curated_taxonomy` 的 evidence_id，證據強度與另九檔不齊。
5. `board.claims[0].text`「本週全市場四個大類還站得住」沒印在卡上，也不是卡面主標那句主張；JSON 宣告的 claim 與卡面主張各走各的。
6. 對帳單 `.summary` 的 `+41.86 / −26.01` 沒有 `%`，同卡其他數字都有。
7. 對帳單卡面缺 `data-audience-sha256`（族群榜有），brief 漂移時這張沒有 artifact 內建 witness。
8. render scale 仍不對稱：族群榜 2160×2160（2x）、對帳單 1080×1920（1x）。
9. `card-qa.config.json` 的 `weekly_scorecard` scope 仍**完全沒有 `font_size`**，最小 13px 的 `.sr`／`.lg2` 無任何字級 floor。
10. 南電 +30.53% 累計大半發生在 2026-06-30 至 2026-09-01 的已下車期間，卡面只有 `持倉` badge 無進場日；建議 badge 旁補 `進場 2026-09-01`。
