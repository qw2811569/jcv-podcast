# 部署說明（DEPLOY.md）：`jcv-podcast-drive-feed` 失敗通知改走 Drive API

本變更將 `podcast/tools/drive-cycle.py` 的 `publish_failure_notice` 從 `codex app-server`（`codex_apps` / `native_drive()`）切換為既有 `podcast/tools/lib/drive_api_uploader.py`（`create_or_reuse_exact`），使 `drive-feed` 在 `STOPPED` / `RETRYABLE` 時不再依賴 Codex 即可上傳 `FEED-FAILURE-*.json`。

- **base / 現行正式版**：`ha/qop28-a-drive-api`（正式 feed 現行 release `43ab31ec9c4e0b4b020547abb494dbac9cc41667`）。
- **新增套件／排程**：無新增外部套件（只用 Python 3 標準函式庫）；無新增 `launchd` 排程（沿用 `jcv-podcast-drive-feed.plist` 週三 15:35、週五 15:35／18:40 Taipei）。
- **Drive 憑證**：沿用 mac-mini 既有 `~/.config/jcv/podcast-drive/oauth.json`（權限 `0600`，目錄 `0700`），不新增或更動憑證，不讀取／印出／hash 憑證內容。
- **安裝檔案清單（`FILES`）**：`podcast/tools/lib/drive_api_uploader.py` 已在既有 `deploy/install-drive-feed.py` 的 `FILES` 清單內，未新增 runtime 檔案。

---

## 正式機基準資訊（mac-mini）

- LaunchAgent label：`jcv-podcast-drive-feed`（`~/Library/LaunchAgents/jcv-podcast-drive-feed.plist`）
- 正式 clone：`/Volumes/JCV-Projects/runtime/jcv-podcast`
- 核准 releases 根目錄：`/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases`
- 現行正式 release：`43ab31ec9c4e0b4b020547abb494dbac9cc41667`
- 狀態與 log 根目錄：`~/.local/state/jcv-podcast/drive-feed`
- 唯一設定入口：`~/.config/jcv/portfolio-dashboard/portfolio-runtime.env`
- 正式 workspace root：依現行正式 plist 內 `PODCAST_WORKSPACE_ROOT`（例：`/Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec`；實際安裝前請先從現行 plist 確認）

---

## 換版步驟（由 HA 於非錄音／非排程時段執行）

### 0. 換版前檢查與備份（必做）

1. 確認目前非排程／非錄音執行窗（避開週三／週五 15:35–22:00 附近執行中作業），且沒有未決的 `UPLOAD_INTENT_UNKNOWN` 狀態需先讀回。
2. 備份現行 plist 與記錄現行 release SHA（保留舊 release 目錄，**不可刪除** `43ab31ec9c4e0b4b020547abb494dbac9cc41667`）：

```zsh
BACKUP_DIR="$HOME/.local/state/jcv-podcast/drive-feed/backups/pre-jp2-1-$(date +%Y%m%dT%H%M%S)"
mkdir -p -m 700 "$BACKUP_DIR"
cp -p "$HOME/Library/LaunchAgents/jcv-podcast-drive-feed.plist" "$BACKUP_DIR/jcv-podcast-drive-feed.plist.43ab31ec"
launchctl print "gui/$(id -u)/jcv-podcast-drive-feed" > "$BACKUP_DIR/launchctl-print-before.txt" || true
```

3. 在正式 clone `/Volumes/JCV-Projects/runtime/jcv-podcast` 取得已合併並經審查的目標 `RELEASE_SHA`（40 碼完整 SHA），確認工作樹乾淨（`git status --porcelain` 為空）。

### 1. `--dry-run` 驗證候選 plist

於隔離輸出目錄執行 `--dry-run`（`--unit-output` 不可在 `~/Library/LaunchAgents` 內）：

```zsh
STAGE_UNITS="$(mktemp -d /private/tmp/drive-feed-units-XXXXXX)"
/opt/homebrew/bin/python3 /Volumes/JCV-Projects/runtime/jcv-podcast/deploy/install-drive-feed.py \
  --platform macos \
  --dry-run \
  --repository /Volumes/JCV-Projects/runtime/jcv-podcast \
  --release-sha "$RELEASE_SHA" \
  --workspace-root /Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec \
  --unit-output "$STAGE_UNITS/dry-run"
```

確認標準輸出印出有效 plist，stderr JSON 為 `"status": "DRY_RUN"`，且無非預期錯誤。

### 2. 物化新 release 與產出候選 plist（加上 `--telegram-channel-config` 如正式機有設定）

```zsh
/opt/homebrew/bin/python3 /Volumes/JCV-Projects/runtime/jcv-podcast/deploy/install-drive-feed.py \
  --platform macos \
  --repository /Volumes/JCV-Projects/runtime/jcv-podcast \
  --release-sha "$RELEASE_SHA" \
  --workspace-root /Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec \
  --unit-output "$STAGE_UNITS/install"
```

（若本機 `telegram-channel.json` 尚未連結，依既有規範視需要加 `--telegram-channel-config <絕對路徑>`；已有連結則會直接沿用。）

確認：
1. 物化後的 release 目錄內不再有失敗通知對 `codex_apps`／`app-server`／`native_drive` 的依賴：
   ```zsh
   grep -n "codex_apps\|app-server\|native_drive" \
     "/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/$RELEASE_SHA/podcast/tools/drive-cycle.py"
   ```
   預期：無任何命中（exit 1）。
2. 新 plist 內 `ProgramArguments[4]` 與 `WorkingDirectory` 均指向新 `$RELEASE_SHA`，`ProgramArguments[7]` 為實測 inode pins（非 `PENDING_HA_INSTALL`）。

### 3. 執行雙 probe 檢查（0 寫入、0 模型）

用新產出 plist 內的 `ProgramArguments` 參數（`/opt/homebrew/bin/python3 -I -c <wrapper> <release_dir> <sums_sha> <state_dir> <directory_pins>`）分別帶 `--probe-config` 與 `--probe-launch` 執行：

```zsh
/opt/homebrew/bin/python3 -c '
import plistlib, subprocess, sys
p = plistlib.loads(open(sys.argv[1], "rb").read())
for flag in ("--probe-config", "--probe-launch"):
    r = subprocess.run(p["ProgramArguments"] + [flag], env=p["EnvironmentVariables"], capture_output=True, text=True)
    print(flag, r.returncode, r.stdout.strip(), r.stderr.strip())
    if r.returncode != 0:
        sys.exit(r.returncode)
' "$STAGE_UNITS/install/jcv-podcast-drive-feed.plist"
```

預期：
- `--probe-config` 回傳 exit 0，JSON `"status": "OK"`, `"open": "OPENED"`, `"writes": 0`, `"models": 0`。
- `--probe-launch` 回傳 exit 0，JSON `"status": "VERIFIED_ONLY"`, `"config_entry": "OK"`, `"writes": 0`, `"models": 0`。

### 4. 切換 LaunchAgent plist

```zsh
launchctl bootout "gui/$(id -u)/jcv-podcast-drive-feed" || true
install -m 644 "$STAGE_UNITS/install/jcv-podcast-drive-feed.plist" "$HOME/Library/LaunchAgents/jcv-podcast-drive-feed.plist"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/jcv-podcast-drive-feed.plist"
launchctl print "gui/$(id -u)/jcv-podcast-drive-feed"
```

確認 `launchctl list | grep jcv-podcast-drive-feed` 已載入，並從上方 `launchctl print` 輸出確認 `WorkingDirectory` 指向 `$RELEASE_SHA`。

---

## 回退步驟

若換版後出現非預期問題，**保留所有 `state/`（含 `state/failure-notices/`）、`runs/`、`logs/` 與既有 lock inode（不得清空或刪鎖）**，依下列指令切回 `43ab31ec`：

```zsh
launchctl bootout "gui/$(id -u)/jcv-podcast-drive-feed" || true
install -m 644 "$BACKUP_DIR/jcv-podcast-drive-feed.plist.43ab31ec" "$HOME/Library/LaunchAgents/jcv-podcast-drive-feed.plist"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/jcv-podcast-drive-feed.plist"
launchctl print "gui/$(id -u)/jcv-podcast-drive-feed"
```

切回後再針對原 `$BACKUP_DIR/launchctl-print-before.txt` 核對 `WorkingDirectory` 已回到 `43ab31ec9c4e0b4b020547abb494dbac9cc41667`。若曾發生未知結果的 Drive 寫入（`FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND` 或 `UPLOAD_INTENT_UNKNOWN`），先做唯讀 Drive 核對，不可盲目刪除 `dispatch.json` 或重送。

---

## 自然驗收點

1. **排程正常放料不退化**：下一個自然排程時段（週三 15:35、週五 15:35 或 18:40 Taipei）執行完畢後，`launchctl list` 顯示 exit 0（`DONE` / `ALREADY_DONE`），`~/.local/state/jcv-podcast/drive-feed/state/<key>.json` 維持原 `drive-api/v1` 格式與後置 `drive-batch-receipt` 流程。
2. **失敗通知無 Codex 依賴**：當任一 slot 進入 `STOPPED`／`RETRYABLE` 時，檢查 `~/.local/state/jcv-podcast/drive-feed/logs/stderr.log` 應出現失敗通知 JSON，且 `~/.local/state/jcv-podcast/drive-feed/state/failure-notices/<key>/readback.json` 含 `"status": "FAILURE_NOTICE_CONFIRMED"` 與 `"transport": "drive-api/v1"`，同時 Drive inbox 出現對應 `FEED-FAILURE-<EP>-<key>.json`，過程中完全不啟動 `codex app-server`。
3. **通知上傳失敗不蓋掉 feed 結果**：若通知上傳階段遭 Drive 拒絕或網路不可達，`stderr.log` 僅補一行 `"status": "FAILURE_NOTICE_NOT_WRITTEN"`（或 `FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND`），`state/<key>.json` 與 stdout 仍保留原本的 feed `STOPPED`／`RETRYABLE` 結果與 exit code 3。
