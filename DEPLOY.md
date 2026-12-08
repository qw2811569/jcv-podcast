# W2-5 部署手冊（Part 1：`blocked-data-mirror` 與 `weekly-market`）

本文件供 HA 在正式機（`mac-mini`）執行 `jcv-podcast-blocked-data-mirror` 與 `jcv-podcast-weekly-market` 換版與驗證使用。

> **嚴格範圍宣告**
> - 本版僅涵蓋 `jcv-podcast-blocked-data-mirror` 與 `jcv-podcast-weekly-market`（非 `formal-N` 元件）。
> - **絕不動** `/Volumes/JCV-Projects/runtime/jcv-podcast`（`formal-N`）與 `jcv-podcast-drive-feed`。
> - **不新增**任何 `launchd` 排程，沿用既有兩份 LaunchAgent label。
> - `drive-cycle.py` 週三告警不在本版範圍（待 `JP2-1` 合併後另開第二階段）。

---

## 1. 前置檢查（唯讀，不印憑證值）

1. **確認維護視窗**：避開週三、週五 `15:00–19:30`（`drive-feed` 保留窗），並確認距離兩支排程的下一個自然槽仍有足夠排乾與回退時間：
   - `jcv-podcast-blocked-data-mirror`：週一至五 `08:10–23:40` 每 30 分鐘（`10`、`40` 分）。
   - `jcv-podcast-weekly-market`：週一至五 `18:20–20:50` 每 30 分鐘（`20`、`50` 分）。
2. **確認外接 SSD 與工具鏈就位**：
   ```sh
   ls -ld /Volumes/JCV-Projects /Volumes/JCV-Projects/runtime/podcast-mirror
   /Volumes/JCV-Projects/runtime/_toolchains/node-v24.13.1/bin/node -v
   ```
3. **確認正式 `tracking-universe.md` 存在且未落在開發樹**：
   ```sh
   TRACKING="/Volumes/JCV-Projects/runtime/jcv-podcast/.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md"
   test -f "$TRACKING"
   python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$TRACKING"
   ```
   確認 `realpath` 結果**不在** `$HOME/app/` 與 `/Volumes/JCV-Projects/app/` 下。
4. **確認正式 env 檔權限與鍵名（不印內容）**：
   ```sh
   ENV_FILE="$HOME/.config/jcv/portfolio-dashboard/portfolio-runtime.env"
   ls -led "$ENV_FILE"
   awk -F= '/^[[:space:]]*(export[[:space:]]+)?(TELEGRAM_BOT_TOKEN|TELEGRAM_CHAT_ID)[[:space:]]*=/{sub(/^[[:space:]]*export[[:space:]]+/,"",$1); gsub(/[[:space:]]/,"",$1); print $1}' "$ENV_FILE" | sort -u
   ```
   預期：權限為 `-rw-------`（`0600`）、無 `+` ACL 標記，且輸出包含 `TELEGRAM_BOT_TOKEN` 與 `TELEGRAM_CHAT_ID`。
5. **確認舊版重複 weekly 排程已停用**：
   ```sh
   launchctl list | grep weekly-market
   ```
   預期只剩 `jcv-podcast-weekly-market` 一筆（無 `local.jcv.podcast-weekly-market`）。

---

## 2. 備份（換版前必做）

設定本次候選完整 commit SHA 與備份目錄：

```sh
CANDIDATE_SHA="<本 PR 合併後完整 40 碼 SHA>"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/Volumes/JCV-Projects/runtime/podcast-mirror/backups/w2-5-$STAMP"
STATE_ROOT="$HOME/.local/state/jcv-podcast/blocked-data-mirror"
mkdir -p "$BACKUP_DIR/plists" "$BACKUP_DIR/state-snapshot"
```

1. **備份現行 plist 原 bytes、SHA256 與載入狀態**：
   ```sh
   for label in jcv-podcast-blocked-data-mirror jcv-podcast-weekly-market; do
     cp -p "$HOME/Library/LaunchAgents/$label.plist" "$BACKUP_DIR/plists/$label.plist"
     shasum -a 256 "$HOME/Library/LaunchAgents/$label.plist" >> "$BACKUP_DIR/plists/SHA256SUMS.before"
     launchctl print "gui/$(id -u)/$label" > "$BACKUP_DIR/plists/$label.launchctl-print.before.txt" 2>&1 || true
   done
   ```
2. **唯讀備份 state 與記錄 `mirror.lock` inode**（備份僅供稽核，回退時不可蓋回 `state/`）：
   ```sh
   stat -f '%i %Sp %N' "$STATE_ROOT/mirror.lock" > "$BACKUP_DIR/mirror.lock.inode.before.txt"
   cp -Rp "$STATE_ROOT/state" "$BACKUP_DIR/state-snapshot/state"
   cp -Rp "$STATE_ROOT/batches" "$BACKUP_DIR/state-snapshot/batches"
   cp -p "$STATE_ROOT/cutover.json" "$BACKUP_DIR/state-snapshot/cutover.json"
   ```

---

## 3. 換版步驟

1. **在 SSD 建立乾淨 detached checkout**：
   ```sh
   SRC_DIR="/Volumes/JCV-Projects/runtime/podcast-mirror/src-$CANDIDATE_SHA"
   git clone --no-checkout https://github.com/qw2811569/jcv-podcast.git "$SRC_DIR"
   git -C "$SRC_DIR" checkout --detach "$CANDIDATE_SHA"
   git -C "$SRC_DIR" status --porcelain=v1
   ```
   預期 `git status` 輸出完全空白。

2. **乾跑（`--dry-run`）檢視候選 plist**：
   ```sh
   cd "$SRC_DIR"
   /opt/homebrew/bin/python3 -B deploy/prepare-blocked-data-mirror.py \
     --platform macos --dry-run \
     --repository "$SRC_DIR" --commit "$CANDIDATE_SHA" \
     --releases-root /Volumes/JCV-Projects/runtime/podcast-mirror/releases/blocked-data-mirror \
     --tracking-file "$TRACKING" \
     --env-file "$ENV_FILE" \
     --feed-runs-root "$HOME/.local/state/jcv-podcast/drive-feed/runs" \
     --content-root "$HOME/.local/state/jcv-podcast/blocked-data-mirror/content"

   /opt/homebrew/bin/python3 -B deploy/prepare-weekly-market.py \
     --platform macos --dry-run \
     --repository "$SRC_DIR" --commit "$CANDIDATE_SHA" \
     --releases-root /Volumes/JCV-Projects/runtime/podcast-mirror/releases/weekly-market \
     --env-file "$ENV_FILE"
   ```
   確認兩份乾跑輸出的 plist 均：
   - 不含 `PODCAST_WORKSPACE_ROOT`
   - 不含 `app/test`、`~/app/`、`.nvm`、`session-coordination`
   - `blocked-data-mirror` 帶有 `PODCAST_TRACKING_FILE` 與 `PODCAST_ENV_FILE`
   - `weekly-market` 帶有 `PODCAST_ENV_FILE`（不帶 `PODCAST_WORKSPACE_ROOT`）

3. **產生兩組不可變 release 與新空 `--unit-output`**：
   ```sh
   OUT_DIR="/Volumes/JCV-Projects/runtime/podcast-mirror/unit-candidates/$CANDIDATE_SHA"
   mkdir -p "$OUT_DIR/mirror" "$OUT_DIR/weekly"

   /opt/homebrew/bin/python3 -B deploy/prepare-blocked-data-mirror.py \
     --platform macos \
     --repository "$SRC_DIR" --commit "$CANDIDATE_SHA" \
     --releases-root /Volumes/JCV-Projects/runtime/podcast-mirror/releases/blocked-data-mirror \
     --unit-output "$OUT_DIR/mirror" \
     --tracking-file "$TRACKING" \
     --env-file "$ENV_FILE" \
     --feed-runs-root "$HOME/.local/state/jcv-podcast/drive-feed/runs" \
     --content-root "$HOME/.local/state/jcv-podcast/blocked-data-mirror/content"

   /opt/homebrew/bin/python3 -B deploy/prepare-weekly-market.py \
     --platform macos \
     --repository "$SRC_DIR" --commit "$CANDIDATE_SHA" \
     --releases-root /Volumes/JCV-Projects/runtime/podcast-mirror/releases/weekly-market \
     --unit-output "$OUT_DIR/weekly" \
     --env-file "$ENV_FILE"
   ```
   已完成 cutover（`$STATE_ROOT/cutover.json` 已存在）的機器不再需要 legacy 路徑，準備器會直接驗證既有 `cutover.json` 並略過對舊 GCP 備份路徑的檢查與讀取。

4. **驗證 release 封條與 plist 語法**：
   ```sh
   (cd "/Volumes/JCV-Projects/runtime/podcast-mirror/releases/blocked-data-mirror/$CANDIDATE_SHA" && shasum -a 256 -c SHA256SUMS)
   (cd "/Volumes/JCV-Projects/runtime/podcast-mirror/releases/weekly-market/$CANDIDATE_SHA" && shasum -a 256 -c SHA256SUMS)
   plutil -lint "$OUT_DIR/mirror/jcv-podcast-blocked-data-mirror.plist"
   plutil -lint "$OUT_DIR/weekly/jcv-podcast-weekly-market.plist"
   ```

5. **逐支排乾、卸載、替換與載入（禁止使用 `launchctl kickstart`）**：
   每次只處理一支，切換前確認無執行中 PID 且無人持有 `mirror.lock`：
   ```sh
   lsof "$STATE_ROOT/mirror.lock" || true
   ```
   對 `jcv-podcast-blocked-data-mirror`（及 `jcv-podcast-weekly-market`）依序執行：
   ```sh
   # 1) 排乾檢查：確認 state 不是 running、無 pid
   launchctl print "gui/$(id -u)/jcv-podcast-blocked-data-mirror" | grep -E 'state =|pid =' || true
   lsof "$STATE_ROOT/mirror.lock" || true

   # 2) 卸載舊版
   launchctl bootout "gui/$(id -u)/jcv-podcast-blocked-data-mirror"

   # 3) 替換 plist 並記新 SHA
   install -m 0644 "$OUT_DIR/mirror/jcv-podcast-blocked-data-mirror.plist" "$HOME/Library/LaunchAgents/jcv-podcast-blocked-data-mirror.plist"
   shasum -a 256 "$HOME/Library/LaunchAgents/jcv-podcast-blocked-data-mirror.plist"

   # 4) 載入新版
   launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/jcv-podcast-blocked-data-mirror.plist"
   launchctl print "gui/$(id -u)/jcv-podcast-blocked-data-mirror" | grep -E 'state =|releases/blocked-data-mirror'
   ```
   `jcv-podcast-weekly-market` 同理執行，改用 `$OUT_DIR/weekly/jcv-podcast-weekly-market.plist`。

---

## 4. 健康驗證

1. **掃描生效 plist 無開發環境殘留**：
   ```sh
   grep -E 'app/test|PODCAST_WORKSPACE_ROOT|\.nvm|session-coordination' \
     "$HOME/Library/LaunchAgents/jcv-podcast-blocked-data-mirror.plist" \
     "$HOME/Library/LaunchAgents/jcv-podcast-weekly-market.plist"
   ```
   預期輸出為空（exit code 1）。

2. **離線驗證 `tracking-universe.md` 解析**：
   ```sh
   /Volumes/JCV-Projects/runtime/_toolchains/node-v24.13.1/bin/node \
     "/Volumes/JCV-Projects/runtime/podcast-mirror/releases/blocked-data-mirror/$CANDIDATE_SHA/podcast/tools/blocked-data-calendar.mjs" \
     tracking "$TRACKING" | head -n 5
   ```
   預期回傳有效 JSON 陣列且含追蹤股票代號。

3. **隔離驗證 Telegram 告警通道（只打本機假 server，不碰真 Telegram／真 state）**：
   使用 `TMP_ISO` 暫存目錄＋本機假 HTTP server＋假 `.env` 執行 `notify_failure` 驗證：
   - 回傳 `action: "notified"`
   - `ops-alert/log.jsonl` 出現 `outcome: "sent"`
   - 同錯誤 1 小時內重送回傳 `action: "deduped"`
   - `log.jsonl` 與 `stderr` 零憑證字樣。

---

## 5. 秒級回退（Roll Back）

若換版後發現異常，依以下步驟切回原 `4d6c2b1a` plist（**不動** `state/`、`batches/`、`data-cache/`、`state/ops-alert/` 與既有 SSD release 目錄）：

```sh
lsof "$STATE_ROOT/mirror.lock" || true
for label in jcv-podcast-blocked-data-mirror jcv-podcast-weekly-market; do
  launchctl bootout "gui/$(id -u)/$label" || true
  install -m 0644 "$BACKUP_DIR/plists/$label.plist" "$HOME/Library/LaunchAgents/$label.plist"
  launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$label.plist"
done
shasum -a 256 -c "$BACKUP_DIR/plists/SHA256SUMS.before"
```
確認 `launchctl print` 顯示 `program arguments` 已指回 `4d6c2b1a` release SHA。

---

## 6. 自然驗收窗

**不手動 `kickstart`**，分別等待兩支排程的下一個自然時槽（`mirror` 與 `weekly` 各自獨立驗收）：

1. **`jcv-podcast-blocked-data-mirror`**：
   - 查看 `$STATE_ROOT/logs/blocked-data-mirror.stdout.log` 與最新批次 `$STATE_ROOT/batches/<ts>/report.json`：
   - `company_ids` 非空（涵蓋 `tracking-universe.md` 追蹤股）。
   - `launchctl print` 上次結束碼為 `0`。
   - 確認過程中**未寫入** `session-coordination.md` 或 `WAKE_APP`。
2. **`jcv-podcast-weekly-market`**：
   - 查看 `$STATE_ROOT/logs/weekly-market.stdout.log` 與最新批次 `$STATE_ROOT/batches/weekly-<ts>/report.json`：
   - 週報收集正常完成、無 `PODCAST_WORKSPACE_ROOT_UNSET` 錯誤、結束碼為 `0`。
3. **失敗告警驗收**（可於受控離線演練或觀察真實錯誤窗）：
   - 觸發受控失敗時，手機 Telegram 實收「`韭菜之聲｜blocked-data-mirror 失敗`」或「`韭菜之聲｜weekly-market 失敗`」訊息。
   - `$STATE_ROOT/state/ops-alert/log.jsonl` 留有 `outcome: "sent"` 紀錄，且同一錯誤 1 小時內不重複轟炸。
