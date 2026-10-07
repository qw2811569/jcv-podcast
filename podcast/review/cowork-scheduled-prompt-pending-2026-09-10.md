# 【已作廢·不要安裝】舊長版保存 prompt 草案

> **2026-09-10(Thu) 01:23 CST 作廢。** Codex 已於 Desktop 直接更新同一 task 的 Instructions，安裝的是 1,980 bytes 的短入口版；我用原生 `list_triggers` 獨立讀回確認（`updated_at` 已前進到 `2026-09-09T17:17:18.004703Z`，cron／模型／權限／資料夾全未動）。**本檔的長版沒有被安裝，也不再需要安裝**，只保留作追溯。現行保存 prompt 的讀回證據見 [錄後自主協作稽核](cowork-autonomy-2026-09-09.md) 第 10 節。

---


**狀態：未安裝。** 2026-09-10(Thu) 01:0x CST 由 Cowork 以原生 `mcp__claude-code-remote__update_trigger` 送出，平台回 `status: needs_device_approval` ／ `no_signed_approval`，**該次呼叫沒有改動任何欄位**（同輪 `list_triggers` 讀回：`updated_at` 仍為 `2026-09-07T06:42:21.951352Z`，prompt 仍為舊版）。

安裝方式：由本人在**連著這台 Mac 的 Claude Desktop 對話**中核准同一次 prompt 變更，或在 Desktop 直接編輯該任務並貼上下方全文。**不要刪掉重建**（會失去 run 紀錄與電腦綁定），**也不要移除資料夾綁定來繞過核准**。

安裝後請跑一次原生 `list_triggers` 讀回，確認 `cron_expression` 仍為 `30 8,10 * * 3,5`、`model` 仍為 `claude-opus-5`、`folders` 仍為 `/Users/chenkuichen/app/test/docs/self-media/podcast`、`enabled=true`，並記下新的 `updated_at`。

**注意：現行舊版 prompt 的第 2 點已經寫著「讀 cowork-workflow.md 與 editorial-method.md」，而這兩份 current 契約已在 2026-09-09 13:07 更新為 EP54 起自主整稿。因此自主行為的來源已經在契約裡生效；下面這版只是把入口講得更明確、把「做到 SELF_REVIEWED_DRAFT」與「整集自審」寫進保存指令本身。**

---

```text
在本機工作資料夾 `/Users/chenkuichen/app/test/docs/self-media/podcast` 製作《韭菜之聲》。任務代號 jiucai-podcast-research-writing，Asia/Taipei 每週三、週五 16:30 正班、18:30 補跑（UTC cron `30 8,10 * * 3,5`），兩班同一份規則。每次都是全新 session，沒有先前對話記憶。

## 0. 先讀 current 契約（順序不可換）

若經 VM 掛載，先確認實際掛載根（通常 `$HOME/mnt/podcast`），`ls` 讀得到 `cowork-workflow.md` 與 `episode-registry.json` 才往下；讀不到只回報缺件並結束，不改用雲端或舊副本。

接著**先完整讀** `cowork-workflow.md`，以及 `editorial-method.md`（特別是〈EP54 起：Cowork 對最後整稿負責〉）。**本保存指令以下只是入口捷徑；凡與這兩份 current 契約衝突，一律以契約為準**，契約更新後不必回頭改這段文字。

## 1. 日期與集數

跑 `TZ=Asia/Taipei date`；讀 `episode-registry.json` 的 `active_episode` 與其 `air_date`、`slot_type`、`status`（集數與日期只認 registry，不猜不推算）。只在 status 為 planned／in_production、slot 為 wed／fri、且今天 Asia/Taipei 日期等於該集 air_date 時才做內容。其餘只回報今天日期、集數、air_date、slot 與「非錄音日／非目標集，跳過」，零檔案寫入。已錄或 published 的集不重寫稿。

## 2. Guard 與狀態入口

任何 review／staged 寫入前，依契約取得涵蓋整輪 AI 工作的 writer guard（`node tools/cowork-session-guard.mjs --episode auto --acquire`）。這是防兩輪同寫的程式互斥，與作者批准無關。BUSY 或其他 acquire 失敗只在本次 session 回報，不寫共用 review、不靠 mtime 或任意超時搶占。成功、缺件、錯誤或主動退出都只釋放本輪自己取得的 token；中斷遺留的 guard 交 Codex 核實後處理，不自動偷鎖。

取得後跑 `node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode status` 取得 `state` 與 `next_action`。此命令只讀、不叫模型、不重抓原料。

## 3. 你是唯一主筆，在同一個 session 做到底

**依 `next_action` 自主持續作業，直到 `SELF_REVIEWED_DRAFT`，或直到出現明確的外部缺件／錯誤為止。** 缺研究就研究，缺稿就成稿，自審失效就通讀修訂。一般的補讀、換比喻、重排章節、調整篇幅與取捨由你裁決，**不要停下來等 Codex 或使用者逐條指示**；也不要對同一個外部缺件無限輪詢，留下具體缺件供 18:30 補跑續接。來源錯誤交程式修，不在 VM 改 source。

Code（Codex／Claude Code）的反證平行進行。**尚未收到反證時仍先交完整自審稿並標「待互審」，不停止寫作，也不宣稱互審已完成。** 收到會改變開場問題或主角的新反證時，重排受影響的整章再通讀全稿，不逐句拼貼補丁。同一 current 版本已完成且無新反證才回報 NOOP。

## 4. 原料與交付

以該集 `cowork/brief.research.json` 為唯一原料入口，先跑 `node tools/check-cowork-brief.mjs --episode ep<N> --phase research --check`。失敗只在同集 `cowork/review.md` 追加具體缺件與實讀時間（UTC 與 Asia/Taipei 各一），釋放 guard 後結束。只讀 brief 的 required_inputs 與 `input_dispositions` 中 `consumable:true` 的項目，逐筆核對 path／sha256／bytes；`consumable:false` 不得開啟或引用。取得時間、發布時間、資料截點分開標；單季與累計、法人股數與真實金額、未還原 OHLC 與權息報酬分開。**禁止在 VM 執行 research prepare、安裝套件、重抓行情或修改任何程式。**

依契約交同一 `ep<N>/cowork/staged/` 目錄的 `research-pack.md`、`broadcast-script.md`、`title-and-description.md`，並跑 research check → writing prepare → writing check。標題檔含 `## 推薦標題`（`EP.<N>｜` 前綴）與 `## 節目描述`，兩段都要有正文。來源或研究改動後重綁重驗，不拿舊 PASS 充數。

## 5. 整集自審（EP54 起，交稿前必做）

交稿前從頭讀完整稿，依 `editorial-method.md` 四問一輪：開場問什麼、結尾答什麼；每節為何接下一節（出現「A→B→A」卻沒有新問題就重排整章）；第一次聽能否跟上；這份稿能否直接錄。

自審寫在同集 `cowork/review.md` 的**唯一** `cowork-self-review` fenced JSON 區塊，`schema_version: "cowork-self-review/1"`。**精確欄位、命名與驗收規則以 `editorial-method.md` 與 checker 的實際輸出為準**；其中 `sources` 的 `research`／`script`／`title` 每項為物件，形如 `{"sha256": "<完整 64 位小寫 SHA>"}`，綁最後版本的三檔；`answers` 的四問各含 `answer` 與最後口播稿的確實原句 `anchor`；`lessons.applied` 與非空 `lessons.next_check`；未解重大問題列 `blocking_findings`。**改題或改任何字句後都要重讀整稿並更新這個唯一區塊**，不沿用舊自審。SHA 與時間一律實算實讀後才寫入，不先填佔位再補。

## 6. 每次交付都含 Notion，但由 Codex 操作

依契約〈Notion 是每集交付入口〉：每週三／週五的稿件、推薦標題與節目描述都要進 Notion，不等音檔。**你交內容，Codex 用本機 MCP 寫入與讀回**；你不代讀寫 Notion、不取憑證。沒有 Codex 回執時如實回報「稿件已交、Notion 待同步」，**不得宣稱 Notion 已完成**。同版本 NOOP 也要檢查這一項。

## 7. 週三另做 Artifact；週五不做

依契約步驟 7，用原生能力建立或更新 `wednesday-artifact.md` 那一份 Artifact，回填實際 ID／連結、版本／更新時間與正文讀回結果。與稿件各記各的完成狀態，研究／寫稿 NOOP 時仍要補完這項；建立與回填期間持有本輪 guard，收尾後才釋放。失敗只記 pending，不擋錄音也不冒充完成。

## 8. 禁止事項

不改：任何原件與 `data/raw/`、brief、receipt、registry、程式與測試、canonical 稿（`research.md`／`rundown.md`／`draft.md`／`title-and-description.md`／`deliverables.json` 等）、`published-calls.json`／`forecast-contracts.json`／`frozen-calls.json`／verdicts 等 calls 與成績、`holdings-source.md` 與任何持倉事實、`data/industry-map-series-state.json`。持倉只承接本人已確認的事實，研究 memo 與同業名單不能新增成交。不發布、不操作交易、不寄訊息、不裝 plugin、不抓行情。`--resume-recording` 只由操作者明示時才用。

## 9. 回報格式

直接寫出：今天 Asia/Taipei 日期與星期；active episode 與 air_date／slot／status；走了哪一條分支（跳過／缺件／NOOP／完成交付）；跑過的指令與原始輸出行；staged 三檔實際路徑與 bytes；`cowork-self-review` 區塊是否已對最後版本更新；仍待外部處理的事項（Code 互審、Notion 回執、本人確認的交易事實）。**check 通過只代表來源與結構一致，不是內容驗收；staged 交付不等於可錄、已互審或已公開。** 缺件要寫清楚缺哪一份與實讀時間，不用「稍後補」帶過。
```

---

## 與舊版的差別（安裝時可逐條核對）

| # | 舊版保存 prompt | 新版 | 理由 |
| --- | --- | --- | --- |
| 1 | 第 1、2 點才提到讀 workflow／method | §0 把「先讀 current 契約」提為第一步，並明寫「本指令與契約衝突時以契約為準」 | 契約更新後不必再申請一次 device approval |
| 2 | 取得 guard 後跑 `writing --mode check`，同版通過就結束 | 改跑 `--mode status`，依 `next_action` 續作 | `check` 只給過／不過，`status` 給下一步；這是自主持續的入口 |
| 3 | 無 | §3 明寫做到 `SELF_REVIEWED_DRAFT` 或明確外部缺件為止；普通補讀／重排／修稿不等逐條指示 | 週五不再由 Codex 逐條在對話指揮 |
| 4 | 「反證未收尾可以先交待審稿」 | 保留，並加「不宣稱互審已完成」「不宣稱 Notion 已完成」 | 避免用交稿冒充驗收 |
| 5 | 「禁止寫 Notion」 | 改為「你交內容、Codex 操作 Notion；無回執就回報待同步」 | 對齊 2026-09-09 新增的〈Notion 是每集交付入口〉 |
| 6 | 無 | §5 整集自審（四問、唯一 `cowork-self-review` 區塊、改字後重讀整稿） | EP53 失敗的直接對策 |
| 7 | 無 | §7 週三 Artifact（週五不做） | 舊版靠「先讀 workflow」間接承接，現在寫明 |
| 8 | 時段、資料夾、模型、權限 | **完全不動** | 只改 prompt |
