# jcv-podcast mac-mini 拉取式 CD 啟用操作卡（方案 1｜給 HA，PR 不執行）

> **工單範圍**：本操作卡由 **CD-4** 依 2026-12-10 16:2x 主控裁示（方案 1）交付。**資料完全不搬、不連結；不改 LaunchAgent plist；不改 `.host-runtime/bin/jcv-podcast-lane.sh`；本 PR 不觸碰正式機、不執行遷移、不變更 `jcv-ops` registry。**

---

## 一、前置條件（缺一不可）

1. **`JP-33`（`c4f650a3`）已合併，尚須完成剩餘本機化（如 `JP-34`）並換上正式機**：
   - 現行漂移盤點見 [DRIFT-AUDIT-20261210.md](DRIFT-AUDIT-20261210.md)。`JP-33`（`c4f650a3`）已於 `release/p3-drive-flow-v3` 吸收 EP78／12-10 overlay 差異；正式根其餘 Mac-mini 本機化與落後檔（`JP-34`）仍須先合併並換上正式機，使正式根現行實檔與目標基準 `BASE_SHA` 一致（包含 `run-drive-receive-tick.py` 等本機化與 `PODCAST_VM_MANIFEST_SHA256` pin，否則 `healthcheck` 內的 `drive-receive --verify-only` 與漂移檢查會拒絕）。
2. **`jcv-ops` registry 設定同步（由 t8 開啟 registry）**：
   - 依 HA 12/9 23:0x 裁示 A，`qw2811569/jcv-podcast` 的 `release_branch` 設為 **`release/p3-drive-flow-v3`**。
   - `approved_contract_sha256` 填入 `deploy/cd.json` 的 SHA-256。
   - **人工關卡說明**：第一階段維持 `deploy/vm-runtime-manifest.json` 與 `package-lock.json` 在 `manual_gate_paths`。這代表**任何列管程式碼或相依鎖定檔改動都需要人工放行**（等於 CD 負責預備與一鍵切換）；開 registry 後是否放寬由 HA 決定。
   - **`required_checks` 與純文件 commit 行為**：`deploy/cd.json` 要求 `fast` 與 `app-python313` 皆為 `success`；`cd_puller.py` 的 `evaluate_required_checks` 將 `skipped` 視為未通過（`FAILED`），因此不會把先前紅燈的程式 commit 帶上線。副作用：若 `release/p3-drive-flow-v3` 最新 commit 只改文件（`app-python313` 被 skip），CD 會安全暫停在未部署狀態，直到下一個程式 commit 通過兩項檢查。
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

### `activate`／`rollback` 安全不變量（純日誌制）
1. **日誌先寫、再掛維護標記、後等停**：`activate` 在建立 `.qop28-maintenance` **之前**就先寫入 `.cd-journal/tx-<id>/journal.json`（`state="PREPARING", mutated=False`），再建 `$HOME/.config/jcv-podcast/.qop28-maintenance`（若已存在任何維護標記則直接拒絕且絕不移除別人的標記）。接著 fail-closed 檢查 6 支 `local.jcv.podcast.*`（`launchctl` 查詢失敗或未明確回報 `not running` 一律視為忙碌）並取得 `producer.lock` 與 `drive-receive.lock`；等不到或換前發現漂移即清除自己建的標記、將日誌記為 `ABORTED`，零檔案更動。
2. **換前全檔驗對＋完整備份**：驗證正式根每一個 `vm-runtime-manifest.json` 列管檔、檔案權限、`vm-runtime-manifest.json` 與 `runtime-external-inputs.json` 本身及 pin 與前版一致（有漂移即拒絕）；將所有要替換／移除的舊檔（**bytes 與 file mode**）與兩份政策檔備份至 `.cd-journal/tx-<id>/backups/`。
3. **嚴格切換順序**：`程式檔（含新增、替換、移除舊檔；絕不覆寫 runtime-external-inputs.json 所列資料）` → `deploy/vm-runtime-manifest.json` → pin 檔（**以 bytes 模式僅更新 `PODCAST_VM_MANIFEST_SHA256` 那一行，保留 CRLF／LF 與其餘所有行**）→ `current` symlink。
4. **中途失敗保留標記**：進入寫入階段（`mutated=True`）後任一步失敗或被 `SIGKILL`，日誌留存步驟且**保留 `.qop28-maintenance` 不移除**，讓所有 lane 維持 exit 75 停住，不跑混版。
5. **純日誌 `rollback`（無後備覆寫）**：
   - **無日誌或未動過檔**（`PREPARING`／`MARKER_SET`／`BACKUP_DONE`／`ABORTED`／`ROLLED_BACK`）：**一個檔都不動**，僅清除自己所建且原行程已死的標記（絕不刪操作者標記），回報 `NOTHING_TO_ROLL_BACK`，絕不覆寫正式根既有漂移。
   - **動過檔的交易**（`CODE_PROJECTING`..`COMPLETED`／`FAILED`）：只用該筆日誌＋備份還原（含刪除新版新增檔與復原被刪檔），**絕不讀取壞版本的 manifest 或任何新版程式**；可重複執行且可接手已死行程的同類標記。
   - **日誌損毀（`CORRUPT_JOURNAL`）**：立即停住、**保留維護標記讓 lane 停住**、報錯交由人工處理，絕不猜測還原。

---

## 四、首次啟用步驟（由 HA 於週四白天執行）

> 在 `JP-33` 已合併並換上正式機、正式根已對應 `BASE_SHA` 後執行；不搬任何資料、不改 plist。

### 1. 先放維護標記，再確認排程停妥並備份

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"
BK="/Volumes/JCV-Projects/runtime/_cd/backups/jcv-podcast-pre-cd4-$(date +%Y%m%dT%H%M%S)"

# 1. 先確認沒有其他人既有的維護標記，確認無誤後才建立（切勿覆蓋或誤刪他人標記）
if [ -e "$MNT" ] || [ -L "$MNT" ]; then
  echo "ABORT: maintenance marker already exists: $MNT" >&2
  exit 1
fi
printf '{"owned_by":"manual-operator"}\n' > "$MNT"
chmod 600 "$MNT"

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

確認回傳 JSON `"ok": true`、`verified_lanes` 包含 5 條 lane 且 `"drive_receive": "VERIFIED_ONLY"`。（若此步失敗，`bootstrap-baseline` 會自動撤回本次建立的 `current` 與 `releases/<BASE_SHA>`，不會阻塞重跑。）

### 4. 確認標記歸屬後移除維護標記並驗證完整 healthcheck

```sh
# 僅移除自己上面建立的 manual-operator 標記（不可誤刪 CD 程式正在使用的 jcv-podcast-cd 標記）
grep -q '"manual-operator"' "$MNT" && rm -f "$MNT"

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

# 若有先前的交易紀錄與備份，優先執行純日誌還原（失敗時若為過期 dead-PID CD 標記可重跑接手）：
/usr/bin/python3 -I -B "$RT/releases/<PREV_SHA>/deploy/cd/release.py" rollback \
  --runtime-root "$RT" \
  --target "$RT/releases/<PREV_SHA>" \
  --link "$RT/current"

# 若遇 CORRUPT_JOURNAL 或需要人工接手停滯之維護標記：
# 1. 先檢查 $MNT 內容（cat "$MNT"）與 .cd-journal/latest.json，確認 owned_by 與 pid 已結束，且無混版後才人工處置；
# 2. 若需完全退回 CD-4 首次登記前狀態（尚未切過第二版）：
if [ ! -e "$MNT" ] && [ ! -L "$MNT" ]; then
  printf '{"owned_by":"manual-operator"}\n' > "$MNT"
  for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
    launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state ='
  done
  rm -f "$RT/current"
  grep -q '"manual-operator"' "$MNT" && rm -f "$MNT"
fi
```
確認 `~/Library/Logs/jcv-podcast/release.log` 下一輪 `rc=0`，且 `jcv-ops` 端保持 `enabled: false` 或暫停 `podcast-runtime`。
