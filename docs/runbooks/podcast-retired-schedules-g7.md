# G7：移除三支舊排程的程式碼

2026-11-02(Mon)，依本人「舊排成為什麼不刪掉？換成新的」及 G7 A/B 邊界，移除 author、recording-refresh、recording-deadline 的安裝來源與 VM lane。**本 PR 不操作正式機，也不部署 release。** 正式機既有 unit／wants／runtime state 均未動；永久刪除由另一張明確授權票處理。

## 既有對應物與保留範圍

| 舊排程 | 既有對應物 | 本次移除 |
|---|---|---|
| author | Claude app 製稿；`recordingNotionWriter: claude-app` 已有 writer guard | 正式及 temporary timer、Mac plist、`podcast-friday-author-trigger.sh`、VM author dispatch |
| recording-refresh | `post-close-trigger.sh` 的 raw-first recording pack producer | 正式及 temporary timer、Mac plist、`refresh-recording-market-pack.mjs` 及專用 scheduler checker、VM dispatch |
| recording-deadline | app 負責稿件；截止備援已不需要 | 正式及 temporary timer、Mac plist、`podcast-recording-deadline.mjs`、VM dispatch |

三支 timer 指向共用 `jcv-podcast@.service`，temporary 版本指向 `jcv-podcast-today@.service`，沒有三份獨立 service 檔。兩個共用 template 保留；舊 instance 已不在 launcher allowlist，無法啟動 producer。temporary expire service 的清單也移除三支。

`run-podcast-author-job.mjs` 保留：仍由 `replay-author-prepare.mjs` 的既有程式呼叫，並保留受控續作／離線重播與 writer guard。`run-podcast-delivery-job.mjs` 仍有 production tick 等 consumer。兩者不因刪 timer 一起刪除。`production-lock`、錄音 gate、postclose、cards、mainline-preflight 與其他 timer 的內容不變；歷史回執／source-provenance 不改寫。

## 七條保留 lane 的程式與真實呼叫位置

| 保留程式 | 保留原因 | caller（本版路徑：行號） |
|---|---|---|
| `podcast-card-trigger.sh` | cards 尚有原件交接與欠卡巡查責任，另案拆依賴 | `podcast/tools/run-temporary-vm-lane.mjs:13` |
| `post-close-trigger.sh` | raw-first 行情、research brief 與新 feed 的 producer | `podcast/tools/run-temporary-vm-lane.mjs:14` |
| `podcast-release-trigger.sh` | 正式 scan／release 原料 producer | `podcast/tools/run-temporary-vm-lane.mjs:15` |
| `podcast-mainline-preflight-trigger.sh` | release／scan／calendar 依賴仍在，另案拆分 | `podcast/tools/run-temporary-vm-lane.mjs:16` |
| `run-research-mainline-preflight.mjs` | mainline-deadline 的機械到期結算 | `podcast/tools/run-temporary-vm-lane.mjs:17` |
| `podcast-biaotai-preview.mjs` | 週五早版 scan 仍供 brief／packet 使用 | `podcast/tools/run-temporary-vm-lane.mjs:18` |
| `podcast-recording-preflight.mjs` | 持倉／事件／cache／容量缺件檢查 | `podcast/tools/run-temporary-vm-lane.mjs:19` |

兩個共用 job 的精確 caller：`replay-author-prepare.mjs:118` 動態載入 `runAuthorJob`；`run-podcast-production-tick.mjs:8` 匯入 `runDeliveryJob`。上表位置屬 G7 本版；先前 Codex-41／Codex-70／Codex-73 文件所引已刪入口／行號均為退休來源的歷史證據，不是本版可執行入口。

## 呼叫者核對

先查 `codebase-memory` 的 release tools 索引，發現 generation 舊且 author 路徑缺漏，因此為本票 clean release worktree 的 `podcast/tools` 建立 full 索引 `mnt-data-worktrees-p3-g7-delete-old-podcast-tools`，generation `2026-11-01T19:10:12Z`。四個入口 coverage 均 `metadata_match`，無 parse partial／skipped／unindexed 檔。圖查 `runDeadline`、`runRecordingMarketPackRefresh` inbound 只有各自 CLI main/module；再對 repo 的程式／unit／plist／manifest／workflow 做全文搜尋（含 shell/argv 呼叫），確認其他引用僅排程、專用 checker、測試及清冊。移除排程／dispatch 後沒有其他 runtime caller，因此刪除專用程式及其測試。圖索引不覆蓋 repo 外或歷史封版控制器；這部分用原件搜尋補核。

本 repo tracked 的 runtime 控制入口為 `run-temporary-vm-lane.mjs`；`vm-runtime-manifest.json`、production config example、health lane 清單、expire 清單與 CI／isolated 測試期望一併更新。安裝工具從 manifest 或自己的限定 FILES 取來源，沒有剩餘三支 unit 可安裝。其他安裝器的 FILES 不含三支。

`.tmp/codex69/r2/controller-63949f4f/` 等既有正式部署控制器屬封定舊 commit 的歷史原件，仍內嵌舊 timer 清單與舊 deadline check；不改寫歷史封版原件，也未執行。**它們不能原樣套用本版**；後續正式刪除／部署票必須從本版 lane map／manifest 重新封定控制器與 rollback，正式機原有三支檔案也必須另行清除，不能把 manifest 移除當作已清掉已安裝 unit。

## 驗證

沿既有 `run-temporary-vm-lane.test.mjs` 驗證其餘七條 lane／timer 對應、真正 child 執行及 host/pin/date gate；G7 反例驗證三支舊 service instance 在讀 config／產生 runtime state 前即拒絕。安裝來源、manifest、production config example 與 expire 清單均無三支；歷史失敗不再觸發已退休 lane 的健康告警，歷史回執保留。`runtime-manifest.test.py` 仍要求 manifest-only 隔離載入全部保留 lane、author/delivery writer guard 與 feed 閉包。

審查／CI 原件在主工作區 `.tmp/lanes-20261102/g7-delete-old/`。遵守 common.md：exact-head REVIEW_READY → 本票啟動後 Claude ACCEPT → merge commit 合進 release；CI 最多自然觸發五次。本 PR 不另建排程，不寫 Drive／Notion，不讀 token。

隔離測試原清單已有 core53 與現行 package core62 的漂移；本票移除 deadline 測試時同步補上原已在 package 的九項，並按既有去重規則驗證 core62＋extras4＝65（WITH2／WITHOUT63），沒有減少保留 lane 測試。
