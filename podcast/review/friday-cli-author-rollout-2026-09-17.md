# 週五本機 Claude Code 主筆：接線與驗收

日期：2026-09-17(Thu)。整合者 Codex；主筆執行器初版由本機 Claude Code 開發，Codex 反證修正後再交另一個 Claude session 反讀。本人已批准 Claude 主筆、Codex 跨模型獨立反證、Claude 第二讀。

## 已完成的接線

- 新增並實際安裝 `com.jiucai.podcast.author`，週五 16:30／18:30，另每 600 秒補查原料。未消耗模型的原料缺件／BUSY 可在同窗續查；已叫模型的窗不重複收費。每窗一輪研究＋寫稿流程，必要時分成兩次 Claude 呼叫；不是只叫一次模型的宣稱。
- `/bin/bash tools/podcast-friday-author-trigger.sh` → `run-podcast-author-job.mjs` → 既有 `scripts/launch-claude.sh --local`，指定 `claude-opus-5`，非 TTY、`--print`。不使用 Cowork VM；週五無 Artifact。
- 原雲端 trigger 未改。週五 Cowork 依 current workflow 只讀；guard CLI 預設 Cowork actor 被週五角色政策明確阻擋。這是同一位 macOS 使用者下的工作流保護，不冒稱 OS 權限沙箱。
- 主筆 parent 全程持 exact 集號 guard。研究來源及 staged 走既有 checker；writing prepare 成對升格週五事件，跑稿錄回看及建立 writing brief。Claude 親自寫最後稿／標題敘述／四問自審，Code 不代填。子程序群未消失不釋鎖。
- 主筆交易 marker 由 author／cards／delivery 共用同一常數。未收尾時，圖卡與交付不得消費中間稿；marker 不加進主筆自己使用的 handoff inspector，避免自鎖。
- 原 delivery 跑 Codex 跨模型反證、Claude 第二讀與最終覆核，再經 recording-ready、Notion 同步及讀回。原三組圖卡另跑，未完成不能合稱完成。
- 17:15 舊 recording-refresh 已有 `EP53+ → SKIPPED_RAW_FIRST_OWNER`，本次確認它不會中途覆寫主筆來源；沒有新增第二個原料 writer。

## 真實命令與結果

```text
npm run test:podcast-runtime  # cwd docs/self-media
ℹ tests 383
ℹ pass 383
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
exit 0

node --test podcast/tools/check-friday-events.test.mjs podcast/tools/promote-friday-events.test.mjs
ℹ tests 43
ℹ pass 43
ℹ fail 0
exit 0

node --test docs/self-media/podcast/tools/run-podcast-author-job.test.mjs
ℹ tests 23
ℹ pass 23
ℹ fail 0
exit 0

bash -n docs/self-media/podcast/tools/podcast-friday-author-trigger.sh
exit 0
plutil -lint /Users/chenkuichen/Library/LaunchAgents/com.jiucai.podcast.author.plist
/Users/chenkuichen/Library/LaunchAgents/com.jiucai.podcast.author.plist: OK

launchctl bootstrap gui/501 /Users/chenkuichen/Library/LaunchAgents/com.jiucai.podcast.author.plist
exit 0
launchctl kickstart gui/501/com.jiucai.podcast.author
exit 0
launchctl print gui/501/com.jiucai.podcast.author
state = not running
runs = 1
last exit code = 0
run interval = 600 seconds
calendar: Weekday=5 Hour=16 Minute=30; Weekday=5 Hour=18 Minute=30
```

實際 launchd stdout：`checked_at=2026-09-17T07:34:41.305Z`，`episode=ep55`、`air_date=2026-09-16`、`slot_type=wed`、`status=NOT_DUE`。這證明今天的本機啟動路徑與非錄音日保護；不證明明天已成功寫稿。已安裝 plist 與 repo 範本 SHA 相同：`104a8bd0018cf38cc73483c013a2d1231bbd704e0c9c6e6ea60cc4832f0bbb73`。

## Claude 反讀與修正

原文保存於 `friday-cli-author-claude-review-2026-09-17.md`，保留其當時觀測，不回寫成事後 ACCEPT。

1. Claude 撤回「在 inspector 加 marker」建議：會擋住主筆自己的下一步。採 consumer 各自阻擋。
2. Claude 真 fixture 重現逾時留 marker、釋鎖後 delivery 仍派模型。現已修成零模型，並補進場／取鎖間 marker 出現的兩種負例；採用前、gate 後及 Notion 後也重查交易未重開。
3. 反讀時尚未安裝 author plist：已於 15:34 實際 bootstrap、kickstart，以上讀回結案。
4. marker 路徑可注入而 consumer 看不到：改共用常數，注入不同路徑直接拒絕，新增負例。
5. Cowork 取得 guard 的命令區塊已就地標註週五不執行。

本輪沒有用刪測試、skip 或放寬 gate 換綠燈。主筆新測試已加入例行 runtime 清單；Friday events 另跑 43 項（不和 383 重複相加宣稱單一套件）。

## source_register：只報已知，不提前捏造綁定

`ensure-production-episode.mjs --check --today 2026-09-18` 真實輸出：`WOULD_INITIALIZE ep56`、`previous_published_episode=ep53`、`previous_episode=ep55`。未執行 write，未提前建立 EP56。

現行唯讀 published 鏈：EP53(wed,published) → EP52(fri,published)。因此在 registry 不另變的條件下，下一輪解析預期使用 `ep52/event-forward-register.json`，2850 bytes，SHA `4bff72b18ba03ff26ca68d8a1498a342d09b51a0e87b2ea5ed8739b6a95dada6`。不是硬寫 EP52；解析器會再次核對。實際週五稿完成後，author receipt 的 `output.source_register` 會記下通過 checker 的真實 path／SHA。

## 明天狀態：仍須實跑證據

| 項目 | 2026-09-17 當下 |
|---|---|
| 週五來源驗證 | 原料時段未到，未冒稱 PASS |
| 自審稿 | 未生成明天稿；Claude CLI 接線已安裝 |
| 互審 | 程式反讀完成並處理發現；明天內容互審未開始 |
| Notion | 明天稿件未同步；必須等當版正文讀回 |
| 三組圖卡 | 明天圖卡未完成；既有獨立 consumer 保留 |
| 自然排程 | 尚未發生，今天只驗 launchd 手動觸發的 NOT_DUE |

剩餘外部風險：Mac 必須開機、登入並在時窗可執行；CLI 登入／額度／連線有效；官方原料及本人交易事實齊全；Notion 服務正常。來源漂移、內容被退回、子程序異常仍會明確 BLOCK，不能承諾永不中斷。16:30／18:30 兩輪均用完後交 Code，不無限自動重寫。

## 保留邊界

本次未改雲端排程、registry、已錄 EP55、持倉與凍結 raw／witness。收尾讀回：

- registry：`b26a884de227b17daab34c49d90543638f797acf90f726195f1b2f443caa4586`
- EP55 script：`13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22`

先前免 VM inbox 草案已停用，production tick 預設 DISABLED、不 import 未完成的 inbox job。先前 marker 防護與試驗檔保留供追溯，沒有同時啟用兩條主筆管線。磁碟此次讀值可用約 2.8 GiB；未下载映像、未複製 repo、未刪 Claude session。

交給 Cowork 的唯讀通知：`friday-cli-cowork-notice-2026-09-17.md`。變更檔 bytes／完整 SHA 見同名 evidence JSON。
