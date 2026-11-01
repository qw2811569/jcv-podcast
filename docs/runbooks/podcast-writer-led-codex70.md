# Codex-70：寫稿端主導八項核對（2026-11-01）

> G7（2026-11-02）已將 author、recording-refresh、recording-deadline 的排程來源與專用入口退休；本文涉及這些已刪路徑／行號的內容保留作舊版原件引用，不適用於新安裝，正式刪除另票驗收。

基準 `release/p3-drive-flow-v3@f3dbf503b3cc080766c6a4600a8ec4838894c1c7`。shared-context revision118／SHA 9c2c8e316f97789cda9414a831f2f752fa77869701f35a9241de361eb16defa6 PASS；開發機 jcv-code-dev。新分工原件：Drive `1QiIXgT5Tx_ueTInJcZH3dYF0KWEpiKK_`、封面負件 `1yn-o28t2fZ2pZZWpt9hzf-AB3lWX148V`，均已完整唯讀。開發／正式／內容／發布分別驗收；本票只交 source draft PR 及素材。

| 項 | 既有對應物與本票結果 |
|---|---|
| 1 模板／字型 | 沿 `tools/lib/weekly-taiwan-watch-render.mjs`、`friday-carousel-presentation.mjs`、`vendor/fonts/SOURCE.json`，以薄出口 `tools/build-card-kit.mjs` 建 `podcast/card-kit/`。來源原件明定週五三組＝兩事件組＋誰先表態；不是另造第四系列。三 HTML、三合成 card-data、schema、guard、五 TTF／四 OFL 同層，字型全用相對路徑；不發布合成資料。Drive 上傳與逐檔 SHA 另見本票 `.tmp/codex70/` 收據。 |
| 2 週五誰先表態原料 | `854d421a`（#74）的 `lib/drive-session/formal-reader.py:CARD_ROOTS` 與 `card-materials.mjs:SLOT_ORIGINALS` 已包含當集 biaotai-scan、前集 published/frozen-calls／forecast-contracts、當集 reveal-scan-contract／reveal-daily／verdicts.computed；既有 card-materials tests 逐項驗證，不重做搬運。只補 START-HERE 原料索引；缺料沿原 gaps，不把試算宣稱正式結算。封面欄位由 kit guard/schema/checker 強制，與 EP66 基準逐項對照；EP68 v4 漏件不降低後續門檻。 |
| 3 EP68 卡④ | `ALREADY_RECORDED`。2026-11-01(Sun)19:13:26+08 唯讀原件：4979 華星光③、6805 富世達④、2355 敬鵬④；published/frozen/contract 的觀察窗全為2026-11-02(Mon)～2026-11-06(Fri)，reveal_episode=EP70。forecast-contracts SHA `ef50ac3c4f4c631b9f7c34f997ce8e44ca0a906a4fe41e8eeb9872a004abefd7` 與 Codex-60 完全相符。未改正式名單。 |
| 4 圖卡收件 | `NO_CHANGE_NEEDED`：`receive-drive-drafts.py:10` 的 NAMES 只列三份稿；`discover-drive-deliveries.py:_discover` 只選 episode 直下 rN，忽略獨立 cards 子樹；`run-drive-receive-tick.py` 選擇依三稿 complete/readable pair，無 PNG gate。新增 fixture `discover-drive-deliveries.test.py:test_card_data_and_readme_without_png_do_not_fail_complete_draft_receiving`：cards/r0 只有 README/card-data，三稿仍 complete，notionWrites=0。現有流程不把 cards 當稿件輪次，也未新增自動 PNG 收件功能。 |
| 5 market-narrative | 既有 `e6f2a2ee` 已固定 folder ID，uploader 在 generated note 預填當週最新週評原檔名／一句主命題；缺件列 gap。此次 START-HERE/brief 明寫2026-11-02(Mon)起 `inbox/market-narrative/`、固定 ID `14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz` 及可開啟連結，不以名稱解析。最近兩集實錄的 pointer/selection/SHA 流程原樣保留。 |
| 6 週五18:40 | 既有 `drive-cycle.py:slot_for`、`wait-drive-session.py:main` 與 `deploy/systemd-user/jcv-podcast-drive-feed.timer` 一起改。週三15:35–16:30不變；週五18:40起，沿同樣55分鐘等待政策到19:35，不拿舊16:30讓晚間呼叫立即逾期。slot 18:39/18:40與UTC邊界測試；漏日不補、同slot不重送原保留。已讀回開發機 effective timer 仍為 `Wed,Fri 15:35`，本票不安裝／reload／啟用；Claude 審後與 feed 重釘一起排。 |
| 7 Notion | 正式 config=claude-app，2026-11-01(Sun)19:23:22+08 讀回 author/delivery 的本輪 `SKIPPED / CLAUDE_APP_RECORDING_WRITER`；兩個 job 都在開 client 前返回。開發機僅 feed／一次性 Drive trial 兩個 timer，source 禁 Notion，皆無 author/delivery 自動 timer。本機主樹 config 是 temporary-development-vm、未設 claude-app，不能冒稱全域模式已切換。手動 legacy CLI `sync-staged-recording-notion.mjs`、`sync-transcript-to-notion.mjs` 仍可被明示呼叫，不是權限隔離；本票未跑。其他 Notion writer：`publish-review-index-to-notion.mjs --write` 寫「待審清單」、`publish-voice-criteria-to-notion.mjs --write` 寫審稿準則頁（經 `lib/review-projection.mjs:projectPage`）。`sync-notion-calls-db.mjs` 實際只輸出表格/JSON/CSV，沒有 Notion API 寫入，`monthly-performance.mjs` 呼叫的也是 --json。列交 Claude 確認，未改。 |
| 8 舊承諾 | 見下表；只審完成度，未改 method/、未重答議題。 |

| 10/30 承諾 | 實際完成度／出處 |
|---|---|
| 寫稿端自抓官方數字 | DONE（source）：`34aefbf26`，`podcast/editorial-method.md:141`；限三官方 JSON、來源標記、不可覆蓋凍結包與雙證。 |
| 下筆前先寫三行 | DONE：同 commit，`editorial-method.md:131–141`。 |
| START-HERE 預填週評主命題 | DONE（source 路徑）：`e6f2a2ee`，`deploy/briefs/podcast-drive-feed.md:13` 由 uploader 讀當週週評並填原檔名與一句主命題；缺則 gap。尚不代表11/2後的自然 packet 已完成或已讀到新排程產物。 |
| T86 當週金額前十名 | NOT_DONE（自動備料）：`34aefbf26` 在 `editorial-method.md:139` 已寫研究步驟，但 feed/reader/builder 沒有預算外資與投信逐檔買賣超金額四張 Top10 的實作或本週產物證據；不能用規則文字代替計算完成。 |
| 收稿窗延到21:00 | DONE（source 且正式既有）：`d447511c`，`deploy/drive-candidate-runtime.production.json:15` end=21:00，timer 14..20每5分鐘，最後20:55；正式 effective timer 已唯讀核對。 |
| Skill 當場問本人 | DONE（source）：`34aefbf26`，`podcast/skills/desktop-writer/SKILL.md:87`；不是宣稱本人 app 已安裝此版。 |

codebase-memory 先查 `jcv-podcast-tools-release-v3`，索引 generation=2026-10-30T22:35:53Z。coverage 顯示 feed 檔 metadata_changed、tests/fixtures 有 excluded 範圍，因此所有結論回到本票基準 Git 原碼／具名測試查核；沒有把舊索引當最新 release 全覆蓋。

本票全程正式機唯讀；無部署、timer mutation、Notion write、method/ write、token 直接讀取或 force push。原件、focused log、正式 operator transport 及 Drive raw readback 留本機 `.tmp/codex70/`。程式變更影響的是開發 feed 安裝包；收件／正式 runtime source 未改。Claude 審 draft 並決定後續部署／重釘，T86 自動產物另列待辦，不由本票冒稱補完。

## r2（2026-11-01）

以 PR #79 的 Claude CHANGES_REQUIRED 及本票 r2 為準。#80 exact ACCEPT `50386c82` 已 merge commit `33701630` 合入 release，再以 `96e897bd` 併回本票；只手動解 `deploy/briefs/podcast-drive-feed.md`／`prepare-drive-session.mjs`，method gate、`{{METHOD_PLAN}}`、receipt 欄位、APP_METHOD_FILES／METHOD_SOURCES 及版本標頭驗證全部保留。method 0.8.3 由 11/04 自然 feed 更新，不在本票手動寫入。

- 研究告警依 registry slot：週五 19:35、週三 16:30；含邊界正常路徑測試。兩個舊 `deploy/systemd-user/jcv-podcast-today-{author,mainline-preflight}.timer` 指向 `today@.service` → `run-temporary-vm-lane.mjs` → author／mainline shell，未讀 Drive session packet／feed receipt。開發機 native list-timers 只有 feed 與已跑過的一次 trial，故這兩個舊 timer 無 feed 依賴、不改。source 對正式機有影響的檔案是 `lib/lane-health-watch.mjs` 及其 manifest pin；本票不部署正式機。
- OnCalendar 測試 exact sorted；週三 `main()` 在 2026-11-04(Wed)15:35 開始讀 12 次，到 16:30 截止。discover fixture 加入 workflow，kit browser tests 加入 test:ci，card-kit paths 觸發 CI。
- browser 明確 load Noto Serif TC／Noto Sans TC／Gloock／PlexMono，逐 FontFace 驗 loaded；三份 HTML exact 等於 renderCardKit(data)，保留 12 張無溢出與紅色錯誤測試。
- 封面固定規則共用 `card-kit-rules.cjs`；browser guard 與 build/check 不各寫一份。EP66 原 PNG 從既有 v3 ZIP 唯讀取出，SHA／ZIP entry／重算命令已存基準。SOURCE 每檔補 upstream_url／release_tag／acquired_on，未保存者明列 unknown 及原因。
- 週五卡料清單直接由 SLOT_ORIGINALS.fri 產生；market-narrative 文字只在 air_date ≥ 2026-11-02 出現。receive fixture 使用與 discover 相同的真三稿 bytes／含 cards/r0 README＋card-data 的樹，收件 complete 且 PNG 不必需。

驗證／覆核與後續 Drive 同 ID 更新、開發 feed 重釘及 timer native readback 見 `.tmp/codex70/r2/`；合併與上線仍以 exact SHA ACCEPT／自然 CI 及後續回執為準，前段 r1「不改 timer」是當時範圍，已由 r2 的合併後開發 feed 授權取代。EP68 契約與 Notion 舊核對原件保留，不以本次 source 修改代證正式內容完成。


## r3（2026-11-01）：時程依賴逐項核對

以下回答的是「是否讀開發 feed 上傳至 Drive 的 packet」及「claude-app 模式是否仍執行」，不是用沒有 timer 代證程式不存在。依 `run-temporary-vm-lane.mjs:12` 的 lane 映射追到實際 consumer：

| 項目 | packet 依賴與 claude-app 行為 | 裁定 |
|---|---|---|
| today-author 週五16:30（`deploy/systemd-user/jcv-podcast-today-author.timer:12`） | `jcv-podcast-today@.service:7` → `run-temporary-vm-lane.mjs:13` → `podcast-friday-author-trigger.sh` → `run-podcast-author-job.mjs:409`。`runAuthorJob` 在 :411–420 遇 claude-app 回 SKIPPED，未啟動 writer；不讀 Drive packet。 | 不改。開發機 native list-timers 只有 feed/trial，沒有 today-author；正式 author 的 claude-app guard 另有既有唯讀收據。 |
| today-mainline-preflight 週五16:30（`deploy/systemd-user/jcv-podcast-today-mainline-preflight.timer:10`） | `run-temporary-vm-lane.mjs:17` → `podcast-mainline-preflight-trigger.sh:11–25`。這是獨立研究主線：prepare calendar → `run-research-mainline-job.mjs --scheduled` → deadline reconciliation；不讀 Drive packet。`lib/research-mainline-job.mjs:126–175` 讀本機 registry／index／policy／calendar，:109–119 與 :352–359 用本機 decision/universe。**沒有 claude-app SKIPPED guard**，符合條件時仍可跑研究 writer／覆核。 | 不改。獨立主線不依賴18:40 Drive feed；不能把它說成 claude-app 全域停用。 |
| research-mainline-job「週五16:30後才可叫模型」（`lib/research-mainline-job.mjs:262`） | :44–45、:265 及 `run-research-mainline-job.mjs:73–94` 是上述獨立主線的模型窗；本機原件路徑同上，不取 feed packet，claude-app 不會自動略過。 | 不改；不是稿件 author 的研究截止。 |
| lane-health official-postclose 18:00（`lib/lane-health-watch.mjs:144`） | :134–140 讀本機 `.tmp/post-close/latest.json` 的當日 PENDING_OFFICIAL_DATA／READY，:144 僅在 pending/rawReady 啟用。`lane-health-watch.mjs:14–24` 在 production gate 後呼叫 watcher，沒有 claude-app guard，可能執行／告警。 | 不改；不讀 packet，核的是本機官方原料狀態。 |
| lane-health recording 18:30（`lib/lane-health-watch.mjs:145`） | :141、:145 讀本機 `data/delivery-jobs/<ep>/latest.json` 的 DELIVERED／Notion URL／projection SHA；:179–190 另看錄音事實。claude-app 下 watcher 仍可執行，未錄而無本機 delivery 證據時仍可能告警，**不是 app 已可錄的驗收**。 | 不改；不讀 Drive packet。本票只依 r3 條件對齊有 packet 依賴者，未擴成 app 錄音完成線重設。 |

receive fixture 現傳真正 folder ID `rev-3`，並斷言 warnings 不含 cards／PNG／parent。EP66 JSON 明標 `reproducible_from_repo=false`；checker 只用人工讀圖確認的固定元素，不把 gitignored ZIP 當 repo 可重算證據，不提交 PNG。verify_only inventory 的時刻改依週五18:40／其他15:35，仍不執行 feed／Drive／模型。

r3 工作樹沿用原票，不新增整份歷史副本；codebase-memory tools 獨立索引仍為2026-10-30T22:35:53Z，coverage 對 excluded／missing／metadata_changed 的檔案已用本分支具名原碼讀核。focused 與 static/isolated closure 原件在 `.tmp/codex70/r3/`。等20:10後 exact SHA ACCEPT／同SHA自然CI綠，才合 release；之後同ID更新Drive素材及重釘開發feed／重裝timer，正式部署與timer不動。
