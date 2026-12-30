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
   - **`required_checks` 與全量 CI**：`deploy/cd.json` 要求 `fast`、`tests-rest (1)`、`tests-rest (2)`、`tests-local` 與 `app-python313` 五項皆為 `success`；推到 `release/p3-drive-flow-v3` 時，`scripts/ci/ci_scope.py` 一律當成全部要跑，不跳過任何一項（不會因只改文件而跳過檢查、停在未部署）。
   - **結束碼約定（JO-73，每 5 分鐘輪詢一次，`budget_sec = 1200`）**：
     - `preflight`、`prepare_release` 回 **`75`**＝正在忙（排程在跑、鎖被佔、或已有維護標記），下一輪自動再試；回 **`76`**＝要人看過才裝（例如真檔重跑有差異還沒寫原因，或 `prev_sha` 不在主線上），通知一次，補完後自己接著裝。
     - `activate` 回 **`75`**＝一個檔都沒動、正在忙，且已收掉自己建的標記、日誌記成 `ABORTED`；已動過檔才失敗的一律照舊回 `1`（絕不回 `75`）。
     - `preflight` 以唯讀方式檢查 6 支 `local.jcv.podcast.*` 與兩支鎖檔（`producer.lock`、`drive-receive.lock`，不建立鎖檔）；鎖檔不由 `deploy/cd.json` 的 `lock_files` 檢查，統一由 `preflight` 回 `75`，讓引擎計入 `WAIT_BUSY` 並在久等時通知。`activate` 在正式根等待排程與鎖檔的上限為 **120 秒**；`rollback` 亦明傳 `--lock-wait-sec 120` 等待正在跑的排程結束，若等滿 120 秒仍忙碌，引擎會立刻通知「退回失敗」並暫停交由人工處理。自動換版打開以後，手動安裝包動手前先把這個元件暫停。
   - 先保持 `enabled: false`，直到完成下方首次登記並通過 `--dry-run` 再開啟。
3. **人工關卡與放行權責說明（依 JP-104 自動換版規則）**：
   - **「檢查一過就換」自動換版範圍**：凡已合併至 `release/p3-drive-flow-v3` 且五項 CI 全綠、命中 `path_filters` 的提交（包含隨程式更新重封的 `deploy/vm-runtime-manifest.json`、`**/*.schema.json`、`podcast/tools/vendor/**`），在非禁止窗內十分鐘內自動換上正式機，不再逐次問人、不再等特定白天時窗。只改 `README.md` 或 CI 檔案、未命中 `path_filters` 的合併，引擎會記為 `NO_MATCHING_COMPONENTS`（沒有要換的東西），正式機不動。
   - **保留於 `manual_gate_paths` 的受控路徑（僅 8 條）**：`deploy/cd.json`、`deploy/cd/release.py`、`deploy/cd/manual/**`、`**/*.plist`、`.host-runtime/**`、`deploy/runtime-external-inputs.json`、`deploy/drive-candidate-runtime.production.json`、`package-lock.json`。需要搬資料或手動步驟的換版，在 `deploy/cd/manual/` 加一個說明檔，引擎會自動停下來等人。
   - **真檔重跑關卡（`deploy/cd/replay_gate.py`）**：
     - `prepare_release` 第一步呼叫 `replay_gate.py gate`。已有同組 `{prev_sha}`→`{sha}` 合格收據就直接回 `0`；否則以 `replay.py formal-root --baseline <prev> --release <sha> --repo <git-repo> --reasons <json>` 執行重跑（預設使用 `/opt/homebrew/bin/python3 -B`，結束碼 `0` 才算過，收據 `inputs_sha256` 即 `fixture_set`），並比對 PR 內 `deploy/cd/replay-result.json`。
     - 跨多版一次換版時，沿 `git log --first-parent` 讀取每一版的 `deploy/cd/replay-result.json` 並串接同集同檔的指紋鏈（`A→B` 新指紋等於 `B→C` 舊指紋，兩句原因都保留）；`{prev_sha}` 不在主線上時回 `76`（此時由 t11 跑一次 `replay.py` 留下合格收據，下一輪就會自己接著裝）。`fixture_set` 真檔換組不會單獨觸發 `76`，只多印一行「真檔換過了」，仍只看這次重跑的差異有沒有對上原因（零差異或全對上照常回 `0`；有缺原因才回 `76`）。
     - `deploy/cd/replay-result.json` 不列進 `deploy/vm-runtime-manifest.json`；GitHub CI `fast` 會執行 `replay_gate.py check-pr` 核對清單指紋與每筆差異原因。
     - 有差異尚未寫原因時，差異清單存至 `<runtime_root>/.cd-replay-state/pending-<prev_sha>-<sha>.json`，回 `76` 並於最後一行印出「有 N 個檔跟上一版不一樣，還沒寫原因」；下一輪同一對版號不重跑整套，只重看原因補了沒。程式錯誤、逾時、少檔或 `expectations` 失敗一律回 `1`（絕不當成過）。
   - **HA 放行分級（誰放行、何時問本人）**：
     - **必須先問本人**：新增常駐排程（含新增 `*.plist`）、需要 `sudo`、改權限、碰憑證。
     - **由 HA 直接放行（不問本人）**：其餘命中關卡的改動（CD 本身、CI 設定、相依套件、既有排程與主機入口），由 HA 依 Opus 審查報告與 PR 內文「改檔摘要」核定放行。
     - **PR 改檔摘要與套件揭露義務**：凡動到關卡檔或合併後可進 CD 的 PR，內文須附「改檔摘要」（動到哪些關卡檔、為什麼、怎麼退回）；若新增相依套件，PR 須寫明來源與鎖定版本。
     - **路徑比對盲區規定**：`manual_gate_paths` 僅能比對檔案路徑，看不出「改權限」或「碰憑證」的內容改動；凡 PR 涉及這兩類修改，必須在 PR 改檔摘要顯式標註，並於合併前先問本人，以免合併後由 CD 直接帶上正式機。
4. **契約與離線驗證，以及啟用前自動還原演練**：
   - `/usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/validate_contract.py /Volumes/JCV-Projects/app/jcv-podcast/deploy/cd.json --json` 回傳 `"ok": true`。
   - **自動還原演練前置門**：正式將 `jcv-ops` registry 設為 `enabled: true` 之前，必須先在隔離暫存環境完成至少一次 `cd_puller` 自動還原演練（觸發 `healthcheck` 失敗 → 自動執行 `rollback` 回前一版並通過 `rollback_healthcheck`）且留下收據。

---

## 二、自動換版與禁止時窗

- **自動換版**：合併到 `release/p3-drive-flow-v3` 且五項檢查全綠後，只要不在下列禁止窗（且距離進入禁止窗大於 `budget_sec = 1200` 秒），CD 引擎每 5 分鐘輪詢一次，十分鐘內自動開始換版（不必再等到特定星期或白天時窗）。
- **避開所有禁止窗與排程（Asia/Taipei）**：
  - 週二 `18:15–21:00`（盤後與錄前檢查窗）。
  - 週四 `18:20–21:00`（盤後與錄前檢查窗）。
  - 週三 `13:35–21:00`（盤後、錄音與放料窗）。
  - 週五 `13:35–23:00`（盤後、放料與選股延長保護窗，選股最長四小時）。
  - 每日 `22:20–00:20`（夜間結算與跨日保護窗）。
  - 週三、週五 `09:20–09:50`、`12:20–12:50`（早／午間錄前檢查窗）。
  - 週六 `00:00–02:00`（主線截止檢查窗）。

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
   - **已在目標版**（`COMPLETED` 且日誌目標、退回目標和 `current` 一致）也回 `NOTHING_TO_ROLL_BACK`，不覆寫檔案。
   - **已完成換版**（`COMPLETED`）且要退回前版時，先核對日誌的 `from_sha`、目標版完整性和設定。任一不符就拒絕，不改檔也不建標記。未完成交易仍先掛標記。
   - **其餘動過檔的交易**（`CODE_PROJECTING`..`COMPLETED`／`FAILED`／`ROLLING_BACK`）：只用該筆日誌＋備份還原（含刪除新版新增檔與復原被刪檔），**絕不讀取壞版本的 manifest 或任何新版程式**；可重複執行且可接手已死行程的同類標記。
   - **日誌損毀（`CORRUPT_JOURNAL`）**：立即停住、**保留維護標記讓 lane 停住**、報錯交由人工處理，絕不猜測還原。

---

## 四、首次啟用步驟（於非禁止時窗執行）

> 在 `JP-33`（`c4f650a3`）、`JP-34`（`dfa5e9a4`）完成 12/14 正式機整版換版與驗證，且 `CD-4` 隨後已合併至 `release/p3-drive-flow-v3` 並換上正式根、正式根已對應 `BASE_SHA` 後執行；不搬任何資料、不改 plist。

**lane 未停時的處理（§四、§六、§七.3 共用）**：每段在獨立 shell 執行。若查詢失敗或尚在執行，標記會擋下後續排程，既有工作仍須等它結束。僅限剛建立標記、在首次 lane 檢查就中止且尚未改檔時，保留標記，隔 30 秒重新執行該段的 `for j ... done`（§四另查 drive-feed），最多等 5 分鐘。全部明確為 `not running` 後，以畫面上的路徑、建立時間及 `manual-operator` 內容核對是本人這次建立且無他人接手，才用 `rm "$MNT"` 移除並重跑整段。逾時、來源不明、已動檔或健檢失敗都要保留標記交 HA。§七.2 的 CD 標記只依復原程序解除。

### 1. 先放維護標記，再確認排程停妥並備份

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
PIN="${PIN:-$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
BK="${BK:-/Volumes/JCV-Projects/runtime/_cd/backups/jcv-podcast-pre-cd4-$(date +%Y%m%dT%H%M%S)}"
: "${RT:?}" "${PIN:?}" "${MNT:?}" "${BK:?}"

# 1. 先確認沒有其他人既有的維護標記，確認無誤後才建立（切勿覆蓋或誤刪他人標記）
if [ -e "$MNT" ] || [ -L "$MNT" ]; then
  echo "ABORT: maintenance marker already exists: $MNT" >&2
  exit 1
fi
mkdir -p "$(dirname "$MNT")"
(umask 077; set -C; printf '{"owned_by":"manual-operator"}\n' > "$MNT")
chmod 600 "$MNT"

# 2. 阻塞式確認 6 支 local.jcv.podcast.* 與 drive-feed 均為 not running（任一仍在跑或查詢失敗立即中止）
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  out=$(launchctl print "gui/$(id -u)/local.jcv.podcast.$j" 2>&1) || { echo "ABORT: launchctl probe failed for $j；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
  printf '%s\n' "$out" | grep -Eq '(^|[[:space:]])state[[:space:]]*=[[:space:]]*not running([[:space:]]|$)' || { echo "ABORT: lane $j is not stopped；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
done
df_out=$(launchctl print "gui/$(id -u)/jcv-podcast-drive-feed" 2>&1) || { echo "ABORT: launchctl probe failed for jcv-podcast-drive-feed；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
printf '%s\n' "$df_out" | grep -Eq '(^|[[:space:]])state[[:space:]]*=[[:space:]]*not running([[:space:]]|$)' || { echo "ABORT: jcv-podcast-drive-feed is not stopped；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }

# 3. 唯讀備份現行 manifest、config 與 pin（不印出 pin 內容）
mkdir -p "$BK"
chmod 700 "$BK"
cp -p "$PIN" "$BK/mac-pins.runtime-jcv-podcast.env.bak"
cp -p "$RT/.podcast-local.json" "$BK/.podcast-local.json.bak"
cp -p "$RT/deploy/vm-runtime-manifest.json" "$BK/vm-runtime-manifest.json.bak"
```

### 2. 建立 `.cd-host-config.json`（僅寫本機路徑與執行檔，不含密鑰）

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
: "${RT:?}"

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
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
: "${RT:?}" "${SRC_DIR:?}" "${BASE_SHA:?}"
[ -d "$SRC_DIR" ] || { echo "ABORT: missing SRC_DIR: $SRC_DIR" >&2; exit 1; }
[ "${#BASE_SHA}" -eq 40 ] || { echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1; }
case "$BASE_SHA" in *[!0-9a-f]*) echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1 ;; esac

/usr/bin/python3 -I -B "$SRC_DIR/deploy/cd/release.py" bootstrap-baseline \
  --source-dir "$SRC_DIR" \
  --runtime-root "$RT" \
  --sha "$BASE_SHA"
```

確認回傳 JSON `"ok": true`、`verified_lanes` 包含 5 條 lane 且 `"drive_receive": "VERIFIED_ONLY"`。（若此步失敗，`bootstrap-baseline` 會自動撤回本次建立的 `current` 與 `releases/<BASE_SHA>`，不會阻塞重跑。）

### 4. 確認標記歸屬後移除維護標記並驗證完整 healthcheck

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
: "${RT:?}" "${MNT:?}" "${BASE_SHA:?}"
[ "${#BASE_SHA}" -eq 40 ] || { echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1; }
case "$BASE_SHA" in *[!0-9a-f]*) echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1 ;; esac

# 僅移除自己上面建立的 manual-operator 標記（不可誤刪 CD 程式正在使用的 jcv-podcast-cd 標記）
grep -Fxq '{"owned_by":"manual-operator"}' "$MNT"
rm "$MNT"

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

### 隔離還原演練與收據

在 mac-mini 已審查的任務 worktree 根目錄執行。使用開發端的真 `cd_puller.py`、本機合成 Git 版本與隔離 runtime。GitHub checks、launchctl、Telegram 用替身，測試指定不存在的 `no-tg.env`。

```sh
set -eu
: "${PWD:?}"
mkdir -p .tmp
TMPDIR="$PWD/.tmp" PYTHONDONTWRITEBYTECODE=1 PODCAST_SAVE_REHEARSAL=1 python3 deploy/cd/test_release.py -v PodcastCdTest.test_real_cd_puller_gates_windows_auto_rollback_and_deploy
```

只驗本次輸出 `Rehearsal receipt:` 所指的 `.tmp/rehearsal-receipt/<tx_id>.json`，交主控移至 tools/ 保存。`skipped`、無新檔或只有舊收據都不算通過。核對 `tested_head_sha` 與受審 HEAD 一致、`cd_puller_sha256` 與本次使用的 `cd_puller.py` SHA-256 一致、`tx_id` 與檔名一致。再核對 `state=ROLLED_BACK`、不同的 `from_sha`（前版）與 `target_sha`（失敗新版）、非空 `rolled_back_at_utc`，以及四步 `returncode` 依序為 `activate=0`、`healthcheck=1`（刻意觸發）、`rollback=0`、`rollback_healthcheck=0`。

## 六、合法更新 `.podcast-local.json` 後重建基準（`RELEASE_PIN_MISMATCH` 排除）

因每個 `releases/<sha>/.jcv-release-manifest.json` 皆綁定當時 `.podcast-local.json` 的 SHA-256，若合法異動過 `.podcast-local.json`（例如調整 `enabledLanes`），既有 `releases/<CURRENT_SHA>` 會報 `RELEASE_PIN_MISMATCH`，且必須同步更新 pin 檔內的 `PODCAST_VM_CONFIG_SHA256`（否則 `healthcheck` 與各 lane 會報 `EXTERNAL_CONFIG_PIN_MISMATCH`／`VM_RUNTIME_CONFIG_PIN_MISMATCH`），須在安全時窗重新登記該 `CURRENT_SHA`：

從已審查的 CD-4c 原始碼根目錄執行，`SRC_DIR` 須為現版的乾淨匯出。先驗證候選版與現版一致，再把舊版移入畫面列出的重建目錄，健檢通過才刪備份。換版前中止會清除本次候選目錄。換版時健檢失敗會還原原版與 pin，保留重建目錄供排查。兩者都保留標記，交 HA 核對 `current`、設定與 pin 後重試。**重建後不能直接退回更早的版本**，前版仍綁舊設定。遇到 `RELEASE_PIN_MISMATCH` 時停止，不可改走 §七的 activate 或手動還原。交 HA 先核准並恢復相容設定和 pin，再重建現版基準。

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
PIN="${PIN:-$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
: "${RT:?}" "${PIN:?}" "${MNT:?}" "${CURRENT_SHA:?}" "${SRC_DIR:?}"
[ -d "$SRC_DIR" ] || { echo "ABORT: missing SRC_DIR: $SRC_DIR" >&2; exit 1; }
[ "${#CURRENT_SHA}" -eq 40 ] || { echo "ABORT: CURRENT_SHA must be 40-char hex" >&2; exit 1; }
case "$CURRENT_SHA" in *[!0-9a-f]*) echo "ABORT: CURRENT_SHA must be 40-char hex" >&2; exit 1 ;; esac
[ ! -L "$RT/releases" ] && [ ! -L "$RT/releases/$CURRENT_SHA" ] && [ -d "$RT/releases/$CURRENT_SHA" ] &&
  [ "$(readlink "$RT/current")" = "$RT/releases/$CURRENT_SHA" ] || { echo "ABORT: current does not match CURRENT_SHA" >&2; exit 1; }

[ ! -e "$MNT" ] && [ ! -L "$MNT" ] || { echo "ABORT: marker exists" >&2; exit 1; }
mkdir -p "$(dirname "$MNT")"
(umask 077; set -C; printf '{"owned_by":"manual-operator"}\n' > "$MNT")
chmod 600 "$MNT"
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  out=$(launchctl print "gui/$(id -u)/local.jcv.podcast.$j" 2>&1) || { echo "ABORT: launchctl probe failed for $j；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
  printf '%s\n' "$out" | grep -Eq '(^|[[:space:]])state[[:space:]]*=[[:space:]]*not running([[:space:]]|$)' || { echo "ABORT: lane $j is not stopped；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
done

# 從審查過的 CD-4c 原始碼根目錄操作。先準備候選版，不碰現版。
/usr/bin/python3 -I -B - "$RT" "$PIN" "$MNT" "$CURRENT_SHA" "$SRC_DIR" <<'PY'
import os, re, shutil, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / "deploy/cd"))
import release as cd

rt, pin, marker, sha, src = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], Path(sys.argv[5])
link, current = rt/"current", rt/"releases"/sha
if cd._resolve_pin_file(rt, None) != pin or cd._resolve_maintenance_marker(rt, None) != marker:
    raise SystemExit("ABORT: host paths differ")
cd.cmd_preflight(src, rt, require_migrated=False, allow_maintenance_marker=True)
if not cd.verify_release_dir(current)[0]:
    raise SystemExit("ABORT: current verification failed")
stage = Path(tempfile.mkdtemp(prefix=".rebuild-", dir=rt))
locks = []
try:
    candidate, backup = stage/"candidate", stage/"previous"
    print("Rebuild directory:", stage, flush=True)
    cd.cmd_prepare(src, rt, candidate, sha)
    # 僅允許設定雜湊變動，程式、政策檔、wrapper 必須同版。
    for rel in (cd.VM_MANIFEST_REL, cd.EXTERNAL_INPUTS_REL, "deploy/cd/release.py"):
        if (candidate/rel).read_bytes() != (current/rel).read_bytes():
            raise SystemExit("ABORT: source differs from current")
    cd._verify_live_parity(rt, candidate, pin)
    cd._assert_regular_file(pin, "pin")
    raw, mode = pin.read_bytes(), pin.stat().st_mode & 0o777
    def update(m):
        _, quote = cd._strip_optional_quotes_bytes(m[2].strip())
        return m[1] + quote + cd._file_sha256(rt/cd.LOCAL_CONFIG_REL).encode("ascii") + quote + m[3]
    updated, count = re.subn(rb"^([ \t]*(?:export[ \t]+)?PODCAST_VM_CONFIG_SHA256=)([^\r\n]*)(\r?)$", update, raw, flags=re.M)
    if count != 1:
        raise SystemExit("ABORT: expected exactly one config pin")
    locks = cd._wait_lanes_and_acquire_locks(rt, cd._load_host_config(rt), wait_sec=5)
    if os.readlink(link) != str(current):
        raise SystemExit("ABORT: current changed")
    current.rename(backup)
except BaseException:
    cd._release_runtime_locks(locks)
    if not backup.exists():
        shutil.rmtree(stage)
    raise
try:
    try:
        candidate.rename(current)
        cd._atomic_write_bytes(pin, updated, mode)
        cd.cmd_healthcheck(rt, sha, link, allow_maintenance_marker=True)
    except BaseException:
        if current.exists():
            current.rename(candidate)
        backup.rename(current)
        cd._atomic_write_bytes(pin, raw, mode)
        raise
    shutil.rmtree(backup)
    stage.rmdir()
finally:
    cd._release_runtime_locks(locks)
PY

grep -Fxq '{"owned_by":"manual-operator"}' "$MNT"
rm "$MNT"
/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "$CURRENT_SHA" --link "$RT/current"
```

---

## 七、緊急退回與 `CORRUPT_JOURNAL` 人工復原步驟

### 1. 標準純日誌退回（優先使用）

> **退回判定準則**：**必須看到 `"status": "ROLLED_BACK"` 才算完成退回**。若先前有一次換版因 lane 忙或 preflight 被拒而留下 `ABORTED` 日誌，`rollback` 會回傳 `ok: true` 與 `"status": "NOTHING_TO_ROLL_BACK"` 且正式機仍留在現版（`CURRENT_SHA`）。若看到 `NOTHING_TO_ROLL_BACK` 且 `current` 尚未指向 `PREV_SHA`，下方腳本會回傳 exit code 2 提醒改跑緊接在後的舊版 `activate` 指令。

從已審查的 CD-4c 原始碼根目錄執行，確保即使前版較舊也會先驗證目標。失敗時依畫面核對標記，若仍在，保留並交 HA 處理。

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
report_marker() {
  [ "$?" -ne 0 ] || return 0
  /usr/bin/python3 -I -B - "$RT" >&2 <<'PY_MARKER' || echo "標記狀態不明，請交 HA 核對" >&2
import sys
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / "deploy/cd"))
import release as cd
rt = Path(sys.argv[1])
marker = cd._resolve_maintenance_marker(rt, None)
try:
    journal, _ = cd._load_latest_journal_strict(rt)
except cd.ReleaseError:
    journal = None
if journal and isinstance(journal.get("marker_path"), str):
    marker = Path(journal["marker_path"])
print("標記仍在" if marker.exists() or marker.is_symlink() else "未留標記", marker)
PY_MARKER
}
trap report_marker EXIT
: "${RT:?}" "${PREV_SHA:?}"
[ "${#PREV_SHA}" -eq 40 ] || { echo "ABORT: PREV_SHA must be 40-char hex" >&2; exit 1; }
case "$PREV_SHA" in *[!0-9a-f]*) echo "ABORT: PREV_SHA must be 40-char hex" >&2; exit 1 ;; esac

RB_OUT=$(/usr/bin/python3 -I -B deploy/cd/release.py rollback \
  --runtime-root "$RT" \
  --target "$RT/releases/$PREV_SHA" \
  --link "$RT/current")
printf '%s\n' "$RB_OUT"

RB_STATUS=$(printf '%s' "$RB_OUT" | /usr/bin/python3 -I -B -c 'import json,sys; print(json.load(sys.stdin).get("status",""))')
if [ "$RB_STATUS" = "ROLLED_BACK" ]; then
  /usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
    --runtime-root "$RT" --expected-sha "$PREV_SHA" --link "$RT/current"
elif [ "$RB_STATUS" = "NOTHING_TO_ROLL_BACK" ]; then
  CUR_TARGET=$(readlink "$RT/current" 2>/dev/null || true)
  case "$CUR_TARGET" in
    *"/$PREV_SHA"|"$PREV_SHA")
      echo "current already points to $PREV_SHA"
      /usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
        --runtime-root "$RT" --expected-sha "$PREV_SHA" --link "$RT/current"
      ;;
    *)
      echo "ABORT: rollback returned NOTHING_TO_ROLL_BACK while current ($CUR_TARGET) != $PREV_SHA; run activate fallback below." >&2
      exit 2
      ;;
  esac
else
  echo "ABORT: unexpected rollback status: $RB_STATUS" >&2
  exit 1
fi
```

若上面因先前 `ABORTED` 日誌而回報 `NOTHING_TO_ROLL_BACK`（exit 2）且 `current` 仍在 `$CURRENT_SHA`，改執行舊版 `activate` 退回 `$PREV_SHA`：

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
: "${RT:?}" "${PREV_SHA:?}" "${CURRENT_SHA:?}"
for s in "$PREV_SHA" "$CURRENT_SHA"; do
  [ "${#s}" -eq 40 ] || { echo "ABORT: SHA must be 40-char hex" >&2; exit 1; }
  case "$s" in *[!0-9a-f]*) echo "ABORT: SHA must be 40-char hex" >&2; exit 1 ;; esac
done

/usr/bin/python3 -I -B "$RT/releases/$PREV_SHA/deploy/cd/release.py" activate \
  --runtime-root "$RT" \
  --target "$RT/releases/$PREV_SHA" \
  --link "$RT/current" \
  --prev-sha="$CURRENT_SHA"

/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "$PREV_SHA" --link "$RT/current"
```

### 2. `CORRUPT_JOURNAL` 人工復原（`rollback` 保留維護標記並拒絕猜測時）

先暫停 CD，核對這次失敗的換版收據、維護標記與行程已退出。先查交易編號，這段不需要 `TX_ID`。

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
: "${RT:?}" "${MNT:?}"
cat "$MNT"
cat "$RT/.cd-journal/latest.json" || true
ls -lt "$RT/.cd-journal/"
```

從 `latest.json` 的 `tx_id` 取得 `TX_ID`。若損毀，從 `tx-<id>` 取掉前綴，依收據時間、換版前後 SHA 與標記交叉核對，不可只看排序。從同一次換版收據填入前版 `PREV_SHA`、失敗新版 `TARGET_SHA`，無法唯一確認就保留標記交 HA。以下從已審查的 CD-4b 原始碼根目錄執行，先確認兩版是可信的唯讀版本、標記確屬這次 CD 且無人持有。

- 預設使用交易備份。任一驗證失敗就停，不會自動改走別條路。
- 若連 `journal.json` 都壞了，先以換版前備份核實新版獨有路徑原先均不存在，兩版清單無誤後，才由 HA 設 `RECOVERY_SOURCE=release` 執行同一段。直接用 `releases/$PREV_SHA` 還原，僅移除內容仍符合新版清單的新增檔。若任一版本無法驗證、設定不符或新檔原先已有資料，停止並交 HA 找完整備份。完成後取消該變數。
- 健檢失敗時保留原日誌和標記，排除原因後用同一筆交易重跑，無須手動搬回日誌。

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
PIN="${PIN:-$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
BROKEN_BK="${BROKEN_BK:-/Volumes/JCV-Projects/runtime/_cd/backups/corrupt-journal-$(date +%Y%m%dT%H%M%S)}"
: "${RT:?}" "${PIN:?}" "${MNT:?}" "${BROKEN_BK:?}" "${PREV_SHA:?}" "${TARGET_SHA:?}" "${TX_ID:?}"
for s in "$PREV_SHA" "$TARGET_SHA"; do
  [ "${#s}" -eq 40 ] || exit 1
  case "$s" in *[!0-9a-f]*) exit 1 ;; esac
done
case "$TX_ID" in ""|*[!A-Za-z0-9._-]*) echo "ABORT: invalid TX_ID" >&2; exit 1 ;; esac
[ ! -e "$BROKEN_BK" ] && [ ! -L "$BROKEN_BK" ] || exit 1
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  out=$(launchctl print "gui/$(id -u)/local.jcv.podcast.$j" 2>&1) || { echo "ABORT: launchctl probe failed for $j；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
  printf '%s\n' "$out" | grep -Eq '(^|[[:space:]])state[[:space:]]*=[[:space:]]*not running([[:space:]]|$)' || { echo "ABORT: lane $j is not stopped；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
done

/usr/bin/python3 -I -B - "$RT" "$PIN" "$MNT" "$PREV_SHA" "$TARGET_SHA" "$TX_ID" "${RECOVERY_SOURCE:-journal}" <<'PY'
import os, re, stat, sys
from pathlib import Path
sys.path.insert(0, str(Path.cwd() / "deploy/cd"))
import release as cd

rt, pin, marker = map(Path, sys.argv[1:4])
prev, target, tx, source = sys.argv[4:]
def require(ok, reason):
    if not ok:
        raise SystemExit("ABORT: " + reason)

require(prev != target and source in ("journal", "release"), "check SHAs and recovery source")
for d in (rt, rt/"releases", rt/".cd-journal", rt/".cd-journal"/("tx-"+tx)):
    cd._assert_real_dir(d, "recovery directory")
require(cd._resolve_pin_file(rt, None) == pin and cd._resolve_maintenance_marker(rt, None) == marker,
        "host paths differ")
owner = cd._read_owned_marker(marker)
require(owner and (owner.get("tx_id") == tx or owner.get("phase") == "rollback-corrupt-journal")
        and cd._pid_dead_or_self(owner.get("pid")), "unexpected or busy marker")
link = rt/"current"
require(cd._active_release_from_link(link, rt)[0] in (prev, target), "unexpected current")
old, new = rt/"releases"/prev, rt/"releases"/target
protected = set()
for root in (old, new):
    require(cd.verify_release_dir(root)[0], "release verification failed")
    meta = cd._load_json_regular(root/cd.RELEASE_MANIFEST_FILENAME, "release metadata")
    require(meta["sha"] == root.name and meta["vm_runtime_manifest_sha256"] == cd._file_sha256(root/cd.VM_MANIFEST_REL),
            "release identity mismatch")
    protected.update(cd._load_external_inputs(root))
cd._assert_regular_file(rt/cd.LOCAL_CONFIG_REL, "config")
require(cd._load_json_regular(old/cd.RELEASE_MANIFEST_FILENAME, "previous")["vm_config_sha256"]
        == cd._file_sha256(rt/cd.LOCAL_CONFIG_REL), "previous config mismatch")
before = cd._load_vm_manifest(old)[1]
after = cd._load_vm_manifest(new)[1]
policies = [cd.EXTERNAL_INPUTS_REL, cd.VM_MANIFEST_REL]
added = set(after) - set(before)
require(not set(policies).intersection(set(before) | set(after)), "policy overlap")
for rel in set(before) | set(after) | set(policies):
    cd._validate_rel_path(rel, "projection")
    require(not cd._is_forbidden_projection_rel(rel, protected), "protected path")
    dst = rt/rel
    cd._assert_no_symlink_ancestors(dst, rt)
    require(not dst.is_symlink() and (not dst.exists() or dst.is_file()), "unsafe destination")
for rel in added:
    require(not (rt/rel).exists() or cd._file_sha256(rt/rel) == after[rel], "changed new file")

# 寫入和刪除清單只取自已核對的版本，日誌不能擴大範圍。
entries = {}
if source == "journal":
    txdir = rt/".cd-journal"/("tx-"+tx)
    cd._assert_real_dir(txdir/"backups", "backups")
    j = cd._load_json_regular(txdir/"journal.json", "journal")
    require(j["schema"] == "jcv.cd-journal/v1" and j["tx_id"] == tx and j["from_sha"] == prev
            and j["target_sha"] == target and j["mutated"] is True and j["state"] in cd.MUTATED_JOURNAL_STATES,
            "wrong transaction")
    for key, expected in (("replaced_files", set(before) & set(after)), ("removed_files", set(before)-set(after))):
        rows = j[key]
        require(sorted(e["rel"] for e in rows) == sorted(expected), "unexpected backup list")
        entries.update((e["rel"], e) for e in rows)
    require(sorted(j["added_files"]) == sorted(added), "unexpected deletion list")
    entries[cd.EXTERNAL_INPUTS_REL] = j["external_inputs_backup"]
    entries[cd.VM_MANIFEST_REL] = j["manifest_backup"]

writes = []
for rel in sorted(before) + policies:
    data = (old/rel).read_bytes()
    mode = stat.S_IMODE((old/rel).stat().st_mode)
    if source == "journal":
        e = entries[rel]
        require(e["rel"] == rel and e["mode"] == mode and re.fullmatch(r"b[0-9]{4,}\.bin", e["backup_file"]),
                "unsafe backup metadata")
        backup = cd._verify_backup_entry(txdir/"backups", e)
        require(backup == data, "backup differs from previous release")
        data = backup
    writes.append((rt/rel, data, mode))
pin_bytes, pin_mode, _ = cd._prepare_manifest_pin_update(pin, cd._file_sha256(old/cd.VM_MANIFEST_REL))
locks = cd._wait_lanes_and_acquire_locks(rt, cd._load_host_config(rt), wait_sec=5)
try:
    for path, data, mode in writes:
        cd._atomic_write_bytes(path, data, mode)
    for rel in added:
        (rt/rel).unlink(missing_ok=True)
    cd._atomic_write_bytes(pin, pin_bytes, pin_mode)
    cd._atomic_symlink(old, link)
finally:
    cd._release_runtime_locks(locks)
PY

if ! /usr/bin/python3 -I -B "$RT/releases/$PREV_SHA/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "$PREV_SHA" --link "$RT/current" --allow-maintenance-marker; then
  echo "ABORT: healthcheck failed; maintenance marker preserved at $MNT" >&2
  exit 1
fi
mkdir -p "$(dirname "$BROKEN_BK")"
mkdir -m 700 "$BROKEN_BK"
mv "$RT/.cd-journal" "$BROKEN_BK/cd-journal.corrupt"
rm "$MNT"
/usr/bin/python3 -I -B "$RT/current/deploy/cd/release.py" healthcheck \
  --runtime-root "$RT" --expected-sha "$PREV_SHA" --link "$RT/current"
```

### 3. 退回 CD-4 首次登記前狀態（須同時刪 `current` 與 `releases/<BASE_SHA>`）

```sh
set -eu
RT="${RT:-/Volumes/JCV-Projects/runtime/jcv-podcast}"
MNT="${MNT:-$HOME/.config/jcv-podcast/.qop28-maintenance}"
: "${RT:?}" "${MNT:?}" "${BASE_SHA:?}"
[ "${#BASE_SHA}" -eq 40 ] || { echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1; }
case "$BASE_SHA" in *[!0-9a-f]*) echo "ABORT: BASE_SHA must be 40-char hex" >&2; exit 1 ;; esac
[ ! -L "$RT/releases" ] && [ ! -L "$RT/releases/$BASE_SHA" ] && [ -d "$RT/releases/$BASE_SHA" ] &&
  [ "$(readlink "$RT/current")" = "$RT/releases/$BASE_SHA" ] || { echo "ABORT: current does not match BASE_SHA" >&2; exit 1; }

if [ -e "$MNT" ] || [ -L "$MNT" ]; then
  echo "ABORT: maintenance marker already exists: $MNT" >&2
  exit 1
fi
mkdir -p "$(dirname "$MNT")"
(umask 077; set -C; printf '{"owned_by":"manual-operator"}\n' > "$MNT")
chmod 600 "$MNT"
for j in postclose release mainline-deadline biaotai-preview recording-preflight drive-receive; do
  out=$(launchctl print "gui/$(id -u)/local.jcv.podcast.$j" 2>&1) || { echo "ABORT: launchctl probe failed for $j；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
  printf '%s\n' "$out" | grep -Eq '(^|[[:space:]])state[[:space:]]*=[[:space:]]*not running([[:space:]]|$)' || { echo "ABORT: lane $j is not stopped；標記仍在 $MNT，lane 全部暫停，請依 §四 等停後核對歸屬" >&2; exit 1; }
done
rm -f "$RT/current"
rm -rf "$RT/releases/$BASE_SHA"
grep -Fxq '{"owned_by":"manual-operator"}' "$MNT"
rm "$MNT"
```
確認 `~/Library/Logs/jcv-podcast/release.log` 下一輪 `rc=0`，且 `jcv-ops` 端保持 `enabled: false` 或暫停 `podcast-runtime`。

## 八、已知限制

### 自動退回用的是前版的程式

新版健檢失敗時，puller 會執行 `{prev_release_dir}/deploy/cd/release.py`。前版的退回程式有問題，退回也可能失敗。只有前版已含 CD-4c，自動退回才會依 §三對 `COMPLETED` 交易先核對目標，再建立維護標記。

- **怎麼看**：從換版收據確認前版 SHA，查該版是否已含 CD-4c。若出現 `ROLLBACK_FAILED`，或 `rollback`、`rollback_healthcheck` 任一步未成功，不能認定已退回。
- **怎麼做**：保留收據、交易日誌與現有標記，交 HA 核對 `current` 和前版 SHA。若仍需退回，確認前版完整且設定相容後，依 §七.1 從已審查的原始碼手動退回並確認健檢通過。日誌損毀時依 §七.2 處理。

### 手動退回未驗證操作目錄

§七.1 用相對路徑執行 `deploy/cd/release.py`。在錯誤的目錄執行時，Python 可能找不到檔案，畫面也可能顯示「標記狀態不明」。若剛好在另一份 checkout，可能直接執行未審查的版本。

- **怎麼看**：執行前比對 `pwd -P` 與 `git rev-parse --show-toplevel`，兩者都應指向已審查的 CD-4c 原始碼根目錄。確認 `test -f deploy/cd/release.py` 成功、`git rev-parse HEAD` 等於受審 SHA，且 `git status --porcelain` 成功且無輸出。
- **怎麼做**：任一項不符就停下，切到正確且乾淨的工作樹，重新核對後才執行 §七.1。若已執行過，先交 HA 查明標記和交易狀態，勿直接重跑。

### 演練收據未排除未提交的變更

§五的演練會把 `HEAD` 寫入 `tested_head_sha`。即使本機改過退回程式但尚未提交，收據仍可能顯示受審 SHA，無法單靠收據證明演練用的是受審內容。

- **怎麼看**：演練前後都在同一工作樹執行 `git status --porcelain` 和 `git rev-parse HEAD`，留存結果。前者須成功且無輸出，後者須與受審 SHA 和收據的 `tested_head_sha` 一致。
- **怎麼做**：有差異或無法確認時，不採用該次收據。改用受審 SHA 的乾淨工作樹，依 §五重跑隔離演練，只驗本次新產生的收據。

puller 暫停時，JP-43 檢查程式每小時回報給 `ha-pending`。
