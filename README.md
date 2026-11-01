# 韭菜之聲 Podcast

此 repo 在 `/home/chenkuichen/app/jcv-podcast` 獨立運行。節目入口與規範：[podcast/INDEX.md](podcast/INDEX.md)、[podcast/cowork-workflow.md](podcast/cowork-workflow.md)。

2026-10-07 本人指定今天先在 `jcv-code-dev` 暫時運行，正式 VM 接線之後處理。原本 `app/test/docs/self-media` 的稿件與工作樹保留。新 repo 含 P3 原件與必要 P5 模組，沒有 lecture／research repo 全量複製。

P1 行情治理、追蹤池及 P2 模型 launcher 暫時由 `.podcast-local.json` 的絕對 workspaceRoot 呼叫；envFile 指向主機既有入口。沒有設定時明確失敗。憑證、host config、模型、.venv、job state 與通知回執不進 git。

今天啟用收料、author、錄音前檢、行情刷新與截止備援。排程時間由原 plist 轉為 systemd user timer；錄音 gate、兩方互審及交易事實確認維持原工具。圖卡排程 2026-10-07 19:52 加開（本人裁示 R060：圖卡改在 VM 做；正式 VM／Mac 接線仍另案，此臨時 runtime 已於 2026-10-08 00:00 停用）；研究主線及 release 排程保留範本，今天未啟用。每個製作 child 都先核對 source manifest、lane 白名單與當日日期；過了 2026-10-07 就停止啟動製作。公開上架仍須本人當次授權。

查看排程：

```bash
systemctl --user list-timers 'jcv-podcast-today-*' --all
```

查看錄音前檢：

```bash
cat podcast/data/recording-preflight/ep61/latest.json
cat podcast/data/vm-runtime/recording-preflight/latest.json
```

`COMMAND_COMPLETED` 只證明該次 child exit 0。可否錄音看完整當版錄音 gate 與稿件；Notion／Telegram 看各自回執，不能用 timer active 或舊成功代替。今天持倉確認與完整稿未收到之前不稱 READY。

停用今天的排程：

```bash
systemctl --user disable --now jcv-podcast-today-postclose.timer jcv-podcast-today-author.timer jcv-podcast-today-recording-preflight.timer jcv-podcast-today-recording-refresh.timer jcv-podcast-today-recording-deadline.timer
```

排程 log 和終端回執放 `podcast/data/vm-runtime/`，製作原工具的回執仍在各自 `data/*-jobs/` 與 `.tmp/post-close/`。不要刪鎖檔搶鎖，不把這些目錄當可任意清理的 cache。

本 repo 的 `systemd --user` 路徑限制在此主機實測沒有作用；source manifest 是偵測原件變動的證據，不是 OS 權限隔離。正式 VM 的狀態、唯一 writer 與認證對接另行驗收。

2026-10-08 舊資料校正仍驗原 self-media 的 Git 提交；這台開發 VM 已將原 39 個分支的歷史納入本 repo 的本機 `refs/migration/source-history/` 並內化 Git objects，原 84e7 baseline 與 `git fsck --full` 通過，已解除 alternates。完整舊工作樹、未提交資料與 P5 原件保全在 `/home/chenkuichen/app/.retired/20261008/self-media`，不再從舊 app/test 製作。此本機歷史已於 2026-10-15 打包上傳到 GitHub Release `p3-backup-history-20261015`（bundle＋refs＋SHA256SUMS）；正式 VM 對接時仍須提供可信歷史或可攜原件證據，不能略過校正 gate。

語音引擎保留原 CLI，可用 `.venv/bin/python podcast/tools/transcribe.py <音檔> [model]`；沒有收到錄音前不虛構逐字稿。首次 Whisper 模型取得及真实錄音品質另留收據。

已固定本機 ASR 的 Python 相依套件，安裝使用 `.venv/bin/pip install -r requirements-transcription.lock`。實跑發現 PyAV 19 與保留的 faster-whisper 入口不相容，已鎖定通過真 WAV 解码的版本；不只驗 import。large-v3 已在這台 VM 下載、載入並跑完一秒靜音 witness；這只證明模型入口可用，實際錄音逐字稿品質另驗。

2026-11-02 G15：cards／mainline-preflight 的 timer、plist 與觸發入口已從 repo 移除；release 接手官方日曆與唯讀欠卡巡查，新 app 週使用事前 route 宣告與 raw scan。歷史 issuance／settlement 與 R075 入帳驗證保留。正式機刪除／部署另由 Claude 排程。
