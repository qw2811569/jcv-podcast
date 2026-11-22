# Claude app 動態規則

這裡的三份 `.md` 供 app 讀取資料、圖卡與交件規則。現行 Skill 為 0.10.1，ZIP 只收錄 `SKILL.md`。
Skill 裡的文字規則由寫稿端維護，開發機的下一版從 0.10.2 起跳。
放料從這裡把原 bytes 放入既有 `method_candidates`，只更新既有唯一同名 ID。

## 首次建立與收據

由 **Claude 審計畫、Codex 用既有 Drive 上傳路徑建立、Claude 覆核收據**，在 method 資料夾
`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW` 首次建立以下三份 raw Markdown 檔，
檔名必須完全相同，不能轉為 Google Docs：

- `app-card-rules.md`
- `app-writing-rules.md`
- `delivery-contract.md`

先執行 `python3 podcast/tools/plan-drive-method-create.py --dry-run`，把 stdout 保存為
`create-plan.json`，交 Claude 審閱檔名、bytes、完整 SHA256、目標資料夾。Claude 確認完整
清單中同名 0 檔才由 Codex 沿既有 feed uploader 的 Drive app raw 上傳工具建立；
若已存在唯一同名檔，讀回 SHA 相同才記錄原 ID，不再新建；SHA 不同或重名即停。
每檔最多寫一次，回覆不明先讀回確認，不盲目重送。
建立後逐檔核 metadata 與 raw bytes，確認與建立計畫完全一致。
離線計畫工具沒有 Drive 存取或上傳模式；建立沿用現有工具，不另寫上傳程式。

Codex 讀回核實後填 `podcast/method/first-create-receipt.json`，狀態從
`PENDING_CLAUDE_CREATION` 改成 `CREATED`，並記錄 `plan_commit`（40 hex 的完整 commit SHA）。
先提交驗證器修正得到 commit P，確認三份 method raw bytes 與已審版本相同；
用 P 的 checkout 產生 create-plan，`plan_commit` 固定填 P。`files` 每列包含：
`file_name`、`file_id`、`folder_id`、`bytes`、`sha256`、`created_by`（建立者）、
`created_at`（帶時區的 ISO 8601 真實建立時間）。三列檔名／ID 不重複，不能預填成功。
尚未建立時收據維持 `files: []` 的 pending 空殼，不能預填成功。
`CREATED` 的檔名集合必須等於 create-plan 清單，folder_id 必須是上述 method 資料夾，
`bytes`／`sha256` 必須等於 `git show <plan_commit>:podcast/method/<file>` 含標頭的
raw bytes 長度與 digest；沿 `build_file_plan(..., commit=plan_commit)` 的同一演算法
重建計畫。commit 不存在、不是 commit 或檔案缺失皆 FAIL。後續正文更新與 restamp
不改首次建立收據，也不拿 repo 最新 bytes 比歷史收據。`--release-export` 只驗收據
schema（含檔名集合、folder、正整數 bytes、SHA 格式）與 `plan_commit` 格式，
不查 Git 物件或比當前 bytes；其餘規則標頭與 manifest 檢查照舊。

三份新檔缺件只記 `method_gaps`，在隨 packet 交付的 manifest 和 START-HERE 明列
「規則未接線」，研究原料與五欄 packet 照常上傳，slot 可以 DONE。app 讀不到規則仍停下
製作，等 Claude 接線。既有五份 method 缺件或任何同名重複仍 STOP；uploader 永不建立
method 檔，也不修改 STOPPED／未知寫入的既有 slot 狀態來重跑。

三份檔在 Drive 建好之後，從下一個 feed slot 開始才會被核對和更新。已經 DONE 的
slot 不會重跑，也不需要人工 replay。Claude app 每次開工都直接讀 Drive，因此建好
當下就能讀到規則。

## 更新已存在的規則

修改正文後先提交正文，選定包含 exact body 的完整 commit SHA，再執行：

```
python3 podcast/tools/stamp-desktop-writer-methods.py --write --version <規則版本> --source-commit <40字元的正文commit>
python3 podcast/tools/check-desktop-writer-sources.py
```

`--source-commit` 必填，不能填 HEAD 或其他移動的 ref。同一版本、正文與來源 commit
重跑 stamp 會產生完全相同的 bytes；後續只提交標頭的 commit 不會改變來源。
checker 在 Git checkout 內要求 Git toplevel 等於 root，並驗證
`git show <source_commit>:<file>` 的正文 SHA。無 Git 又未明確傳入 `--release-export`
一律 FAIL；只有明確標示的 release 匯出樹可只驗標頭、正文與 source-manifest 的 hash，
不冒充 Git 驗證。`package-desktop-writer.py` 與 `plan-drive-method-create.py` 同樣提供
`--release-export` 並傳給 checker；stamp 必須在 Git checkout 執行。現行 release 安裝／
部署流程沒有呼叫這支 checker；CI 的 checkout 呼叫保留完整 Git 驗證。
來源權威與裁示行的 pin 不會自動放寬，變動時仍須人工審核語意與綁定。
標頭 SHA 只計第一行換行後的 UTF-8 bytes；放料 SHA 計含標頭的整份原檔。

每輪 uploader 啟動前，controller 沿既有 NativeDrive 唯讀 adapter 完整列目錄、讀
metadata 與 raw bytes，由程式計算 SHA，保存 `method-inventory.json`、`method-plan.json`
與 `method-before/<sha256>`。模型只執行該計畫的既有 ID 更新並提交 raw readback 收據，
不能以自行填寫的 inventory 取代 controller gate。三新檔的缺件不建立、不補造驗收。

**F1 已知限制**：從 controller 核對 before raw，到模型實際 mutation 之間，程式
無法再擋住檔案變動；只能靠事後的 `verify_upload_receipt` 比對 before_sha256 發現。
因此 Drive `method/` 只准 feed 和首次建立流程寫入，人不要手動改。

NativeDrive 列 `method/` 一頁上限 100 筆；超過會一律 STOP。遇到時要整理資料夾，
不准調大上限來繞過。

把標頭與 manifest 提交後，沿既有 feed release 安裝流程交審；本機修改本身不會更新
正在執行的 immutable feed release。獲准切換後每輪沿既有放料更新 Drive，app 每次
重新讀三份規則。規則更新不用重新打包或上傳 Skill；本線沒有部署或操作 timer。
