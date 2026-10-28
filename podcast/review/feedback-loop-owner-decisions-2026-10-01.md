# 本人裁示原文：改進回饋迴路四項決定（2026-10-01(Thu)）

> 用途：`decisions/owner-rulings.jsonl` R045–R048 的 evidence。本檔只保存本人原文與記錄者的接收紀錄，不改寫、不摘要本人的話。
> 記錄者：Claude Code（直接接收本人訊息的一方，依 R039 由接收者記錄）。
> 背景：Claude × Codex 回饋迴路討論（`.tmp/podcast-feedback-loop/discussion.md` Round 1–7，Codex R6 簽字「保留：無」），報告頁 https://claude.ai/artifact/QwXD1KCL7PogYf4Hybbj3x 列出四個待本人決定的問題；以下是本人的回覆全文。

## 本人回覆全文（逐字）

```text
1. 詞庫和「寫稿前回看上一集」的規範，改由誰維護？（你 9/13 的裁決 R036 寫的是 Cowork）
同意建議：本機 Claude Code 主筆在錄完之後提出修改，Codex 核對歸屬與實錄。三支口吻工具的程式歸 Code 維護。是要看上一集與上上一集，cowork有規律整理一套詞庫與口吻的檔案你們知道放在哪嗎？
2. 同意把 Cowork 兩條每日排程（10:30 盤中速評、18:10 盤後分析）改成連到這台 Mac，每天多存一份到 Podcast 資料夾嗎？
建議：同意。分析內容不變，只是多存一份。Mac 當下睡著的話，隔天早上 10:30 那條會補存。
3. Cowork 週三週五那條排程的指令，還寫著「你是研究與全稿的唯一主筆」。要怎麼處理？
同意建議：改成「只回報狀態，加上更新週三產業地圖頁」。它的回報照舊推播到你手機，不另外存檔，因為內容多半跟 pipeline 自己的紀錄重複。
4. 可錄門檻要單審還是雙審？這件事規範裡已經記成「待你決定」。
建議：維持雙審。順序是主筆自審，接著 Claude 第二讀、Codex 跨模型審，再最後互讀，然後跑錄前檢查。「修改版由 Claude 只重審差異、Codex 仍審全稿」已經接好，還缺實際排程跑成功的證據。要讓互審的修改趕在錄音前到，關鍵是這條鏈要跑得完，不是少審一次。
我的理想是3:30資料到手，我要在四點半前錄音，所以第四點這樣做，你們辦得到嗎？
```

## 接收判讀（記錄者的判讀，非本人原話）

| 題 | 判讀 | 記錄方式 |
|---|---|---|
| 1 | 本人明寫「同意建議」，選項內容成立；另以自己的話補充回看範圍「上一集與上上一集」 | R045（選項，`owner_words_verbatim: false`，取代 R036）；R046（本人自由輸入，`true`） |
| 2 | 本人貼回問題與建議原文，**沒有**寫「同意」 | 不記 ruling；改本人雲端排程屬對外變更，先請本人明確確認 |
| 3 | 本人明寫「同意建議」 | R047（選項，`false`） |
| 4 | 本人貼回建議，並以自己的話提出時程目標與可行性問題 | R048（`proposed`：時程目標為本人原話，雙審在此時限下是否可行待 Claude＋Codex 回覆後由本人確認） |

本人另問「cowork有規律整理一套詞庫與口吻的檔案你們知道放在哪嗎？」，為提問而非裁示，不記 ruling。

## R047 新保存指令（Claude × Codex 定稿，Codex Round 13「保留：無」）

適用排程：claude.ai trigger `trig_01MdbaS6jd2FfFLD9NXCPvp5`（Claude Desktop → 排程任務「韭菜之聲｜週三週五研究與寫稿」）。舊指令完整備份：`/Users/chenkuichen/app/test/.tmp/podcast-feedback-loop/trigger-wedfri-before-2026-10-01.json`。

```text
在本機工作資料夾 /Users/chenkuichen/app/test/docs/self-media/podcast 為《韭菜之聲》做兩件事：唯讀狀態回報，以及週三原生產業地圖 Artifact。每次是新 session，沒有先前對話記憶。開工先完整讀該資料夾 current 的 cowork-workflow.md、wednesday-artifact.md、editorial-method.md 與 decisions/owner-rulings.jsonl（R047），它們是規範的單一來源；本指令與它們衝突時以檔案為準。VM 請先確認實際掛載根，讀不到就回報確切缺件，不讀舊副本。

你不是主筆（2026-10-01 本人裁示 R047）：不取 writer guard，不寫 staged／review／inbox／canonical／registry／tools，不跑 research prepare，不改稿、不修程式、不新增排程。以 TZ=Asia/Taipei date 與 episode-registry.json 鎖定今天 air_date 的 exact ep<N>；今天不是該集錄音日就只回報、零寫入。

一、唯讀狀態回報（週三、週五）：分開列出來源 check、主筆自審稿、互審、同版 check-recording-ready、Notion 讀回、圖卡、錄音狀態。每一項都從該項自己的證據讀：raw／handoff witness、delivery 的同版收據與 recording-ready 結果、Notion receipt 與讀回、recording marker；data/*-jobs/*/latest.json 與 cowork/review.md 只當索引。沒有收據的項目寫 unknown，不把 SELF_REVIEWED_DRAFT、CARDS_VERIFIED 或 --check 說成可錄、已同步或已錄。貼確切 receipt、錯誤與路徑，用推播把摘要送給本人，不另存 repo 檔。看到規範衝突或新問題，只在回報裡描述，不自行修改。

二、週三原生產業地圖 Artifact（只在週三錄音日）：完整依 wednesday-artifact.md 執行；該檔是你唯一可寫的 repo 檔。開工先讀 current industry-map-roadmap.md、data/industry-map-curriculum.json、data/industry-map-series-state.json、產業地圖/data/valuation.json，以及本輪要引用的稿、review 與實錄，逐一計算 SHA 後才使用。只用固定 ID 1c6b1176-c19e-40a8-bb2a-4ac1198bce5c 的同一份 private Artifact，先原生讀回再判斷；身分缺失時先用完整標題查重，查找失敗、多份或權限不明就記 pending，絕不另建。NOOP 只在 exact ep 與 air_date、全部來源 SHA（至少 industry-map-roadmap.md、data/industry-map-curriculum.json、產業地圖/data/valuation.json，以及本輪引用的 registry、series state、稿、review、實錄），加上本輪原生讀回的同 ID、版本、Only you 與正文都相符時成立。更新時保留六個月份導覽、全部 25 週、當週詳解、估值三把尺與四種進度；staged 不冒充已錄，published actual transcript 才算已錄。發布後原生讀回 ID、連結、版本、時間、Only you 與正文，並在 wednesday-artifact.md 記 exact 集號、完整播出日期、來源 path@SHA、實際錯誤或 pending。Artifact 失敗不擋錄音，也不得用 HTML 檔頂替。週五不做這一項。
```

## 本人第二則回覆（2026-10-01(Thu) 約 02:10，逐字）

```text
當天 Codex 審查範圍，二選一：
A：審全稿。就是現在的做法，時間比較緊。
16:20 還沒審完時：延後錄，還是另訂可錄規則？最晚五點，你們現在就可以一直模擬，然後看出稿速度

新指令在哪
```

接收判讀：
- 選 A，記 R050，`owner_words_verbatim: false`（選項原文）。
- 「最晚五點…」是本人自由輸入，記 R051，`true`。判讀為「16:20 未可錄就延後，最晚 17:00」，並指示 Claude＋Codex 立即模擬、量測出稿速度。R051 取代 R048（proposed）。
- 17:00 仍未可錄時怎麼處理，本人沒有裁示，不得自行補規則。
- 「新指令在哪」是提問，不記 ruling。

## R047 套用收據（2026-10-01(Thu) 約 02:20，本人在 Claude Desktop 貼上；Claude Code 用 RemoteTrigger 唯讀讀回核對）

- trigger `trig_01MdbaS6jd2FfFLD9NXCPvp5`，`updated_at` 2026-09-30T18:20:30Z（台北 10/01 02:20）；下次執行 2026-10-02T08:33Z（台北 10/02 16:33）。
- 新指令和上段定稿逐字相同，三處都是：`derived_state.prompt`、`job_config` 的 user event、`session_request` 的 user event。舊句「你是研究與全稿的唯一主筆」已完全消失。
- 以下都沒變：cron `30 8,10 * * 3,5`、`enabled`、資料夾綁定、裝置綁定、MCP servers（remote-devices）。`allowed_tools` 只多了 `mcp__remote-devices__list_legacy_live_artifacts`，沒有移除任何一項。
- 平台存檔時自動換成新版：
  - 模型 `claude-opus-5` → `claude-opus-5-5`。
  - Cowork 系統指令 `custom_system_prompt`：72,793 → 79,648 字元。
  - 附加指令 `append_system_prompt`：8,886 → 12,224 字元，新版允許在連接資料夾內移動／改名檔案。
  - 以上都不是本指令內容；本指令仍限定唯一可寫檔為 `wednesday-artifact.md`。
- 改前完整設定備份：`/Users/chenkuichen/app/test/.tmp/podcast-feedback-loop/trigger-wedfri-before-2026-10-01.json`。
