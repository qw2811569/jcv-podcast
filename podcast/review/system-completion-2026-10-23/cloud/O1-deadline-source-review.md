# O1 固定結果與來源審查

狀態：原 Cloud patch 僅有 EP65 比較 guard，完整 O1 拒收；controller 依 root 授權使用一次定點修正後，owned suite 38/38、exit0，交 Pi／Claude 反證。EP66 比較泛化仍未完成。

真原件：task `task_e_6adae54a3a788323b6d5fae65747d87a`，原生 READY／status0／diff0；來源 `ee1f967dab3a0c369d6616fac52178a30d437eaf`。原 full diff `O1-deadline-diff-20261023T044553Z.stdout`，SHA `11e34327585224a6170605c750baf4b9013373f8502b40842b613119b7cba775`。

## 實證拒收與唯一修正

- 原 Cloud 對真 `runDeadline` 加入「marker 存在、prearm 缺席」fixture 後，模型 spy 實際為1而非0：`O1-controller-red-with-workspace.stdout`／`.json`。最初一次 `PODCAST_WORKSPACE_ROOT_UNSET` 是 worktree import 設定失敗，另留 `O1-controller-red.*`，沒有拿它當業務反例。
- 修正沿既有 `executeCoworkHandoffPlan` mutating producer 的 marker 契約：`recording-binding.json` 或本人 `cowork/recording-completed.json` 任一 lstat 可觀察到即停止；壞檔、dangling marker 也不刪不補、不重啟模型；無法檢查的錯誤回 `RECORDING_STATE_BLOCKED`。
- 真 deadline 在任何 fallback 之前、取得 guard 後及模型前重驗。新增 marker 於取鎖期間的案例確認正常釋鎖；沒有新增製稿額度、選稿、採用、nonce 或寫入 A/B state。
- 新增本人錄完聲明案例具體使用 registry `published`、無 prearm、無 recording-binding，與本輪 EP65 實況的保護型態一致。這是隔離 fixture，不冒充正式 runtime 已操作。

## 驗證與剩餘邊界

- `controller-final-receipts.json`／`O1-controller-final.stdout`：38 pass、0 fail、0 skip，保留原 legacy 成功、重驗、限次、checker error、guard 與材料反例。final 來源 SHA／bytes、patch SHA 見 `integration-source-manifest.json`。
- `O1-deadline-correction.diff` 保留 controller 相對 Cloud 的唯一修正；`O1-deadline-final.diff` 是相對固定工程基底的完整 owned source／tests diff。原 Cloud 報告留在原 full diff／recovered，不改寫成 controller 的話。
- `inspectEp65ComparisonIntent({podcastDir, episode})` 的既有介面與原碼未改，deadline 仍使用同一參數／null 或既有唯讀結果，供後續 C08 泛化接續。
- 當前可信比較 inspector 仍 hardcoded EP65；沒有證明 EP66 的等待B／互審／本人確認、同 subject／nonce、每臂一次修訂與合法採用鏈。不能用這38項測試簽 EP66 泛化或手機／formal。
- 未改 22:00／23:00／23:59 規則，亦未做其他 lane 22:30 整合驗收。
- 新整合樹為 `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`；controller 未 git add／commit／push、未操作 CI／部署／正式機／Notion。
