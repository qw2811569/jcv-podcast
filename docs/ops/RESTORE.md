# P3（jcv-podcast）從 GitHub 復原手冊

- 建立：2026-10-15(Thu)，依本人指示「記住所有repo該怎麼備份或運用github就運用，不然到時候我vm額度沒了，要切換帳號就沒東西可以復原」。
- 原則：能復原的東西都放 GitHub 私有 repo `qw2811569/jcv-podcast`。秘密一律不放 GitHub，本檔只記秘密放在哪、怎麼重新取得。音檔不備份（本人 2026-10-15「音檔不用備份上去吧」），需要時從 Firstory 重新下載。
- 維護：新增 repo 外的排程、設定、資料位置或 Release 時，同一個 PR 更新本檔。
- 現況：開發機的復原步驟已寫齊；正式機（第 6 節）待正式切換完成後補，在那之前本檔還不是完整的正式機復原流程。
- 共用環境（VM、GCP project、帳號、各 repo 分工）不在本檔，以 `~/.config/jcv-development/AI_CONTEXT.md` 為準，並跑 `python3 ~/.config/jcv-development/shared-context.py check`。

## 1. 在 GitHub 上的東西

| 內容 | 位置 |
| --- | --- |
| 節目程式、規範、各集稿件與收據、本人裁示、產業地圖 | 主線 `migration/podcast-standalone-20261007`（repo 預設分支） |
| 開發機主工作樹 2026-10-15 還沒進主線的檔（EP61–63 各集檔、ledger、逐字稿等） | 分支 `backup/p3-dev-snapshot-20261015`（`c99698e`）。它的程式比主線舊，只拿來取回節目檔，見第 4 節步驟 3。這些檔走 PR 進主線後，這個分支就可以刪 |
| 開發機 gitignore 掉的本機資料：`podcast/data/raw`（原始來源 PDF／JSON）、`podcast/data/*-jobs`、`podcast/data/vm-runtime`、`podcast/data/recording-preflight`、`podcast/data/production-notify`、`podcast/data/notion-sync-state.json`、`podcast/.cache/official` | Release `p3-backup-runtime-20261015`，附 `*.filelist` 與 `SHA256SUMS`。不含音檔 |
| 舊 self-media 的 39 個分支歷史（開發機本機 `refs/migration/source-history/*`；其中 21 個分支的最新 commit 不在 `jcv-self-media` 的 GitHub 上） | Release `p3-backup-history-20261015`：git bundle（一個檔裝全部歷史）＋ref 清單＋`SHA256SUMS` |
| EP60–EP63 上架音檔 | Release `p3-backup-audio-ep61-ep63`，是本人說「不用備份」之前上傳的；之後不再新增。復原不需要它 |
| 舊 self-media repo 本身 | `qw2811569/jcv-self-media` |
| 排程的 systemd user 範本：開發機當日臨時排程／正式機 | `deploy/systemd-user/`／`deploy/systemd-user-formal/` |
| 正式機 `.podcast-local.json` 範本 | `deploy/podcast-local.production.example.json` |
| 排程封條：`manifest.files` 列出的每個檔案的 SHA256，排程每次啟動前逐檔核對 | `deploy/vm-runtime-manifest.json` |
| ASR 的 Python 相依版本、卡片字型 | `requirements-transcription.lock`、`podcast/vendor/fonts/` |
| GitHub hosted CI | `.github/workflows/podcast-ci.yml` |
| Claude 在 P3 的記憶檔 | `docs/ai-memory/claude-p3/`。這是 2026-10-15 的經驗複本，裡面的「待實作」「上限」「先問本人」等是當時狀態；與現行程式、repo 規則或本人最新指示衝突時，以後者為準 |

## 2. 不在 GitHub、但復原要知道的

秘密一律由本人或原發行者重新取得，不從舊機器複製 OAuth 檔或私鑰。

| 內容 | 現在位置 | 怎麼復原 |
| --- | --- | --- |
| 主機設定 `.podcast-local.json` | repo 根目錄（gitignore） | 照第 3 節的欄位重寫 |
| 排程 pin（systemd drop-in，固定「預期的 SHA256」） | 開發機：`~/.config/systemd/user/jcv-podcast-today@.service.d/runtime-pin.conf`；正式機：`~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf` | 見第 5 節 |
| FinMind token、模型備援 key | `.podcast-local.json` 的 `envFile` 指向的 env 檔（開發機為 P1 的 `/home/chenkuichen/app/test/.env.local`，權限 600）；P3 讀的鍵：`FINMIND_TOKEN`、`ANTHROPIC_VM_KEY_FALLBACK`。環境變數 `PODCAST_ENV_FILE` 會蓋過 `envFile` | FinMind 由本人帳號重新取 token |
| Telegram 通知 | 是否啟用看 `podcast/data/production-notify/telegram-channel.json`：`{"enabled":true,"env_file":"<新主機自己的 env 絕對路徑>"}`；檔案不存在就不送。憑證從該 `env_file` 讀 `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`（不是 `.podcast-local.json` 的 `envFile`）。環境變數 `PODCAST_DISABLE_TELEGRAM_ALERT=1` 會整個停用 | 原 bot 的 token 由 BotFather 重發，chat id 用本人的。runtime Release 裡的舊旗標檔指向舊路徑，還原後要改成新主機的路徑 |
| Notion 憑證 | `podcast/tools/sync-transcript-to-notion.mjs` 依序找：環境變數 `NOTION_TOKEN`（token 本身）、環境變數 `OPENAPI_MCP_HEADERS`、`~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`（JSON，`{"Authorization":"Bearer <token>","Notion-Version":"..."}`） | 在 Notion 的 integration 設定頁重新取 internal integration token，並把 integration 重新連到節目頁所在的資料庫 |
| 產業地圖讀取（每週三從正式機拿 IMAP packet） | 私鑰 `~/.ssh/jcv-imap-reader`、host key `~/.ssh/google_compute_known_hosts`；連 `jcv-imap-reader@34.80.207.76`，`HostKeyAlias=compute.6713727124463636319`（寫死在 `podcast/tools/prepare-industry-map.mjs` 的 `sshReader`） | 新機器自己產生金鑰，請正式機上部署 IMAP reader 的負責人（P4／O1）把新公鑰加入唯讀 reader；host key 用 `gcloud compute ssh` 或主控台等可信管道核對後寫進 known_hosts，不關 `StrictHostKeyChecking`。正式機換 IP 或重建時，程式裡的 IP 與 alias 要另開 PR 更新 |
| 官方資料代取（備援，非每次必要） | `podcast/tools/lib/official-vm-transport.mjs` 用 `/usr/bin/ssh jcv-dev` 在正式機上代抓 TPEx；`PODCAST_OFFICIAL_TRANSPORT=jcv-dev` 才會走這條 | 需要時在 `~/.ssh/config` 設好 `jcv-dev` 主機別名，且遠端有 node |
| Claude Code、Codex、gh 登入 | `~/.claude/`、`~/.codex/`、`~/.config/gh/` | 各自重新登入 |
| ASR 模型 faster-whisper large-v3（約 2.9 GiB） | `~/.cache/huggingface/` | 第一次轉錄時自動下載 |
| 模型 launcher、追蹤池、FinMind 額度控管 | P1 checkout（`.podcast-local.json` 的 `workspaceRoot`，開發機為 `/home/chenkuichen/app/test`；環境變數 `PODCAST_WORKSPACE_ROOT` 會蓋過它） | 先依 P1 自己的復原方式還原 P1 |
| 舊 raw 備份到 Google Drive（`podcast/tools/backup-raw.mjs`，用 rclone） | rclone 設定在 `~/.config/rclone/`（`PODCAST_RAW_REMOTE` 可改 remote） | 選用。GitHub 的 runtime Release 已涵蓋 `data/raw`；要續用 Drive 才重跑 `rclone config` 授權 |
| 舊 self-media 工作樹的未提交內容（約 1.5 GB） | 開發機 `/home/chenkuichen/app/.retired/20261008/self-media` | 尚未備份。內含 `lecture/新手投資講座`（約 909 MB，屬課程）、`stock-reports/2026-09-15-wave-candidates`（約 363 MB，屬研究）與舊 podcast 檔（約 250 MB，多數已搬進本 repo），由各自 owner 決定是否備份 |
| 正式切換的工作紀錄與本人登入步驟 | `podcast/review/formal-cutover-2026-10-15/`（2026-10-15 還沒進 git） | 切換完成後由負責切換的對話 commit 進主線 |

## 3. `.podcast-local.json` 欄位

| 欄位 | 用途 |
| --- | --- |
| `mode` | `temporary-development-vm`（開發機當日臨時排程）或 `production-vm`（正式機）。要和 systemd unit 預期的模式一致 |
| `workspaceRoot` | P1 checkout 的絕對路徑 |
| `envFile` | 秘密 env 檔的絕對路徑（權限 600） |
| `writerHost` | 只有 `production-vm` 用：唯一可以製作的主機短名，要等於 `hostname` 的第一段 |
| `temporaryRuntimeDate` | 只有臨時模式用，`YYYY-MM-DD`：排程只在這一天（Asia/Taipei）啟動，過了回 `TEMPORARY_RUNTIME_EXPIRED` |
| `enabledLanes` | 開哪些排程工作（lane）：`postclose`、`author`、`recording-preflight`、`recording-refresh`、`recording-deadline`、`cards`、`mainline-preflight`、`mainline-deadline`、`biaotai-preview`、`release` |

開發機臨時排程要本人授權才開。開了之後當天不要改 `manifest.files` 列出的檔（主要是 `podcast/tools/**`、`deploy/**`、`package*.json`、`podcast/vendor/fonts`），否則排程啟動時會報 `VM_RUNTIME_SOURCE_CHANGED` 停擺；改 `.podcast-local.json` 會報 `VM_RUNTIME_CONFIG_CHANGED`，pin 不符會報 `VM_RUNTIME_MANIFEST_PIN_MISMATCH`。

## 4. 換新機器或新帳號時

已驗證的環境：Linux＋systemd user、Node 24.13.1（`package.json` 最低 22）、Python 3.12、git、gh。

1. 還原 P1（模型 launcher、追蹤池、FinMind 額度控管在那裡）。
2. 取 repo，之後所有指令都在 repo 根目錄跑：

   ```bash
   gh repo clone qw2811569/jcv-podcast
   cd jcv-podcast
   ```

3. 需要 2026-10-15 還沒進主線的節目檔時，留在主線上，只從快照分支取回指定目錄，不要整包切到快照（快照的程式比主線舊）：

   ```bash
   git fetch origin backup/p3-dev-snapshot-20261015
   git diff --stat HEAD origin/backup/p3-dev-snapshot-20261015 -- podcast/ep63   # 先看差異
   git checkout origin/backup/p3-dev-snapshot-20261015 -- podcast/ep61 podcast/ep62 podcast/ep63
   ```

4. 安裝：

   ```bash
   npm ci
   npm run install:browsers            # Chromium；缺系統函式庫時 sudo npx playwright install-deps chromium
   python3 -m venv .venv && .venv/bin/pip install -r requirements-transcription.lock
   ```

   做短影音另需 `ffmpeg`／`ffprobe`（路徑可用 `FFMPEG_BIN`／`FFPROBE_BIN` 指定）。轉逐字稿用 `.venv/bin/python podcast/tools/transcribe.py <音檔>`。

5. 還原本機資料並核對：

   ```bash
   gh release download p3-backup-runtime-20261015 --repo qw2811569/jcv-podcast --dir /tmp/p3-runtime
   (cd /tmp/p3-runtime && sha256sum -c SHA256SUMS)
   tar -xzf /tmp/p3-runtime/p3-raw-sources-20261015.tar.gz -C podcast
   tar -xzf /tmp/p3-runtime/p3-runtime-state-20261015.tar.gz -C podcast
   ```

   tar 裡的路徑從 `data/...`、`.cache/...` 開始，所以解到 `podcast/` 底下剛好回到原位。

6. 需要舊 self-media 歷史時：

   ```bash
   gh release download p3-backup-history-20261015 --repo qw2811569/jcv-podcast --dir /tmp/p3-history
   (cd /tmp/p3-history && sha256sum -c SHA256SUMS)
   git bundle verify /tmp/p3-history/p3-self-media-source-history-20261015.bundle
   git fetch /tmp/p3-history/p3-self-media-source-history-20261015.bundle 'refs/migration/source-history/*:refs/migration/source-history/*'
   ```

7. 秘密、登入、SSH 金鑰：照第 2 節重新取得，放回原位置。
8. 排程：照第 5 節安裝，只開本人同意的 timer。
9. 核對：
   - `npm run test:ci`：乾淨 clone 應該全過（CI 跑的就是這組）。
   - `npm test` 會用到沒進 git 的各集與 runtime 資料，乾淨 clone 不保證全過；失敗要逐項看是缺資料還是程式問題，不刪 gate。
   - 排程主機跑第 5 節的 `--verify-only`。

## 5. 安裝排程（systemd user）

範本裡寫死了開發機的路徑：`WorkingDirectory`、`ExecStart` 的 node 路徑（`/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`）、`PATH`、log 路徑（`podcast/data/vm-runtime/logs/`）。新主機路徑不同時，改的是複製到 `~/.config/systemd/user/` 的安裝複本；repo 裡的範本也在封條內，改範本要一起重封 manifest。

1. 準備目錄並複製：

   ```bash
   mkdir -p ~/.config/systemd/user podcast/data/vm-runtime/logs
   cp deploy/systemd-user-formal/* ~/.config/systemd/user/   # 正式機；開發機臨時排程改用 deploy/systemd-user/
   ```

2. 改安裝複本裡的路徑；開發機臨時排程另把 `jcv-podcast-today-expire.timer` 的 `OnCalendar` 改成授權日的隔天 00:00（範本裡是過期日期）。到期時停用的 timer 清單寫在 `jcv-podcast-today-expire.service`，它沒包含 `mainline-deadline`，要開那條就自己補進清單。
3. 寫 pin。`PODCAST_VM_MANIFEST_SHA256` 是 `deploy/vm-runtime-manifest.json` 整個檔的 SHA256；正式機另要 `PODCAST_VM_CONFIG_SHA256`，是 `.podcast-local.json` 的 SHA256。臨時模式不用設定檔 pin，改成先把 manifest 裡的 `configuration_sha256` 改成 `.podcast-local.json` 的 SHA256，再算 manifest pin。

   ```ini
   # ~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf（正式機）
   [Service]
   Environment=PODCAST_VM_MANIFEST_SHA256=<sha256>
   Environment=PODCAST_VM_CONFIG_SHA256=<sha256>
   ```

4. 讓使用者登出後排程照跑，再載入、開 timer：

   ```bash
   loginctl enable-linger "$USER"     # 確認：loginctl show-user "$USER" -p Linger
   systemctl --user daemon-reload
   systemctl --user enable --now jcv-podcast-author.timer   # 逐條列出本人同意的 timer
   systemctl --user list-timers 'jcv-podcast*' --all
   ```

5. 不啟動製作的檢查。drop-in 的環境變數不會進互動 shell，所以手動檢查時要自己帶 pin：

   ```bash
   PODCAST_VM_MANIFEST_SHA256="$(sha256sum deploy/vm-runtime-manifest.json | cut -d ' ' -f1)" \
   PODCAST_VM_CONFIG_SHA256="$(sha256sum .podcast-local.json | cut -d ' ' -f1)" \
   node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only author
   ```

   開發機臨時排程拿掉 `--mode production-vm` 與 `PODCAST_VM_CONFIG_SHA256`。它會檢查模式、`writerHost`、日期、`enabledLanes`、pin 與封條，不製作、不寫回執、不送通知。要看輸出是 `"ok":true`；臨時日期過期時輸出 `"ok":false` 但 exit code 仍是 0，不能只看指令有沒有成功。這裡是現算現比，只證明檔案彼此一致；排程用的是 drop-in 裡固定的值，兩者要相同。

## 6. 正式機（jcv-dev）

待正式切換完成後，由負責切換的對話補：正式機 `.podcast-local.json` 的鍵、`jcv-podcast@.service` 與十條 timer 的實際安裝、兩個 pin 的重算與驗收、`~/.config/jcv-podcast/runtime.env` 的位置與鍵名、Codex Notion MCP 的重設、Claude／Codex 重新登入步驟、state 搬移與 SHA 核對方法。

## 7. 平常怎麼備份

- 每個工作段落結束就 commit＋push。文件與本人裁示走 PR 進主線。暫時不能動主線時（例如當日臨時排程封條期間），先推到 `backup/...` 分支，事後再整理進主線。
- 大檔（部署包、驗收證據、本機 runtime 資料）放 Release，附 `SHA256SUMS`，不塞進 git 歷史。音檔不放。
- 上傳 Release 前先比對秘密：拿 env 檔與 Notion 憑證的實際值逐檔比對，命中就不上傳；結果只記命中幾筆，不印值。
- runtime 資料定期重打一份 Release（tag 用當天日期），新增後更新本檔第 1 節。
