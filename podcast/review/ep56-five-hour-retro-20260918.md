# EP56 五小時延遲復盤

日期：2026-09-18（星期五）

## 結論

EP56 拖長不是研究內容本身必然要五小時，而是同一集的多個圖卡 worker 同時寫入同一個 episode 目錄；原本的空 `worker.lock` 沒有形成原子互斥。16:30 原料不完整後，重試狀態又把兩次失敗當成永久 `REPAIR_REQUIRED`，即使 18:30 補齊來源，仍不能自然開新修復輪。

## 已修

- `tools/run-podcast-card-job.mjs`：新增原子 `data/card-jobs/<episode>/.worker-lock`，同集第二個 worker 立即回 `WORKER_BUSY`；finally 一定清理本輪自己的 lock。
- 同檔：兩次失敗上限改成「同一份來源與同一份輸出狀態才封頂」；brief、來源或輸出集合真的變更時，允許新的修復輪。
- `tools/run-podcast-card-job.test.mjs`：加入並行 worker、來源變更後重開修復輪的回歸測試。

## 本輪證據

- `node --test tools/run-podcast-card-job.test.mjs`：27 tests / 27 pass / 0 fail。
- EP56 四象限卡已由 `ep56/下週族群風向/shot.mjs` 產出 4 張 1080×1080 PNG；三個卡系列共 12 張。
- `node tools/check-card-qa.mjs ep56`：PASS。
- `node tools/check-visual-signoff.mjs ep56`：12 張均有具名簽核，PASS。
- `node tools/check-card-process.mjs ep56`：三個系列均有製程收據，PASS。
- `node tools/check-card-source-alignment.mjs ep56`：6 份資料源、3 份 HTML、12 張像素均與出圖一致，PASS。

## 尚未混淆的狀態

`node tools/run-podcast-card-job.mjs --check` 會依 `latest.json` 的真實狀態回報；目前因本輪卡片收據是 `REVIEW_REQUIRED`，不得再把三組檔案的 inventory 誤報成綠燈。它不把狀態誤報成錄音、Notion 或發布完成。圖卡本身仍由獨立 QA、視覺簽核、製程收據與來源綁定驗收，Friday carousel 另受公開證據缺件阻擋。

## 下輪時序要求

1. 先由單一 worker 取得 episode lock，再啟動任何圖卡模型。
2. 16:30 原料不完整只記 `WAITING_RAW_DATA`，不消耗第二個圖卡 worker。
3. 18:30 補跑先比較 source／output snapshot；有變更才開新 repair version。
4. 三個卡系列必須在同一輪完成後才交付；不能只完成一組就宣稱整集圖卡完成。
5. 週五本機主筆 launchd 已安裝並載入 `com.jiucai.podcast.author`；`launchctl print gui/501/com.jiucai.podcast.author` 顯示四個週三／週五 16:30、18:30 calendar trigger，避免「Cowork 已封鎖、本機也未啟動」的雙空窗。

## 錄音稿交付線本輪補記

- 原稿修訂後，research／writing brief、三檔 SHA 與自審收據沒有同時重建，導致錄前交付線先看到舊版狀態；本輪已在同一集 guard 內重建兩階段 brief、重簽 Claude Code 主筆／Claude 第二讀／Codex 跨模型反證，並以 `check-recording-ready` 再驗一次。
- Notion 既有 EP56 頁面不是空頁。同步器原本把內部數字備查算進公開投影，且不接受既有頁面的清單 block，造成「頁面已更新但讀回永遠不相等」。已改為只投影公開描述與逐字稿、正規化 Markdown 清單標記，並允許無子節點的既有 reader-facing block；本輪 116 blocks 完整讀回相等。
- 成功交付後清除上一輪 `error` 欄位，避免狀態已是 `DELIVERED` 卻仍被儀表板誤報修復失敗。錯誤歷史留在 attempt log／review，不污染目前結果。

本輪驗收：`node --test tools/run-podcast-delivery-job.test.mjs tools/run-podcast-production-tick.test.mjs tools/notion-recording-delivery.test.mjs` 33/33 pass；`node --test tools/run-podcast-card-job.test.mjs` 27/27 pass。這次真正的交付瓶頸已從「多工競爭＋舊狀態＋Notion 投影不一致」拆開，下一輪先完成來源／brief／自審綁定，再進 Notion 與圖卡，不再把所有失敗堆到最後才發現。

## 造成五小時的時間線與本輪新增修復

實際紀錄不是「研究內容需要五小時」，而是三個互相放大的工程問題：

1. `data/author-jobs/ep56/attempt-1-1630-research.log` 有 `ENOSPC: no space left on device`。模型子程序在低磁碟時才開始寫暫存輸出，失敗後才由人工清理／補跑；原流程沒有在取 guard、叫模型前做磁碟 preflight。
2. 16:30 主筆已消費第一版 research brief 後，16:48 的 late retry 又把 `research-news.json` 從 40 篇退回 36 篇，並重建 brief（297→413 inputs）。這是「舊資料晚到覆寫新資料」，不是單純慢；18:00 才由 drift checker 擋住。
3. brief、稿件、自審與 Notion 以前沒有一個明確的「已消費來源不可再自動寫入」狀態，導致各 lane 只能在最後用 SHA 才發現漂移。

已補上兩道機械防線：

- `tools/run-podcast-author-job.mjs` 在模型前檢查 Mac 工作卷與 `/private/tmp` 可用空間；不足時回 `WAITING_DISK_SPACE`，不取 guard、不叫模型、不消耗 window。主筆第一次消費 brief 前建立 `ep<N>/cowork/source-freeze.json`。
- 磁碟門檻由 1 GiB 提高到 5 GiB：本次 ENOSPC 發生時仍約有 2 GiB 表面可用，1 GiB 不足以保護 Claude 暫存；目前只有 1.7 GiB 時會在模型前明確等待，不再耗掉 16:30／18:30 的時間窗。
- `tools/prepare-cowork-materials.mjs` 發現該 freeze receipt 後直接 `SOURCE_FREEZE_BLOCKED`，不得 late retry 重抓／覆寫；要開新截點必須由 Code 明確移除並留 review。EP56 已用目前 brief SHA 建立 freeze receipt，避免本集再被回寫。

回歸：

- `node --test tools/prepare-cowork-materials.test.mjs tools/run-podcast-author-job.test.mjs`：53/53 pass；當時完整相關回歸為 112/112 pass（後續圖卡 lane 加入磁碟測試後，最新跨 lane 回歸見下方 113/113）。
- 新測試覆蓋「消費後 prepare fail-closed」、「低磁碟零模型」、「主筆成功後 freeze 仍保留」。

目前 2026-09-19 00:11(CST) 的 `/System/Volumes/Data` 可用空間只有 1.7 GiB；
`/private/tmp/claude-501` 約 8.8 GiB，且仍有多個 Claude／Artifact 相關程序存活。
本輪未刪除或 kill，避免破壞正在進行的課程 Artifact 作業；下次 Podcast 主筆會在模型前回
`WAITING_DISK_SPACE`，直到清出至少 5 GiB，而不是再耗五小時後才 ENOSPC。

## 2026-09-19 追加：清掉殘留 RUNNING

EP56 的圖卡 worker 在 2026-09-18 22:43:43(+08:00) 留下
`data/card-jobs/ep56/.worker-lock/owner.json`（pid `79097`）與
`latest.json.status=RUNNING`，但目前沒有該 pid，也沒有任何圖卡 worker process。
這不是可以靠 mtime 搶鎖的情況；我先以 `ps -p 79097` 確認 owner 已結束，再執行：

```text
node tools/run-podcast-card-job.mjs --reconcile ep56
→ {"episode":"ep56","status":"RECOVERED",...,"state_status":"REVIEW_REQUIRED"}
```

工具現在只在 owner PID 確實不存在時移除 lock，並把殘留 `RUNNING` 改成
`REVIEW_REQUIRED`；活著的 PID 或損壞的 owner 檔仍回報 `WORKER_BUSY`／`LOCK_INVALID`，
不按時間搶占。新增回歸涵蓋死掉 owner 可恢復、活著 owner 仍 fail-closed。
本次 `latest.json` 已留 `recovered_at`、`recovered_from` 與真實錯誤，不再讓下一輪把假 RUNNING 當成進行中。

`--check` 也已補上狀態消費規則：既有 `REJECT`、`REVIEW_REQUIRED` 或 owner PID 已死的 `RUNNING` 一律回報 `REVIEW_REQUIRED`，不再只列出檔案存在就回 `PRESENT_UNVERIFIED`。

圖卡狀態也要分開寫：三組圖卡檔案、來源對齊、QA 與視覺簽核均在本機通過；
但 `friday_carousel` 的「上週開獎」仍因 EP54 `published-calls.json` 沒有公開發布證據而是
`CARD_REVIEW_VERDICT: REJECT`。EP54 的 Firstory RSS 只能證明 Podcast 單集上架，不能代替 IG／圖卡公開網址；
未取得該公開證據前，不把這組卡宣稱為可發布。

## 2026-09-19 追加：圖卡 lane 也加入磁碟止損

只在主筆 lane 做磁碟檢查仍不夠：週五圖卡最多會啟動 Claude 產製、Codex 反證、Claude 第二讀三個模型程序，若主筆與圖卡同時寫暫存，仍可能把剩餘空間耗盡。新增共用 `tools/lib/podcast-disk-space.mjs`，主筆與圖卡共用 5 GiB 門檻；圖卡在通過原料 checker、但尚未啟動任何模型前，低於門檻回 `WAITING_DISK_SPACE`，不取 episode worker lock、不增加 attempts、不叫模型。測試以注入的健康／低容量 snapshot 覆蓋，避免 `/tmp` 測試環境誤判。

實際回歸：

```text
node --test tools/run-podcast-delivery-job.test.mjs tools/run-podcast-production-tick.test.mjs tools/notion-recording-delivery.test.mjs tools/run-podcast-card-job.test.mjs tools/prepare-cowork-materials.test.mjs tools/run-podcast-author-job.test.mjs
→ tests 113 / pass 113 / fail 0
```

EP56 本輪收據已重新以錄音 lane 的 canonical runner 補正，並通過：

```text
node tools/check-production-receipt.mjs ep56 --lane recording
→ PASS production receipt ep56 slot=fri lane=recording verified=revealScan,revealDaily,verdicts
node tools/check-recording-ready.mjs ep56
→ READY EP56 slot=fri
```

這不會把發布 lane 偽裝成完成：`release_data_status=INCOMPLETE` 仍保留；EP56 音檔尚未綁定，逐字稿與短影音因此維持 N/A。三組圖卡的 12 張像素、來源、視覺與製程檢查均 PASS，但 Friday carousel 的公開開獎證據仍缺，`node tools/run-podcast-card-job.mjs --check` 正確回 `status=REVIEW_REQUIRED`，不能只因檔案存在就宣稱可發布。

`WAITING_DISK_SPACE` 也已列入 author/card CLI 的非零退出狀態；launchd 不會把「等清空間」誤記成成功完成。
