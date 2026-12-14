# jcv-podcast mac-mini 拉取式 CD 啟用操作卡（方案 1｜給 HA，PR 不執行）

> **工單範圍**：本操作卡由 **CD-4** 依 2026-12-10 16:2x 主控裁示（方案 1）交付。**資料完全不搬、不連結；不改 LaunchAgent plist；不改 `.host-runtime/bin/jcv-podcast-lane.sh`；本 PR 不觸碰正式機、不執行遷移、不變更 `jcv-ops` registry。**

---

## 一、前置條件（缺一不可）

1. **`JP-33`（`c4f650a3`）與 `JP-34`（`dfa5e9a4`）已合併至 `release/p3-drive-flow-v3`，尚須完成 12/14 整版換版與驗證**：
   - 現行漂移盤點見 [DRIFT-AUDIT-20261210.md](DRIFT-AUDIT-20261210.md)。`JP-33`（`c4f650a3`）已於 `release/p3-drive-flow-v3` 吸收 EP78／12-10 overlay 差異，`JP-34`（`dfa5e9a4`）亦已於 `release/p3-drive-flow-v3` 完成 Mac-mini 主機識別與路徑本機化並重封 `deploy/vm-runtime-manifest.json`。
   - **12/14 整版換版完成前，CD-4 PR 不得合併，亦不得提前開啟 CD**：須先依本人裁示將正式機 `/Volumes/JCV-Projects/runtime/jcv-podcast` 整版換為 `release/p3-drive-flow-v3` 的 `dfa5e9a4` 並完成驗證，待主控通知後才可合併 CD-4，並使正式根與目標基準 `BASE_SHA` 一致（包含 `run-drive-receive-tick.py` 等本機化與 `PODCAST_VM_MANIFEST_SHA256` pin，否則 `healthcheck` 內的 `drive-receive --verify-only` 與漂移檢查會拒絕）。
2. **`jcv-ops` registry 設定同步（由 t8 開啟 registry）**：
   - 依 HA 12/9 23:0x 裁示 A，`qw2811569/jcv-podcast` 的 `release_branch` 設為 **`release/p3-drive-flow-v3`**。
   - `approved_contract_sha256` 填入 `deploy/cd.json` 的 SHA-256。
   - **`required_checks` 與純文件 commit 行為**：`deploy/cd.json` 要求 `fast` 與 `app-python313` 皆為 `success`；`cd_puller.py` 的 `evaluate_required_checks` 將 `skipped` 視為未通過（`FAILED`），因此不會把先前紅燈的程式 commit 帶上線。副作用：若 `release/p3-drive-flow-v3` 最新 commit 只改文件（`app-python313` 被 skip），CD 會安全暫停在未部署狀態，直到下一個程式 commit 通過兩項檢查。
   - 先保持 `enabled: false`，直到完成下方首次登記並通過 `--dry-run` 再開啟。
3. **人工關卡與放行權責說明（依 2026-12-11 本人與 HA 裁示）**：
   - **「CD 不用問」自動換版範圍**：CD 開通並完成自動還原演練後，凡已合併至 `release/p3-drive-flow-v3` 且同一 head CI 全綠的一般產品程式改動（包含隨程式更新重封的 `deploy/vm-runtime-manifest.json`、`**/*.schema.json`、`podcast/tools/vendor/**`），在非禁止窗由 CD 自動換上正式機，不再逐次問人；週三／週五 `15:00–19:30` 等 `blackout_windows` 一律不換。
   - **保留於 `manual_gate_paths` 的受控路徑**：CD 自身（`deploy/cd.json`、`deploy/cd/**`）、CI（`.github/workflows/**`）、相依套件（`package.json`、`package-lock.json`）、排程與主機入口（`**/*.plist`、`.host-runtime/**`、`deploy/systemd-user*/**`）及其他部署控制檔（`deploy/runtime-external-inputs.json`、`deploy/drive-candidate-runtime.production.json`、`deploy/check-runtime-closure.py`、`deploy/install-*.py`、`deploy/prepare-*.py`、`deploy/prod-controller/**`、`deploy/legacy-exclusion/**`）。
   - **HA 放行分級（誰放行、何時問本人）**：
     - **必須先問本人**：新增常駐排程（含新增 `*.plist`）、需要 `sudo`、改權限、碰憑證。
     - **由 HA 直接放行（不問本人）**：其餘命中關卡的改動（CD 本身、CI 設定、相依套件、既有排程與主機入口），由 HA 依 Opus 審查報告與 PR 內文「改檔摘要」核定放行。
     - **PR 改檔摘要與套件揭露義務**：凡動到關卡檔或合併後可進 CD 的 PR，內文須附「改檔摘要」（動到哪些關卡檔、為什麼、怎麼退回）；若新增相依套件，PR 須寫明來源與鎖定版本。
     - **路徑比對盲區規定**：`manual_gate_paths` 僅能比對檔案路徑，看不出「改權限」或「碰憑證」的內容改動；凡 PR 涉及這兩類修改，必須在 PR 改檔摘要顯式標註，並於合併前先問本人，以免合併後由 CD 直接帶上正式機。
4. **契約與離線驗證，以及啟用前自動還原演練**：
   - `/usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/validate_contract.py /Volumes/JCV-Projects/app/jcv-podcast/deploy/cd.json --json` 回傳 `"ok": true`。
   - **自動還原演練前置門**：正式將 `jcv-ops` registry 設為 `enabled: true` 之前，必須先在隔離暫存環境完成至少一次 `cd_puller` 自動還原演練（觸發 `healthcheck` 失敗 → 自動執行 `rollback` 回前一版並通過 `rollback_healthcheck`）且留下收據。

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

> 在 `JP-33`（`c4f650a3`）、`JP-34`（`dfa5e9a4`）完成 12/14 正式機整版換版與驗證，且 `CD-4` 隨後已合併至 `release/p3-drive-flow-v3` 並換上正式根、正式根已對應 `BASE_SHA` 後執行；不搬任何資料、不改 plist。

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

> `JP-34`（`dfa5e9a4`）已將 `deploy/drive-candidate-runtime.production.json` 統一為 Mac-mini 路徑，故僅於日後需要額外主機覆寫時，才在上方加入 `drive_candidate_runtime_override` 物件。

### 3. 將現行正式根登記為第一個 `completed` release

> `SRC_DIR` 為已包含 `JP-33`、`JP-34` 與 `CD-4` 的乾淨 `release/p3-drive-flow-v3` 來源樹（`git archive` 匯出），`BASE_SHA` 為該 commit 40 碼 SHA。本指令預設**只做核對與登記**（建立 `releases/<BASE_SHA>/`、逐檔核對現行正式根與 `BASE_SHA` 及 pin 完全一致、設定 `current -> releases/<BASE_SHA>`、並以 `--allow-maintenance-marker` 跑完 5 lane ＋ `drive-receive --verify-only`），不會搬動任何資料，也不會移除你放的維護標記。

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
4. 確認已完成隔離環境的自動還原演練（`healthcheck` 失敗 → 自動 `rollback` 至前版並通過 `rollback_healthcheck`）且留存收據後，才可將 `enabled` 設為 `true`。

---

## 六、合法更新 `.podcast-local.json` 後重建基準（`RELEASE_PIN_MISMATCH` 排除）

因每個 `releases/<sha>/.jcv-release-manifest.json` 皆綁定當時 `.podcast-local.json` 的 SHA-256，若合法異動過 `.podcast-local.json`（例如調整 `enabledLanes`），既有 `releases/<CURRENT_SHA>` 會報 `RELEASE_PIN_MISMATCH`，須在安全時窗重新登記該 `CURRENT_SHA`：

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"

[ ! -e "$MNT" ] && [ ! -L "$MNT" ] || { echo "ABORT: marker exists" >&2; exit 1; }
printf '{"owned_by":"manual-operator"}\n' > "$MNT" && chmod 600 "$MNT"
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state ='
done

# 若同時更新了 pin 檔內的 PODCAST_VM_CONFIG_SHA256，請先以安全方式寫入（切勿印出內容）
rm -f "$RT/current"
rm -rf "$RT/releases/$CURRENT_SHA"

/usr/bin/python3 -I -B "$SRC_DIR/deploy/cd/release.py" bootstrap-baseline \
  --source-dir "$SRC_DIR" \
  --runtime-root "$RT" \
  --sha "$CURRENT_SHA"

grep -q '"manual-operator"' "$MNT" && rm -f "$MNT"
/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "$CURRENT_SHA" --link "$RT/current"
```

---

## 七、緊急退回與 `CORRUPT_JOURNAL` 人工復原步驟

### 1. 標準純日誌退回（優先使用）

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"

# 若有先前交易日誌與備份（或已完成上一版），執行純日誌還原：
/usr/bin/python3 -I -B "$RT/releases/<PREV_SHA>/deploy/cd/release.py" rollback \
  --runtime-root "$RT" \
  --target "$RT/releases/<PREV_SHA>" \
  --link "$RT/current"
```

### 2. `CORRUPT_JOURNAL` 人工復原（`rollback` 保留維護標記並拒絕猜測時）

```sh
RT=/Volumes/JCV-Projects/runtime/jcv-podcast
PIN="$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env"
MNT="$HOME/.config/jcv-podcast/.qop28-maintenance"
BROKEN_BK="/Volumes/JCV-Projects/runtime/_cd/backups/corrupt-journal-$(date +%Y%m%dT%H%M%S)"

# 1. 檢視維護標記與最近交易日誌，確認排程 pid 已結束且所有 lane 為 not running
cat "$MNT"
cat "$RT/.cd-journal/latest.json" || true
ls -la "$RT/.cd-journal/"
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state ='
done

# 2. 依對應 tx-<ID>/backups/（或已驗證之前版 releases/<PREV_SHA>/）與 journal 核對差異後手動還原碼檔／manifest／pin／current
#    （backups/b*.bin 對應 journal.json 內 replaced_files / removed_files / manifest_backup；切勿印出 PIN 檔其他內容）
#    若要清除損毀日誌以免 preflight 持續報 CORRUPT_JOURNAL，先搬移備存再建乾淨快照：
mkdir -p "$BROKEN_BK" && chmod 700 "$BROKEN_BK"
mv "$RT/.cd-journal" "$BROKEN_BK/cd-journal.corrupt"

# 3. 解除前先以 --allow-maintenance-marker 確認 5 lane + drive-receive + 逐檔 sha 全過
/usr/bin/python3 -I -B "$RT/releases/<PREV_SHA>/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "<PREV_SHA>" --link "$RT/current" --allow-maintenance-marker

# 4. 確認該標記為 jcv-podcast-cd 或 rollback-corrupt-journal 所建後才移除，並再跑一次完整 healthcheck
grep -Eq '"jcv-podcast-cd"|"manual-operator"' "$MNT" && rm -f "$MNT"
/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "<PREV_SHA>" --link "$RT/current"
```

### 3. 退回 CD-4 首次登記前狀態（須同時刪 `current` 與 `releases/<BASE_SHA>`）

```sh
if [ ! -e "$MNT" ] && [ ! -L "$MNT" ]; then
  printf '{"owned_by":"manual-operator"}\n' > "$MNT" && chmod 600 "$MNT"
  for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
    launchctl print "gui/$(id -u)/local.jcv.podcast.$j" | grep -E 'state ='
  done
  rm -f "$RT/current"
  rm -rf "$RT/releases/$BASE_SHA"
  grep -q '"manual-operator"' "$MNT" && rm -f "$MNT"
fi
```
確認 `~/Library/Logs/jcv-podcast/release.log` 下一輪 `rc=0`，且 `jcv-ops` 端保持 `enabled: false` 或暫停 `podcast-runtime`。
