# JP-24 換版步驟：drive-receive 改走 Drive API、週三產業地圖改讀 mac-mini 本機

只給 HA 在 mac-mini 執行。本 PR 不改正式根 N、不重封 manifest、不換正式版；以下是 HA 取得本人授權後的步驟。

- N：`/Volumes/JCV-Projects/runtime/jcv-podcast`
- pin 檔：`~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env`，由 `N/.host-runtime/bin/jcv-podcast-lane.sh` 載入
- 這份 pin 給六條 lane 共用：`release`（每 5 分鐘）、`postclose`、`recording-preflight`、`mainline-deadline`、`biaotai-preview`、`drive-receive`

## 1. 施工 base 怎麼查出來的（12/9 10:20 唯讀核對，writes 0）

- N 的 `git HEAD` 是 `05e80e0`，上面還有部署 overlay。實際有效的是 manifest 鎖住的 480 個檔，不是 HEAD。
- 480 個檔逐檔拿 N 的 `deploy/vm-runtime-manifest.json` 去比 `release/p3-drive-flow-v3` 的 `7a05d9d2`（#215）。463 檔相同；全部檔案在 release 都找得到。
- 其餘 17 檔是 mac-mini overlay：`deploy/drive-candidate-runtime.production.json`、`podcast/cowork-workflow.md`、`podcast/tools/{build-cowork-brief.mjs, check-market-pack.mjs, check-post-close-witness.mjs, cowork-brief.schema.json, episode-types.json, lib/drive-session/formal-reader.py, lib/drive-session/readonly-apps-client.py, lib/friday-release-route.mjs, post-close-trigger.sh, prepare-cowork-materials.mjs, run-cowork-handoff.mjs, run-drive-candidate-delivery.mjs, run-drive-receive-tick.py, run-postrecord-transcript.py, vendor/cowork-brief-validator.mjs}`。
- 不在任何 commit 裡的 `run-drive-receive-tick.py`（blob `4e24fcd4`，sha256 `fae9addd…`）等於 `7a05d9d2` 的同檔，再加上 mac-mini 主機識別 patch（21 行 diff：`IDENTITY={'host':'Mac-mini'}`、`writerHost`、改用 `socket.gethostname()`），和 PR #203 切換收據的最終 SHA 一致。
- 所以本 PR 從 `release/p3-drive-flow-v3`（`7a05d9d2`）分出。本 PR 碰到的 overlay 檔只有 tick：候選版是本 PR 的 tick 再套回同一份 mac-mini patch，由 `deploy/jp24/stage.py` 產生並逐 hunk 核對。

## 2. 換哪些檔

A 是 drive-receive，B 是週三產業地圖。兩組可以一起換，也可以只換 A（`--parts A`）。

| 組 | 路徑 | N 現在的 sha256 | 換版後 sha256 |
| --- | --- | --- | --- |
| A | `podcast/tools/run-drive-receive-tick.py`（含 mac-mini patch） | `fae9addd…74e6a7` | `a3209dd6…534151` |
| A | `podcast/tools/discover-drive-deliveries.py` | `55a8c495…543b38` | `71c173c8…6dca24` |
| A | `podcast/tools/lib/drive-api-reader.py`（新） | — | `96e0bf6c…5795f3` |
| A | `podcast/tools/lib/drive_api_uploader.py`（新；和已部署的 feed release 同 blob `213d676e`） | — | `cbef8a91…522ac1` |
| B | `podcast/tools/prepare-industry-map.mjs` | `2dfe3c5e…25754c` | `cdbf7b22…ef6d60` |
| B | `podcast/tools/lib/industry-map-recording.mjs` | `87cca18d…85b660` | `9982de4a…66de80` |
| B | `podcast/tools/lib/official-vm-transport.mjs` | `aaf72330…d044c78b` | `067c5d4f…ae897e1b` |
| B | `podcast/tools/lib/market-fetch.mjs` | `1fe34800…ced697ae` | `de9ca731…3092a3e16` |
| B | `podcast/tools/collect-candidate-financials.mjs` | `7f5be18c…f806e2` | `3193464d…924f94` |
| B | `podcast/tools/lib/imap-producer-reader.mjs`（新） | — | `352f0d7b…9845a4` |

manifest：N 現在是 `6b62908b…419de1209`（480 列，等於 pin 檔裡的值）。

- A＋B 換版後：`925294b5…16509a9e`（483 列）
- 只換 A：`902f9df0…aebd9676`（482 列）

完整 SHA 以 `stage.py` 產出的 `plan.json`／`SHA256SUMS` 為準。PR 程式碼若再變，以重跑結果為準，不沿用這張表。

### 換版後的行為

- drive-receive 每 5 分鐘一次的 tick 預設改用 Drive API 唯讀讀 outbox，不再開 `codex app-server`。讀取用同一份 OAuth `~/.config/jcv/podcast-drive/oauth.json`。HTTP 層只放行 GET 和換 token 的 POST。
- 收據格式不變。唯一可見的差別是 `revision_listing.completeness` 從 `below_top_k_no_flags` 變成 `declared_complete`，這也是自然驗收時的標記。
- 退路：在 pin 檔加一行 `PODCAST_DRIVE_READER=codex-apps`，就會改走舊 Apps adapter。不用動 manifest，也不用重封。
- 週三 `prepare-industry-map` 預設讀 `/Volumes/JCV-Projects/runtime/imap-producer/data` 的正式發布物：`site/current`、`status.json`、`releases/<id>`、`manifests/<id>`。
  - 只讀。packet 的 SHA 必須同時符合 `release.json`、內部 manifest 與實際 bytes，再由 consumer 照原規則驗日期、judgment、rubric 與 coverage。
  - `.git` 檢查改成看 producer 資料根，所以正式根 N 有 `.git` 也不會被擋。
  - 不再預設 SSH 到 `34.80.207.76`。
- `official-vm-transport`：mac-mini 上不再 SSH 到 `jcv-dev` 當備援，只直接抓官方網址。設 `PODCAST_OFFICIAL_RELAY_SSH=1` 才會打開 SSH 備援。

## 3. 換版步驟（HA）

時段：避開 drive-receive（週三、週五 13:35–21:00）、drive-feed（週三、週五 15:00–19:30）、postclose（週二 18:30／20:30、週三 15:01–18:00、週四 18:30、週五 15:30–18:00）、recording-preflight（週二／四 20:00、週三／五 09:30／12:30）、mainline-deadline（週六 00:05–01:35）。建議週四 12/10 10:00–17:00。`release` 每 5 分鐘一次，用下面的維護旗標暫停。

```sh
set -eu; umask 077
N=/Volumes/JCV-Projects/runtime/jcv-podcast
PINS=$HOME/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env
SRC=<JP-24 PR head 的 checkout，需含 commit 7a05d9d2>
STAGE=/Volumes/JCV-Projects/.task-tmp/jp24-deploy-$(date +%Y%m%d-%H%M)/stage   # 全新、不在 N 裡
BK=${STAGE%/stage}/backup
# 1) 產生候選。N 有任何漂移就 STOPPED 並 exit 2，什麼都不寫
python3 "$SRC/deploy/jp24/stage.py" --formal-root "$N" --source "$SRC" --out "$STAGE" --parts A,B   # 只換 A：--parts A
#    核對：STAGED；files 的 after_sha256 和 manifest_after_sha256 要和上表或本次 plan 一致
# 2) 暫停六條 lane（既有的 QOP28 維護旗標：wrapper 看到旗標就 exit 75，不會進 lane）
install -m 600 /dev/null "$HOME/.config/jcv-podcast/.qop28-maintenance"
for l in release postclose recording-preflight mainline-deadline biaotai-preview drive-receive; do
  launchctl print gui/$(id -u)/local.jcv.podcast.$l | grep -E '^\s*state = ' ; done   # 六條都要不是 running
pgrep -fl jcv-podcast-lane.sh || echo 'no lane running'
/usr/sbin/lsof -- "$N/podcast/data/drive-receive.lock" || echo 'receive lock free'
#    有一輪在跑就等它自然結束；不殺程序、不清鎖
# 3) 備份（保留相對路徑與權限）
mkdir -p "$BK"
( cd "$N" && sed 's/^[0-9a-f]*  //' "$STAGE/SHA256SUMS" | while read -r rel; do
    [ -e "$rel" ] && { mkdir -p "$BK/N/$(dirname "$rel")"; cp -p "$rel" "$BK/N/$rel"; echo "$rel" >> "$BK/existing.txt"; } || echo "$rel" >> "$BK/new.txt"; done )
cp -p "$PINS" "$BK/pins.env"
( cd "$BK/N" && shasum -a 256 $(cat "$BK/existing.txt") > "$BK/originals.sha256" ) && ( cd "$N" && shasum -a 256 -c "$BK/originals.sha256" )
# 4) 換檔：同目錄暫存檔再 rename；manifest 最後換，接著才改 pin
( cd "$STAGE/files" && for rel in $(sed 's/^[0-9a-f]*  //' "$STAGE/SHA256SUMS" | grep -v '^deploy/vm-runtime-manifest.json$') deploy/vm-runtime-manifest.json; do
    t=$(mktemp "$N/$rel.jp24.XXXXXX"); cp "$rel" "$t"; chmod 644 "$t"; cmp -s "$rel" "$t"; mv -f "$t" "$N/$rel"; done )
NEW=$(python3 -c "import json;print(json.load(open('$STAGE/plan.json'))['manifest_after_sha256'])")
python3 - "$PINS" "$NEW" <<'PY'
import os, re, sys, tempfile
path, new = sys.argv[1], sys.argv[2]
raw = open(path).read()
lines = raw.splitlines(True)
hits = [i for i, l in enumerate(lines) if re.fullmatch(r'PODCAST_VM_MANIFEST_SHA256=[0-9a-f]{64}\n?', l)]
assert len(hits) == 1, 'pin line not unique'
lines[hits[0]] = 'PODCAST_VM_MANIFEST_SHA256=' + new + ('\n' if lines[hits[0]].endswith('\n') else '')
fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path)); os.write(fd, ''.join(lines).encode()); os.close(fd)
os.chmod(tmp, 0o600); os.replace(tmp, path); print('PIN_UPDATED')
PY
# 5) 從最終路徑讀回
( cd "$N" && shasum -a 256 -c "$STAGE/SHA256SUMS" )
grep -c "^PODCAST_VM_MANIFEST_SHA256=$NEW\$" "$PINS"     # 要是 1；不印設定內容
# 6) 旗標還在的時候先驗；任何一條失敗就照第 4 節回退
( set -a; . "$PINS"; set +a; cd "$N/podcast"; export TZ=Asia/Taipei PYTHONDONTWRITEBYTECODE=1
  /opt/homebrew/bin/python3 tools/run-drive-receive-tick.py --runtime-contract "$N/deploy/drive-candidate-runtime.production.json" --verify-only
  for l in release postclose recording-preflight mainline-deadline biaotai-preview; do
    node tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only "$l"; done )
#    drive-receive 要回 {"status": "VERIFIED_ONLY"}；另外五條各回 ok:true，manifest_sha256 = $NEW
# 7) 拿掉旗標恢復排程。不 kickstart、不手跑收件
rm "$HOME/.config/jcv-podcast/.qop28-maintenance"
```

## 4. 回退

- **只退 Drive 讀法（最快）**：在 pin 檔加一行 `PODCAST_DRIVE_READER=codex-apps`。下一輪 tick 就走舊 Apps adapter；manifest 和其他檔都不用動。要恢復時刪掉這行。
- **整版回退**：先放維護旗標，照第 3 節第 2 步確認六條都沒在跑，然後執行：

```sh
export BK N PINS   # 第 3 節設定的同一組值；不 export 的話，下面新開的 /bin/sh 讀不到
(/bin/sh -ec ': "${BK:?}"; : "${N:?}"; : "${PINS:?}"; cd "$BK/N"; /usr/bin/shasum -a 256 -c "$BK/originals.sha256"
  for rel in $(cat "$BK/existing.txt"); do t=$(/usr/bin/mktemp "$N/$rel.jp24back.XXXXXX"); /bin/cp -p "$rel" "$t"; /bin/mv -f "$t" "$N/$rel"; done
  t=$(/usr/bin/mktemp "$PINS.jp24back.XXXXXX"); /bin/cp -p "$BK/pins.env" "$t"; /bin/mv -f "$t" "$PINS"
  cd "$N"; /usr/bin/shasum -a 256 -c "$BK/originals.sha256"; /usr/bin/cmp "$BK/pins.env" "$PINS"')
```

- `new.txt` 列出的三個新檔不在舊 manifest 裡，留著不影響驗證。要清可以另外刪。
- 回退後一樣要跑第 3 節第 6 步的 verify-only（用舊 pin），再拿掉旗標。
- 不刪鎖、不改 `drive-received`／`drive-discovery`／`drive-candidates`、不倒填收據、不重送 EP78。

## 5. 自然驗收

**A：下一個收稿窗。** 週三、週五 13:35–21:00，每 5 分鐘一輪。

- `~/Library/Logs/jcv-podcast/drive-receive.log`：窗內只出現 `NO_LATEST_COMPLETE`／`DELIVERED`／`BUSY`，不能有 `STOPPED`。尤其不能有 `stage: drive_open`，也不能有 `READONLY_APP_SERVER_*`、`CREDENTIALS_*`、`TOKEN_*`。
- tick 執行期間 `pgrep -fl 'codex app-server'` 沒有新程序。
- 新收據 `N/podcast/data/drive-received/<ep>/r<N>/receipt.json`：
  - `revision_listing.completeness` 是 `declared_complete`（Drive API 標記）。
  - 三份原件的 `driveId`／`bytes`／`sha256` 和 Drive 一致；`complete` 照舊。
  - 後續 delivery、候選交接照舊。
- `OUTSIDE_WINDOW` 或 `NO_LATEST_COMPLETE` 本身都不算收到稿。

**B：週三 postclose。** 15:01／16:00／17:00…；producer 當天的 release 發布後。

- `N/podcast/data/industry-map/receipts/<ep>-freeze-*.json`：
  - `reader.kind` 是 `producer-local`，`reader.dataRoot` 是 producer 資料根。
  - `plan.report` 是 `ready`，`candidate.checks` 四項都是 true。
  - `marketTradeDate` 等於當天日期，`packetSha256` 等於 producer `site/releases/<id>/release.json` 裡的 packet SHA。
- `<ep>/cowork/industry-map-packet.json` 已存在；postclose 紀錄沒有 `IMAP_RANKING_DEFERRED`。
- `15:55`（依 `industry-map-policy.json` 的 `deferAfterTaipei`）前 producer 還沒發布時，只回 `IMAP_NOT_YET` 等下一輪，不通知；若當天已發布但被退件，紀錄會寫出退件原因並走既有 post-close 管道同日同原因通知一次。`16:00` 那輪有合格包就用，沒有就 deferred 繼續產 brief。
- 官方資料抓取紀錄 `[official-fetch] … "transport":"direct"`，不能出現 `ssh:jcv-dev`。

## 6. 本 PR 已做的唯讀證據（不能代替上面的正式驗收）

- **Drive API 讀正式 outbox（12/9 10:40，READ_ONLY）**
  - 用本 PR 的 reader 跑 `discover ep78`，輸出寫到暫存區，不寫 N。
  - 請求只有 GET 23 次（list 7、metadata 10、media 6）和 POST token 1 次；`drive_writes 0`。
  - r0 三份原件的 ID、bytes、sha256 和 N 的正式 receipt 完全相同；warning 原文相同；收據欄位相同。只有 completeness 標記不同。
- **producer 資料根唯讀（12/9 10:41）**
  - 在帶 `.git` 的假正式根，用正式 judgment／rubric SHA 執行 `freeze`。
  - release `20261208-2240-4302b42e`，2026-12-08(Tue)，`freeze-new/ready`，四項檢查全過；producer 樹前後一致，writes 0。
  - 舊版同一設定：預設 SSH 得到 `fetch-network/blocked`；自訂 reader 得到 `IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT`。
- **候選組在 SSD 影子樹上驗過**：N 鎖住的 480 檔加候選檔，`SHA256SUMS` 全部 OK，483 列全部對上。
  - 只在影子樹內把 contract 和設定換成指向影子樹，候選 tick `--verify-only` 回 `VERIFIED_ONLY`（hostname `Mac-mini`）。
  - 另外五條 lane 的 verify-only 和真實設定 SHA 都沒在影子樹驗。
