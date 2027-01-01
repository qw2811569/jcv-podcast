# 週二對帳單 → 週三節目 Notion 頁底（正式排程）

正式機上一組獨立的 service＋timer，把週二的對帳單（九檔股票、七個資料檔加一份收據）寫進本週週三那一集 Notion 節目頁的最底下。部署與啟用照 [U3 部署操作單](../reviews/u3-tuesday-scorecard-deploy-runbook.md)；本頁是日常怎麼看、怎麼停。

## 排程與每一輪做什麼

| 時間（台北） | 做什麼 |
| --- | --- |
| 週二 17:30 | 跑 U1 產當天批次（`prepare-tuesday-scorecard.mjs`），再寫 Notion |
| 週二 18:15 | 同上；U1 已產過就只核對既有批次，不重抓 |
| 週三 08:00 | 只補寫：拿「昨天週二」的批次寫 Notion，不跑 U1 |
| 週三 11:30 | 同上，最後一輪 |

- 2027-01-01 已移除（JP-113）：`run-tuesday-scorecard-tick.py`、`run-tuesday-scorecard-notion.py` 與 `jcv-podcast-tuesday-scorecard.{service,timer}` 已從 repo 刪除；`prepare-tuesday-scorecard.mjs` 仍保留供放料使用。
- 開跑前和其他正式 unit 一樣核指紋：`.podcast-local.json`、`deploy/vm-runtime-manifest.json` 與 manifest 每一檔的 SHA256，加上主機名要等於 `writerHost`。對不上回 `REFUSED`＋錯誤碼，什麼都不跑。
- 週二 U1 失敗也照樣叫寫入程式：前一輪的批次可能已在；沒有批次時寫入程式不連 Notion，只在帳上記 failed。
- timer 是 `Persistent=false`：關機錯過的那一輪不補跑。補跑會在錯誤時間觸發（例如週三下午錄音時），入口雖然會擋，但不補才不會靠第二道防線。

## 資料放哪（都在正式樹外）

| 用途 | 路徑 |
| --- | --- |
| U1 批次 | `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard/<週二日期>/`（七個資料檔＋`tuesday-scorecard-ready.json`） |
| 嘗試紀錄（feed-status） | `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard-feed/inbox/feed-status.json`，每次一筆 `STARTED` 加一筆結果，`slot` 為 null、`date` 為週二 |
| 每次寫入的結果與刪除備份 | `/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard-notion-runs/<週二日期>/<隨機>/result.json`、`removed-section-blocks.json` |
| 入口鎖 | `.../tuesday-scorecard/.tuesday-scorecard-tick.lock`（不刪；第二個同時啟動回 `BUSY`） |
| Notion 憑證 | `~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`（和逐字稿同一把；只寫名字） |

## 怎麼看結果

2027-01-01 已移除（JP-113）：`jcv-podcast-tuesday-scorecard.{service,timer}` 已刪除，原排程查詢指令不再適用。

- 入口最後一行 JSON：`status` 是 `WRITTEN`／`REPLACED`／`ALREADY_DONE` 代表頁底已有正確內容；`FAILED` 看 `notion.error_code`。週二那兩輪也要看 `u1.ok`：U1 失敗時入口回 `ok:false`（service 顯示失敗），即使 `status` 是前一輪留下的 `ALREADY_DONE`。
- service `Result=exit-code`（`ExecMainStatus=2`）代表這輪沒寫成，不是 systemd 壞掉；原因在 journal 那行 JSON 和 feed-status。
- 常見失敗碼（JP-68 後找不到週三頁會先建只有標題的頁，不再回 `WEDNESDAY_PAGE_NOT_CREATED`）：`WEDNESDAY_PAGE_AMBIGUOUS`（同集兩頁以上，含近似標題）、`WEDNESDAY_PAGE_CREATE_FAILED`（建頁失敗，看錯誤原文是否 403 權限）、`PRECREATED_CREATE_UNRESOLVED`（上次建頁結果不確定，到 Notion 確認沒有這頁後刪 `<work-root>/precreated-pages/<集數>.json` 再跑）、`TRANSCRIPT_ALREADY_ON_PAGE`（逐字稿已在，不插隊）、`TUESDAY_READBACK_MISMATCH`（讀回不符，先停排程查 Notion 是否改了字）、`TUESDAY_TICK_*_PIN_MISMATCH`（指紋不符，部署或設定沒對齊）。

## 和其他排程的先後

- 逐字稿（`jcv-podcast-postrecord`）只處理 RSS 已上架的集數；週三那集週三 13:00–22:00 錄、之後才上架，逐字稿程式最早週三 22:00 才碰得到那一頁。本排程最晚一輪週三 11:30（寫入程式內部上限 15 分鐘，入口 12:00 後拒絕啟動），所以 JP-58「先檢查再寫入」兩步之間不會被插進對帳單段（`APPEND_UNKNOWN_TAIL`）。萬一某集提早在週三中午前上架，寫入程式看到逐字稿就不插隊，逐字稿那輪若剛好撞到兩步之間只會停該輪、下一輪重查。
- postclose（週二 18:30／20:30）產的是集目錄裡的圖卡與資料，用另一把鎖、寫另一個地方；U1 寫正式樹外，互不覆蓋。
- 錄前檢查（週二 20:00、週三 09:30／12:30；JP-78 部署後改為週三、週五 18:52／21:20）不寫 Notion（`recordingNotionWriter=claude-app`）。

## 停用與回退

2027-01-01 已移除（JP-113）：`jcv-podcast-tuesday-scorecard.{service,timer}` 已從 repo 刪除，原停用與回退指令不再適用。
