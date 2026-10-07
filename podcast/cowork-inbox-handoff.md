# Cowork 免本機 VM 交件操作

**未啟用的設計草案。2026-09-17 本人改決定週五由本機 Claude Code 主筆，本文件不可作正式交稿指令。** 舊方案保留供追溯；目前依 cowork-workflow.md 最上方主筆分工。

本檔只說明傳輸；內容、口吻、研究与自審依 current `cowork-workflow.md`、`editorial-method.md` 與已驗 brief 的讀序。EP56 起適用。Code 用既有十分鐘製作 tick 執行工程，Cowork 不用 `device_bash`、Node／Python 本機 shell、guard 或 prepare 指令。

## 1. 讀當集狀態

用 `device_stage_files` 讀 `episode-registry.json`，核對當日 active 集號、日期、wed／fri。鎖定該集，讀 `ep<N>/cowork/inbox-status.json`，以及其所指已驗 brief、原料、稿錄回看輸出及編輯回饋。勿自行改 registry 或建立下一集。

- `RESEARCH_REQUIRED`／`RESEARCH_REPAIR_REQUIRED`：完成研究包；週五一起交兩份事件檔。
- `WRITING_REQUIRED`／`WRITING_REVIEW_REQUIRED`：完成或修訂整稿、標題敘述、四問自審。
- `SELF_REVIEWED_DRAFT`：先看有沒有新的 Code 反證；沒有就保留當版，不重寫已完成稿。
- `WRITING_PREPARE_REQUIRED`：由 Code 收研究並產 writing brief；不要自行跑 prepare，也不要假造 writing brief。
- 缺原料、交易未完成、已錄保護、來源不符：回報狀態檔的具體錯誤，不改原件或自行解鎖。

若狀態檔暫缺，先確認已驗 research brief 是否存在；記下路徑等既有 tick 補出，不把 VM 啟動失敗當成檔案不存在。排程本身仍需 Mac 與 Desktop 可用。

## 2. 每次只交一個新版本包

重新 stage 讀最新狀態，複製其中 `envelope_template` 成 JSON；替換 request ID、檔案全文、自審與 review_append。`prior_adopted` 的 keys／值及 `brief_sha256` 直接抄範本，不能用上一輪記憶。內文是 JSON 字串中的完整 UTF-8 文字，正確 escape 換行與引號；不要改原文換行後還沿用原 SHA。

request ID 格式為 `YYYYMMDDTHHMMSSZ-abcdef`，尾段 6–32 個小寫英數字，每包換新 ID。例如 `20260918T083500Z-research01`；名稱只供識別，沒有授權回填任何來源時間。

用 `device_commit_files` 只建立：

```text
ep<N>/cowork/inbox/<request_id>.json
```

JSON 裡的 `request_id` 必須與檔名一致。一包上限 2 MiB；不要另上傳 raw、音檔或圖片，不覆寫已提交 ID。

研究包 `files`：

- 週三：`research-pack.md`。
- 週五：`research-pack.md`、`event-review-verdicts.json`、`event-forward-register.json`。後兩者也是完整 JSON 的字串；來源 register 按 brief／checker，不自行認定上一個集號。

寫稿包 `files`：`broadcast-script.md`、`title-and-description.md`；另填 `self_review` 物件和 `review_append`。自審 SHA 必須綁本次精確全文，四問 anchor 要逐字在稿中。自審時間用真實時間，不抄範本示例日期。

`review_append` 寫稿錄回看摘要、採用理由、缺件及當次可驗證回報。Code 保留既有 review、只替換唯一 self-review 區塊並追加這段，不讓 Cowork 覆寫別人的記錄。不要在 review_append 放自審 fenced JSON。

若真的只改口吻，使用 `adopted_copies` 指向的前一份已採用稿，填 `voice_revision.baseline_path` 與 `baseline_sha256`；由 Code 跑真四項檢查。其他性質修訂不假冒「只改口吻」。

## 3. 讀回收據，再接下一階段

上傳後 stage 讀回本包，確認 bytes／內容；接著讀 `inbox-status.json` 及 `inbox-receipts/<request_id>/result.json`。Code 不以檔案存在認定內容合格。

- `ACCEPTED`：本包已採用；研究包之後 Code 自動跑 writing prepare。等 writing brief 與新版範本就緒，再寫稿。
- `PENDING_INCOMPLETE`：可能上傳尚未完成，Code 有界重讀；不要原地重寫或用舊內容混補。
- `WAITING_GUARD`：Code 等既有寫入完成；不自行解鎖。
- `REJECTED_*`：讀 errors 修訂，重新取最新範本，以新 request ID 交完整包。
- `INBOX_TRANSACTION_BLOCKED`：由 Code 處理採用現場；不要刪 marker、收據或 guard。

既有 tick 約十分鐘一次，長圖卡作業期間亦會重查。等待可用 stage 讀狀態，勿每秒輪詢；一輪最多等待約十二分鐘，仍缺件就報具體狀態，18:30 原排程可續接。這是有界等待，不保證系統睡眠或 Desktop 離線時仍準時。

## 4. 六種結果分開說

來源驗證、稿件自審、Code 互審、Notion 讀回、圖卡、週三原生 Artifact 各自回報。ACCEPTED／SELF_REVIEWED_DRAFT 不等於可錄、Notion 已同步或圖卡已完成。週五不做週三 Artifact；週三若有真實 Artifact 工具，按原契約操作並把 ID／連結／正文讀回證據附在 review_append 交 Code 核對，缺工具就 pending。

禁止事項：不重寫 EP55；不改排程、持倉、歷史績效或 frozen raw／witness；不重抓整包；不執行 OCR；不直接寫 staged／review.md／canonical／Code 收據，不代寫 Notion。
