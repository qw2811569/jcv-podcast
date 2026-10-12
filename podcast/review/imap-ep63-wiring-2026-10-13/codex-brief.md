# Codex 任務：IMAP packet 接進週三製作流程（EP63，2026-10-14(Wed)）

工作目錄 `/home/chenkuichen/app/jcv-podcast`（P3 主線 `migration/podcast-standalone-20261007`，HEAD `a274255`）。開工先跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check`，非 PASS 就停。主工作樹有他人 dirty 檔（AGENTS.md、CLAUDE.md、README.md、podcast/data/*、每週對帳單、產業地圖 generated 檔）：不要動、不要 commit 它們。

## 授權

本人裁示 IMAP-R015（P4 帳本 `/home/chenkuichen/app/jcv-courses/lecture/新手投資講座/industry-map/research/decisions/owner-rulings.jsonl` 第 15 行，原話「2.要用」）：2026-10-14(Wed) Podcast 使用產業地圖；錄音日收盤、全閘門通過的當日 packet（critical-early 早版可用，正式早版排程 15:10／15:40／16:10／16:40）於 17:15 錄音前刷新取得並凍結，research／writing／consumed 綁同一 SHA；未取得合格當日 packet 就明報延後排名主張，不用週二包冒充、不手算。P3 接線，P4 支援。

## 要做

1. 審 `feat/imap-packet-consumer`（f75af97，worktree `/home/chenkuichen/app/jcv-podcast.worktrees/imap-packet-consumer`）後合入主線（merge 或 cherry-pick，你決定）。照 `docs/imap/README.md`〈jcv-podcast-17 的具體接線〉第 2–5 步接線：
   - `run-cowork-handoff.mjs` 週三 research 段：`prepare-shared-research.mjs` 之後、`build-cowork-brief.mjs --write` 之前插 `prepare-industry-map.mjs --episode <EP> --mode freeze --expected-date <registry.air_date>`；exit 2 時明報延後 IMAP 排名主張，研究與主筆照常、不讀 latest cache 補缺。
   - `build-cowork-brief.mjs`：週三新集加 role `industry_map_packet`（`<ep>/cowork/industry-map-packet.json`），兩 phase 綁同一 SHA，驗 schema／市場日＝air_date／freeze receipt；brief payload 寫明只用 packet 機械評分，editorial recheck 保留。
   - `check-cowork-brief.mjs`／staged checker 同步；`industry-map-consumed.json` 消費標記與 importer 同一把 lock。
   - 生效範圍：EP63 起的週三集（以 registry 集數／星期判斷），舊集與週五不受影響。
2. 時序：README 寫「producer 19:30」是舊排程；現行 P4 早版 15:10／15:40／16:10／16:40。對齊 P3 週三 recording-refresh（17:15）：17:15 前已有當日 critical-early 合格 packet 就 freeze；沒有就照契約延後排名主張。把你採用的時點與 P3 現有 lane 的關係寫清楚。
3. 先 red 再 green；測試只用隔離 fixture／假 reader（README 的限制），不連正式機。`npm run -s test:podcast-runtime`（現 1584）與 `cd podcast && python3 -m unittest discover -s tests`（214）全過；新 runtime 檔列 pin 清單。
4. 唯讀實測：用真 reader 跑一次 `--mode prefetch`（不 freeze 真集），回報 10/13 當下 latest 的 releaseId、市場日、status，以及 critical-early 版本能否被 consumer 的 status gate 接受（若 consumer 只收全閘門晚版，指出要改哪裡，等 P4 確認再改）。

## 交回

`podcast/review/imap-ep63-wiring-2026-10-13/delivery.md`：合併方式、改動檔、週三時序、延後行為、測試數字、pin 清單、真 reader 實測結果、需要 P4 回答的問題。停在待 Claude 審，**不 commit／push**。

## 禁止

不啟用任何 timer、不建 EP63 registry entry、不寫 Notion、不發 Telegram、不叫付費模型輪次、不部署；不碰正式機（真 reader 唯讀 SSH 除外）、P1／P2／P4 checkout；不改 packet 格式或分數。
