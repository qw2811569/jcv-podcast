<!-- jcv-method-version: {"version":"0.8.0","source_commit":"e0317f41c25c674eb4bd7eb98617010e8c940978","sha256":"240a158e1b32c39580234634d083b08bd6054714f974af10a94fdce54c584c0e","sha256_scope":"body_utf8_after_header_newline"} -->
# 寫稿入口交換區與三原件交付契約（Drive method 現行版）

狀態：Drive 原檔往返已實測兩個方向——2026-10-28 VM 上傳、雲端 Claude 讀回 SHA 相同；2026-10-29 雲端 Claude 上傳、VM 讀回 SHA 相同。VM 週期放料沿 drive-cycle.py，程式收件沿既有 receive 路徑；自動化與自然排程是否已驗收須另查原件，交換區與交件方式不變。

## 交換區（一律用資料夾 ID）

| 位置 | 資料夾 ID | 誰寫 |
|---|---|---|
| 根「韭菜之聲-Claude製稿交換」 | `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2` | — |
| `inbox/` | `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ` | 程式寫，寫稿入口唯讀 |
| `method/` | `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW` | 程式寫，寫稿入口唯讀 |
| `outbox/` | `1vuAoeGuJKopjTCgdUoeXcgT4EHor4sCM` | 寫稿入口寫 |

Drive 裡另有一個同名資料夾 `inbox`（`1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`），是原檔測試區，**不能用**。不用名稱搜尋交換區。

```
韭菜之聲-Claude製稿交換/
  inbox/
    session-packet.json          五欄，見下
    START-HERE-<episode>.md 等   當集說明與原件（來源包、對帳單、前集實錄…）
    market-narrative/            當週盤後分析與最新週評（非凍結行情）
  method/
    editorial-method.md、voice-profile-奎叔.md、voice-lexicon-奎叔.md、
    audience-and-tone.md、pre-write-transcript-review.md、app-card-rules.md、
    app-writing-rules.md、delivery-contract.md …
                                 現行方法，每集讀最新版（必讀清單見 app-writing-rules.md）
  outbox/
    <episode>/
      r0/  r1/ …                 寫稿入口交件，一輪一個資料夾
        broadcast-script.md
        title-and-description.md
        candidate-review.md
```

- `outbox/<episode>/` 或要用的 `r<N>/` 不存在就建立。`r<N>` 取該集下還沒用過的最小號碼；已有檔的 `r` 資料夾不覆寫、不補寫。
- 寫稿入口不寫 manifest、收據或任何雜湊檔；這些由程式以收到的原 bytes 產生。
- 對話附件、Project 知識檔、GitHub 同步檔可以拿來讀，但不是本集交換區，也不能冒充 packet 或當集原件。

## session-packet.json（程式提供，五欄）

| 欄位 | 意義 |
|---|---|
| `episode` | 集數，例如 `ep67` |
| `air_date` | 播出日 |
| `slot` | 星期別，例如 `wed`、`fri` |
| `data_as_of` | 資料截至日 |
| `phase` | 例如 `writing`；已錄或已發布只准唯讀 |

任一欄缺少或為空，回報「待接線」，不自行推定。packet 若多出其他欄位，照原值引用，不當作停工條件。

## 三原件

三檔都是 UTF-8 Markdown 原檔。上傳時 MIME 用 `text/markdown`，不轉成 Google 文件，也不只貼對話預覽；只拿得到轉換後版本時回報「待接線」。

- `broadcast-script.md`：口播全文。可驗事實附來源標記，文末列來源對照；不念出來的備查明確標示。
- `title-and-description.md`：推薦標題與節目描述。
- `candidate-review.md`：自審原文（見 app-writing-rules.md〈自審與修訂〉），加上 episode、`r<N>`、資料截至日、主命題、未雙證項與缺件。不填任何 SHA、bytes 或 PASS；可見模型名稱看不到就寫 unknown。

## 交件回報與收件

- 交件後回報三個檔名、各自的 Drive 檔案 ID 與 `outbox/<episode>/r<N>/` 位置。
- 程式依回報的檔案 ID 下載原 bytes，收到後才記雜湊、保存原檔、產生警告；另對該 `r<N>/` 列一次清單做對照，不一致只出警告。程式不寫 Notion 節目頁。
- 缺件不擋已收到、可以單獨交付的稿；沒交的檔不能記成已交。機械檢查只出警告，錄不錄由本人讀稿決定。
- Claude app 以數值最大且三稿完整的輪次更新同一 Notion 頁受管理正文，保留頁尾圖卡與本人新增內容；更新與讀回結果須和三 ID 同輪。晚到完整 `r3` 要取代舊完整 `r0`，較新 partial 不能混輪或標完整。未知寫入先讀回；Notion 失敗照實回報，不把收件當頁面完成。
- 清單或 `delivery.json` 交付失敗時，沿 0.5.0 三 ID 對話 fallback；三原檔可讀即可回報三個 ID，缺哪檔就明列缺件，不造完整清單。

## 目前凍結（不使用、不檢查）

A/B 兩臂比較、本人 nonce、每稿修訂上限、開工前 package／method／Skill 的 SHA 比對。要恢復須本人另行裁示。

## 與既有收件程式的落差（如實記錄）

- 既有 `ep65-app-intake.py` 綁舊版 app Skill 的名稱與版本，不接受本 Skill。目前收件沿既有 receive 路徑；歷史手動收件原件例如 `podcast/review/drive-writing/ep67/20261028T130300Z/`。
- 平台來源仍標 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；對話網址或可見模型自述不是獨立執行證明。

## 圖卡交付（Drive method 現行版）

本人要求做圖時讀 `app-card-rules.md`；圖卡候選與三稿分開放 `outbox/<episode>/cards/r<N>/`，每輪保留不覆寫。每系列子資料夾收HTML／圖檔／縮圖，輪次根放總覽HTML與完整ZIP，回報實際位置／檔案ID及缺件。這不是三稿輪次，不因圖卡缺件把完整三稿改成partial，也不讓圖卡候選冒稱已發布。程式未實作圖卡自動收件的部分明列待接手，不假稱DT3已收圖。
