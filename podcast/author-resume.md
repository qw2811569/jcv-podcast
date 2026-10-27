# 主筆受控補寫

`run-podcast-author-job.mjs` 的一般排程仍使用原有 16:30／18:30 額度。需要額外補寫時，操作者先取得本人**本次**明確授權，逐字保留原文與原始時點；本文件與範例不構成任何集數的授權。

只有 registry 當前 active、planned／in_production 的週三／週五集可補寫。必須已有合法 author state、同集 author transaction 及原 source freeze，研究已完成、目前能進 writing prepare／writing／全稿自審；不補研究、不改已錄或已發事實、不清殘鎖。研究 brief 必須仍符合原 state 的 SHA，source freeze 遺失不能藉補寫重新封存。消耗前與模型前都驗同一原研究身分；已錄／已發、來源凍結漂移或其他 gate 未過仍停止。

授權檔放在 podcast root 內的私有路徑（例如 `data/operator-authorizations/<ID>.json`），不得使用 symlink。欄位恰好如下；填入真正授權資料，並以程式計算原 state 與 transaction 的 exact-byte SHA256，不能手改原檔或刪 marker 來符合預期：

```json
{
  "schema_version": "podcast-author-resume/v1",
  "authorization_id": "<本次新 UUID v4，小寫>",
  "episode": "<精確 epN>",
  "owner_authorization": "<本人本次授權原文，含補寫範圍>",
  "authorized_at": "<原始時點，完整 ISO 8601，含時區及秒>",
  "expires_at": "<明確到期時點，同格式，授權後最長兩小時>",
  "scope": "writing-once",
  "expected_state_sha256": "<data/author-jobs/epN/latest.json 的 SHA256>",
  "expected_transaction_sha256": "<epN/cowork/author-transaction.json 的 SHA256>"
}
```

授權原文與時點由操作者核對真實來源；程式驗格式、範圍、有限有效期與 exact SHA，不能驗證人類發言者身分。授權檔 SHA 也是本次執行的明確承諾，執行前核對其全部內容。cwd 為 `podcast/`：

```bash
sha256sum data/operator-authorizations/<ID>.json
node tools/run-podcast-author-job.mjs --resume-authority data/operator-authorizations/<ID>.json --authority-sha256 <上一步完整SHA256>
```

CLI 不接受 `--now`、`--episode`、`--force`、boolean 或 `--check` 混用。限時授權允許播出日當天的排程窗外執行，不改系統時間、registry 或原 window；非播出日仍由原 handoff 回 `SKIPPED`。啟動 writing 模型前會再驗到期時間。

執行順序是 production lock → 排程共用 `data/author-jobs/worker.lock` → session guard → 重驗 active 集數／錄後保護／原 state、transaction 與授權 SHA／live child → 以 `wx` 原子消耗授權與 ID → 既有 prepare → 一次 writing 模型 → 既有完整 staged／全稿自審檢查 → author 正常結束交易。worker lock 持有到 guard 釋放後的 reconcile 完成，不刪 worker.lock。這個補寫入口目前限 Linux 真 flock，其他平台明確拒絕執行；未宣稱 Mac 支援。

production／worker lock 衝突分別回 `PRODUCTION_BUSY`／`AUTHOR_WORKER_BUSY`、CLI exit75；guard 衝突不搶鎖、不耗授權。補寫 CLI 只有 `SELF_REVIEWED_DRAFT` 回 exit0，其餘等待／已錄保護／不適用狀態也回非零。未完成或未證明整群消失的 child PID／PGID 仍活著時保留 guard；已明確完成並證明 group 消失者不因 PID 重用誤報。沒有刪鎖或強制接管選項。

一次性收據在 `data/author-resume-authorities/<ID>.json`，保留解析後授權與 exact bytes（`original_authority_base64`）、授權 SHA、原 state／transaction 的完整 bytes、逐筆 SHA 與消耗時點；SHA 驗證、封存及建新 state 使用同一份 guard 內快照。另以 `grants/<SHA>.json` 消耗同一本人決定：key 綁 episode、NFC／合併空白的授權原文與同一實際 authorized_at 時點。只換 UUID、有效期、時區寫法或 expected SHA 不能再用一次。

`latest.json.resume_runs` 跨排程窗保留收據索引；attempt 追加，原 window、model_calls、修訂額度、steps 與 model_usage_history 沿用並追加，log／brief／context 使用包含 ID 的新路徑，不覆蓋原輪紀錄。未知費用標 `UNAVAILABLE`，先前 parent 中斷且未回傳用量的呼叫另記 `missing_parent_died`，不當零成本。未完成 child 若已入帳，會以 history 的 index＋exact entry SHA 留引用，後續新窗／新授權先驗引用再決定是否補記，不因缺 `finished_at` 重複計數。舊 state 沒 history 時保留歷史不完整旗標，不能倒推零費用。

ID 一經消耗，即使 prepare、模型、傳輸、自審或來源 gate 失敗也不能重播；同 ID 改文／改 SHA 重送同樣拒絕。保留 transaction 與現場，由 Code 查明；確需另加一輪時須取得新的本次授權、新 ID 與當下 exact SHA。消耗前失敗則不改原 author state 或 transaction。

`SELF_REVIEWED_DRAFT` 只表示主筆 staged 全稿自審完成。之後仍走既有 delivery 互審、canonical 採用、recording-ready、Notion 真實讀回與圖卡流程；這個入口本身不表示可錄、Notion 已同步或圖卡完成。部署與實際補寫各需其任務明確授權。
