# jcv-podcast mac-mini 拉取式 CD 遷移操作卡（給 HA，PR 不執行）

> **工單範圍**：本操作卡由 **CD-4** 交付，說明如何將現行 `/Volumes/JCV-Projects/runtime/jcv-podcast`（單一平面樹）遷移為不可變 `releases/<sha>/` ＋ `current` symlink ＋共用運行資料結構。**本 PR 不觸碰正式機、不執行遷移、不變更 jcv-ops registry。**

---

## 一、前置條件（缺一不可）

1. **`jcv-podcast-overlay-absorb` 已完成並合併至 `release/p3-drive-flow-v3`**：
   - 見 [DRIFT-AUDIT-20261210.md](DRIFT-AUDIT-20261210.md)。正式根目前的 27 檔漂移（EP78/12-10 overlay、mac-mini 本機化、落後 release 的提交）須先由該票吸收／處理，使目標基準 SHA `BASE_SHA` 能直接取代正式根而不造成行為退化。
2. **t8 `jcv-ops` registry 設定同步**：
   - 依 HA 12/9 23:0x 裁示 A，`qw2811569/jcv-podcast` 的 `release_branch` 須設為 **`release/p3-drive-flow-v3`**（原範本為 `migration/podcast-standalone-20261007`）。
   - `approved_contract_sha256` 填入 `deploy/cd.json` 的 SHA-256。
   - 先保持 `enabled: false`，直到完成下方遷移並跑過 `--dry-run` 再開啟。
3. **契約與 CI 驗證**：
   - `/usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/validate_contract.py /Volumes/JCV-Projects/app/jcv-podcast/deploy/cd.json --json` 回傳 `"ok": true`。

---

## 二、建議遷移時窗

- **建議時窗**：**週四白天 10:00–14:30（Asia/Taipei）**。
- **避開所有禁止窗與排程**：
  - 週三、週五 `15:00–19:30`（`jcv-podcast-drive-feed` 15:35/18:40、`local.jcv.podcast.postclose` 15:01–18:00、`local.jcv.podcast.biaotai-preview` 五 16:10–18:25）。
  - 週二、週四 `18:20–21:00`（`local.jcv.podcast.postclose` 二 18:30/20:30、四 18:30；`local.jcv.podcast.recording-preflight` 二/四 20:00）。
  - 週三、週五 `09:20–09:50`、`12:20–12:50`（`local.jcv.podcast.recording-preflight` 09:30/12:30）。
  - 週六 `00:00–02:00`（`local.jcv.podcast.mainline-deadline` 00:05–01:35）。
  - 執行當下須確認 `local.jcv.podcast.drive-receive`（300 秒）與 `local.jcv.podcast.release`（300 秒）處於 `not running`，且 `podcast/.tmp/post-close/producer.lock` 與 `podcast/data/drive-receive.lock` 未被持有。

---

## 三、Launchd 排程盤點與 Plist 影響

> **關於 `local.jcv.podcast.release.plist`（每 300 秒）**：經唯讀核查，它執行的是 `.host-runtime/bin/jcv-podcast-lane.sh release` → `podcast/tools/podcast-release-trigger.sh` → `run-podcast-release-job.mjs`（週五材料補跑，持 `podcast/.tmp/post-close/producer.lock`），**不是程式碼換版器**，與 CD 引擎不重疊，無須停用或取代。

| LaunchAgent plist（`~/Library/LaunchAgents/`） | 目前程式入口 | 遷移是否改動 plist | 說明 |
|---|---|---|---|
| `local.jcv.podcast.postclose.plist` | `.host-runtime/bin/jcv-podcast-lane.sh postclose` | **不需改 plist** | 更新 `.host-runtime/bin/jcv-podcast-lane.sh` 後自動透過 `current` 切換 |
| `local.jcv.podcast.release.plist` | `.host-runtime/bin/jcv-podcast-lane.sh release` | **不需改 plist** | 同上（週五材料補跑，非換版器） |
| `local.jcv.podcast.mainline-deadline.plist` | `.host-runtime/bin/jcv-podcast-lane.sh mainline-deadline` | **不需改 plist** | 同上 |
| `local.jcv.podcast.biaotai-preview.plist` | `.host-runtime/bin/jcv-podcast-lane.sh biaotai-preview` | **不需改 plist** | 同上 |
| `local.jcv.podcast.recording-preflight.plist` | `.host-runtime/bin/jcv-podcast-lane.sh recording-preflight` | **不需改 plist** | 同上 |
| `local.jcv.podcast.drive-receive.plist` | `.host-runtime/bin/jcv-podcast-lane.sh drive-receive` | **不需改 plist** | 同上；wrapper 解析 `REAL_CURRENT` 後傳入 `--runtime-contract "$REAL_CURRENT/deploy/drive-candidate-runtime.production.json"` |
| `jcv-podcast-drive-feed.plist` | `.host-runtime/share/jcv-podcast/drive-feed/releases/d63b963e.../podcast/tools/drive-cycle.py` | **不改** | `formal-reader.py` 硬驗 `/Volumes/JCV-Projects/runtime/jcv-podcast` 目錄 inode（`clone=10735419`）、獨立 `.git/`，且以 `O_NOFOLLOW` 讀取該根下實檔（`podcast/episode-registry.json`、`podcast/epNN/**`、`podcast/data/**`） |
| `jcv-podcast-blocked-data-mirror.plist` | `/Volumes/JCV-Projects/runtime/podcast-mirror/releases/blocked-data-mirror/...` | **不改** | 獨立 release 樹，自帶 `mirror.lock`，唯讀上游資料 |
| `jcv-podcast-weekly-market.plist` | `/Volumes/JCV-Projects/runtime/podcast-mirror/releases/weekly-market/...` | **不改** | 獨立 release 樹，自帶 `mirror.lock` |

**重要不變量**：遷移期間**不可刪除或重建** `/Volumes/JCV-Projects/runtime/jcv-podcast` 目錄本身及其 `.git/`（保留 inode `10735419` 供 `jcv-podcast-drive-feed` 的 `formal-reader.py` 驗證）；也不得把 `/Volumes/JCV-Projects/runtime/jcv-podcast/podcast` 改成 symlink，所有運行資料實檔必須留在正式根原路徑作為 releases 間的共用母體。

---

## 四、程式碼與運行資料分離表

1. **不可變程式目錄**：`/Volumes/JCV-Projects/runtime/jcv-podcast/releases/<sha>/`（`current` symlink 指向現行版）。
   - 由 `deploy/cd/release.py prepare` 產生該 release 的 `deploy/vm-runtime-manifest.json`、`.cd-release-pin.env`（`0600`）、`.jcv-release-manifest.json`、`SHA256SUMS`。
   - `.podcast-local.json`（`0600`）以一般檔案複製進 release（不作 symlink，滿足 `run-drive-receive-tick.py` 無 symlink 檢查）。
   - `jcv-podcast-lane.sh` 先解析 `REAL_CURRENT="$(cd -P "$RUNTIME_ROOT/current" && pwd)"` 再載入 `$REAL_CURRENT/.cd-release-pin.env` 與切換工作目錄，確保 **程式與 pin 零空窗切換**；同時 `activate`/`rollback` 亦原子更新 `~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env` 的 `PODCAST_VM_MANIFEST_SHA256` 與 `PODCAST_VM_CONFIG_SHA256` 兩行。
2. **共用運行資料（留在 `/Volumes/JCV-Projects/runtime/jcv-podcast/`，由 release 內的 symlink 接入）**：
   - 目錄：`.tmp`、`podcast/.tmp`、`podcast/.cache`、`podcast/ep[0-9]+`、`node_modules`、`.venv`、以及 `podcast/data/` 下所有運行子目錄（`vm-runtime`、`author-jobs`、`delivery-jobs`、`card-jobs`、`mainline-jobs`、`drive-candidates`、`drive-discovery`、`drive-received`、`raw`、`shared-research`、`cowork`、`cowork-daily`、`industry-map`、`production-notify`、`recording-preflight`、`research-mainline-calendar`、`transcript-proofread`、`biaotai-review`、`challenger-models`、`ep64-card-rescue`、`ep64-reviewed-repair`、`notion-sync-canonical`、`notion-transcript-sync`、`voice-lexicon-candidates`）。
   - 檔案：`deploy/runtime-external-inputs.json` 所列全部路徑（`podcast/episode-registry.json`、`podcast/holdings-disclosure-ledger.json`、`podcast/publication-channels.json`、`podcast/每週對帳單.html`、`podcast/data/industry-map-series-state.json`、`podcast/data/industry-map-curriculum.json`、`podcast/data/forecast-roster.json`、`podcast/data/q4-2026-opportunities.json`、`podcast/data/strategy-evaluation/*` 運行狀態檔、`podcast/tools/biaotai-history.json`、`podcast/產業地圖/...` 生成檔等），外加 `podcast/data/drive-receive.lock`、`podcast/data/notion-sync-state.json`。
   - **`renameSync` 與新集數目錄同步**：`rollover-episode-registry.mjs`、`prepare-industry-map-week.mjs` 等工具會以 `renameSync` 覆寫單檔 symlink，且 `ensure-production-episode.mjs` 會新建 `epNN/` 目錄。`jcv-podcast-lane.sh` 在 `postclose`/`release` 結束後（以及 `activate`/`rollback` 切換前）自動執行 `release.py sync-mutable`，將離線覆寫的資料檔與新 `epNN/` 原子回寫到正式根共用位置並恢復 symlink，確保 `jcv-podcast-drive-feed`（`O_NOFOLLOW`）永遠讀到最新實檔。

---

## 五、遷移步驟（由 HA 於週四白天執行）

### 1. 停止排程衝突並完整備份

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
BK="/Volumes/JCV-Projects/runtime/_cd/backups/jcv-podcast-pre-cd4-$(date +%Y%m%dT%H%M%S)"

# 確認 6 支 local.jcv.podcast.* 與 drive-feed 均非 running
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state =|last exit code ='
done
launchctl print "gui/$(id -u)/jcv-podcast-drive-feed" | grep -E 'state =|last exit code ='

# 啟用既有維護標記（使 6 支 lane 在遷移瞬間安全回 exit 75，不動資料）
touch "$HOME/.config/jcv-podcast/.qop28-maintenance"

# 備份現有 launcher 與 pin 檔（不印內容）
mkdir -p "$BK"
chmod 700 "$BK"
cp -p "$RT/.host-runtime/bin/jcv-podcast-lane.sh" "$BK/jcv-podcast-lane.sh.bak"
cp -p "$PIN" "$BK/mac-pins.runtime-jcv-podcast.env.bak"
cp -p "$RT/.podcast-local.json" "$BK/.podcast-local.json.bak"
cp -p "$RT/deploy/vm-runtime-manifest.json" "$BK/vm-runtime-manifest.json.bak"
```

### 2. 建立 `.cd-host-config.json`（僅寫路徑與本機 host 資訊，不含密鑰）

```sh
cat > "$RT/.cd-host-config.json" <<'JSON'
{
  "pin_file": "~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env",
  "node_binary": "/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node",
  "drive_candidate_runtime_override": {
    "host": "Mac-mini",
    "identity": {
      "host": "Mac-mini"
    },
    "node_binary": "/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node",
    "candidate_root": "/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/data/drive-candidates",
    "received_root": "/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/data/drive-received",
    "state_root": "/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/data/drive-discovery",
    "lock_path": "/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/data/drive-receive.lock"
  }
}
JSON
chmod 600 "$RT/.cd-host-config.json"
```

### 3. 以乾淨的 `BASE_SHA` 建立第一個 release 並原子啟用 `current`

> `SRC_DIR` 為已完成 `overlay-absorb` 且合入 `release/p3-drive-flow-v3` 的來源樹（例如從 `git archive` 匯出之目錄），`BASE_SHA` 為該 commit 40 碼 SHA。

```sh
/usr/bin/python3 -I -B "$SRC_DIR/deploy/cd/release.py" bootstrap-baseline \
  --source-dir "$SRC_DIR" \
  --runtime-root "$RT" \
  --sha "$BASE_SHA"
```

確認回傳 JSON `"ok": true` 且 `verified_lanes` 包含 5 條 lane。

### 4. 安裝新的 `.host-runtime/bin/jcv-podcast-lane.sh` 並解除維護標記

```sh
install -m 0755 "$RT/current/deploy/cd/jcv-podcast-lane.sh" "$RT/.host-runtime/bin/jcv-podcast-lane.sh"
rm -f "$HOME/.config/jcv-podcast/.qop28-maintenance"
```

---

## 六、遷移後驗收項目

1. **CD 引擎 healthcheck**：
   ```sh
   /usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
     --runtime-root "$RT" --expected-sha "$BASE_SHA" --link "$RT/current"
   ```
2. **五條 lane 唯讀門檻驗證 + `drive-receive` / `release` 300 秒自然輪**：
   - 等待 `local.jcv.podcast.release` 與 `local.jcv.podcast.drive-receive` 各跑完一次自然輪，檢查 `~/Library/Logs/jcv-podcast/release.log` 與 `drive-receive.log`：
     - 開頭應出現 `start release (release=<BASE_SHA>)`
     - `rc=0`、無 `VM_RUNTIME_MANIFEST_*`、`VM_RUNTIME_CONFIG_*`、`RUNTIME_UNSAFE_PATH`、`CD_SYNC_MUTABLE_FAILED`。
3. **`jcv-podcast-drive-feed` 不受影響**：
   - 確認 `/Volumes/JCV-Projects/runtime/jcv-podcast` inode 仍為原值，`.git/` 完好，週三／週五 `drive-feed` 無 `FORMAL_MAC_*` 錯誤。
4. **`cd_puller.py --dry-run` 驗證**：
   - 將 `jcv-ops` `_cd/registry.json`（t8 開啟）的 `qw2811569/jcv-podcast` 指向 `release/p3-drive-flow-v3`，在 `state.json` 寫入 `last_completed_sha = BASE_SHA` 與 `components["podcast-runtime"].current_sha = BASE_SHA` 後，跑 `cd_puller.py run --dry-run` 確認回報 `NO_CHANGE`（或有新 commit 時非禁止窗回報 `WOULD_DEPLOY`、禁止窗內回報 `WAIT_WINDOW`）。

---

## 七、緊急退回步驟（還原單一平面樹）

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
# 填入第 1 步建立的備份目錄
BK="<BACKUP_DIR>"

touch "$HOME/.config/jcv-podcast/.qop28-maintenance"
# 先將 active release 內可能剛產生的資料回寫共用根
if [ -L "$RT/current" ]; then
  REAL_CUR="$(cd -P "$RT/current" && pwd)"
  /usr/bin/python3 -I -B "$REAL_CUR/deploy/cd/release.py" sync-mutable --release-dir "$REAL_CUR" --shared-root "$RT"
fi
rm -f "$RT/current"
install -m 0755 "$BK/jcv-podcast-lane.sh.bak" "$RT/.host-runtime/bin/jcv-podcast-lane.sh"
install -m 0600 "$BK/mac-pins.runtime-jcv-podcast.env.bak" "$PIN"
rm -f "$HOME/.config/jcv-podcast/.qop28-maintenance"
```
確認 `~/Library/Logs/jcv-podcast/release.log` 下一輪 `rc=0`，且 `cd_puller.py` 端保持 `enabled: false` 或暫停元件。
