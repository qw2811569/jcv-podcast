# Codex-42 A3：候選稿測試與 producer 阻點

範圍：開發機 release 修復；正式機僅唯讀。未切換、未安裝／啟停服務、未寫 Drive／Notion，也未合入 default。

## 既有對應物

先查 `jcv-podcast-tools-release-v3`，generation `2026-10-30T22:35:53Z`。
`resolvePriorFriday` 是前個週五唯一 resolver；`prepareRevealInputs` 則依已發布 calls 的觀察窗挑來源，兩者契約不同。
`fetchOfficial → fetchViaOfficialRelay` 供 `collect-sector-board` 等 producer 使用。
coverage：相關 source 為 metadata_match；tests 被 fast-pattern 排除，均另讀 source。圖 root 僅 tools，workflow、正式日誌與 runtime manifest 另核，沒有宣稱全域 coverage。

## 修復

- 將 EP67 真實三稿與原 SHA receipt 納入 `podcast/tools/fixtures/drive-candidate/ep67/`；測試預設只讀入版 fixture。
- `prepare-drive-session` 改呼叫既有 `resolvePriorFriday`，不再自行排序週五。同日候選歧義明確拒絕；保留發布狀態與四種原件缺件檢查。
- CI 先前只跑精選 `test:ci`，沒有上述兩份候選稿測試或第一個 previous-Friday 守門。新增明確 step，並保留既有全套本地驗收；其他歷史 previous-Friday inventory 負件未冒稱修好。
- 正式 producer 已在 `jcv-dev` 時，TPEx 備援使用本機 `process.execPath` 執行原抓取程序，避免 SSH 回自己。開發／其他主機仍走原 SSH；同一 HTTPS 白名單、90 秒抓取／105 秒程序期限、redirect 拒絕、envelope/date/raw SHA 與下游驗證照舊，沒有增加三次重試額度。
- runtime manifest 僅重 pin 該 transport 的 source SHA，仍為 413 筆。沒有修改正式機 source。

TDD 原件：`.tmp/codex42/red-existing.log`、`red-resolver.log`、`red-self-relay.log` 及各 `green-*.log`。

## 正式機唯讀查明

2026-10-31(Sat) native metadata 為 `jcv-dev`／instance `6713727124463636319`／project `jcv-dev-joyce-20260605`；HEAD `05e80e06458efb78c07e17915358c9bf1606d606`。三份 Bridge 回執均有 closedObserved／exit witness；原件在主工作樹 `.tmp/codex42/` 與 `podcast/review/system-completion-2026-10-26/desktop-ready/codex42-prod-*.json`。

- EP66：2026-10-22(Thu) preclose 成功。2026-10-23(Fri) 後續卡過時的 air-date 判斷與 TPEx terminated；當前正式 closure overlay 與 release 均回最後完整交易日 `2026-10-22(Thu)`。用正式 preclose 原件做本地 replay，沒有新增 session／行情 row，假 air-date 被拒。這只驗日期路由，不代證官方網路、雙證行情或完整 producer 成功。
- EP68：2026-10-29(Thu) TPEx quote 首次 body terminated，備援 SSH `jcv-dev` 報 Host key verification failed，preclose 未建立。2026-10-30(Fri) 前四輪因此 ENOENT；17:53／18:00 的 late-start 已過，接著 `previous-window` 找到 0。正式 EP66 缺 `published-calls.json`、`frozen-calls.json`、`forecast-contracts.json`；本地以原 registry 重現 0，不能從口播或試算補造來源。
- EP66 發布事實已由本人確認，不再重問。出處：主工作樹 `podcast/review/ep68-recording-2026-10-30/ep68/card-number-check.md`「來源與口徑」及 `.tmp/codex30b/summary.md`。仍須來源 owner 找回公開那版母體、事前契約與卡面並做受控封存；發布確認本身不等於完整凍結原件。

## EP69 時序乾跑

目前日期為 2026-10-31(Sat)，不可能已有 2026-11-03(Tue)／2026-11-04(Wed) 官方收盤資料。本地副本只由正式 registry 機械輪替，不搬整個工作樹、不改正式狀態、不把歷史行情改日期。

| 步驟 | 實跑結果 | 依賴／下一步 |
|---|---|---|
| 11/3 T−1 輪替 | INITIALIZED_PREVIOUS_UNFINISHED | 建 EP69／11/4；保 EP68 in_production；previous_published=EP67，EP68 不必先發布 |
| preclose checker | BLOCKED／ENOENT | 等 T−1 官方市場、族群掃描、MOPS、tracking 原料；既有 timer 下次為 11/3 18:30 台北時間 |
| 11/4 postclose checker | BLOCKED | 缺 preclose 與當日 delta；不得憑空做差分。若錯過 T−1，另走既有明示 late-start 路徑與缺口標記 |
| research brief producer | BLOCKED | 缺 `.tmp/post-close/latest.json` 的有效 witness；不能先建假的 witness 跳過 recording 原料驗收 |
| Wednesday 正式族群榜 | NOT_READY | 等 11/4 完整 market pack＋正式 sector board，不用舊窗口 |
| 真 cards＋delivery tick，guard=claude-app，check only | cards=WAITING_CARD_INPUT；delivery=SKIPPED | cards 確實執行，期待 weekly_scorecard、sector_board；缺當日投影與稿件。0模型／0遠端寫入，不冒稱已出卡 |
| drive-cycle 同一 packet builder | 到期前 NOT_READY；到期後 STOPPED | producer brief 缺且 bound_input_count=0，不產生可上傳 manifest |

原件：`.tmp/codex42/ep69-initialize.json`、`ep69-replay.json`、`closure-replay.json`、`prod-code-comparison.json`。
完整 handoff plan 另有 industry-map freeze／tracking／課表與 materials／shared-research 門；未執行會取外部資料或 publish 的步驟，也沒有把缺 witness 後的步驟列為通過。

本人目前無須再次確認 EP66 已發，也無須為了啟動 EP69 先發布 EP68。需要本人處理的是最終稿採用、錄音與公開版次；若來源 owner 無法從既有原件辨認 EP66 最終公開母體／事前契約，才提出精確缺件，不能要求本人重證發布事實或補填歷史交易。

B 仍 NO-GO：即使本次 release 新增測試負件清零，尚缺 EP69 自然 producer→brief→Drive 成功原件，以及既有 Claude 複審／正式 staged verify-only／單 writer 等驗收。不得拿 CI 或本地 blocked replay 代替。
