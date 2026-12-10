# jcv-podcast mac-mini 拉取式 CD 啟用操作卡（方案 1｜給 HA，PR 不執行）

> **工單範圍**：本操作卡由 **CD-4** 依 2026-12-10 16:2x 主控裁示（方案 1）交付。**資料完全不搬、不連結；不改 LaunchAgent plist；不改 `.host-runtime/bin/jcv-podcast-lane.sh`；本 PR 不觸碰正式機、不執行遷移、不變更 `jcv-ops` registry。**

---

## 一、前置條件（缺一不可）

1. **`JP-33`（`jcv-podcast-overlay-absorb`）已合併至 `release/p3-drive-flow-v3` 且已換上正式機**：
   - 現行漂移盤點見 [DRIFT-AUDIT-20261210.md](DRIFT-AUDIT-20261210.md)。正式根目前的 27 檔漂移（EP78/12-10 overlay、mac-mini 本機化、落後 release 的提交）須先由 `JP-33` 吸收並在正式機就位，使正式根現行實檔與目標基準 `BASE_SHA` 一致（包含 `run-drive-receive-tick.py` 等本機化與 `PODCAST_VM_MANIFEST_SHA256` pin，否則 `healthcheck` 內的 `drive-receive --verify-only` 與漂移檢查會拒絕）。
2. **`jcv-ops` registry 設定同步（由 t8 開啟 registry）**：
   - 依 HA 12/9 23:0x 裁示 A，`qw2811569/jcv-podcast` 的 `release_branch` 設為 **`release/p3-drive-flow-v3`**。
   - `approved_contract_sha256` 填入 `deploy/cd.json` 的 SHA-256。
   - **人工關卡說明**：第一階段維持 `deploy/vm-runtime-manifest.json` 與 `package-lock.json` 在 `manual_gate_paths`。這代表**任何列管程式碼或相依鎖定檔改動都需要人工放行**（等於 CD 負責預備與一鍵切換）；開 registry 後是否放寬由 HA 決定。
   - 先保持 `enabled: false`，直到完成下方首次登記並通過 `--dry-run` 再開啟。
3. **契約與離線驗證**：
   - `/usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/validate_contract.py /Volumes/JCV-Projects/app/jcv-podcast/deploy/cd.json --json` 回傳 `"ok": true`。

---

## 二、建議操作時窗

- **建議時窗**：**週四白天 10:00–14:30（Asia/Taipei）**。
- **避開所有禁止窗與排程**：
  - 週三、週五 `15:00–19:30`（`jcv-podcast-drive-feed` 15:35/18:40、`local.jcv.podcast.postclose` 15:01–18:00、`local.jcv.podcast.biaotai-preview` 五 16:10–18:25）。
  - 週二、週四 `18:20–21:00`（`local.jcv.podcast.postclose` 二 18:30/20:30、四 18:30；`local.jcv.podcast.recording-preflight` 二/四 20:00）。
  - 週三、週五 `09:20–09:50`、`12:20–12:50`（`local.jcv.podcast.recording-preflight` 09:30/12:30）。
  - 週六 `00:00–02:00`（`local.jcv.podcast.mainline-deadline` 00:05–01:35）。

---

## 三、方案 1 架構與掃描邊界證明

> **關於 `local.jcv.podcast.release.plist`（每 300 秒）**：經唯讀核查，它透過 `.host-runtime/bin/jcv-podcast-lane.sh release` 執行 `podcast/tools/podcast-release-trigger.sh` → `run-podcast-release-job.mjs`（週五材料補跑，持 `podcast/.tmp/post-close/producer.lock`），**不是程式碼換版器**，與 CD 引擎不重疊。

| 項目 | 方案 1 實際做法 |
|---|---|
| LaunchAgent plist（6 支 `local.jcv.podcast.*`＋3 支 `jcv-podcast-*`） | **全部不改** |
| `.host-runtime/bin/jcv-podcast-lane.sh` | **不改**（既有腳本已檢查 `$HOME/.config/jcv-podcast/.qop28-maintenance` 回 exit 75，並載入 `mac-pins.runtime-jcv-podcast.env`） |
| 運行資料（`podcast/epNN/**`、`podcast/data/**`、`.tmp/`、logs、locks、`.podcast-local.json`、`.git/`） | **完全不搬、不建 symlink**（保留正式根 `/Volumes/JCV-Projects/runtime/jcv-podcast` 原 inode `10735419`、實體目錄結構與 `.git/`，同時滿足 `build-cowork-brief.mjs` 等 330 處 `lstatSync` 與 `jcv-podcast-drive-feed` 的 `O_NOFOLLOW`） |
| 不可變版本庫與切換紀錄 | `/Volumes/JCV-Projects/runtime/jcv-podcast/releases/<sha>/` ＋ `current` symlink（保留 5 版）＋ `.cd-journal/` |
| 現有工具掃描隔離證明 | 全數 `podcast/tools/*` 與 `formal-reader.py` 僅掃描 `podcast/` 子樹（如 `^ep\d+$`、`data/`、`tools/`）或顯式契約路徑，**無任何腳本掃描 `<runtime_root>/releases/`、`current` 或 `.cd-journal/`**；且此三者皆不在 `deploy/vm-runtime-manifest.json` 內（`release.py` 以 `_is_forbidden_projection_rel` 硬性阻擋） |

### `activate`／`rollback` 安全不變量
1. **先掛維護標記、後等停**：`activate` 先建立 `$HOME/.config/jcv-podcast/.qop28-maintenance`；若標記原本已存在（操作者手動放置），**直接拒絕換版且絕不移除別人的標記**。接著等待 6 支 `local.jcv.podcast.*` 均停下並取得 `podcast/.tmp/post-close/producer.lock` 與 `podcast/data/drive-receive.lock`；等不到即清理自己剛建的標記後中止。
2. **換前全檔驗對＋完整備份＋交易日誌（Journal）**：驗證正式根每一個 `vm-runtime-manifest.json` 列管檔與前一個 `completed` release 完全一致（有漂移即拒絕）；將所有要替換與要移除的舊檔（**bytes 與 file mode**）及 `vm-runtime-manifest.json` 先完整備份至 `.cd-journal/tx-<id>/backups/`。
3. **嚴格切換順序**：`程式檔（含新增、替換、移除舊檔；絕不覆寫 runtime-external-inputs.json 所列資料）` → `deploy/vm-runtime-manifest.json` → pin 檔（**僅更新 `PODCAST_VM_MANIFEST_SHA256` 那一行，其餘所有行不讀出、不印出、不動**）→ `current` symlink。
4. **中途失敗保留標記**：切換期間任一步失敗即寫入 journal `FAILED`／`failed_step` 並**保留 `.qop28-maintenance` 不移除**，讓所有 lane 維持 exit 75 停住，避免跑混版。僅當完整完成或驗證還原成功後，才移除自己建立的標記。
5. **獨立 `rollback`**：僅依賴 `.cd-journal/` 備份＋journal（或 `prev_release_dir` 後備），**絕不讀取壞版本的 manifest，也不執行新版任何程式**。

---

## 四、首次啟用步驟（由 HA 於週四白天執行）

> 在 `JP-33` 已合併並換上正式機、正式根已對應 `BASE_SHA` 後執行；不搬任何資料、不改 plist。

### 1. 先放維護標記，再確認排程停妥並備份

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"
BK="/Volumes/JCV-Projects/runtime/_cd/backups/jcv-podcast-pre-cd4-$(date +%Y%m%dT%H%M%S)"

# 1. 先放維護標記（之後被喚起的 lane 會以 exit 75 讓路）
touch "$MNT"

# 2. 等待並確認 6 支 local.jcv.podcast.* 與 drive-feed 均為 not running
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state =|last exit code ='
done
launchctl print "gui/$(id -u)/jcv-podcast-drive-feed" | grep -E 'state =|last exit code ='

# 3. 唯讀備份現行 manifest、config 與 pin（不印出 pin 內容）
mkdir -p "$BK"
chmod 700 "$BK"
cp -p "$PIN" "$BK/mac-pins.runtime-jcv-podcast.env.bak"
cp -p "$RT/.podcast-local.json" "$BK/.podcast-local.json.bak"
cp -p "$RT/deploy/vm-runtime-manifest.json" "$BK/vm-runtime-manifest.json.bak"
```

### 2. 建立 `.cd-host-config.json`（僅寫本機路徑與執行檔，不含密鑰）

```sh
cat > "$RT/.cd-host-config.json" <<'JSON'
{
  "pin_file": "~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env",
  "maintenance_marker_file": "~/.config/jcv-podcast/.qop28-maintenance",
  "node_binary": "/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node",
  "python_binary": "/opt/homebrew/bin/python3"
}
JSON
chmod 600 "$RT/.cd-host-config.json"
```

> 若正式機的 `deploy/drive-candidate-runtime.production.json` 仍需於 `prepare` 時覆寫為 Mac-mini 路徑（而非由 `JP-33` 統一），才在上方加入 `drive_candidate_runtime_override` 物件。

### 3. 將現行正式根登記為第一個 `completed` release

> `SRC_DIR` 為已包含 `JP-33` 與 `CD-4` 的乾淨 `release/p3-drive-flow-v3` 來源樹（`git archive` 匯出），`BASE_SHA` 為該 commit 40 碼 SHA。本指令預設**只做核對與登記**（建立 `releases/<BASE_SHA>/`、逐檔核對現行正式根與 `BASE_SHA` 及 pin 完全一致、設定 `current -> releases/<BASE_SHA>`、並以 `--allow-maintenance-marker` 跑完 5 lane ＋ `drive-receive --verify-only`），不會搬動任何資料，也不會移除你放的維護標記。

```sh
/usr/bin/python3 -I -B "$SRC_DIR/deploy/cd/release.py" bootstrap-baseline \
  --source-dir "$SRC_DIR" \
  --runtime-root "$RT" \
  --sha "$BASE_SHA"
```

確認回傳 JSON `"ok": true`、`"sync_live": false`、`verified_lanes` 包含 5 條 lane 且 `"drive_receive": "VERIFIED_ONLY"`。

### 4. 移除維護標記並驗證完整 healthcheck

```sh
rm -f "$MNT"

/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" \
  --expected-sha "$BASE_SHA" \
  --link "$RT/current"
```

---

## 五、啟用後驗收

1. 等待 `local.jcv.podcast.release`（300 秒）與 `local.jcv.podcast.drive-receive`（300 秒）各完成一次自然輪，確認 `~/Library/Logs/jcv-podcast/release.log` 與 `drive-receive.log` 皆為 `rc=0` 且無 `VM_RUNTIME_MANIFEST_*`／`VM_RUNTIME_CONFIG_*`。
2. 確認 `/Volumes/JCV-Projects/runtime/jcv-podcast` 目錄 inode 仍為原值、`.git/` 完好，週三／週五 `jcv-podcast-drive-feed` 無 `FORMAL_MAC_*` 錯誤。
3. 待 t8 在 `jcv-ops` `_cd/registry.json` 設 `release_branch = "release/p3-drive-flow-v3"` 並寫入初始 `state.json`（`last_completed_sha = BASE_SHA`、`components["podcast-runtime"].current_sha = BASE_SHA`）後，跑 `cd_puller.py run --dry-run` 確認無新提交時回報 `NO_CHANGE`（或有新提交時非禁止窗回報 `WOULD_DEPLOY`、禁止窗內回報 `WAIT_WINDOW`）。

---

## 六、緊急退回步驟

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"

# 若有前一個已驗證 release（PREV_SHA），可直接由 CD release.py rollback（會自動放標記→等停→由備份／journal 還原→驗證後解標記）
/usr/bin/python3 -I -B "$RT/releases/<PREV_SHA>/deploy/cd/release.py" rollback \
  --runtime-root "$RT" \
  --target "$RT/releases/<PREV_SHA>" \
  --link "$RT/current"

# 若需完全退回 CD-4 首次登記前狀態（尚未切過第二版）：
touch "$MNT"
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state ='
done
rm -f "$RT/current"
rm -f "$MNT"
```
確認 `~/Library/Logs/jcv-podcast/release.log` 下一輪 `rc=0`，且 `jcv-ops` 端保持 `enabled: false` 或暫停 `podcast-runtime`。
