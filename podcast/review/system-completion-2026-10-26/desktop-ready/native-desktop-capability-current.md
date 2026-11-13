# Native Desktop 目前可達能力（只交Root）

**目前主控沒有可操作已登入Claude Desktop/Cowork UI、列其原生schedule/run或核手機互動的入口。** 已連Drive能讀原exchange；Dev/formal own登入也已讀同273B raw，但這是運輸層，不能升為Desktop完成。沒有啟Claude/模型、建立/改動排程、重做三步或Drive16。

## 本輪真讀回

exchange=`1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`，fresh metadata核title「韭菜之聲-Claude製稿交換」及folder MIME；list top_k=100回5件、無next cursor。可見內容：

| 檔案 | bytes | 判定 |
|---|---:|---|
| jcv-headless-raw-preload-20261027-1401755e988a.json | 273 | 本輪Dev技術canary |
| jcv-desktop-headless-dev-document-probe-20261026 | 1395 | 先前Dev技術Doc |
| readback.json | 365 | 原Drive16回件 |
| echo-input.txt | 479 | 原Drive16輸入 |
| jcv-podcast-讀寫驗證-20261024.json | 479 | 原Drive16母體 |

三個舊檔名稱/大小/時間與原proposal的echo479B/readback365B相符，**不再fetch舊驗證**。五個可見檔中沒有新native control/schedule/run/phone回件；只限此connector可見範圍，不推全帳號或不可見檔不存在。回件仍標source_visibility_status=access_not_verified，不能當登入者attestation。

## 三層界線

| 層級 | 實際原件與能力 | 界線 |
|---|---|---|
| Claude Desktop/Cowork | 本輪current tool inventory無Claude/computer-use/browser/native schedule/phone tool；Document Control surface只excel/powerpoint/sheets/word | 不能點UI、讀Cowork排程/run或手機回件；沒有證明Desktop未登入，也不要求重設 |
| 原Claude Code cloud session | R2 10/24原公開回件，真get_trigger成功讀兩筆停用Podcast cloud trigger；當時可讀account scheduled-trigger | 原回件明說不是Cowork桌面排程、沒有該session Drive工具；本輪未續turn或fresh API探測，不把歷史可讀說成今天仍可控 |
| Codex Apps/原exchange | 本輪folder metadata1/list1真成功；Root另持formal-apps-raw-readonly.json的273B exact | 讀寫file transport能力不授Claude UI/session/scheduler/mobile權限 |

BrowserBridge只沿用10/26 13:33Z原snapshot的extensionConnected=false/profiles=[]；本輪沒有重probe，也沒有重掃失效Mac入口。現有Mac computer-use設定路徑本身不是可呼叫UI通道；不能由browser extension存在推能控制native Desktop。

## 唯一新增依賴與可接通方案

缺的是**原已登入Desktop/Cowork工作階段到主控的可觀測原生控制／回件通道**。不是Drive未連、不是要重做三步，也不是再開Code cloud session。現有工具無法從VM自行取得該Desktop操作權。

Root可以先完成：封一則有nonce、僅能力盤點的短指令及expected reply檔名，沿原exchange接回具名control JSON；保原生工具名、實際可見schedule/run IDs與觀測時間，缺項UNKNOWN。回件到後只讀metadata/raw驗同nonce，另記工具回件與assistant自述的分界；Drive ACL/模型生成identity不代本人或native平台attestation。此步不製稿、不觸發或修改任何排程；B/mailbox/caller與真稿件另外驗。

若Root確認現有通道都不能代操作，**本人新動作最多一次：在原已登入Claude Desktop/Cowork Podcast對話貼上這一則指令**，不換帳號、不安裝或重新連Drive。Root可準備如下內容（本檔只是方案，尚未向本人提問、未送出）：

> 只讀盤點此工作階段實際可呼叫的Cowork原生排程／既有run工具；如可讀，列安全metadata與原生ID，無工具就寫UNKNOWN。不要製稿，不建立、啟用、觸發、修改或刪除排程。沿既有「韭菜之聲-Claude製稿交換」存一個Root指定nonce/檔名的control JSON，保工具回件與觀測時間；不要改舊檔或重做Drive驗證。

這只能接上能力回件；native UI遠控、手機真正可見/回覆、通知到達與自然觸發仍待各自真原件，不以一句自述或technical canary關帳。本輪不增加模型/Cloud票，也不向本人發問。

## 原件

本輪safe metadata、list、current工具列舉與7項source pins均在`native-desktop-capability-current/{00-intent,01-folder-metadata.safe,02-folder-list.safe,03-current-tool-inventory,04-result}.json`。原Code公開證據為R2 `podcast/review/system-completion-2026-10-24/native-claude-entry-proposal-20261024/same-session-schedule-detail/{native-public-readback.json,public-assistant-response.md}`；Browser原件為main `podcast/review/system-completion-2026-10-26/native-entry-readiness.json`。

實用量：folder metadata1/list1/fetch0；Claude/model/Drive write/schedule change/新OAuth/config write/Desktop command/BrowserBridge重probe/Mac重probe全0。沒有碰產品、Git refs、K/CI/Apps他人檔。
