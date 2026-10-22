# C1 portable operator（Codex Cloud 施工簡報）

## 範圍與執行環境

- 任務：只消除 `A2TransportTests.test_true_redactor_and_real_operator_event_path_with_fake_network` 在 clean checkout 的 `LOCAL_SOURCE_REPLAY_ONLY` skip；**未處理、也不宣稱解決 EP63 inventory case**。
- native `pwd`：`/workspace/jcv-podcast`；host：`1e7e50b38d29`；repo：`/workspace/jcv-podcast`。
- 起始 branch／HEAD／tree：`work`／`c8a4065a9acba85b0050dbe9b3899676d01c13f4`／`e8ccd8ff628b0dd5f5e3149003130861ed48fd90`。
- 這是 Cloud 私有 sandbox，不是 `jcv-code-dev`。沒有原主機 shared context，沒有操作 VM、GCP、Notion、Telegram、P2/P1 checkout、憑證、production lock/timer。
- 本環境沒有 MCP graph 工具；未聲稱查過 graph。已直接讀完整 test、`ep65-data-operator.py` 與實際承載 limits 的 `ep65-data-export.py`（checkout 不存在名為 `ep65-export-limits.py` 的檔案）。
- 可用 repo skill 為 `.agents/skills/podcast-episode/SKILL.md`；本次不是觸發該 skill 的 Podcast 製作／收尾工作。

## 原件與修正

- 修改前 source SHA256：test `12e4499b93bb6564a282a87e73685fa760a0da8142b84e0455c743acb6923b5b`；operator `553f080b2210b8a567bf7ddd37d125b67f8006f499867d2ca1050841fd8bc36f`；export/limits `a605867c13d44191e6e1546fbe918fc8eb11b02cd04dbae720447b05271b97be`。
- 依任務提供的 base64 原 bytes 建立受釘選 fixtures，沒有修改原件 bytes：
  - `remote-bridge-exec.mjs`：4777 bytes，SHA256 `deadf1ff0c3f0d53ea7a1476a287793dfd3e8db6b83f50442c3fe843439a6c8e`；來源說明為 `/home/chenkuichen/app/jcv-podcast/podcast/review/formal-cutover-2026-10-15/remote-bridge-exec.mjs`。
  - `redact-secrets.mjs`：4736 bytes，SHA256 `0c45c9afd50bf5246e48d9ddec6847c4d6836f41ae7dcd10c5af1a8f06598a6a`；來源說明為 `/home/chenkuichen/app/jcv-agent-bridge/agent-bridge-standalone/workers/redact-secrets.mjs`。
- test 先驗 bytes／SHA，再於私人 temp copy 注入假 credentials、DNS、fetch、WebSocket；operator 原本的 event accumulation、completion/exit marker 與 file/receipt writes 仍由真 operator code 執行，streaming 邊界仍由真 redactor code 執行。不讀 token、不碰網路。
- 新增 missing 與 one-byte drift 兩個 fail-closed negative assertions；不以外部環境決定 skip，也沒有加 skip、放寬 gate 或 timeout。

## RED 與 GREEN 證據

- RED（從起始 HEAD 匯出原 test 到私人 copy）：`python3 /tmp/c1-red/ep65-data-operator.test.py A2TransportTests.test_true_redactor_and_real_operator_event_path_with_fake_network`，exit 0，但 `Ran 1 test`、`OK (skipped=1)`；原因正是缺 hardcoded P3 operator／P2 redactor 時觸發 `LOCAL_SOURCE_REPLAY_ONLY`，所以 coverage 未執行。
- GREEN：`python3 podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-operator.test.py`，exit 0；`Ran 13 tests`、0 failure、0 error、0 skip。目標 replay 為 `ok`；73MB transport 計數為 143 files、80,740,352 source bytes、206 chunks、208 calls、823,900 max stdout bytes。
- clean private copy：先確認兩個 hardcoded `/home/chenkuichen/...` 原來源均不存在，再只複製 operator/test/export 與 fixtures 執行同一完整命令，exit 0；`Ran 13 tests`、0 failure、0 error、0 skip，同樣保留其餘 transport cases與上述計數。

## 邊界

未取得、未聲稱 native 原主機、真人、當日資料、錄音、發布、正式驗收或獨立跨模型審查證據。本交付只證明 Cloud clean-copy source/test coverage。
