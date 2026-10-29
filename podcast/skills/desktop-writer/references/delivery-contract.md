# 寫稿入口交換區與三原件交付契約（0.6.0）

狀態：Drive 原檔往返已實測兩個方向——2026-10-28 VM 上傳、雲端 Claude 讀回 SHA 相同；2026-10-29 雲端 Claude 上傳、VM 讀回 SHA 相同。VM 自動備料（DT1）與自動收件（DT3）的程式尚未實作；在那之前由主控手動備料與收件，交換區與交件方式不變。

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
  method/
    editorial-method.md、voice-profile-奎叔.md、voice-lexicon-奎叔.md、
    audience-and-tone.md、pre-write-transcript-review.md …
                                 現行方法，每集讀最新版（必讀清單見 SKILL.md）
  outbox/
    <episode>/
      r0/  r1/ …                 寫稿入口交件，一輪一個資料夾
        broadcast-script.md
        title-and-description.md
        candidate-review.md
        delivery.json             三稿交完後最後新增的機器 ID 清單
```

- `outbox/<episode>/` 或要用的 `r<N>/` 不存在就建立。`r<N>` 取該集下還沒用過的最小號碼；已有檔的 `r` 資料夾不覆寫、不補寫。
- 寫稿入口只額外交下述 `delivery.json`，不寫收據或任何雜湊檔；收據與雜湊由程式以收到的原 bytes 產生。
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
- `candidate-review.md`：自審原文（見 SKILL.md〈自審與修訂〉），加上 episode、`r<N>`、資料截至日、主命題、未雙證項與缺件。不填任何 SHA、bytes 或 PASS；可見模型名稱看不到就寫 unknown。

## 機器 ID 清單（最後交）

三份原 .md 交完後，最後新增 UTF-8 JSON 原檔 `outbox/<episode>/r<N>/delivery.json`，不轉 Google 文件。僅四個頂層欄位，`files` 只有三角色的 Drive 檔案 ID；`r` 是非負整數，等於資料夾 N。episode 與 data_as_of 沿當集 packet 原值，不增加五欄 packet。

```json
{"episode":"ep69","r":0,"files":{"broadcast-script.md":"DRIVE_FILE_ID","title-and-description.md":"DRIVE_FILE_ID","candidate-review.md":"DRIVE_FILE_ID"},"data_as_of":"2026-11-04"}
```

不加入 SHA、bytes、PASS、nonce 或其他欄位，不自行計算雜湊。每輪不覆寫、不補寫、不混輪；下次修改另開下一個未用 r，保留舊輪。

清單寫入失敗時，照 0.5.0 在對話回報三個檔名與三個 Drive 檔案 ID、r 路徑、資料截至日及缺件，寫明「清單失敗，待程式收件」。已交三稿仍可由既有三 ID 路徑收回，不冒自動發現成功，不回封版 r 補檔。未交齊三稿就不寫完整清單，照實回報缺件。

## 交件回報與收件

- 交件後回報三個檔名、各自的 Drive 檔案 ID 與 `outbox/<episode>/r<N>/` 位置。
- 程式依回報的檔案 ID 下載原 bytes，收到後才記雜湊、保存原檔、產生警告；另對該 `r<N>/` 列一次清單做對照，不一致只出警告。
- 缺件不擋已收到、可以單獨交付的稿；沒交的檔不能記成已交。機械檢查只出警告，錄不錄由本人讀稿決定。

## 目前凍結（不使用、不檢查）

A/B 兩臂比較、本人 nonce、每稿修訂上限、開工前 package／method／Skill 的 SHA 比對。要恢復須本人另行裁示。

## 與既有收件程式的落差（如實記錄）

- 既有 `ep65-app-intake.py` 綁舊版 app Skill 的名稱與版本，不接受本 Skill。Drive 收件程式（DT3）尚未實作，目前由主控手動收件，例如 `podcast/review/drive-writing/ep67/20261028T130300Z/`。
- 平台來源仍標 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；對話網址或可見模型自述不是獨立執行證明。
