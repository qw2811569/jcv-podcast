# EP58 卡圖來源收據擴充 · Claude 獨立第二讀

SCOPE_EXTENSION_REVIEW: v1
REVIEWER: Claude Opus 5.5
REVIEW_SUBJECT_SHA256: ad5f280ecfe29c7118381ffa2bd96a0a4a76a1e86cff8018aa8d250a6f499dc4
DECISION: PASS

## 結論

接受這次 transition：既有 `上週大小事開獎` 4 張以 `--refresh-scope` 更新內容，新增 `下週族群風向`、`每週台股大小事` 各 4 張，合計 12 張。PASS 只綁上面這個 subject hash；不代表已發布，也不代表 editorial approval。本輪唯讀，未執行完整 `--record`，只新增本檔。

## 1. subject hash 重現（有一個驗證環境陷阱）

- 同一條預檢指令在我預設 shell 跑兩次，都印 `628a42a6b252eabc1c65d17656cbadba6312be32b7836611cec427a093d1b378`、exit 2。這個 shell 的 PATH 沒有 `/opt/homebrew/bin`，找不到 ffmpeg，工具退回 Pillow 解碼。
- 拆 subject 後，唯一差異是 `current_state.cards_sha256` 裡 12 張卡的 `method` 字串（`rgba_pixels` 對 `ffmpeg_rgba_pixels`）。兩種解碼得到的 RGBA hash 12/12 相同；只把 method 改成 `ffmpeg_rgba_pixels` 重算，就得到 `ad5f280e…`。
- 用 `PATH="/opt/homebrew/bin:$PATH"` 重跑正式工具：印 `SCOPE_EXTENSION_SUBJECT_SHA256=ad5f280e…`，因缺兩份 review evidence 而 exit 2。執行前後 ep58 全部 170 個檔的 sha256 不變。
- 所以 artifact 沒變，是驗證環境不同。原因：prior 的 4 張全部落在 refresh scope，`scopeExtensionPixelErrors` 對 refresh scope 直接略過（`tools/check-card-source-alignment.mjs:1507`），decode method 沒被釘住，subject 就跟著 PATH 變。後果是 fail-closed（SHA 不符、回執綁不上），不會誤放。**正式 `--record` 必須在有 ffmpeg 的 PATH 下執行**，否則會印 `628a42a6…` 並拒收兩份回執。

## 2. 範圍：prior 4 張 → current 12 張

- prior `card-render-receipt.json`：schema 2，recorded_at 2026-09-25 15:51:24，`audit_history` 為空；4 張 `上週大小事開獎/*`，role 全為 `weekly_event_review`。
- subject：before 4 張、after 12 張；`added_cards` 8 張；`added_roles` = friday_carousel、weekly_taiwan_watch；before 每張都在 after，role 不變。
- `deliverables.json`：friday_carousel 認領 `下週族群風向/` 4 PNG 加 source_html；weekly_taiwan_watch 認領 `每週台股大小事/` 4 PNG 加 html；weekly_event_review 認領 `上週大小事開獎/` 4 PNG 加 html。磁碟上卡圖剛好 12 張，三個 role 與三個子夾一對一；`每週台股大小事/sources/*.html` 不計入卡 HTML，current templates 只有三份。
- 既有 scope 沒被刪：prior 的 source key（`deliverables.json`、`上週大小事開獎/card-data.json`）與 template key 都還在。
- `refreshed_scopes` 只有 `上週大小事開獎`：4 張卡、`card-data.json`、HTML 的 before hash 等於 prior receipt，after 等於現況（例：卡① `04fd0382…` → `23790905…`；HTML `727808b2…` → `1a5109a6…`）。
- `added_root_sources` = biaotai-scan.json、market-pack.json，兩者都在 `ROOT_SOURCE_KEYS_BY_ROLE.friday_carousel`，且被 deliverables.json 具名引用。
- renderer：shared 只多 `tools/lib/stock-display-name.mjs`（friday_carousel 的登記依賴），既有 8 項 hash 不變；episode_local 只多 `下週族群風向/shot.mjs:f88e351e0e4e0579`，位於新 scope。

## 3. 字型

- 4 支 `@font-face`（Gloock-Regular、IBMPlexMono-Bold、IBMPlexMono-Regular、NotoSansTC-VariableFont_wght）的 URL、path、sha256 與 prior 完全一致。我另外直接 hash 磁碟檔，得到 `e86b4ce6…`、`dbd2a2fb…`、`ab08018c…`、`6ce0f80c…`，與 prior 相同；四個檔的 mtime 都早於 prior 收據。
- 唯一變動是 `declared_in` 多了新 scope 的 HTML（friday 宣告 3 支、weekly 宣告 4 支）。沒有新 URL，也沒有換 binary。需要 `--font-rebaseline` 是因為 `canonicalFontSetChanged` 比對整組（含 declared_in）。

## 4. published-calls 仍未發布

- `published_at` null，`published_urls`、`published_versions` 都是空陣列。
- `card_source` = `ep58/下週族群風向/EP58-下週族群風向.html`，`card_html_sha256` = `0fcceb4b…`，等於現況 HTML。
- 4 個 assets 的 sha256／bytes 與磁碟 PNG 完全相符。
- subject 以 `derived_snapshots` 收它，不是出圖輸入；這張收據不能讀成已發布。

## 5. 出圖 provenance 獨立重驗（不靠 mtime 順序）

- weekly／event：用 renderer 自己的 lib 純讀重算。feed＋calendar＋editorial → `card-data.json` 深比對相等且 canonical bytes 相同；card-data → HTML byte 相同（`eeccc437…`、`1a5109a6…`）。再用 renderer 同一顆 Playwright chromium 151.0.7922.34，照 `tools/render-weekly-taiwan-watch.mjs` 的截圖方式重畫，8 張 RGBA 逐像素完全相同。
- 下週族群風向：在 `$TMPDIR` 以 `git clone --shared` 加 APFS clone 建隔離副本，移走副本裡 3 個 release-only 檔後跑當版 `shot.mjs`（rc 0，q1_state `MISSED_ISSUANCE`）。產出 PNG 與正本比：①③④ RGBA 完全相同，② 有 23 個像素差、差值都 ≤24（反鋸齒等級）。用系統 Chrome 直接重畫正本 HTML，結果一樣。
- 限制：正本 HTML 與「當版 `shot.mjs` 輸出再套 promote 屬性替換」不是 byte 相同。只差兩處：`.correction-note` 規則在 `<style>` 內的位置，以及正本結尾多一個換行。這是凍結後補畫卡②留下的；上面已證明畫面等價。card-data 只差 `dates.drafted_at`（每次執行的時間戳），caption 完全相同。
- `visual-signoff.json` 綁的 12 張 PNG sha256 與磁碟相同；`card-process-receipt.json` 綁的 3 份 HTML sha256 與磁碟相同，所有 item 都是 pass 或 n_a。
- 12 張我看過 1080 原圖拼版，沒有空卡或裁切。

## 6. source-map 抽查

- 事件卡：25.25%、15.54%、3.64%、7.04→20.25 個百分點、550→580 元，都出現在 `上週大小事開獎/source-map.md`。
- 週卡②：三條營收比較線與 `editorial-intake-sources/research/candidate-financials.json`（sha256 `8d1739af…`，等於 source-map 記錄）的千元月營收一致：欣興 16,253,637／17,745,519，南電 5,439,751／5,352,700，景碩 4,548,833／4,809,631，平均與 source-map 相符。
- 週卡③④：PCE 3.7%／3.3%、ISM 54.6／53.7／71.1、標普綜合 56→58.4、十年期 4.96%→5.11%→5.18%，都在 `每週台股大小事/sources/number-checks.json`，各條 `ok: true`。

## 7. 不擋 PASS，但要記

- F1（見 §1）：refresh scope 沒釘 decode method，subject 會隨驗證者 PATH 變。建議 refresh scope 也要求 current method 等於 prior method，或預檢時印出 method。
- F2：下週族群風向的中文字靠 family name 找系統字型（Noto Serif TC 本機未安裝，會落到 Songti TC），不在 `@font-face` pin 內。EP52、EP56 的同系列 HTML 同樣寫法，不是這次引入。
- F3：weekly／event 的 `editorial.review.status` 是 pending，HTML 帶 `data-review-status="pending"`，是 `--stage review` 出的圖；EP56 同樣是 pending。若之後改成 approved 重出 release 版，HTML bytes 會變，需要再做一次 refresh transition。
- F4：promote 工具 `tools/prepare-ep58-friday-release.mjs` 只改屬性與 card-data metadata，不在 renderer 指紋內；卡②的一次性補畫腳本在 docs/self-media 與 `.tmp` 內已 grep 不到。

## 驗證環境

node v24.13.1；ffmpeg 8.1.1（`/opt/homebrew/bin`）；Pillow 11.3.0（python 3.9.6）；playwright 1.62.1（chromium 151.0.7922.34）；Google Chrome 153.0.8010.54。self-media HEAD `5752227`。受審工具是工作樹未提交版：`tools/check-card-source-alignment.mjs` sha256 `a285a0e2b424cca981d20969313cd3da98a6698530a1cbd733bff5bc611fb54f`，測試檔 `19a42ce0…`，`node --test` 126/126 pass。
