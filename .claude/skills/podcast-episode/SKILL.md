---
name: podcast-episode
description: 韭菜之聲 Podcast 緊急備案入口：正式機自動製作線掛掉時，本人在開發機 Claude Code 觸發，直接在開發機做到可錄（企劃、研究、口播稿、逐字稿、圖卡、短影音）。用戶說「現在開始做 Podcast／現在開始做Podcast」或「錄完了該收尾」時必用。分工與交接先後只認 repo canonical，禁止套用外部舊四段模板。
---

# 韭菜之聲 · Podcast 緊急備案入口

## 用途（先讀）

- 正式機自動製作線（Drive 放料 → Claude app 寫稿 → 正式機收件與錄前檢查）掛掉時，本人觸發的**緊急備案**：在開發機 jcv-code-dev 直接做到可錄。依本人 2026-11-08 裁示（`podcast/decisions/owner-rulings.jsonl` R077）。
- 這是共用頁「P3 writer 在正式機，本機不得當 writer」的**本人例外**，只在本人當次觸發時成立。平常仍以正式線為主；本 skill 不在開發機啟動任何排程、timer 或自動 lane。
- 本人在開發機 Claude Code 說兩句口令之一就是觸發，不反問要不要走備案。第一則回覆先講「進入緊急備案」與正式線現況（見下方第 1 步）。
- 不碰正式機：不 SSH、不部署、不改正式 runtime 或 timer。不刪鎖、不改 HOLD。對外發佈（IG、Firstory、`mark-published`）仍要本人當次明示。

本檔只管觸發與工序，不複製內容規範。內容入口是 [`podcast/INDEX.md`](../../../podcast/INDEX.md)；完整單集走 [`podcast/episode-workflow.md`](../../../podcast/episode-workflow.md) 的週三／週五總覽與 [`podcast/EPISODE-PLAYBOOK.md`](../../../podcast/EPISODE-PLAYBOOK.md) 的細部 gates。

## 緊急開工（每次先做）

1. **正式線現況**，一兩句回報：協調檔 `/home/chenkuichen/app/test/.tmp/session-coordination.md` 最後的 P3 項目、本機 `~/.local/state/jcv-podcast/drive-feed/runs/` 最新一輪結果、Drive inbox（資料夾 ID `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`）最新 `START-HERE-EP<N>.md` 的檔名與時間。只讀，不修。
2. **工作區**：不在主工作樹 `/home/chenkuichen/app/jcv-podcast` 施工。那裡有別人未提交的修改，而且 registry 與 `podcast/data` 停在 2026-10-15 切到正式機時（active 仍是 EP62）。改開獨立工作樹，用正式機同一條 release 線：

   ```bash
   git -C /home/chenkuichen/app/jcv-podcast fetch origin
   W=~/.local/state/jcv-work-orders/worktrees/P3-emergency-$(date +%Y%m%d)
   git -C /home/chenkuichen/app/jcv-podcast worktree add -b emergency/p3-$(date +%Y%m%d) "$W" origin/release/p3-drive-flow-v3
   (cd "$W" && npm ci --ignore-scripts)
   ```

   之後本檔所有相對路徑都以 `$W/podcast/` 為 cwd。
3. **鎖集號與原料**：開發機自己的 registry 不能拿來推集號；`--episode auto`、`ensure-production-episode.mjs` 都會判成 EP62。改以 Drive inbox 最新 packet 為準：`START-HERE-EP<N>.md`、`session-packet.json`、`ep<N>/sources/`（含 `episode-registry.json`、前兩集實錄與正式原料）。
   - 文字檔用 Google Drive connector 讀；二進位或大檔派 Codex 走既有 Drive 通道（`tools/lib/drive-session/readonly-apps-client.py`）。
   - 每個檔照 packet 內的相對路徑放進 `$W/podcast/`，registry 覆蓋 `$W/podcast/episode-registry.json`；Drive 檔案 ID 與 sha256 記在 `ep<N>/emergency-inputs.json`。
   - 上一集是否已上架：照 `EPISODE-PLAYBOOK.md §1` 的「同一個 `<item>`」規則查 Firstory RSS。網址會轉到 `feed.firstory.me`，curl 要帶 `-L`。`python3 tools/sync-published-registry.py --check --rss-file <rss>` 可唯讀比對 registry。
   - 本時段沒有放料（feed STOPPED）：用最近一份 packet 的 registry 加 RSS，依 `EPISODE-PLAYBOOK.md §2` P1–P4 推下一集；行情改讀 `editorial-method.md` 允許的官方原件，缺的具名列缺件，不拿舊 cache 頂替。集號、日期或集型對不上就回 `BLOCKED`。
4. **寫稿規則**跟 Claude app 同一套：`method/app-writing-rules.md`、`method/app-card-rules.md`、`method/delivery-contract.md`，加上 `skills/desktop-writer/SKILL.md` 的「本人追加」段（工作樹裡還沒有這段時，讀 `~/.claude/skills/synced/` 底下的 `jcv-podcast-desktop-writer/SKILL.md`），再加下方「每次都先做」列的 canonical。repo canonical 與外部或全域 skill 衝突時，repo canonical 贏。
5. **跨模型反證**：派 Codex 走共用頁規定的 launcher `bash /home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh --local …`（用法見該檔），只附原始來源範圍與 `editorial-method.md`，不附我方結論。
6. **錄前出口**：R077 授權開發機緊急製作，沒有放寬錄音驗收。交件檔照 `delivery-contract.md`（`broadcast-script.md`、`title-and-description.md`、`candidate-review.md`）放 `ep<N>/emergency/r<k>/`。
   - 候選稿診斷，只算候選、不能拿來判可錄（跟正式機收件時同一套）。warning 要改稿或寫進 `candidate-review.md`：

     ```bash
     node tools/diagnose-emergency-candidate.mjs --podcast-dir . --episode ep<N> --candidate ep<N>/emergency/r<k>
     ```

   - 可錄判定，只有回 `RECORDING_READY`（exit 0）才可說可錄：

     ```bash
     node tools/check-emergency-recording-ready.mjs --podcast-dir . --episode ep<N> --candidate ep<N>/emergency/r<k>
     ```

     它要三檔齊全，且跟 `ep<N>/cowork/staged/`、`ep<N>/draft.md`、`ep<N>/title-and-description.md` 逐 byte 相同，再跑既有的 `check-cowork-staged.mjs --phase writing` 與 `check-recording-ready.mjs`。週三產業地圖、EP59+ 同版 Code 交付與口吻雙簽都在這兩道門裡，一條都不放寬。
   - 同版雙簽與 canonical 採用的既有產出路徑是 `run-podcast-delivery-job.mjs`（要 `PODCAST_WORKSPACE_ROOT=/home/chenkuichen/app/test`；`--check` 唯讀）。它會派 Claude／Codex 審稿（付費輪），過關後也會寫 Notion 錄音頁，所以照 R074 只在本人當次同意時跑正式模式。
   - 其他狀態（`PARTIAL_CANDIDATE`、`WAITING_CANONICAL`、`CANONICAL_BLOCKED` 等）一律回報「候選稿，未過錄音門」加上缺件清單，或回 `BLOCKED`。不靠「warning 已說明」宣稱可錄，不補造舊收據。
7. **交件**：三檔路徑和第 6 步的狀態貼在對話；同時照 `delivery-contract.md` 傳 Drive `outbox/<episode>/r<N>/`（`outbox` 資料夾 ID `1vuAoeGuJKopjTCgdUoeXcgT4EHor4sCM`），正式線恢復後由正式機收件。Notion 照 R074 由 Claude app 寫；正式線與 app 都不能用時，本人當次說要才寫。

下方舊本機工具（`run-slot.mjs`、`prepare-industry-map-week.mjs`、`check-audience-tone.mjs`、`bind-recording.mjs` 等）在原料就位後照用；錄音門不因緊急而放寬。

## 兩句口令

- 「現在開始做 Podcast」（有無空格皆同）＝依上方第 3 步判定 active episode、錄音日與集型，啟動 Codex＋Claude 的錄前 lane，做到可直接錄音。若 active 已有錄音，先依 `EPISODE-PLAYBOOK.md §1` 用 Firstory 官方 RSS 的單集 item 查公開證據；已上架就由本句完成本機 status 對帳再開下一集，尚未上架就停，不重寫舊稿。
- 「錄完了，該收尾」（有無逗號／句號皆同）＝先處理 current 錄音 binding：檔案不存在才建立，已存在只准 `--verify`，失敗就停且不得重綁。接著啟動 Codex＋Claude 的錄後 lane，做到可簽核發佈；實際發佈仍須使用者當次明示。本地收尾不冒充已上架，日後由第一句查公開證據並完成狀態對帳。

兩句都不要求使用者補 EP 編號、星期別、模型名稱或流程參數。只有 registry、日期或錄音歸屬真的互相衝突時才回 `BLOCKED`，不得把本可由 current artifact 判斷的資訊反問使用者。完整判定與證據出口依 `EPISODE-PLAYBOOK.md §1`。

## 每次都先做

**工序以 `podcast/cowork-workflow.md` 現行契約為準。** 平常主筆是 Claude app（R074）；緊急備案時主筆是本 Claude Code session。主 agent 必讀該檔與 `editorial-method.md`。新集保留原件獨立反證與同輪錄音 gate；現有 research-mainline 正式選股獨立審查另守原 policy，不等於第二份節目稿。

1. cwd 切到緊急工作樹的 `podcast/`，讀 `INDEX.md` 與 `episode-workflow.md`。週三集同一時間先跑：

   ```bash
   node tools/prepare-industry-map-week.mjs --status --episode ep<N>
   ```

   首次尚無總表才跑 `--prepare --episode ep<N> --write`；同集資料更新後再跑一次同指令 refresh SHA。它只維護固定的 `data/industry-map-series-state.json`，不另建週報或複製六鏈資料。前一個週三尚未用 published actual transcript finalize 時，不得猜進度或跳鏈。
2. 上游規劃、研究交接與下游寫稿分工，完整遵守 `cowork-workflow.md` 與 `editorial-method.md` 現行契約，不從本 skill 推導另一套責任。原件範圍含前 1–2 集實際逐字稿、上個同型集與本次來源。
3. 選完 `ep<N>/editorial-thesis.md` 後，公開寫作 lane 再完整讀 `audience-and-tone.md`、`voice-profile-奎叔.md`、`EPISODE-PLAYBOOK.md`、`ep-planning-checklist.md` 與 `production-guideline.md`。
4. 圖卡再讀 `card-format-system.md`；短影音再讀 `short-video-tagging.md`；單純音檔診斷／剪輯保留原始母帶，先唯讀驗證。
5. repo canonical 與外部／全域 skill 衝突時，repo canonical 贏。不得使用過時的四段節目模板。

## 錄音與發佈是兩條 lane

錄音前先整理舊主張：週三只做中場更新、不計分結案，週五才逐條正式開獎。標題敘述、圖卡、shorts、完整排名、逐字稿、visual signoff、音檔綁定與 handoff 都不得倒灌成錄音 blocker。

T−1 依 `EPISODE-PLAYBOOK.md §P4` 核對 registry，同時開始廣搜事件、法說、上下游與前次公開主張。Friday 的開獎裁決仍先補齊，但不拿九檔追蹤清單當新選題母體。

```bash
# Friday 的 recording lane 只結算舊主張；packet 已帶正式結算就不重算。先 --plan 看會跑什麼
node tools/run-slot.mjs --episode ep<N> --lane recording \
  --week <交易週任一日> --baseline <上週五 ISO> --end <本集交易日 ISO> --plan
```

## 週三產業地圖與固定口播順序

週三錄前跑 `node tools/prepare-industry-map-week.mjs --check --episode ep<N>`（`check-recording-ready.mjs` 也會自動呼叫）：本週 market／sector 動能、觀點維持或修正、下一個 checkpoint、失效條件與 draft anchor 任一缺漏都會 BLOCK；Friday 不套用。錄後只有 registry 已驗為 `published`，且 actual transcript 找得到指定口播 anchor，才可用同一支工具 `--finalize --outcome covered` 推進下一條鏈。

產業地圖不能吃掉週三固定單元。口播順序固定為：第一段「大盤週報＋本週族群榜」、第二段「每週對帳單＋本週主題」、第三段「持倉動作」；錄音 gate 只驗口播責任，不拿尚未完成的 release 圖卡阻擋錄音。

第一段篇幅、盤勢原因、下週情境與數據使用，依 `editorial-method.md`〈第一段：市場劇本，不是進度條〉。本 skill 不另設秒數預設；勿沿用舊的 30–45 秒壓縮規則省略盤因與下週看法。

內容先找一個可反駁主張，再讓事件、前次判斷、產業鏈與下週 checkpoint 服務它。只是背景的內容不展開；圖卡與 companion carousel 的頁數與 role lock 仍依原 canonical。

## 主張選完後的 audience/tone preflight

獨立研究 memo 與 thesis 選擇不需 audience brief，也不受它預選答案。主張已寫入 `ep<N>/editorial-thesis.md` 後，任何公開稿、出卡、挑短影音或派公開成品 reviewer 前，才建 `ep<N>/audience-brief.json`：

```bash
node tools/check-audience-tone.mjs ep<N> --init-brief   # 只在檔案不存在時；拒絕覆寫
# 填完 audience-and-tone.md §11 的內容與條件題
```

Brief 是把已選主張翻成聽眾能跟上的編輯合約，不是研究發散工具；它不得把 thesis 的具名標的、資金替代或失效條件講軟。錄前 `check-recording-ready.mjs` 只驗它是有效 object 且晚於 thesis；會掃圖卡／shorts 的完整 audience checker 留到 final handoff。

首選 Herdr helper（`hc run --bg … codex --sandbox read-only`），launch-codex.sh 留作 Herdr 不可用時的備援。

研究派工附原始來源範圍與 `editorial-method.md`，不附對方結論。主張選完後的寫稿／review brief 才附 `editorial-thesis.md` 與 `audience-brief.json`。

## 圖卡不是另一份受眾真相

- 每組卡先回答 brief 的主角、衝突、股票／財務 payoff 與 next checkpoint，再決定版型。
- 只要 `planned_outputs` 含 `carousel`，`carousel_scopes[]` 必須逐一覆蓋每個 current 最上層系列目錄，明文選 `audience_binding: "episode"` 或 `"override"`；實際已有 HTML／HTM／PNG／JPG 卡面卻漏寫 `planned_outputs: carousel` 也直接 BLOCK。缺一組不得把忘填當成沿用，carousel 也不得散在 episode root。override 的四欄逐欄都要非空且與 episode 層實質不同；`audience_version`、`primary_entry_state`、`canonical_refs` 永遠留在 episode 層。
- 每次都讀 `card-format-system.md`，並以 1080 原圖和 240px 縮圖實看；末頁深色、固定系列頁序與 color rhythm 依該檔 live gate。
- `card-process-receipt.json` 每個 scope 都必須 audit `audience-and-tone.md`、`voice-profile-奎叔.md`、`card-format-system.md` 與本集 `audience-brief.json`，並填 `CARD-AUD-01` 與 `CARD-COVER-02`。後者要逐字留下 current 主標、具體錨點、觀眾問題與被淘汰的平淡候選；只跑 renderer／linter 或只列 reviewer 名字，不算文案或風格審核。

## Final exit

公開稿與卡都定版後建立一次簽核範本：

```bash
node tools/check-audience-tone.mjs ep<N> --init-signoff
# 兩名 reviewer 依 tools/audience-tone-review.template.md 各寫 initial 原文
# 互讀對方 frozen initial SHA，再各寫 Concede／Refute／具名 sign-off
# 填每個 gate 的 finding 與 current artifact 內找得到的 quote anchor
node tools/check-audience-tone.mjs ep<N> --phase handoff
```

這關會綁 `audience-brief.json`、`draft.md`、`title-and-description.md`、最終逐字稿／SRT、caption、shorts 與所有 HTML，也會解析 `recording-binding.json` 重算本集音檔與 draft／title SHA。任一檔或音檔改動，簽核立即失效。只在 JSON 填兩個名字不算互審；initial/cross-review 必須是帶 current `REVIEW_SUBJECT_SHA256` 的獨立原文，且 `Concede`／`Refute` 不得空白。接著仍要跑 `EPISODE-PLAYBOOK.md §9` 與 `handoff-gate.md` 的其他資料、視覺、音檔與交付 gate。

不得把「schema PASS」說成文案自然。只有兩位 reviewer 都看過 current 成品、逐項留下可核 anchors，才可說 audience/tone review 完成。
