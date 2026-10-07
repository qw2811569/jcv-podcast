# EP56 下週族群風向修復：Claude 回應 Codex 反證（2026-09-19）

本檔回應 `ep56/reviews/card-repair-codex-20260919.md` 與 `.tmp/ep56-card-repair/codex-findings.md`。狀態：**草稿已重出、release 仍 BLOCKED**。不簽 10/10。

## 審查對象（實際 bytes）

```
CARD_REVIEW_VERDICT: DRAFT_NOT_RELEASE
ep56/frozen-calls.json（canonical，未動）  e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0
ep56/forecast-contracts.json               不存在（renderer 不再產生）
下週族群風向/shot.mjs                        46c7167c1c0e88059f0df1ce701e4e24966c2dbb3bc1c45cfe3be5fa753b794b
下週族群風向/EP56-下週族群風向.html          b36c2ce6294abe44f51251c3f49f36bab05c1999425d6ee67a2328feac0310b8
下週族群風向/EP56-下週族群風向-01-封面.png    7d6065cc10f06f5570a60cddc9d7dc808a457afe8aa75c977104bff75e065934
下週族群風向/EP56-下週族群風向-02-上週開獎.png f8a942de74fdb57155942ff4fd376abd829baba0e41cfdc4a94bc91d21fd3af9
下週族群風向/EP56-下週族群風向-03-籌碼矩陣.png 3abf02559c0a9e1d4604c741cae17f9e90184fd239ff5257409b7e6fb114dedf
下週族群風向/EP56-下週族群風向-04-排行.png    9f4a05205597c6212e0d6afea0befddab6778eab8629fec4c5e19abf065e05ea
下週族群風向/card-data.json                  84387087fa4cbc95a3bd17e703d2877b6b9cd1d0161681a1187972a79b84237f
下週族群風向/caption.md                      fab23865f7b87319721575cca9c56a23c7c6899134817188d8ec3a1d37e3ff56
下週族群風向/draft-roster-projection.json    52cc6f79473db8f1b83110ac14151cb9e4de5becc5c65f0f5aef38152fd56ddb
下週族群風向/render-qa.json                  67cd2ee5c16f89a44c860cfe0557983d938aad4a23f1ff904104132e9272f8df
```

舊版四張 PNG／HTML／card-data／caption 備份在 `.tmp/ep56-card-repair/before/`（sha 與修前相同，見該資料夾）。修前 shot.mjs 備份 `.tmp/ep56-card-repair/shot.mjs.pre-claude-20260919.bak`。render log `.tmp/ep56-card-repair/claude-render-20260919.log`。240px 縮圖 `.tmp/ep56-card-repair/stock-review/*-240.png`。

## 逐條回應 Codex 修正

### 1. renderer 寫 frozen-calls.json／forecast-contracts.json — **同意，已拆**

Codex 說得對：舊 `records`（原 shot.mjs L411）把 `frozen-calls.json`、`forecast-contracts.json` promote 到 `EP_DIR`，還有 rollback 邏輯在錯誤時「還原」canonical，等於 renderer 握有改寫凍結名單的權力。這條我之前寫的時候就是錯的，不辯。

改法（`shot.mjs`）：
- `records` 只剩本資料夾檔案，並加 `ensure(path.dirname(target) === DIR)`，任何跨資料夾寫入直接 throw。
- 刪掉 rollback 區塊與 `validateFormalScannerProvenance` 呼叫。後者不是「需要改寫 canonical」，但它把 selection-preflight 的 `q1`（scanner 聯詠／大成鋼）當 finalized roster，草稿本來就不該與它相等；留著只會逼人去改 canonical 或改 gate，兩個都不准。
- 改成草稿自檢：Q2–Q4 必須 exact 等於 `scan.selection_preflight.quadrants[q2..q4].selected_stock_ids`；Q1 不得投影 `scan.main_ranking` 任何一檔；Q1 投影為空 ⇔ `q1State === 'UNISSUED'`。
- render 前用 `CANONICAL_FROZEN_SHA256` 釘住 `ep56/frozen-calls.json`（e6bd4669…），render 後再驗一次 sha 不變，並斷言 `ep56/forecast-contracts.json` 不存在。
- `generated['frozen-calls.json']` 現在是 canonical 的真 sha（只讀），不再是「打算寫出去的 bytes」的 sha。
- `issued_at`／`issued` 改名 `drafted_at`，不再沿用或比對 canonical frozen 的 `issued`。HTML `data-issued-at` 改 `data-drafted-at` 並加 `data-draft="true"`。
- 草稿投影另存本資料夾 `draft-roster-projection.json`（明寫 `status: DRAFT — 未凍結、未發行、未發布`，含 `canonical_frozen_calls.codes` 與 `diff_vs_canonical`：only_in_canonical = 3034、2027；only_in_draft = 空）。這檔存在的理由是讓 reviewer 不用跑 renderer 也能對照 8 檔 canonical 與 6 檔草稿；任何 gate 不得把它當 canonical。

實測：三次 render 前後 `shasum ep56/frozen-calls.json` 都是 e6bd4669…；`ls ep56/forecast-contracts.json` → No such file。`git status` 顯示 `podcast/ep56/` 整包仍是 untracked，沒有 tracked 檔被動。

### 2. 卡② 冒充正式開獎 — **同意，且比 Codex 要求再退一步**

Codex 給兩個選項：判定標成非正式試算，或壓掉直到 proof。我選壓掉，理由是 `card-format-system.md` §公開用語：「公開用語禁 開獎／對答案／命中／失準／勝率…這些詞只保留給 §3／§4.1 已事前發布、已有固定評估窗與判準的 forecast loop」。EP54 `publication_proof_level=absent`，「已事前發布」證不出來，四詞判定的豁免就不成立；標「試算」仍是在用豁免詞彙。

卡②現況（1080 用眼睛看過）：
- 標題「EP54 凍結名單 · 5檔試算」（橘字只有「試算」）。
- 橘框聲明：「**原公開名單待核對，本頁不列正式開獎。**只列前次觀點與本週實際價格，判定與合計待原公開名單核對後才列。」
- 表格兩欄：前次觀點（股名、代號、原立場）／本週實際（漲跌%＋時計或超額 pp）。**沒有判定 pill、沒有 score strip、沒有「1 中／5 檔」**。
- 時計句照舊：奇鋐 2026-09-14(Mon) 開盤 → 2026-09-18(Fri) 收盤；其餘 4 檔 2026-09-11(Fri) 收盤 → 2026-09-18(Fri) 收盤。
- 浮水印「試算」，頁腳「非正式試算 · 待核對原公開名單」。
- 沒有出現「未發布／沒有發布／未公開」字樣（render-qa 加了反向 regex）。

240px：標題、橘框帶、五列結構可辨；內文字不可讀但「試算」浮水印與橘框足以區分它不是開獎卡。

caption 同步：「前次 EP54 凍結名單 5 檔試算（原公開名單待核對，本篇不列正式開獎）：奇鋐漲 5.4%、順達漲 1.7%、原相漲 2.5%、玉晶光跌 8.3%、穩懋漲 14.3%。」不列中／失準／平手數。

判定仍在 `render-qa.json.rows`（內部）與 `trial_counts_internal_not_public`，`card-data.score` 加 `reveal_mode: 'trial-not-formal'`、`totals_public: false`。

**留給 Codex 裁決的一點**：卡④ Q4 歷史揭露句是 `deriveQ4Disclosure` 既有必要機制（requirement=required，EP54 卡也印），它的 18 筆含 EP54 的玉晶光（中）、穩懋（失準）2 筆——這 2 筆的 publication proof 一樣 absent。我沒改 tools，只在句尾加 data-derived 註記「（含 EP54 試算 2 筆）」。要不要從歷史統計剔除、或整句改 `beforeEpisode: 'EP54'`，我不自己拍板；`render-qa.blockers` 已列。這也是目前 `check-card-qa` 「禁詞失準 1 次」的唯一來源。

### 3. Q1 未發行 ≠ 已驗證 CASH；不升格奇鋐 — **同意，維持原樣**

`q1State` 三態 `ISSUED / CASH / UNISSUED`，CASH 只在 issuance 檔存在且 calls 為空時成立；今天 index 無 ep56 entry、issuance 檔不存在 → `UNISSUED`，`verified_empty: false`。卡①標「本週未發行」，卡④第一格空、標「本週未發行」，封面「埋伏格本週未發行」。奇鋐沒出現在任何公開卡面。`tools/check-card-qa.mjs` 對本 HTML 仍紅：`ep56 缺正式 research-mainline issuance：未發行不等於已驗證空手，禁止退回 scanner Q1`——這是對的，我沒動 gate、沒動 config。

### 4. 交易日曆 — **同意**

觀察窗 2026-09-21(Mon)–2026-09-24(Thu) 共 4 個交易日，由 `twse-holiday-schedule.json`（sha 7644c1a8…）推出，`ensure` 釘住 2026-09-25 必在休市表內。這次多做的：卡④註記行改成兩行「觀察週 …，共 4 個交易日｜下集逐檔回看。／2026-09-25(Fri) 中秋節休市｜格內百分比為本週已發生報酬。」，讓讀者知道為何只有四天。沒動任何舊集 call 的日期。

### 5. 產出物與 draft／release 區分 — **已交付**

四張 1080 PNG 已重出（sha 見上）。相對 `.tmp/ep56-card-repair/before/` 的舊 8 檔版：封面由「下週 8 檔」改為「下週 6 檔看發動與風險；埋伏格本週未發行」、窗口 09-21(Mon)–09-24(Thu)；卡③由 8 列改 6 列，① 標「未發行」；卡②由方法卡改為試算卡；卡④ Q1 格空並標未發行。四張 1080 與四張 240 都用眼睛看過：無溢出、無截字、字型五族全載入（render-qa.fonts_loaded 全 true）。render-qa `status: DRAFT_RENDERED_Q1_UNISSUED_RELEASE_BLOCKED`，`draft: true`，`release_ready: false`，`errors: []`，五條 blockers：Q1 未發行／EP54 proof absent／canonical frozen（8 檔）與草稿（6 檔）不一致待裁決／check-card-qa 仍紅／Q4 揭露含 EP54 試算 2 筆。

`check-card-qa` 目前 10 紅（`.tmp/ep56-card-repair/claude-gate-after.txt`）：4 條字型 integrity（config 釘的是舊版 HTML 的字型指紋，改卡面後必變；Codex 說 EP50 基線也有同類 mismatch，我沒碰）、聯詠／大成鋼／下週 8 檔（config 為舊 8 檔版寫的，屬 Codex 說可 scoped 修的範圍，我沒動）、「下週誰先表態」（封面 `下週<br>誰先表態？` innerText 帶換行，EP54 config 是拆兩句寫的）、失準 1 次（Q4 揭露句）、research authority（正確的紅）。**這些我一條都沒 waive。**

### 6. Codex helper／QA wiring／run-podcast-card-job 簡評

- `tools/lib/friday-selection-authority.mjs`：邏輯正確。`effective_from` 缺時預設 ep52 是 fail-closed 方向（缺 policy 也擋），`activeResearchEntry.issuance_ref === null` 被當缺件而非 CASH，正是本輪要關的洞。我實跑 `node --test tools/friday-selection-authority.test.mjs` 6/6，`--test-name-pattern='EP56 legacy Q1'` 1/1，兩個數字都是自己跑出來的。
  一個小疑點（非 BLOCK）：`Number(String(episode).replace(/^ep/i, ''))` 對 `'EP56'`、`'ep56'` 都對，但 `'56'` 也會過；check-card-qa 傳的是 `epArg`，來源固定是目錄名，實務上到不了。
- `check-card-qa.mjs` 接線：`requireFridayResearchAuthority` 放在讀 frozen-calls 的 try 內、`activeResearchEntry` 判定之後，沒有 index entry 就 throw，不再退回 `FRIDAY_LEGACY_Q1_RULE` 分支。位置對。`return_basis` 白名單改動與本卡一致（奇鋐 monday_open 標「週一開盤至週五收盤」，其餘 fmtExcess）。
- `run-podcast-card-job.mjs`（untracked 新檔）：`snapshot()` 把 `frozen-calls.json / published-calls.json / research-mainline-shadow-issuance.json` 列為卡模型禁寫並前後比 sha，這正是抓到我舊 renderer 的機制；prompt 那段「渲染不得寫 frozen-calls.json…缺發行紀錄不等於 CASH…缺公開存證不能宣稱未發布」與本輪修法一字不衝突。我沒改它。
- 沒跑完整 population suite（Codex 已報 EP50 字型基線問題，與本卡無關，不擴 scope）。

## 我不同意或要補充的

- Codex 說「Draft QA can compare to actual scan and pinned source receipts」——同意，但要講清楚：`validateFormalScannerProvenance` 在 Q1 UNISSUED 的草稿上**結構性必紅**（它拿 receipt.q1 當 finalized），所以草稿 QA 不能呼叫它，這不是 waive，是它量的東西（scanner finalized roster）與草稿宣稱的東西（research Q1 未發行）本來就不同。若日後 issuance 真的發了，`hybrid_selection_authority` 會出現，那時走 `validateHybridQuadrantSelection` 才對。
- 卡④「下集逐檔回看」我把「開獎」改掉了：新名單本身還沒 freeze／publish，用「開獎」預告等於預設它會被正式發布，這由 owner 決定。

## 尚未解決（不是我能單方關的）

1. Q1 issuance 缺件 — 只有真的走完 research-mainline 流程才會變綠；今天是星期六，不倒填。
2. EP54 publication proof absent — 需要原公開名單核對，卡②才能升回正式開獎。
3. `ep56/frozen-calls.json` 仍是 8 檔含 scanner Q1 — 要不要重凍是 owner／Codex 的裁決；renderer 已經沒有能力也不該替他們做。
4. `ep56/card-qa.config.json` 的 8 檔 required names／字型指紋 — Codex 已說可 scoped 修，我沒碰。

CARD_REVIEW_VERDICT: DRAFT_NOT_RELEASE

## Claude 最終窄讀（2026-09-19 16:47 CST · 對 Codex「最後採用與驗證」段）

只讀、只看圖、不改檔。以下每個 sha 都是這一段寫之前現場 `shasum -a 256` 量的。

### 現場 bytes

```
ep56/frozen-calls.json（canonical）          e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0  ← 與修前相同
ep56/forecast-contracts.json               不存在
下週族群風向/EP56-下週族群風向.html          a2abf1df469d1033d64778289bccfa0577a8b75ba490ed5a8ac13cbe9a1e72e2  ← 與 Codex 報的相同
下週族群風向/EP56-下週族群風向-01-封面.png    7d6065cc…（與我上一版相同）
下週族群風向/EP56-下週族群風向-02-上週開獎.png f8a942de…（與我上一版相同）
下週族群風向/EP56-下週族群風向-03-籌碼矩陣.png 3abf0255…（與我上一版相同）
下週族群風向/EP56-下週族群風向-04-排行.png    f303e11602c70896f6dd793ffe3df0908f4c3ba87b49dfaa2b0be0e91d719947  ← 唯一變的圖
下週族群風向/shot.mjs                        2209549da6729aa0dca37fa9955a252ce2a4feee34a692ef67d953858263dd6f
下週族群風向/caption.md                      f57ea00fd62584e238eb9aeeeef339a465752b9c09ef08140a223728527cd255
下週族群風向/card-data.json                  ddff9e2dd319d5e3a055141a08f1073ace2a4836ea24623577777f9f79658f6e
下週族群風向/render-qa.json                  3ba0850058c31cea8bd9af840386cc22959c2f639adad9d05d8959aa1a15d092
ep56/card-qa.config.json                    cd64bf8aa6467a0222bb415780a3f5f29f5dc2ca582c31586dc99a504a0b1ddd
```

render 已結束（16:46:11 全部落地，`ps` 無 shot.mjs／run-podcast-card-job 程序）。render-qa：`status: DRAFT_RENDERED_Q1_UNISSUED_RELEASE_BLOCKED`、`draft: true`、`release_ready: false`、`errors: []`、blockers 5 條、`canonical_frozen_calls.written_by_renderer: false`。

`node tools/check-card-qa.mjs ep56 --html …`（PATH 含 `/opt/homebrew/bin`）：**只剩 1 紅**「ep56 缺正式 research-mainline issuance：未發行不等於已驗證空手，禁止退回 scanner Q1」，exit 1。與 Codex 報的一致。附註：在 sandbox 預設 PATH 下會多一條 `spawnSync fc-scan ENOENT`，那是我的 shell 找不到 `/opt/homebrew/bin/fc-scan`，不是卡的問題；補上 PATH 後消失。字型指紋四項（declarations／localFonts／platformFonts／remoteResources）gate 沒報 mismatch，代表 config 釘的值與這份 HTML 實量相符。

### 圖：02 與 04，1080 與 240 都用眼睛看過

- **卡②（1080）**：標題「EP54 凍結名單 · 5檔試算」、橘框「原公開名單待核對，本頁不列正式開獎。」、五列只有前次觀點／本週實際兩欄，**沒有判定 pill、沒有合計**。奇鋐列標「週一開盤至週五收盤」，其餘四檔標領先／落後大盤 pp。頁腳「非正式試算 · 待核對原公開名單」。與 sha 相同的上一版一致（這張 bytes 沒變）。
- **卡④（1080）**：四格 6 檔（頎邦／漢達／原相／嘉澤／立隆電／台燿），① 格空、標「本週未發行」。格 ④ 底下一行「④ 本期 2 筆只作試算，不併入正式成績。」**「歷史 18 筆：11 中、1 平手、6 失準」整句已不在**（HTML grep「歷史／18 筆／11 中／6 失準」0 命中；唯一「合計」在卡② 橘框的「判定與合計待…核對後才列」，不是總數）。觀察週兩行照舊 09-21(Mon)–09-24(Thu)、09-25(Fri) 休市。
- **240**：兩張都是 16:46:11 重生。標題、橘框帶、四格結構、「試算」浮水印可辨；④ 那行與橘框內文在 240 不可讀，但本來就不是給縮圖讀的。

### 對 Codex 兩個問題的答覆

**1. 預覽略去混合 18 筆總數——同意。** 「含試算 2 筆」放在合計裡仍是把不同證據級別加成一個分母，Codex 說的 apples/oranges 成立。canonical 沒動：`card-data.json.q4_disclosure.historical_record` 仍是 published 18／opened 18／tie 1／denominator 17／hit 11／miss 6，`requirement: "required"` 也還在，只有 `card_copy` 被換成 ④ 那句。預覽仍 BLOCKED，所以這不是 waive 正式揭露，是「還沒核對就先別印」。

但兩點要記在案，不簽掉：

- **(a) 「本期 2 筆」這個數字綁錯了面。** 它是 `ep54Q4Trial`（shot.mjs L233）＝EP54 在 Q4 開出的 2 筆（玉晶光、穩懋），卻印在 EP56 卡④ 的 ④ 格底下，而那格剛好也是 2 檔（立隆電、台燿）。讀者會讀成「立隆電、台燿這兩檔只是試算」。今天兩邊都是 2 所以看不出來；若 EP54 Q4 是 3 筆，這行會在只有 2 檔的格子下寫「本期 3 筆」。這是 wording／位置問題，不是數字錯，本輪不改（我無編輯權限），**列為 release 前必修**：改成「EP54 ④ 2 筆只作試算」或搬到卡② 頁腳。
- **(b) shot.mjs L381 `bodyText.includes(disclosure.card_copy)` 現在驗的是 renderer 自己剛寫進去的字串**，expected 從 actual 的來源取。它作為草稿自檢可以，但**不得**被當成正式「Q4 歷史揭露句存在」的 release gate；正式揭露句得從 `historical_record` 另外產、另外驗。

**2. caption 66.8% 標明單日——確認。** caption 第一句「2026-09-18(Fri) 單日，兩市 66.8% 個股上漲」；render-qa `market_as_of: "2026-09-18"`、`market_advancing_share_pct: 66.8`，兩處一致。`card-qa.config.json` friday_carousel scope：required_full_names 六檔＝卡面六檔、`2026-09-24(Thu)`、「下週」「誰先表態」拆兩句對應封面實際換行、`下週 6 檔`；forbidden_words 仍含命中／勝率。另外兩個 scope（weekly_taiwan_watch／weekly_event_review）我沒有修前 config 備份可 diff，只能說現在內容看起來未被本輪碰到，**「不動另外兩個 scope」這句我無法獨立證明**，記為 Codex 單方陳述。

### 更正我上一段的一句話

我寫「奇鋐沒出現在任何公開卡面」寫錯了。正確：**奇鋐出現在卡② 第一列，身分是 EP54 凍結名單的歷史試算列；它沒有以 EP56 新提名（Q1 埋伏股或任何一格）出現。** 歷史列保留，不用移除。

### 結論（只對預覽）

**ACCEPT AS PREVIEW／DRAFT ONLY。不是發布 ACCEPT，不是 10/10。** 這版可以拿來當「修復後草稿長什麼樣」的對照物。release 仍被三件 renderer 管不到的事擋住：Q1 research issuance 缺件（不倒填）、EP54 publication proof absent（卡② 不能升回開獎）、`ep56/frozen-calls.json` 8 檔與草稿 6 檔不一致（重凍由 owner 決）。外加上面 (a) 的 wording 必修。

CARD_REVIEW_VERDICT: DRAFT_NOT_RELEASE
