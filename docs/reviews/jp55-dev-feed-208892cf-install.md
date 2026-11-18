# JP-55 開發機 drive-feed 安裝收據

開發機已換到含 JP-54 缺件照送的固定版本（release）`208892cf600f75b54ca24ec96a0882435cdc545a`，下次排程仍是 **2026-11-20（五）15:35 台北時間**。你不用操作；接著等自然執行的收據，才知道缺研究 brief 時是否真的送到。

drive-feed 是把可用材料送往 Drive 的程式；release 是固定版本的程式副本。這次只安裝開發機，沒有手動執行 feed，沒有操作正式機 jcv-dev、Drive 或 Notion。

## 授權與執行來源

- 依 JP-55 brief、本人 TOOL-20261118-tuesday-card-feed 授權及 `deploy/drive-feed-install.md`「釘版與安裝」。沿 `.tmp/jp55/plan.md` 的 U1 前置、U2 安裝、U3 讀回、U4 交付順序。
- worker 在指定 worktree 準備腳本；Assistant 依 brief 讀過後代跑 `bash .tmp/jp55/pre.sh`、`bash .tmp/jp55/go.sh`。下列主機安裝／systemd 收據屬 **Assistant 原生執行結果**，worker 讀回核對；不是 worker 沙箱直接部署。
- preflight：`2026-11-18T23:01:02.671967+08:00`；安裝驗收完成：`2026-11-18T23:16:19.979127+08:00`。
- physical cwd：`/home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-55-drive-feed-208892cf-11-20`；起始 HEAD、指定來源與當時本機 release 分支均為上述完整 SHA，起始 `git status --short --branch` 只有本票 branch、無修改。安裝時再次檢查 HEAD 及乾淨工作樹。
- live metadata：`instance/name=jcv-code-dev`、`project/project-id=serious-courage-498515-g0`。沒有 SSH 或接觸正式機。
- worker 的 `shared-context.py check` 因 `.shared-context.lock` 為 `Read-only file system` 而 exit 3。前置腳本由 Assistant 在外層重新取得 `PASS`，revision `139`，state SHA256 `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`；原件 `shared-context.txt`。

## 同版 CI 與本機檢查

CI 是 GitHub 自動檢查；本次未重送或重跑 workflow。以下兩項的 `head_sha` 都是 `208892cf600f75b54ca24ec96a0882435cdc545a`，且在安裝前完成：

| 檢查 | 結果 | 原件 |
| --- | --- | --- |
| `app-python313` | `completed` / `success` | [GitHub job](https://github.com/qw2811569/jcv-podcast/actions/runs/44323343687/job/134871001901) |
| `fast` | `completed` / `success` | [GitHub job](https://github.com/qw2811569/jcv-podcast/actions/runs/44323343687/job/134867899441) |

- worker 實跑 `env TMPDIR=/home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-55-drive-feed-208892cf-11-20/.tmp/jp55 PYTHONDONTWRITEBYTECODE=1 python3 -B podcast/tools/install-drive-feed.test.py`：`Ran 1 test in 1.658s`、`OK`、exit 0。這是安裝器既有測試，含 Git object 來源、安裝後載入、hash 漂移拒絕；不代表真實 feed 已送出材料。
- worker 對四支 Python 腳本做 AST 語法檢查，並以 `bash -n` 核對 `pre.sh`、`go.sh`、`back.sh`：通過。沒有修改或新增 repo 程式／測試。
- Assistant 實跑 `systemd-analyze --user verify` 兩個新 unit：exit 0；兩條 `ExecStartPre`（啟動前的 hash 檢查）在安裝前後各實跑一次，均 exit 0；沒有執行 `ExecStart`。
- 文件差異檢查以本票最後提交前的 `git diff --check` 為準；獨立審查與同 head 紀錄由 Herdr 的 reviewed／ready 管理。

## 安裝前後

unit 是 systemd 的服務設定檔；drop-in 是附加設定檔。前置與安裝前再次查核都沒有 in-flight（正在執行或排隊的 feed），`MainPID=0`、`ControlPID=0`。第一次前置誤把本票 Herdr scope 的名稱當成 feed；尚未安裝即停，後來把 unit／job 比對收窄至 `jcv-podcast-drive-feed` 開頭，原失敗收據保留在 `.tmp/jp55/receipt-20261118/`，未覆寫。

| 讀回項目 | 安裝前 | 安裝後 |
| --- | --- | --- |
| service release | `68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042` | `208892cf600f75b54ca24ec96a0882435cdc545a` |
| service enabled / active | `static` / `failed` | `static` / `failed` |
| service Result / ExecMainStatus | `exit-code` / `3` | `exit-code` / `3` |
| timer enabled / active | `enabled` / `active` | `enabled` / `active` |
| NextElapseUSecRealtime | `Fri 2026-11-20 15:35:00 CST` | `Fri 2026-11-20 15:35:00 CST` |
| LastTriggerUSec | `Wed 2026-11-18 15:35:00 CST` | `Wed 2026-11-18 15:35:00 CST` |
| drop-ins | 無 | `jcv-podcast-drive-feed.service.d/jp55-paths.conf` |

service 的舊失敗狀態保留，沒有 `reset-failed`，也沒有把安裝成功寫成 11/18 那輪成功。timer 仍按週三 15:35、週五 15:35 與 18:40、`Asia/Taipei`、`Persistent=false` 執行，timer 原 bytes 未變。

新版 unit 要求顯式外部路徑，依 runbook 第 60 行，以 `Environment=` 提供既有 `.podcast-local.json` 的兩個路徑：

```ini
[Service]
Environment="PODCAST_WORKSPACE_ROOT=/home/chenkuichen/app/test"
Environment="PODCAST_ENV_FILE=/home/chenkuichen/app/test/.env.local"
```

只確認既有路徑、檔案存在及 launcher 存在；沒有讀取環境檔內容、新增密鑰、搬憑證或改權限設定。新 unit 主檔仍逐 byte 等於 installer 輸出；路徑另放新 drop-in，回退可獨立移除。

安裝實際順序：installer 讀指定 SHA 的 Git objects 建新 pin 與全新 `units/`；語法與 hash 檢查；再次確認無執行中 feed 且 state／lock 未變；安裝兩份 unit 與路徑 drop-in；`daemon-reload`；`enable --now` **timer**；讀回有效設定及 hash。沒有停止或啟動 service、刪 lock、改 state、歸零次數或寫入 runs 舊收據。

| unit 原 bytes 的 SHA256 | 安裝前 | 安裝後 |
| --- | --- | --- |
| `jcv-podcast-drive-feed.service` | `397698e91eed233cf8ff1d7f4d5fc56487597e0917bc0b993ee449aec28f7990` | `eb08355959a4f42a1aec429214ad4f8b2fb2db6e140ae36303935b12b0b9bcaa` |
| `jcv-podcast-drive-feed.timer` | `c82f75224115153bc7e74c50d8cff286296fce3fce3577413cf335ef37fdb540` | `c82f75224115153bc7e74c50d8cff286296fce3fce3577413cf335ef37fdb540` |

```diff
--- before/jcv-podcast-drive-feed.service
+++ after/jcv-podcast-drive-feed.service
@@ -7 +7 @@
-WorkingDirectory=/home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042
+WorkingDirectory=/home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/208892cf600f75b54ca24ec96a0882435cdc545a
@@ -9,2 +9,2 @@
-ExecStartPre=/usr/bin/python3 -I -c "import hashlib,pathlib,sys;sys.exit(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest()!=sys.argv[2])" /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/SHA256SUMS 5105bbc40f48c65524ac47581119cf7f522560c23474714eab3f494a6459ea34
-ExecStartPre=/usr/bin/sha256sum --strict --check /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/SHA256SUMS
+ExecStartPre=/usr/bin/python3 -I -c "import hashlib,pathlib,sys;sys.exit(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest()!=sys.argv[2])" /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/208892cf600f75b54ca24ec96a0882435cdc545a/SHA256SUMS 7ec87ff8910fc24cd8940bc056090faf9854e7e2e6d579e6d673f44d00eb3aec
+ExecStartPre=/usr/bin/sha256sum --strict --check /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/208892cf600f75b54ca24ec96a0882435cdc545a/SHA256SUMS
@@ -12 +12,2 @@
-ExecStart=/usr/bin/env -i HOME=/home/chenkuichen TZ=Asia/Taipei NODE_OPTIONS=--max-old-space-size=3072 PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/home/chenkuichen/.local/bin:/usr/local/bin:/usr/bin:/bin /usr/bin/python3 /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/podcast/tools/drive-cycle.py --state-root %h/.local/state/jcv-podcast/drive-feed/state --run-root %h/.local/state/jcv-podcast/drive-feed/runs
+# Preserve explicit path settings supplied by the unit Environment; no provider credentials.
+ExecStart=/usr/bin/env -i HOME=/home/chenkuichen TZ=Asia/Taipei NODE_OPTIONS=--max-old-space-size=3072 PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/home/chenkuichen/.local/bin:/usr/local/bin:/usr/bin:/bin PODCAST_WORKSPACE_ROOT=${PODCAST_WORKSPACE_ROOT} PODCAST_ENV_FILE=${PODCAST_ENV_FILE} /usr/bin/python3 /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/208892cf600f75b54ca24ec96a0882435cdc545a/podcast/tools/drive-cycle.py --state-root %h/.local/state/jcv-podcast/drive-feed/state --run-root %h/.local/state/jcv-podcast/drive-feed/runs
@@ -24,0 +26,5 @@
+
+# /home/chenkuichen/.config/systemd/user/jcv-podcast-drive-feed.service.d/jp55-paths.conf
+[Service]
+Environment="PODCAST_WORKSPACE_ROOT=/home/chenkuichen/app/test"
+Environment="PODCAST_ENV_FILE=/home/chenkuichen/app/test/.env.local"
```

timer 的 diff 為空；`systemctl --user cat` 已讀回新 release 路徑與上述 drop-in。完整 `show`／`cat`／enabled／active 原文分別在收據 `before/`、`after/`。

## 來源完整性與 state 保留

- release 目錄：`/home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/208892cf600f75b54ca24ec96a0882435cdc545a`。
- `source-manifest.json` 的 `release_sha` 正確，`71` 個來源檔逐一核對 bytes／SHA256，檔案 `0444`、目錄 `0555`。
- `SHA256SUMS` 自身的 SHA256 為 `7ec87ff8910fc24cd8940bc056090faf9854e7e2e6d579e6d673f44d00eb3aec`，與新 unit 固定的 hash 相同；先核清單本身，再以 `sha256sum --strict --check` 核對 `72` 筆，全部 `OK`，安裝前後皆通過。
- state root：`/home/chenkuichen/.local/state/jcv-podcast/drive-feed/state`；安裝前後各 `16` 個物件（含根目錄）、其中 `15` 個檔案。逐項比對 path、type、device、inode、mode、uid/gid、mtime/ctime，以及檔案 bytes／SHA256，完全相同。因 state 原 bytes 相同，所以既有 intent、嘗試與剩餘次數也未改；這次沒有把未知的次數算成零。
- `before/state.json` 與 `after/state.json` 的 SHA256 都是 `b790936bf9fd9dc1b2095fa343603b3cc00c4adf6b73eb5e0c0e7dbb72416bf6`。快照不記 atime，因讀檔本身可能更新存取時間。

| lock 原件 | 安裝前後相同的 inode | 安裝前後相同的 SHA256 |
| --- | --- | --- |
| `2026-11-04-wed.lock` | `6103377` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `2026-11-06-fri.lock` | `6030441` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `2026-11-11-wed.lock` | `6086597` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `2026-11-13-fri-1.lock` | `6041324` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `2026-11-13-fri-2.lock` | `6059328` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `2026-11-18-wed.lock` | `6059340` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `drive-writer.lock` | `6103376` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

本輪收據根目錄：`/home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-55-drive-feed-208892cf-11-20/.tmp/jp55/receipt-20261118-r2`。其中 `before/raw/home/chenkuichen/.config/systemd/user/` 保存兩份舊 unit 原 bytes；`before/files.json` 保存 mode、inode、SHA 與原 timer enable symlink。`installer.json`、`systemd-verify.txt`、`hash-gate-*.txt`、`after/hash-gate-*.txt`、`result.json` 可分別核對安裝及讀回。這些原件與 proof 檔不進本次 commit。

## 回退

回退尚未執行。先核開發 metadata、沒有執行中或排隊的 feed；再以安裝後 `after/` 快照比對兩個 unit 的完整有效 `DropInPaths` 清單、`FragmentPath`、`systemctl cat` 原文，以及全部 unit／drop-in 檔案清單、類型、inode、mode、symlink target 與內容 SHA。任何新增、移除或改動的附加設定都會在第一個主機寫入指令之前停止，由 Assistant 讀回現況；不自行修復或覆寫漂移。

已備妥 `.tmp/jp55/back.sh`，供 Assistant 讀過後依 runbook 執行。它先核原備份 hash，再停用 timer 並確認 `ActiveState=inactive`；在還原任何 unit bytes 之前，重新查核相關 job／process、完整設定與 state。因為停 timer 不會停止剛被觸發的 service，所以只要這時發現執行中、排隊或 state 有變，便停止回退，保留已停用的 timer，不覆寫主檔或附加設定，也不自行重新啟用 timer。

這些門通過後，才從上述 `before/raw/` 還原舊 service／timer bytes，移除本票新增的 `jp55-paths.conf`，reload，再恢復原本 enabled／active 的 timer。全程不啟動 service；回退當時的 state／lock 做前後比對，所有 release pin 與 runs 保留。若安裝中途停止而沒有完成 `result.json`，回退腳本會拒絕執行，須先核 `install-stage.txt` 及實際已寫入項目。

首輪獨立 review 提出的兩項 major 都在上述回退檢查，安裝核對無誤。已修正本機 `.tmp/jp55/rollback.py`，SHA256 為 `8aa51a5c886540b60543ebc3ef1a998df6667f01d58a8ed66f6dab419d55fbda`；語法、完整設定比對欄位，以及「停 timer → 確認 inactive → 再查無 in-flight → 重核設定／state → 還原」的程式順序已做 AST 靜態核對。這不代替真實回退演練；追加獨立覆核由 Assistant 管理。

```bash
bash .tmp/jp55/back.sh
```

以下內嵌舊 unit 亦供還原核 hash；fence 內含最後一個換行的 bytes 應與上方安裝前 SHA256 相同。

<details>
<summary>舊 service 原 bytes（1644 bytes）</summary>

```ini
[Unit]
Description=Podcast development Drive feed (jcv-code-dev only)

[Service]
Type=oneshot
WorkingDirectory=/home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042
# Anchor the hash list in the installed unit, then verify every source before execution.
ExecStartPre=/usr/bin/python3 -I -c "import hashlib,pathlib,sys;sys.exit(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest()!=sys.argv[2])" /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/SHA256SUMS 5105bbc40f48c65524ac47581119cf7f522560c23474714eab3f494a6459ea34
ExecStartPre=/usr/bin/sha256sum --strict --check /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/SHA256SUMS
# Clean provider environment, as in the EP68 transient uploader. No credential env file.
ExecStart=/usr/bin/env -i HOME=/home/chenkuichen TZ=Asia/Taipei NODE_OPTIONS=--max-old-space-size=3072 PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/home/chenkuichen/.local/bin:/usr/local/bin:/usr/bin:/bin /usr/bin/python3 /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/68cfdcf94ef5f6d7fb595b16dc24bdbcd3d16042/podcast/tools/drive-cycle.py --state-root %h/.local/state/jcv-podcast/drive-feed/state --run-root %h/.local/state/jcv-podcast/drive-feed/runs
UMask=0077
# Preparation <=5700s plus <=3 uploader attempts of 5400s; bounded total 22500s.
TimeoutStartSec=22500s
TimeoutStopSec=30s
KillMode=control-group
MemoryHigh=3G
MemoryMax=4G
CPUQuota=100%
TasksMax=256
Nice=10
StandardOutput=journal
StandardError=journal
```

</details>

<details>
<summary>舊 timer 原 bytes（333 bytes）</summary>

```ini
[Unit]
Description=Podcast development Drive feed Wednesday 15:35 / Friday 15:35 + 18:40 Taipei

[Timer]
Unit=jcv-podcast-drive-feed.service
OnCalendar=Wed *-*-* 15:35:00 Asia/Taipei
OnCalendar=Fri *-*-* 15:35:00 Asia/Taipei
OnCalendar=Fri *-*-* 18:40:00 Asia/Taipei
AccuracySec=1s
Persistent=false

[Install]
WantedBy=timers.target
```

</details>

## 尚未證明

- 2026-11-20（五）15:35 自然跑一輪，真的在缺 research brief 時照送可用原件，且 START-HERE 第一屏列出缺件。
- 該自然嘗試真的寫出 `feed-status.json`，以及同日 18:40 補料實際完成。
- Drive 真實收件、Claude app 讀取／製稿、手機通知或 Notion 更新；本票沒有手動觸發、replay 或寫入外部服務。
- 正式機 jcv-dev 的任何部署或行為；本票只處理開發機安裝。

`mode: return-to-caller`；`standalone_shipping_skipped: true`。本票不自行 push／開 PR／merge，由外層 Herdr 按 brief 的 release 目標與檢查結果接手。
