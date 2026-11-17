# L6-FONT：Linux 圖卡 QA 字型 fixture

本票只改測試輸入；`check-card-qa.mjs`、`lib/card-font-integrity.mjs`、歷史集數與 QA 門檻均未修改。正式機不需部署（`prod_deploy_needed=no`）。

既有對應物是 `check-card-qa-population.test.mjs` 的四類 fixture、既有 `readCardFontIntegrity`／`validateCardFontIntegrity`、#79 的 vendor/card-kit 字型，以及研究 skill 的 Noto TC WOFF2 子集。codebase-memory 的 tools 索引世代為 2026-10-30，測試檔被排除，故以本票 release 的實際原碼補核 producer→consumer。

`fixtures/card-qa-fonts.mjs` 依 profile 宣告字型（prose／簡單 Friday 只用 Sans 子集；hybrid／terminal 保留完整字型組），避免宣告未使用、因而未載入的 FontFace。在 fixture 建立時，把舊 Google Fonts import／Mac 字型宣告換成 repo 內 `@font-face`，保留其他 CSS 與字型優先順序。Noto Sans／Serif 優先用研究 skill 子集；子集不含的符號及原本 monospace fallback 使用既有完整 Noto Sans TC。所有轉換都只寫臨時測試目錄，之後的 hostile mutation 不會重新建立基線。quoted CSS family 測試保留 `paint(fake)`／`url(fake)`，另明列可攜 fallback。

`fixtures/card-qa-fonts.json` 逐一記錄 binary 路徑、bytes、SHA-256、原 PROVENANCE／SOURCE、OFL-1.1 授權檔與 hash，以及固定 browser PostScriptName／platform hash。binary 已在 Git，不複製第二份、不下載字型。Noto Sans 收據的 Reserved Font Name 是 Source；研究 skill 既有共用 OFL 與 vendor 的 Sans／Serif 原授權都保留，各 binary 明列對應路徑。沿用既有子集，不新增改名或轉檔。授權說明以附帶 OFL 原文為準。

期望值只把 checkout 的 canonical file URL 代入固定 CSS／binary 收據；platform hash 固定在 JSON，沒有由待測頁面自動採樣。browser 必須完全使用 custom font，因此 `systemFontFiles: []` 是零系統 fallback 的斷言。換字型、缺檔仍由原 validator 判紅，既有同 URL 換 binary、遠端資源換 bytes、動態 FontFace 與系統字型 metadata 反例照跑。

重跑：

```sh
node --test --test-reporter=tap \
  podcast/tools/check-card-qa-population.test.mjs \
  podcast/tools/card-qa-font-fixture.test.mjs \
  podcast/tools/card-font-integrity.test.mjs
```

本票基準為 release `5b82bbb8d59b40f28a317ad4025597a5d1ef6fe3`。完整原始紀錄保留在主工作樹 `.tmp/lanes-20261102/g12-font-fixture/`，最終逐測名比對與 CI 結果附在本票 PR；不把舊 19 件或工程 fast CI 當作這組 browser 測試已綠。

本輪 release 實跑為 37 項／18 pass／19 fail，0 cancelled／skipped。18 個失敗含明確字型診斷；另一個 forecast role 案例只回 QA 開頭而缺預期斷言，根因保持未知，不推稱 19 個都是字型錯誤。當前實敗測名：

- EP50 opt-in browser gate：不可拆短語與數詞量詞跨實際行框時 FAIL，正常同列 PASS
- 固定下週族群表態：卡③、卡④ q-stock、frozen formal calls exact 相等才綠
- 固定下週族群表態：副標只能有一段橘色關鍵短語
- hybrid production branch：卡面埋伏數偏離 Q1 roster 時必紅
- hybrid production branch：公開卡出現策略、尺規或門檻文字必紅
- hybrid production branch：CSS pseudo-content 出現策略或尺規文字必紅
- hybrid production branch：role 子樹外的 CSS pseudo-content 疊進卡面也必紅
- hybrid production branch：公開表面會攔 visibility 翻回與 role 外 DOM 文案
- hybrid production branch：QA 外距帶在出圖位移後也不得藏 DOM 或 pseudo 文案
- hybrid production branch：會自行繪字或載入文字圖片的表面一律必紅
- hybrid production branch：URL pseudo 依實際可見性攔漏但不得假紅
- hybrid production branch：layout.text 遺漏的 direct glyph 與新 pseudo 一律必紅
- hybrid production branch：四碼代號須有正向字元排列與正面 quad 幾何見證
- hybrid production branch：open／closed Shadow DOM 以同一快照 fail-closed
- hybrid production branch：所有 computed style 的 URL paint 都必須 fail-closed
- hybrid production branch：CSS quoted strings 不得誤判成 paint function
- hybrid production branch：策略結構偷放回公開卡必紅
- hybrid production branch：card-data 卡②報酬時計必須綁 verdicts.computed.json canonical return_basis，不能沿用 card-data 自宣
- 固定下週族群表態：forecast role 可見四碼代號不在 frozen calls 必紅，日期年份不誤判

fixture 修復中間輪為 46 項／42 pass／4 fail，新增失敗 0；原件 `verified-focused.tap` 與 `intermediate-comparison.json` 保留。四個剩餘案例加新 fixture browser 測試已以原 timeout 跑到 5/5，0 skipped。最終同版完整 focused 與自然 CI 各自驗收，不以這份 5/5 替代。

## #104 歷史 HTML 的 remoteResources 反例（2026-11-04）

`card-qa-font-fixture.test.mjs` 另直接開啟 EP50、EP52 的原始「下週族群風向」HTML，讀取各集 `card-qa.config.json` 的 `scopes.friday_carousel.font_integrity`。此處不經 `portableCardHtml`；測試前後比較原 HTML 與 config 的完整 bytes。

| 原件 | HTML SHA-256 | 原 remoteResources SHA-256 |
| --- | --- | --- |
| EP50 | `bc235df2c9524087c7f5c36a58803968bd8bc644e514dfa6efef02789468c48f` | `98f620641e26c68caa40f3e38d3f8da27259f049e784bbdabe998223fab311a9` |
| EP52 | `b8b8d95aad110daa78ff2aba9efd47ed4d8e02851650a8ade09a97045186200e` | `a531433bebdaecb540d128a847771717420ad9b2cb884ddc7856643e571d2d67` |

在 navigation 前安裝 route，封鎖所有 HTTP(S)；必須確實攔到原 Google Fonts CSS import、外部 response 為零、實收 remoteResources 為空，再由原 `validateCardFontIntegrity` 回報具體的 `remoteResources expected … actual 4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` 不符。歷史 Mac 字型的其他錯誤不能替代這條斷言。TAP diagnostics 留下原件 SHA、攔截 URL 與該錯誤；完整紀錄由本票工單收據保存。

沿上方三檔 focused 命令重跑，保留原 46 個測名，另加這兩個歷史反例；QA runtime、歷史內容、原門檻及原初輪外連 UNKNOWN 收據保留。原 G12 CI 累計為 1/5，本票沿原計數，不重新起算。NotoSerif 授權原件對應仍是 #104 的另一個待辦，本票不代其驗收；必要 Claude 同 head 複審仍待審。
