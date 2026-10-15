# P3（jcv-podcast）從 GitHub 復原手冊

- 建立：2026-10-15(Thu)，依本人指示「記住所有repo該怎麼備份或運用github就運用，不然到時候我vm額度沒了，要切換帳號就沒東西可以復原」。
- 原則：能復原的東西都放 GitHub 私有 repo `qw2811569/jcv-podcast`。秘密一律不放 GitHub，本檔只記秘密放在哪、怎麼重新取得。
- 維護：新增 repo 外的排程、設定、資料位置或 Release 時，同一個 PR 更新本檔。正式機一節由切換負責的對話補。

## 1. 在 GitHub 上的東西

| 內容 | 位置 |
| --- | --- |
| 節目程式、規範、各集稿件與收據、本人裁示、產業地圖 | 主線 `migration/podcast-standalone-20261007`（repo 預設分支） |
| 開發機主工作樹 2026-10-15 未提交內容的快照（EP61–63 各集檔、ledger、逐字稿等） | 分支 `backup/p3-dev-snapshot-20261015`（`c99698e`）。只是暫存；這些檔走 PR 進主線後就可以刪 |
| 上架音檔 EP60–EP63（Firstory 原檔，不是錄音母帶） | Release `p3-backup-audio-ep61-ep63`，附 `SHA256SUMS`；每集來源見 `podcast/ep<N>/published-audio-source.json` |
| 開發機 gitignore 掉的本機資料：`podcast/data/raw`（原始來源 PDF／JSON）、`data/*-jobs`、`data/vm-runtime`、`data/recording-preflight`、`data/notion-sync-state.json`、`.cache/official` | Release `p3-backup-runtime-20261015`，附 `*.filelist` 與 `SHA256SUMS` |
| 舊 self-media 的 39 個分支歷史（本機 `refs/migration/source-history/*`，其中 21 個分支的 tip 不在 `jcv-self-media` 的 GitHub 上） | Release `p3-backup-history-20261015` 的 git bundle |
| 舊 self-media repo 本身 | `qw2811569/jcv-self-media`（27 個分支） |
| 開發機當日臨時排程的 systemd user units | `deploy/systemd-user/` |
| 正式機 systemd user units | `deploy/systemd-user-formal/` |
| `.podcast-local.json` 正式機範本 | `deploy/podcast-local.production.example.json` |
| 排程原件封條（每個 lane 啟動前核對的檔案 SHA 清單） | `deploy/vm-runtime-manifest.json` |
| ASR Python 相依版本、卡片字型 | `requirements-transcription.lock`、`podcast/vendor/fonts/` |
| GitHub hosted CI | `.github/workflows/podcast-ci.yml` |
| Claude 在 P3 的記憶檔（工作偏好、踩過的坑） | `docs/ai-memory/claude-p3/`（2026-10-15 複本；原檔在 `~/.claude/projects/-home-chenkuichen-app-jcv-podcast/memory/`） |

## 2. 不在 GitHub、但復原要知道的

| 內容 | 現在位置 | 怎麼復原 |
| --- | --- | --- |
| 主機設定 `.podcast-local.json` | repo 根目錄（gitignore） | 照第 3 節的欄位重寫。這個檔的 SHA 會被封條核對，改了要一起重算 pin |
| 排程 pin（drop-in） | `~/.config/systemd/user/jcv-podcast-today@.service.d/runtime-pin.conf` | 內容是 `Environment=PODCAST_VM_MANIFEST_SHA256=<sha256sum deploy/vm-runtime-manifest.json>`。正式機另有 `PODCAST_VM_CONFIG_SHA256`（`.podcast-local.json` 的 SHA），見第 5 節 |
| FinMind、Telegram 等秘密 | P1 的 `/home/chenkuichen/app/test/.env.local`（`.podcast-local.json` 的 `envFile` 指向它）；P3 會讀的鍵：`FINMIND_TOKEN`、`TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`、`TELEGRAM_ALERT_ENABLED`、`ANTHROPIC_VM_KEY_FALLBACK` | FinMind 由本人帳號重新取 token；Telegram 用原 bot 的 token（BotFather 可重發）與本人 chat id。不放 GitHub |
| Notion 憑證 | `~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`；或環境變數 `NOTION_TOKEN`（`podcast/tools/sync-transcript-to-notion.mjs` 兩者擇一） | 在 Notion 的 integration 設定頁重新取 internal integration token，並把 integration 重新連到節目頁所在的資料庫 |
| Claude Code、Codex、gh 登入 | `~/.claude/`、`~/.codex/`、`~/.config/gh/` | 各自重新登入；不搬 OAuth 檔 |
| ASR 模型 faster-whisper large-v3（約 2.9 GiB） | `~/.cache/huggingface/` | 第一次轉錄時自動下載 |
| Python 環境 | repo 根目錄 `.venv/` | `python3 -m venv .venv && .venv/bin/pip install -r requirements-transcription.lock` |
| 模型 launcher、追蹤池、行情治理 | P1 checkout（`.podcast-local.json` 的 `workspaceRoot`，現為 `/home/chenkuichen/app/test`） | 先依 P1 自己的復原方式還原 P1，P3 只經這個路徑呼叫 |
| 舊 self-media 工作樹的未提交內容（約 1.5 GB） | 開發機 `/home/chenkuichen/app/.retired/20261008/self-media` | 尚未備份。內含 `lecture/新手投資講座`（約 909 MB，屬課程）、`stock-reports/2026-09-15-wave-candidates`（約 363 MB，屬研究）與舊 podcast 檔（約 250 MB，多數已搬進本 repo）。由各自 owner 決定是否放 Release |
| 正式切換的工作紀錄與本人登入步驟 | `podcast/review/formal-cutover-2026-10-15/`（2026-10-15 尚未進 git） | 切換完成後由切換負責的對話 commit 進主線 |

## 3. `.podcast-local.json` 欄位

| 欄位 | 用途 |
| --- | --- |
| `mode` | `temporary-development-vm`（開發機當日臨時排程）或 `production-vm`（正式機） |
| `workspaceRoot` | P1 checkout 的絕對路徑，給模型 launcher 與追蹤池用 |
| `envFile` | 秘密 env 檔的絕對路徑（權限 600） |
| `writerHost` | 只有 `production-vm` 用：唯一可以製作的主機短名 |
| `temporaryRuntimeDate` | 只有臨時模式用：排程只在這一天（Asia/Taipei）啟動 |
| `enabledLanes` | 開哪些排程，例如 `postclose`、`author`、`recording-preflight`、`recording-refresh`、`recording-deadline`、`cards` |

開發機臨時排程要本人授權才開：改這個檔之後，`deploy/vm-runtime-manifest.json` 的 `configuration_sha256` 要等於新檔的 SHA，再重算第 2 節的 manifest pin。開了以後當天不要改封條內的檔（`podcast/tools/**`、`deploy/**`、`package*.json`、`podcast/vendor/fonts`），否則所有 lane 會報 `VM_RUNTIME_SOURCE_CHANGED` 停擺。

## 4. 換新機器或新帳號時

1. 還原 P1（模型 launcher 與追蹤池在那裡）。
2. `gh repo clone qw2811569/jcv-podcast`，然後 `npm ci`、`npm run install:browsers`，再照第 2 節建 `.venv`。
3. 下載 Release 並核對：

   ```bash
   gh release download p3-backup-runtime-20261015 --repo qw2811569/jcv-podcast --dir /tmp/p3-runtime
   (cd /tmp/p3-runtime && sha256sum -c SHA256SUMS)
   tar -xzf /tmp/p3-runtime/p3-raw-sources-20261015.tar.gz -C podcast
   tar -xzf /tmp/p3-runtime/p3-runtime-state-20261015.tar.gz -C podcast
   gh release download p3-backup-audio-ep61-ep63 --repo qw2811569/jcv-podcast --dir /tmp/p3-audio
   (cd /tmp/p3-audio && sha256sum -c SHA256SUMS)   # 再把 ep<N>-firstory.mp3 放回 podcast/ep<N>/published-audio/
   ```

4. 需要舊 self-media 歷史時：

   ```bash
   gh release download p3-backup-history-20261015 --repo qw2811569/jcv-podcast --dir /tmp/p3-history
   git bundle verify /tmp/p3-history/p3-self-media-source-history-20261015.bundle
   git fetch /tmp/p3-history/p3-self-media-source-history-20261015.bundle 'refs/migration/source-history/*:refs/migration/source-history/*'
   ```

5. 秘密與登入：照第 2 節重新取得、放回原位置。
6. 排程：從 `deploy/systemd-user/`（開發機臨時）或 `deploy/systemd-user-formal/`（正式機）複製到 `~/.config/systemd/user/`，寫 `.podcast-local.json` 與 pin，`systemctl --user daemon-reload` 後只開本人同意的 timer。
7. 核對：`npm test`；排程主機另跑 `node podcast/tools/run-temporary-vm-lane.mjs --verify-only <lane>`（正式機加 `--mode production-vm`），只檢查封條與 pin，不會啟動製作。

## 5. 正式機（jcv-dev）

待正式切換完成後，由負責切換的對話補：正式機 `.podcast-local.json` 的鍵、`jcv-podcast@.service` 與十條 timer、兩個 pin 的重算方式、`~/.config/jcv-podcast/runtime.env` 的位置與鍵名、Codex Notion MCP 的重設、Claude／Codex 重新登入步驟、state 搬移與 SHA 核對方法。切換前這些還會變，所以先不寫死。

## 6. 平常怎麼備份

- 每個工作段落結束就 commit＋push。文件與本人裁示走 PR 進主線。暫時不能動主線時（例如當日臨時排程封條期間），先推到 `backup/...` 分支，事後再整理進主線。
- 大檔（上架音檔、部署包、驗收證據、本機 runtime 資料）放 Release，附 `SHA256SUMS`，不塞進 git 歷史。
- 上傳 Release 前先比對秘密：拿 env 檔與 Notion 憑證的實際值逐檔比對，命中就不上傳；結果只記「命中幾筆」，不印值。
- 每週錄完一集後，補上該集上架音檔，並重打一份 runtime 資料的 Release（tag 用當天日期）。
