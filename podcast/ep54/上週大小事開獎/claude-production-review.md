# EP54「大小事後來呢」（scope：上週大小事開獎）· Claude Sonnet 製作紀錄

- 產出時間：2026-09-11
- scope：`weekly_event_review`（deliverables.json 角色 `weekly_event_review`；目錄沿舊 slug `上週大小事開獎`，不進公開文案）
- 來源：`ep54/event-review-verdicts.json`（Codex 已交付的三件裁決）＋ `ep52/event-forward-register.json`（上一次 forward register 原始 stance／source）。**沒有重抓市場、沒有重寫稿**，直接把 verdicts 轉成 calendar-feed 事件。

## 產出檔案

```
ep54/上週大小事開獎/calendar-feed.json
ep54/上週大小事開獎/calendar.json
ep54/上週大小事開獎/editorial.json
ep54/上週大小事開獎/card-data.json
ep54/上週大小事開獎/EP54-上週大小事開獎.html
ep54/上週大小事開獎/EP54-上週大小事開獎-01-cover.png
ep54/上週大小事開獎/EP54-上週大小事開獎-02-review-1.png
ep54/上週大小事開獎/EP54-上週大小事開獎-03-review-2.png
ep54/上週大小事開獎/EP54-上週大小事開獎-04-review-3-close.png
ep54/上週大小事開獎/caption.md
```

四份 JSON + HTML + 4 張 PNG + caption 對齊 `ep54/deliverables.json` 的 `weekly_event_review` 角色清單。

## 跑過的命令（順序）

```bash
node tools/collect-weekly-taiwan-watch-calendar.mjs --episode ep54 --series-dir "ep54/上週大小事開獎"
node tools/build-weekly-taiwan-watch.mjs --episode ep54 --stage review --series-dir "ep54/上週大小事開獎"
node tools/render-weekly-taiwan-watch.mjs --episode ep54 --stage review --series-dir "ep54/上週大小事開獎"
node tools/check-weekly-taiwan-watch.mjs ep54 --slot fri --stage review
node tools/check-card-process.mjs ep54 --scope "上週大小事開獎" --init
node tools/check-card-process.mjs ep54 --scope "上週大小事開獎"
```

`check-weekly-taiwan-watch.mjs` PASS（含 Codex 的「每週台股大小事」共 2 組／8 張）。`render-weekly-taiwan-watch.mjs` 內建的 humanizer gate 掃過（翻案形／路標／黑話／抒情詞 皆 0）。

## 四張卡與數字核對（對照 `ep54/event-review-verdicts.json`）

1. **封面**：主標「台積電營收創高，禾伸堂沒達標」，具體利害優先（§G），headline_subject 綁台積電（2330）。
2. **card2 台積電**：八月營收 5,148.06 億元，較七月成長 10.1%，超過原訂 4,798 億元門檻 —— 與 verdicts.json `observed_result` 逐字對得上。判斷只寫「需求已有實際營收撐著」，**沒有寫成「股價會漲」或「獲利兌現」**，避免營收命中＝股價獲利的誤讀。下一個檢查點：供應商法說。
3. **card3 禾伸堂**：八月營收 14.4 億元，年增 33.22%，低於原訂 37% 門檻 —— 與 verdicts.json 逐字對得上。判斷維持觀察、不升主線。
4. **card4 美國 CPI**：誠實標「尚未公布」，`section=preview`、`box_label=待驗收`、`time_precision=unannounced`；封面 footer 與內頁都標「資料截至 2026-09-11(Fri)」，**不冒充現在已公布**。下一個檢查點：2026-09-14(Mon) 開盤後。

三件事全部只標「截至 9/11 台股收盤」的已知狀態，沒有替尚未發生的 CPI 結果編造數字。

## 文案自查（用戶點名的反駁項）

- 全篇沒有出現「開獎／對答案／命中／失準／勝率」等輸贏框架（`weekly_event_review` 的 gate `EVENT_REVIEW_GAMBLING_FRAME` 也會擋，已過）。
- 全篇沒有「我／我們」自稱（`CARD-CARRIER-01`，卡面直寫判斷）。
- 台積電那格判斷句刻意只講「需求有營收支撐、設備材料關注順位可以往前調」，不寫「這代表股價會漲」或「這代表已經賺到」——避免營收達標被讀成股價已經獲利。

## 實看紀錄（1080 原圖 + 240px 縮圖，逐張看過）

四張都是 1080×1080（`sips -g pixelWidth -g pixelHeight` 核對）。第一輪 render 時 card2／card3／card4 的「目前判斷」detail 因文字太長換行，被 `check-weekly-taiwan-watch.mjs` 的 `.detail` scroll-overflow 抓到，逐條縮短後過關；card4 縮短前另外用眼睛看到「下一個檢查點」detail 框跟底下「目前已知」（`card.uncertainty` 渲染出的 `.known` 區塊）貼太近、視覺上像重疊——這個間距問題 `check` 工具沒有專門檢測（`.known` 只驗有沒有超出卡片邊界，不驗跟相鄰區塊的間距），是縮圖實看時才發現，靠把第一格「排程狀況」也改成單行、降低整個 detail-grid 高度解決。

## 尚未完成、如實回報

- **`card-process-receipt.json`（scope=上週大小事開獎）目前只有 Claude Sonnet 一人**，`CARD-PROC-02` 與 reviewers 檢查都是 `blocked`／紅燈，符合 brief 要求「不可偽填互審簽名」。`node tools/check-card-process.mjs ep54 --scope "上週大小事開獎"` 目前唯一的兩條紅字就是這個。其餘六項（CARD-COPY-04/05、CARD-ILLO-02、CARD-PROC-01、CARD-COVER-02、CARD-AUD-01）已填 PASS 並附具體 finding。
- `editorial.json` 的 `review.status = "pending"`（`reviewers: []`、`approved_at: null`）——schema 沒有 `draft` 這個狀態值，`pending` 是最接近且誠實的選項，`--stage review` 允許 pending，只有升級到 `--stage release` 才會擋。
- 待 Codex 實際讀過本檔四張卡、`editorial.json`、`calendar-feed.json` 後：① 在 `card-process-receipt.json` 補第二位 reviewer 與具體 finding；② 視需要把 `editorial.json.review.status` 改成 `approved`（需兩位 reviewer + `approved_at`）。這兩步不由我代簽。

## 沒有做的事（守獨占寫入範圍）

- 沒有改 `ep54/` 根目錄任何 JSON（deliverables.json 只讀不寫）。
- 沒有碰「下週族群風向」「每週台股大小事」任何檔案。
- 沒有跑任何 git 操作、沒有搜尋 repo 根目錄或其他 repo。
- 新增了 `data/weekly-taiwan-watch-authorities.json` 需要的 host 嗎？**沒有** —— 查過後發現 `holystone` 與 `pr.tsmc.com` 已經在 registry 裡（可能是 Codex 同時段補上的），沒有改動這份共用檔案。
