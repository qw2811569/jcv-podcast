接續同一獨立 Claude Cloud reviewer。G1 最後 source 及 C1 v3 設計已由你與 Pi 接受；作者正在實作 C1，尚未 freeze／重pin／final matrix／CI。請趁等待補一份**操作接線文件**，不是新增設計 gate 或重做 source review。

目前 Root 分支 `origin/p3/b3-r2-completion-20261022` @ `04b52be`；現有 `native_systemd.py` 還是 C2/C3 `9de4ced5…`。不要修改 code/tests/pins/workflow，不觸碰 VM、CI、metadata，不另派模型，不用舊 SOURCE flags 推論 native 總禁令。你只擁有新文件 `podcast/review/construction-cloud-2026-10-22/staging-first-baseline-operator-sequence.md`，其他人同步工作，勿回退他人。

目的：C1 source 接受及最終同版 CI 通過後，Root 必須以**原正式 CLI／同一 interactive root session／同 verified modules**實做 staging 第一份完整候選 baseline、批准資料封包、apply→restore；準備精確現有資料形狀與順序，避免到那時才又查缺件。先讀已接受 C1 v3/Pi 與 F5 既有工單，及更新後 NATIVE-INTEGRATION §13、native_entry、native_trust、native_capture、native_adapter 的相關 consumer。你的舊 native-acceptance-sequencing-review 是 F1 前的歷史問題，缺的三段已在 F1 接線，不可再沿用舊結論。

請在約 1–2 頁中列出：
1. 安裝 root-owned immutable artifact/bootstrap、固定 host policy、vault/candidate/prep/first-baseline-input、owner Git 真 `.git` 目錄與現存十 timer／缺席 N 的先後依賴；指出 exact existing schema/keys 和程式位置。不要臆造真實 host path 或 pin values，資料值未觀察就留明確占位。
2. 同一 root REPL 透過已安裝 entry 的既有 `verified_modules()`/contracts/typed capture policy 建立 opaque F5 fixture，再以原 entry main 接 candidate inspect 的實際可用 API 呼叫形狀。strict freeze/check/close 的 v3 接線不重開方案。不能從 writable source import 或傳 factory/driver，不把 bootstrap-installed 等同驗收。
3. 候選成功之後，批准 complete canonical Capture、Plan/envelope、同 subject 的 Pi/新 Claude operator-release creation brief、CI run/job/tree/raw-log Refs、release descriptor/append-only host index 的資料相依順序。只用當前 consumer 真正允許的欄位與參照，列出沒有現成 publisher 的部分；不實作新 wrapper、假 approval/CI/model/status/ID，也不使用目前 source-only sessions 當 operator-release 證明。
4. fixture 3600 秒且剩 <300 秒不再開始新 apply/review；CI 應先完成、候選與 source review 工作應事先備妥，不能把新長 CI 塞在持有窗口內。原 CLI apply／fresh restore envelope 各自形狀，成功與失敗都怎樣保全 WAL／連線／N 缺席與關機；必要的 observation 尚未取得就精確寫 pending，不能用 runtime flag 或短元件綠代完整 native。

現有 Root API/helper 找不到時寫出缺的 consumer/資料 producer，這是操作待辦；不要自行擴成新 code gate 或要求本人再批准已授權的一般工程選擇。不要幫 Root 操作環境。commit/push 這一份文件到現有 review branch，回報 exact report SHA、限於操作準備。
