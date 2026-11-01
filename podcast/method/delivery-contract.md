<!-- jcv-method-version: {"version":"0.8.2","source_commit":"be17d79a2f7ec562a19c41078dc7ddf221f6e75b","sha256":"b888d2a63fdd02728206b96a8cae559ffbbf7c708e4528de83e003234bdf62cd","sha256_scope":"body_utf8_after_header_newline"} -->
# 寫稿入口交換區與三原件交付契約（Drive method 現行版）

狀態：Drive 原檔往返已有雙向歷史收據。DT1 備料與 DT3 收件程式已存在；DT3 沿 NativeDrive → discover-drive-deliveries.py → run-drive-receive-tick.py → receive-only consumer，程式不寫 Notion。程式存在與本地測試不代表本集已備料／收件、Claude app 真四檔交件、頁面讀回或手機到達。當前 Apps list_folder 僅有 url／top_k，沒有 continuation；只有 files 且少於100列、沒有分頁／不完整旗標可視為完整；complete 欄位有出現時必須為 true。滿100列、負面 complete 宣告、partial 或未知 schema 會停，須由 adapter owner 取得上游可用介面後另驗真分頁。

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
        delivery.json            三稿全上傳後最後交，機器清單，不是收據
```

- `outbox/<episode>/` 不存在就建立。完整讀取該集下所有 `r<N>/` 後，第一次用 `r0`；之後取既有數值最大 N 加一，包含 partial，不回填空號。例：已有 r2、r10，下輪用 r11；不按字串排序。列舉不完整或同名輪次歧義時先回報，不能猜下一號。已有檔的輪次不覆寫、不補寫。
- 寫稿入口最後交 `delivery.json` 機器清單；bytes、SHA、收件收據與檢查結果由程式收到真 bytes 後產生，作者不能代填。上傳結果未知先讀回原輪次／ID，不重複建立或重送。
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

## delivery.json（寫稿入口最後交）

三稿原檔都上傳成功、取得各自 ID 後，最後在同一 `outbox/<episode>/r<N>/` 上傳 UTF-8 `delivery.json`（`application/json` 原檔，不轉 Google 文件）。唯一格式如下；範例 ID 是合成示意，實交必換成該輪三個真 ID，episode 與資料日照 packet，`r` 是資料夾的十進位數值，不是字串 `"r2"`。

```json
{
  "episode": "ep67",
  "r": 2,
  "data_as_of": "2026-10-28",
  "files": {
    "broadcast-script.md": "r2-script",
    "title-and-description.md": "r2-title",
    "candidate-review.md": "r2-review"
  }
}
```

只用上述四個頂層欄位與三個精確檔名，三 ID 必互異；`data_as_of` 是有效 `YYYY-MM-DD` 日期。每輪只交一份清單，必須與 episode、數值輪次及同輪三原檔相符。不要加作者 SHA、bytes、PASS、nonce 或另一種 packet。缺任一稿就不造完整清單；已上傳稿保留並列缺件。清單失敗保留三 ID fallback，不能把 fallback 說成自動發現完成。

## 交件回報與收件

- 交件後回報三個檔名、各自的 Drive 檔案 ID、`delivery.json` 的 ID 或具體失敗、`outbox/<episode>/r<N>/` 位置。本人不用手搬 JSON 或貼 ID。
- 自動路徑完整列舉 outbox／episode／輪次，讀 `delivery.json` 指定 ID 下載原 bytes、記 SHA／bytes、保存原檔與收據；只有清單有效、三稿完整且同輪才 complete。缺清單或清單的集號／輪次／schema 無效時不下載任何稿件；已取得的宣告原 bytes 留作查核，既有已保存原檔不刪除。合法清單中個別檔案缺件或下載失敗，才保存已收原件並列為 partial。discovery 的 ready_receipts 去重不是交付確認；tick 會重訪最大完整輪次，由 consumer 的 delivery-state.json 保證相同來源不重複交付。程式不寫 Notion 節目頁。
- 缺件不擋已收到、可以單獨交付的稿；沒交的檔不能記成已交。機械檢查只出警告，錄不錄由本人讀稿決定。
- Claude app 以數值最大且三稿完整的輪次更新同一 Notion 頁受管理正文，保留頁尾圖卡與本人新增內容；更新與讀回結果須和三 ID 同輪。晚到完整 `r3` 要取代舊完整 `r0`，較新 partial 不能混輪或標完整。未知寫入先讀回；Notion 失敗照實回報，不把收件當頁面完成。
- 清單或 `delivery.json` 交付失敗時，沿 0.5.0 三 ID 對話 fallback，由主控依 ID 收件；這條路沒有自動選輪次證明，receipt 的 revision 仍 unknown，不能當自動完整輪次交給 tick。三原檔可讀即可回報三個 ID，缺哪檔就明列缺件，不造完整清單。

## 目前凍結（不使用、不檢查）

A/B 兩臂比較、本人 nonce、每稿修訂上限、開工前 package／method／Skill 的 SHA 比對。要恢復須本人另行裁示。

## 與既有收件程式的落差（如實記錄）

- 既有 `ep65-app-intake.py` 綁舊版 app Skill 的名稱與版本，不接受本 Skill。新 Drive 路徑使用上述 delivery.json 契約；歷史 `podcast/review/drive-writing/ep67/20261028T130300Z/` 是手動三 ID 收件原件，不是新四檔 producer 的 native 證明。真 app 安裝與四檔交件仍由驗收 owner 沿原件驗收。
- 平台來源仍標 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；對話網址或可見模型自述不是獨立執行證明。

## 圖卡交付（Drive method 現行版）

本人要求做圖時讀 `app-card-rules.md`；圖卡候選與三稿分開放 `outbox/<episode>/cards/r<N>/`，每輪保留不覆寫。每系列子資料夾收HTML／圖檔／縮圖，輪次根放總覽HTML與完整ZIP，回報實際位置／檔案ID及缺件。這不是三稿輪次，不因圖卡缺件把完整三稿改成partial，也不讓圖卡候選冒稱已發布。程式未實作圖卡自動收件的部分明列待接手，不假稱DT3已收圖。
