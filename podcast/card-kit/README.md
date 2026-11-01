# 圖卡素材包 v1

正本在 repo `podcast/card-kit/`，Drive 固定位置是正式 inbox/card-kit/。以寫稿端 2026-11-01(Sun) 原件及 app-card-rules 0.8.0 為準：週五三組＝每週台股大小事、大小事後來呢、下週族群表態（誰先表態）。不另增第四個未定義系列。

三份 HTML 均由既有 `weekly-taiwan-watch-render`／`friday-carousel-presentation` 產生，保留 DOM/CSS。範例 EP998、99xx、零 SHA 及數字全為合成模板，禁止直接發布；不是本集資料、已凍結契約或正式結算。寫稿端 EP68 cards/r0 的 README/card-data 已唯讀參考；本包不使用其未上傳的 HTML/PNG 冒充標準原件。

HTML、card-kit-rules.cjs、guard、card-data、五份 TTF、四份 OFL 與 SOURCE.json 放同一資料夾。所有 @font-face 為 `./字型.ttf`，下載時需整包保留；Google Drive 預覽不保證能載入 sibling 檔。四個 font family：Noto Serif TC、Noto Sans TC、Gloock、IBM Plex Mono（含 regular/bold）；OFL 版權與完整條文隨檔。使用 repo 已釘 SHA 的字型原 bytes，沒有 CDN 浮動版本。

每份 `*.card-data.json` 為輸入，HTML 內 `#card-data` 是同次匯出的 exact JSON。修改獨立 JSON 後須用既有 renderer 的這個薄出口重新匯出：

```bash
node podcast/tools/build-card-kit.mjs --data podcast/card-kit/friday-carousel.card-data.json --out podcast/card-kit/friday-carousel.html
node podcast/tools/check-card-kit.mjs --data podcast/card-kit/friday-carousel.card-data.json --html podcast/card-kit/friday-carousel.html --previous podcast/card-kit/friday-cover-ep66.json
```

`card-data.schema.json` 沿既有事件卡 schema，Friday 僅加封面必填欄位並由原 renderer 驗其餘結構；不是發行、行情或圖卡視覺驗收 schema。缺免責、缺「下週 N 檔」、N 與名單不合時，匯出與瀏覽器直接顯示大紅 CARD_KIT_ERROR，不展示正常卡面。不要移除 guard/pending 或以 CSS 蓋錯誤。機械 checker 另外核嵌入資料與封面固定元素；EP66 基準已綁審稿包 v3 內的原始封面 PNG SHA，來源 ZIP／entry 與持有原件時的重算命令見 friday-cover-ep66.json。該 ZIP 是本機 gitignored 原件，不隨 repo 提供，`reproducible_from_repo=false`；checker 使用寫稿端與 Codex-70 人工核過的固定元素基準，不是 repo 可重算原圖的證據。EP68 漏件版保留歷史，不降低 EP70 基準。

換成當集資料後，以最近同系列原件更新基準來源與集號，固定免責及副標格式維持。出圖前用 `document.fonts.load` 載入四個 family 並確認 FontFace.status=loaded，再等 `document.fonts.ready`，沿原 visual-lock、數字核對及本人讀圖驗收；本包的機械 PASS 不代正式 CARDS_VERIFIED。

寫稿端依新裁示只在 outbox/<ep>/cards/r<N>/ 放 README/card-data；PNG 直接交本人。這不改三稿收件完整性的定義，也不以缺 PNG 退回稿件。

候選收件須統一正式部署及首份真實收據驗證後才在正式生效；本票不在正式執行。封面基準由 `cover-baselines.json` 選最新 verified 記錄，repo 目前僅 EP66，未預先認證 EP70。開發機收件與重出工具見 [R12–R13 操作說明](../../docs/runbooks/podcast-card-intake-20261102.md)。單一系列沿本包既有 card-data；同輪多系列可無損包成 `{"episode":"EP<N>","sets":[各系列的原 card-data]}`。收件保留原始 bytes，不轉換內容；重出工具只接受已收完整、ID／SHA 符合的兩檔收據。這是開發機候選重出能力，app 仍自行出圖交本人。

SOURCE.json 的 release tag／原始取得日未在舊字型登錄保存，維持 unknown；Gloock／IBM Plex Mono 精確上游 URL 也未保存。檔案 SHA 已逐檔重算，未知 provenance 不用本次複製日期冒充。
