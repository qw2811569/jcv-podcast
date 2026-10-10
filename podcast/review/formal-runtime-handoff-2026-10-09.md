# P3 Podcast 正式環境接線交接（2026-10-09）

給：共用環境主責（Codex）。本人 2026-10-09 原話：「今天製作完ep62，要趕快處理好正式環境」。環境 facts 以 `/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md` 為準；P3 領域規則以 `/home/chenkuichen/app/jcv-podcast/CLAUDE.md` 為準。

## 目標與期限

把 P3 的製作排程從開發 VM `jcv-code-dev` 的「當日臨時 runtime」，換成正式 VM `jcv-dev`（project `jcv-dev-joyce-20260605`）的常駐 runtime。

- 期限：2026-10-13(Tue) 18:00 台北前驗收完畢。下一集 EP63 是週三 10/14，T−1 收料排程從週二 18:30 開始。
- 今天 10/9 的 EP62 仍由開發 VM 跑完。開發 VM 的臨時 runtime 在 10/10 00:00 自動停用（`jcv-podcast-today-expire.timer`）。

## 不可做

- 驗收與本人明示切換之前，不在 jcv-dev 啟用任何製作 timer，也不寫 Notion、不發 Telegram、不叫付費模型輪次。
- 任何時刻只能有一台主機在製作（單一 writer）。切換順序是：開發 VM 停用、狀態搬完、正式機啟用。
- 憑證、OAuth、token 留在各主機自己的入口，不從開發 VM 複製。
- 不在 jcv-dev 跑測試套件或一般 build。驗收只用下列唯讀檢查。
- 不改 P1／P2 checkout。

## 現況（開發 VM，已實跑）

- Repo：`/home/chenkuichen/app/jcv-podcast`，GitHub `qw2811569/jcv-podcast`，分支 `migration/podcast-standalone-20261007`。
- 排程：`deploy/systemd-user/*.timer` 與 `jcv-podcast-today@.service`，入口是 `podcast/tools/run-temporary-vm-lane.mjs <lane>`。
  - 它會核對 `deploy/vm-runtime-manifest.json`。manifest 的 SHA 由 `~/.config/systemd/user/jcv-podcast-today@.service.d/runtime-pin.conf` 釘住；同時核對 `.podcast-local.json` 的 SHA 與 `enabledLanes`。
  - 它只允許 `temporaryRuntimeDate` 當天執行，是臨時設計。
- Lanes 與時刻：寫在各 timer 檔裡，含週二／四收料、週三／五 author、錄前三段、圖卡每 10 分、週五研究主線、表態預覽、release，以及週六研究主線截止補登。

## 正式機需要的能力（請逐項建立並留 native 收據）

1. Node v24.13.1（開發 VM 路徑 `~/.local/share/node-v24.13.1-linux-x64/bin/node`，service 檔寫死此路徑）。
2. Repo checkout：同一 commit，並保留本機 `refs/migration/source-history/*`（39 個 ref）。這批 ref 尚未上 GitHub；README 寫明正式機對接時要提供可信歷史或可攜原件證據。
3. Python venv：用於逐字稿 ASR，`.venv/bin/pip install -r requirements-transcription.lock`；faster-whisper large-v3 模型要能載入。
4. 圖卡出圖用的 Chrome／Chromium。Playwright 會依 `podcast/tools/lib/episode-artifacts.mjs` 的 Linux 路徑表找 `/usr/bin/google-chrome` 等。字型已 vendor 在 repo 內。
5. 模型 launcher：`.podcast-local.json` 的 `workspaceRoot` 指向 P1 `/home/chenkuichen/app/test`，使用其 `scripts/launch-claude.sh`、`launch-codex.sh`。正式機要有對應的 P1 部署或等價入口，由你決定並記錄。
6. 主機端登入（本人或主機入口處理）：
   - Claude CLI、Codex CLI 登入。
   - Codex 的 Notion MCP（P3 用 `codex mcp get notion --json` 取設定）。
   - Telegram 通知用的 env 檔（開發 VM 是 `/home/chenkuichen/app/test/.env.local`，含 `TELEGRAM_*`）。
7. `flock`、`systemd --user` lingering（使用者登出後排程照跑）。
8. repo 根目錄 `npm ci`（依 `package.json`／lockfile 裝 `parse5` 等依賴）。2026-10-11 R064 的週五輪播卡文案修訂驗證（`tools/lib/friday-copy-amendment.mjs`）在有修訂收據時會載入 `parse5`；圖卡 job、開獎凍結、交付檢查都會走到。

## 要搬的狀態（gitignore，不在 GitHub）

- `podcast/data/` 約 1.2G。含 `data/raw`（2,233 份 content-addressed 原件，檔名＝內容 SHA，可逐檔驗）、`data/*-jobs`、`data/production-notify`、`data/vm-runtime`。
- `.podcast-local.json`：正式機要用自己的版本（`mode`、`envFile`、`workspaceRoot` 依正式機改）。
- 要在開發 VM 停用之後才搬，搬完逐檔比對 SHA。

## P3 程式端（由 Claude 在 P3 repo 交付，與你並行）

正式 runtime 需要不受日期限制、而且綁定主機的 lane 入口：`.podcast-local.json` 指定唯一 writer 主機，hostname 不符就拒絕製作。預計週一前交付並重 pin manifest。你這邊先準備主機，不必等這項。

## 驗收（正式機上只跑唯讀檢查）

- `verifyRuntime`：用正式 pin 驗 manifest 與 config SHA。
- 唯讀狀態檢查：`run-podcast-author-job.mjs --check`、`run-podcast-delivery-job.mjs --check`、`run-podcast-card-job.mjs --check`、`run-research-mainline-job.mjs --check`、`run-podcast-release-job.mjs --check`、`prepare-research-mainline-calendar.mjs --check`。
- `check-vendored-validator.mjs --check`。
- ASR 用一秒靜音 witness 跑過入口。
- Chrome 用 Playwright launch 一次。
- Notion MCP 唯讀連線一次（只 search，不寫）。

## 交回

一份環境交接（已建項目、native 收據路徑、未完項目、切換步驟草案）。切換前要本人明示。
