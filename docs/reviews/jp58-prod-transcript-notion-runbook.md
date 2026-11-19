# JP-58 正式機逐字稿寫進 Notion 頁尾：操作單

程式已改好並在開發機測過：未校對的逐字稿會直接加到各集 Notion 節目頁最底下，標題開頭寫「未校對」；頁尾已經有逐字稿的集數（EP70 校對版）不會重寫；處理失敗時，程式會在同一頁最底下寫一行錯誤原文。本人 11/19 已同意未校對直接放並標明，校對由寫稿端之後做。

**本人要不要動手：補 EP70～72 不用。** 只有「EP73 起上架後自動跑」那條路要本人先批一件事：正式機上 EP70 有兩個收據檔的擁有者是 root，部署工具讀不到，部署會在前置檢查就停下（11/13 已實際停過一次）。要批的是「把這兩個檔改回 chenkuichen 擁有（只改擁有者，不改內容）」。

本單所有正式機指令都交 app Assistant 在安全窗代跑並回收據；JP-58 worker 沒有寫正式機、沒有寫 Notion、沒有啟 timer。

---

## 0. 先講名詞

- **sidecar（旁路目錄）**：在正式機另開一個資料夾，放這次新版程式，只拿來跑逐字稿。它不改正式程式、不改排程、不改正式設定，所以補寫不用停任何服務。
- **dry-run（只讀試跑）**：程式只查上架資料、找節目頁、看頁尾，然後印出「會做什麼」，不寫 Notion、不建工作紀錄。
- **pin（指紋）**：正式機每支排程開跑前，都會比對程式和設定檔的 SHA256，對不上就拒跑。改了設定檔就要同步改指紋。
- **timer（排程）**：`jcv-podcast-postrecord.timer`，每 10 分鐘看一次 RSS，有新上架的集數就轉稿、寫頁尾。週三、週五 13:00–22:00 錄音時段不跑。

## 1. 唯讀盤點結果（2026-11-19 20:xx–21:xx 台北，worker 經 ssh 只讀）

| 項目 | 結果 |
| --- | --- |
| 正式機版本 | `~/.config/jcv-podcast/release.json`：release `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`、manifest `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`、attempt `sat-2f7dde62-r7`。Git HEAD 仍是舊的 `05e80e06`（部署工具只換檔不動 Git，屬正常）。 |
| 設定檔 `.podcast-local.json` | 只有 `enabledLanes`、`envFile`、`mode`、`recordingNotionWriter`、`recordingPreflight`、`workspaceRoot`、`writerHost` 七個鍵；**沒有 `postrecord` 段**，所以正式樹裡的逐字稿程式現在一定拒跑（`POSTRECORD_NOT_CONFIGURED`）。SHA256 `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`。 |
| 指紋檔 | `~/.config/jcv-podcast/drive-receive-pins.env` 與 `~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf` 都是上面兩個 SHA。 |
| Notion 憑證入口 | `~/.codex/config.toml` 存在，含 `[mcp_servers.notion…]` 段與 `OPENAPI_MCP_HEADERS` 鍵（只確認有，沒讀值）。程式就是讀這個。 |
| 逐字稿 timer | `jcv-podcast-postrecord.service/.timer` 已載入、`disabled`、inactive。沒有 `jcv-podcast-transcript-drive.*`。另外 6 支 P3 timer 正常 active。 |
| 轉稿能力 | 有。`/home/chenkuichen/app/jcv-podcast/.venv/bin/python3` 有 faster-whisper 1.2.1；模型 `faster-whisper-large-v3` 在 HF 快取，三個檔 SHA256 見 §3.3。8 vCPU、家目錄剩 44.6 GiB。 |
| 音檔 | 正式機的 ep70～73 資料夾沒有音檔或轉稿；程式本來就從 RSS 下載正式上架音檔再轉，不需要 Drive 舊資料夾的檔。 |
| 節目登記 | ep70～73 都是 `published`（上架日 11/06、11/11、11/13、11/18）。 |
| 讀不到的檔 | `podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json` 與同目錄 `notion-append-sync-state.json`，擁有者 root、600。部署工具讀不到就停（§4.0）。 |

Notion 頁尾現況（唯讀 fetch）：

| 集數 | 節目頁 ID | 頁尾 |
| --- | --- | --- |
| EP70 | `41041c31-5276-8102-9079-c8544de18a94` | 已有逐字稿（11/07 校對版），標題是舊格式「逐字稿（正式上架音檔，非錄音母帶 · 含 0 支短影音標記 · ASR 初稿未聽校）」，沒有「未校對」字樣 → 程式判定「已有」，不寫。 |
| EP71 | `41541c31-5276-8198-bd14-cf2380196a01` | 最後是口播稿〈EP71 口播稿（候選稿 r5）〉，沒有逐字稿。 |
| EP72 | `41741c31-5276-8169-8ba1-edce53a55c8c` | 搜尋到原頁，本票未全文讀頁尾；dry-run 會實查（§3.4）。 |
| EP73 | `41b41c31-5276-81cd-92db-fd71088b8d2d` | 同上，未全文讀；dry-run 會實查。 |

## 2. 程式改了什麼（本票 PR）

1. **標明未校對**：程式產生的逐字稿標題改成「逐字稿（未校對 · 正式上架音檔，非錄音母帶 · 含 N 支短影音標記 · ASR 初稿未聽校）」，標題第一個詞就是「未校對」。
2. **怎麼判斷「已有逐字稿」**（冪等）：讀節目頁所有 heading_1／heading_2，標題含「逐字稿」的就算逐字稿段。
   - 沒有 → 下載、轉稿、加到最底下、整頁重新讀回逐字稿，逐 byte 比對。
   - 有，但標題**不含**「未校對」→ 視為校對版或人工核可版，**保留不寫**（EP70 就是這種）。狀態記成 `EXISTING_TRANSCRIPT_KEPT`，不轉稿、不發逾時通知。這個判斷在下載前就做，所以 EP70 不會白跑兩小時轉稿。
   - 有，而且是「未校對」版：本機有這集的工作紀錄就照原流程續跑或核對；沒有紀錄（例如是 sidecar 補寫的），一樣視為已完成，不重轉。
   - 寫入前最後一刻再查一次；這時才冒出來的校對版也保留，不寫。
3. **失敗回寫一行**：工作被擋下（`BLOCKED`）時，在同一頁最底下追加**一個段落**，格式「逐字稿未寫入（未校對稿） 2026-11-21 08:30：<Notion／Google／下載伺服器回的錯誤原文>」。錯誤原文裡的 token、`Bearer …`、`?key=` 一類會遮掉。只寫一次：寫之前先建一個獨佔收據 `data/postrecord-jobs/epNN/page-error-line.json`，之後的排程看到收據就不再寫，也不重試。連這一行都寫不進去（例如 Notion 憑證失效、找不到節目頁）時，收據記 `FAILED` 或 `NO_PAGE`，stderr 印 `POSTRECORD_ERROR_LINE_FAILED:epNN`／`POSTRECORD_ERROR_LINE_NO_PAGE:epNN` 後停。
4. **什麼時候算「被擋下」**：沿用原本的三次額度，不歸零。網路斷線一類暫時錯誤先記 `RETRY_WAIT`，下一次執行從失敗那一步接著做（不重新下載或轉稿）；第三次還失敗就 `BLOCKED` 並寫那一行。頁尾已有不同逐字稿、原頁前段被改、找不到唯一節目頁這類「重試也不會好」的錯，第一次就 `BLOCKED`、寫那一行。
5. **`--dry-run --episode epNN`**：只讀，印出計畫（`download-asr-append`／`keep-existing`／`resume-or-verify`／`already-done`／`held`）、節目頁 ID、頁尾狀態、RSS 上架時間，`notion_writes` 恆為 0，不建任何工作紀錄。
6. 口播稿與頁面其他區塊一律不動：追加模式只准「在最底下加子區塊」，刪除、封存、改寫都在 HTTP 邊界被擋。

上架觸發：timer 每 10 分鐘讀 Firstory RSS；某集在節目登記是 `published` 或 `in_production`，而且 RSS 上那集的 pubDate 已經過了，就當作已上架開工。每次執行最多做一集。上架超過 12 小時還沒進 Notion，會發一次 Telegram 逾時通知。週三、週五 13:00–22:00 不跑（程式自己擋）。

## 3. 路線 A：補 EP70～72（sidecar，不停服務）

建議窗口：**週六 11/21 07:00 起**，依序一集一集跑。避開週五整天（錄音日）與週六 00:05–01:35（mainline-deadline）。程式也會自己擋週三、週五 13:00–22:00。轉稿用 large-v3，限 4 核；開發機 11/07 用同模型轉 EP70（22 分 48 秒音檔）花 61 分鐘，正式機每集預估 1～2 小時，三集最多半天。

以下 `$SHA` 是本 PR 合併進 `release/p3-drive-flow-v3` 後的 commit。

### 3.1 開發機：做 sidecar 封包（只讀 Git，不碰正式機）

```bash
cd /home/chenkuichen/app/jcv-podcast
git fetch origin release/p3-drive-flow-v3
SHA=$(git rev-parse origin/release/p3-drive-flow-v3)
git merge-base --is-ancestor b8bb7d88 "$SHA" && echo CONTAINS_JP58
mkdir -p ~/.cache/jp58-sidecar && cd ~/.cache/jp58-sidecar
git -C /home/chenkuichen/app/jcv-podcast show "$SHA":deploy/vm-runtime-manifest.json > manifest-$SHA.json
python3 -c 'import json,sys;print("\n".join(["deploy/vm-runtime-manifest.json"]+[f["path"] for f in json.load(open(sys.argv[1]))["files"]]))' manifest-$SHA.json > paths-$SHA.txt
git -C /home/chenkuichen/app/jcv-podcast archive --format=tar.gz -o "$HOME/.cache/jp58-sidecar/runtime-$SHA.tar.gz" "$SHA" $(cat paths-$SHA.txt)
sha256sum runtime-$SHA.tar.gz | tee runtime-$SHA.tar.gz.sha256
```

要看到 `CONTAINS_JP58`。封包只含 manifest 列的程式（本票 head 實測 471 個檔、約 20 MB）。`-o` 要用絕對路徑，否則檔案會寫進 repo 根目錄。

### 3.2 傳到正式機

```bash
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='mkdir -p -m 700 /home/chenkuichen/.local/share/jcv-podcast-jp58/incoming'
gcloud compute scp ~/.cache/jp58-sidecar/runtime-$SHA.tar.gz chenkuichen@jcv-dev:/home/chenkuichen/.local/share/jcv-podcast-jp58/incoming/ --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b
```

### 3.3 正式機：展開、核指紋、寫 sidecar 設定（整段存成檔，用 `--command='bash -s' < 檔` 送）

先把下面第一行的 `SHA=` 換成實際值。這段只在 sidecar 目錄裡建檔；正式設定檔只讀不改，節目登記只複製一份。

```bash
set -euo pipefail
SHA=<填入>
BASE=/home/chenkuichen/.local/share/jcv-podcast-jp58
SIDE=$BASE/${SHA:0:12}
test ! -e "$SIDE"
mkdir -p -m 700 "$SIDE"
tar -xzf "$BASE/incoming/runtime-$SHA.tar.gz" -C "$SIDE"
cd "$SIDE"
python3 -c 'import json,hashlib,sys;m=json.load(open("deploy/vm-runtime-manifest.json"));bad=[f["path"] for f in m["files"] if hashlib.sha256(open(f["path"],"rb").read()).hexdigest()!=f["sha256"]];print("MANIFEST_FILES_OK" if not bad else "BAD "+str(bad));sys.exit(1 if bad else 0)'
cp --no-preserve=mode /home/chenkuichen/app/jcv-podcast/podcast/episode-registry.json "$SIDE/podcast/episode-registry.json"
python3 -B - "$SIDE" <<'EOF'
import json, hashlib, pathlib, sys
side = pathlib.Path(sys.argv[1]); home = pathlib.Path('/home/chenkuichen')
prod = json.loads((home / 'app/jcv-podcast/.podcast-local.json').read_bytes())
model = home / '.cache/huggingface/hub/models--Systran--faster-whisper-large-v3/snapshots/edaa852ec7e145841d8ffdb056a99866b5f0a478'
files = {'config.json': 'a9306624f5ec14270a014b647e5c316b6e03a662c369758d1b90697a7b0655b9',
         'model.bin': '69f74147e3334731bc3a76048724833325d2ec74642fb52620eda87352e3d4f1',
         'tokenizer.json': '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca'}
for name, expected in files.items():
    assert hashlib.sha256((model / name).read_bytes()).hexdigest() == expected, name
config = {key: prod[key] for key in ('mode', 'writerHost', 'recordingNotionWriter')}
config['postrecord'] = {
    'enabled': True, 'notion_append_enabled': True, 'first_auto_episode': 70, 'backfill': [],
    'node': '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node',
    'python': '/home/chenkuichen/app/jcv-podcast/.venv/bin/python3',
    'model': str(model), 'model_files': files,
    'notion_config': '/home/chenkuichen/.codex/config.toml'}
out = side / '.podcast-local.json'
out.write_text(json.dumps(config, ensure_ascii=False, indent=2) + '\n')
out.chmod(0o600)
print('SIDECAR_CONFIG_SHA256', hashlib.sha256(out.read_bytes()).hexdigest())
EOF
sha256sum "$SIDE/deploy/vm-runtime-manifest.json"
```

要看到 `MANIFEST_FILES_OK` 和 `SIDECAR_CONFIG_SHA256 …`。設定檔只放逐字稿需要的鍵，不複製 `envFile`／`workspaceRoot`，所以 sidecar 跑不到任何其他 lane。

### 3.4 每集先 dry-run（只讀；一集一條）

```bash
SHA=<填入>; SIDE=/home/chenkuichen/.local/share/jcv-podcast-jp58/${SHA:0:12}
cd "$SIDE/podcast" && env TZ=Asia/Taipei PYTHONDONTWRITEBYTECODE=1 PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin PODCAST_VM_CONFIG_SHA256=$(sha256sum ../.podcast-local.json | cut -c1-64) PODCAST_VM_MANIFEST_SHA256=$(sha256sum ../deploy/vm-runtime-manifest.json | cut -c1-64) /usr/bin/python3 tools/run-postrecord-transcript.py --episode ep70 --dry-run
```

ep71、ep72 把 `ep70` 換掉各跑一次。預期：

| 集數 | 預期 `plan` | 預期 `tail_state` |
| --- | --- | --- |
| ep70 | `keep-existing` | `existing` |
| ep71 | `download-asr-append` | `none` |
| ep72 | `download-asr-append`（若頁尾已有逐字稿則 `keep-existing`） | 實查 |

每行都要 `"notion_writes": 0`。如果 `page_id` 不是 §1 表上的 ID、或 plan 不符預期，就停，回報原輸出。

### 3.5 實寫（一集一條，前一集結束才跑下一集）

```bash
SHA=<填入>; SIDE=/home/chenkuichen/.local/share/jcv-podcast-jp58/${SHA:0:12}; EP=ep71
systemd-run --user --unit=jcv-podcast-jp58-$EP --collect -p WorkingDirectory=$SIDE/podcast -p CPUQuota=400% -p MemoryMax=8G -p Nice=10 -p RuntimeMaxSec=9000 -p UMask=0077 --setenv=TZ=Asia/Taipei --setenv=PYTHONDONTWRITEBYTECODE=1 --setenv=PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin --setenv=PODCAST_VM_CONFIG_SHA256=$(sha256sum $SIDE/.podcast-local.json | cut -c1-64) --setenv=PODCAST_VM_MANIFEST_SHA256=$(sha256sum $SIDE/deploy/vm-runtime-manifest.json | cut -c1-64) /usr/bin/python3 $SIDE/podcast/tools/run-postrecord-transcript.py --episode $EP
```

順序：ep70（幾秒內結束，只記「保留」）→ ep71 → ep72。用 systemd-run 是為了 ssh 斷線也不會中斷，並限制 CPU／記憶體，不搶正式排程。

看結果（只讀）：

```bash
journalctl --user -u jcv-podcast-jp58-ep71 --no-pager -n 20
python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d.get("status"),d.get("hold_reason"),d.get("readback"),d.get("last_error_raw"))' /home/chenkuichen/.local/share/jcv-podcast-jp58/<SHA前12碼>/podcast/data/postrecord-jobs/ep71/state.json
```

- `NOTION_READBACK_VERIFIED`：成功。`readback.summary_path` 指向重新整頁讀回的收據，裡面 `live_state` 是 `synced`、`canonical_sha256` 和逐字稿檔一致。
- `EXISTING_TRANSCRIPT_KEPT`：頁尾已有逐字稿，沒寫（EP70 應該是這個）。
- `RETRY_WAIT`：暫時失敗，進度保留。同一條指令再跑一次會從失敗那一步接著做；總共最多三次，第三次失敗程式自己停並在頁尾寫一行錯誤原文。要不要在同一窗口重跑，由 Assistant 依錯誤內容決定；不清鎖、不刪工作紀錄、不把次數歸零。
- `BLOCKED`：已停。看 `.../postrecord-jobs/ep71/page-error-line.json`：`WRITTEN` 代表頁尾已有那一行；`FAILED`／`NO_PAGE` 代表連那一行都寫不進去，原因在收據 `result.error`，回報本人。
- `INTERRUPTED`（例如 9000 秒上限被 systemd 停掉）：不要自動續跑，回報；要續跑需另外確認後加 `--resume-interrupted`。

跑完再對該集 dry-run 一次，`plan` 應為 `already-done`，`tail_state` 為 `unproofread`（EP70 為 `existing`）。

### 3.6 回退

- 程式不會刪 Notion 內容，也沒有「撤回」指令。萬一某集寫錯，由寫稿端（Claude app）在 Notion 手動處理；不要用程式刪。
- sidecar 不影響正式服務。要移除整個 sidecar：先確認沒有 `jcv-podcast-jp58-*` 在跑（`systemctl --user list-units 'jcv-podcast-jp58-*'`），再整個資料夾移到 `~/.local/share/jcv-podcast-jp58-retired-<日期>/` 保留收據。

## 4. 路線 B：EP73 起上架後自動跑

這條要把新版裝進正式程式樹、加設定、開 timer。三步各自有窗口，前一步驗過才做下一步。

### 4.0 開始前要先有的兩件事

1. **本人批准（唯一要本人做的事）**：把下面兩個檔改回 chenkuichen 擁有，只改擁有者、不遞迴、不改內容與權限。改之前先記原 uid／gid／mode／SHA256（用 sudo 只讀），改完再核一次 SHA 沒變。

   ```bash
   sudo stat -c '%U:%G %a %s' /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-sync-state.json
   sudo sha256sum /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-sync-state.json
   sudo chown chenkuichen:chenkuichen /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-sync-state.json
   sha256sum /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json /home/chenkuichen/app/jcv-podcast/podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-sync-state.json
   ```

   不改的話，部署工具在前置檢查讀不到這兩個檔就會停（11/13 r2 原件：`.tmp/deploy-preflight-narrow-20261112/deploy-result-r2.md`）。

2. **部署工具重新封包**（交部署工具原 owner 開票，不是本人）：沿用 `.tmp/deploy-preflight-narrow-20261113-v4/` 的 v4 控制器，`BASE` 維持 `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`／manifest `ae2d1ed6…`，`TARGET` 改成 `$SHA`，`runtime.tar.gz` 由 `$SHA` 的 manifest 檔案集合產生，重算 seal、重跑控制器測試，attempt 用新名字（例如 `jp58-<SHA前8碼>-v4`）。`$SHA` 已包含 11/13 原本要部署的 `2ce3ba0c…`，所以這一包取代它，不另部署 `2ce3ba0c`。

### 4.1 部署 `$SHA`（窗口：週六 07:00–09:30，或週四 23:10–23:50；JP-56 逐條核過的兩個窗口）

照 v4 操作卡的六步，每步看回傳再走下一步，只試一次：`preflight` → `backup` → `quiesce`／`observe`（要 `DRAINED`）→ `install` → `verify`（要 `VERIFIED`）→ `resume`（要 `DEPLOYED_VERIFIED`）。教訓照舊：manifest 閉包由控制器 verify 檢查；殘鎖先唯讀查 liveness，不刪鎖；quiesce 只停 timer、不 kill 正在跑的 tick。失敗依控制器自己的 rollback，不重跑 install。

部署後正式樹的逐字稿程式還是不會跑（沒有 `postrecord` 設定），所以這一步不會寫任何 Notion。

### 4.2 加 `postrecord` 設定並改指紋（另一個窗口；6 支 timer 要短暫停）

設定檔被所有 lane 用指紋核對，所以要在 timer 全停、服務都閒下來時一起換。整段存檔用 `bash -s` 送；每個檢查失敗就停（`set -e`），依 4.4 回退。

```bash
set -euo pipefail
W=/home/chenkuichen/.local/share/jcv-podcast-jp58/b2-$(date +%Y%m%dT%H%M%S); mkdir -p -m 700 $W/backup
trap 'echo "JP58_B2_FAILED line=$LINENO W=$W；timer 可能仍停著，照 4.4 回退"' ERR
C=/home/chenkuichen/app/jcv-podcast/.podcast-local.json
E=/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env
D=/home/chenkuichen/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf
OLD=$(sha256sum $C | cut -c1-64)
grep -qx "PODCAST_VM_CONFIG_SHA256=$OLD" $E
grep -qx "Environment=PODCAST_VM_CONFIG_SHA256=$OLD" $D
systemctl --user list-units 'jcv-podcast*.timer' --state=active --no-legend --plain | awk '{print $1}' > $W/active-timers.txt
cat $W/active-timers.txt
systemctl --user stop $(cat $W/active-timers.txt)
for i in $(seq 1 60); do test -z "$(systemctl --user list-units 'jcv-podcast*.service' --state=active,activating,deactivating --no-legend --plain)" && break; sleep 10; done
test -z "$(systemctl --user list-units 'jcv-podcast*.service' --state=active,activating,deactivating --no-legend --plain)"
cp -p $C $E $D $W/backup/
python3 -B - $C <<'EOF'
import json, sys, pathlib
path = pathlib.Path(sys.argv[1]); config = json.loads(path.read_bytes())
assert 'postrecord' not in config
model = '/home/chenkuichen/.cache/huggingface/hub/models--Systran--faster-whisper-large-v3/snapshots/edaa852ec7e145841d8ffdb056a99866b5f0a478'
config['postrecord'] = {
    'enabled': True, 'notion_append_enabled': True, 'first_auto_episode': 73, 'backfill': [],
    'node': '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node',
    'python': '/home/chenkuichen/app/jcv-podcast/.venv/bin/python3', 'model': model,
    'model_files': {'config.json': 'a9306624f5ec14270a014b647e5c316b6e03a662c369758d1b90697a7b0655b9',
                    'model.bin': '69f74147e3334731bc3a76048724833325d2ec74642fb52620eda87352e3d4f1',
                    'tokenizer.json': '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca'},
    'notion_config': '/home/chenkuichen/.codex/config.toml'}
tmp = path.with_name(path.name + '.jp58-new')
tmp.write_text(json.dumps(config, ensure_ascii=False, indent=2) + '\n')
tmp.chmod(path.stat().st_mode & 0o777)
tmp.replace(path)
EOF
NEW=$(sha256sum $C | cut -c1-64)
sed -i "s/^PODCAST_VM_CONFIG_SHA256=$OLD\$/PODCAST_VM_CONFIG_SHA256=$NEW/" $E
sed -i "s/^Environment=PODCAST_VM_CONFIG_SHA256=$OLD\$/Environment=PODCAST_VM_CONFIG_SHA256=$NEW/" $D
grep -qx "PODCAST_VM_CONFIG_SHA256=$NEW" $E
grep -qx "Environment=PODCAST_VM_CONFIG_SHA256=$NEW" $D
systemctl --user daemon-reload
cd /home/chenkuichen/app/jcv-podcast/podcast && env TZ=Asia/Taipei PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin PODCAST_VM_CONFIG_SHA256=$NEW PODCAST_VM_MANIFEST_SHA256=$(grep '^PODCAST_VM_MANIFEST_SHA256=' $E | cut -d= -f2) /usr/bin/python3 tools/run-postrecord-transcript.py --episode ep73 --dry-run
systemctl --user start $(cat $W/active-timers.txt)
systemctl --user list-timers 'jcv-podcast*' --all --no-pager
echo "OLD=$OLD NEW=$NEW W=$W"
```

- `first_auto_episode` 設 73：EP70～72 由路線 A 補，正式排程不再碰，避免對它們發「逾時」通知。若路線 A 也補了 EP73，改成 74。
- dry-run 用的正是 lane 開跑前同一套設定與 manifest 指紋檢查；它成功代表新指紋對得上。
- 恢復的只有原本 active 的 timer；`jcv-podcast-postrecord.timer` 這一步**還不開**。
- 換完 5 分鐘內 `jcv-podcast-release.timer` 會自然跑一次，用 `systemctl --user show jcv-podcast@release.service -p Result,ExecMainExitTimestamp` 確認 `Result=success`，這是其他 lane 接受新指紋的實證。

### 4.3 開逐字稿 timer（4.2 驗過後；避開週三、週五）

```bash
sha256sum /home/chenkuichen/.config/systemd/user/jcv-podcast-postrecord.service /home/chenkuichen/.config/systemd/user/jcv-podcast-postrecord.timer /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-postrecord.service /home/chenkuichen/app/jcv-podcast/deploy/systemd-user-formal/jcv-podcast-postrecord.timer
systemctl --user enable --now jcv-podcast-postrecord.timer
systemctl --user list-timers jcv-podcast-postrecord.timer --all --no-pager
```

已裝的 unit 要跟部署後正式樹 `deploy/systemd-user-formal/` 的同名檔 SHA 一樣才開；不一樣就停，回報差異，不自行覆蓋。開了以後，下一個 10 分鐘整點起，EP73 會被撿起來（每次最多一集；EP73 上架已超過 12 小時，會先發一次 Telegram 逾時通知，這是真實狀態）。

### 4.4 回退

- 關 timer：`systemctl --user disable --now jcv-podcast-postrecord.timer`。正在跑的那一輪讓它自然結束，不 kill；被中斷的工作會停在 `INTERRUPTED`，不會自己續跑。
- 設定回退（4.2 失敗或要撤回）：停原本 active 的 timer、等服務閒下來，把 `$W/backup/` 的三個檔用 `cp -p` 放回原位，`systemctl --user daemon-reload`，再啟動 `$W/active-timers.txt` 裡的 timer，最後用 `sha256sum` 核三檔等於備份。
- 程式回退：用該次部署控制器的 `rollback`，不手動換檔。
- 已寫進 Notion 的逐字稿或錯誤行不由程式刪；要處理交寫稿端手動。

## 5. 驗收

| 項目 | 怎麼看才算過 |
| --- | --- |
| EP70 | 頁面區塊數與 11/07 校對版相同、最後一段還是那份校對稿；sidecar 狀態 `EXISTING_TRANSCRIPT_KEPT`；頁尾沒有新的「未校對」段或錯誤行。 |
| EP71、EP72 | 頁面最底下是「逐字稿（未校對 · 正式上架音檔，非錄音母帶 · …）」加全文，口播稿與上方區塊一個不少；sidecar 狀態 `NOTION_READBACK_VERIFIED`，讀回收據 `live_state=synced`。或者：頁面最底下恰好一行「逐字稿未寫入（未校對稿） <時間>：<錯誤原文>」，`page-error-line.json` 為 `WRITTEN`。 |
| EP73 起自動 | 4.3 開 timer 後，EP73 頁尾自動出現未校對逐字稿或一行錯誤原文，正式樹 `podcast/data/postrecord-jobs/ep73/state.json` 有對應狀態；之後每集上架後 12 小時內自動出現。只看到 timer active 不算過。 |
| 人工讀過 | 依 11/06 本人規則，逐字稿「有人讀過、字能看」仍是另一道驗收；這次放的是未校對稿，校對與讀稿由寫稿端之後做，不由本單代證。 |

## 6. 尚未證明

- 正式機實際轉一集要多久。程式給轉稿上限 2 小時（7200 秒，原設定未改）；正式機限 4 核，長集數有可能超時，超時會走重試、第三次寫錯誤行。
- 正式機的 `~/.codex/config.toml` 那把 Notion 憑證現在是否有效、對這個資料庫有沒有寫入權限（本票只確認檔案與鍵存在）。
- Firstory 音檔下載在正式機的實際行為（是否需要重新導向、大小是否在 256 MB 上限內）。
- EP72、EP73 頁尾的實況（本票只用搜尋確認原頁存在，§3.4 dry-run 才實查）。
- sidecar 執行時 Telegram 通知可能送不出去（sidecar 沒有正式樹的通知設定）；結果以 sidecar 工作紀錄為準。
- 部署工具重新封包、正式部署、設定換指紋、timer 啟用與第一次自然上架觸發，全部尚未執行。
- 本 PR 新增的測試（`podcast/tests/test_postrecord_transcript.py`、`podcast/tools/sync-transcript-to-notion.test.mjs` 的 JP-58 段）不在 GitHub CI 的固定清單內，只在開發機實跑；CI 會跑 manifest 閉包與 `postrecord-drive.test.py`。

## 7. 本票驗證紀錄

- 新測試先在改動前的程式上跑：Node 7 項中 6 項失敗（第 7 項是「校對版照舊擋不同逐字稿」的防退步項，前後都過）；Python 新測試因舊程式沒有頁尾檢查與錯誤行函式而全數報錯。改動後全過。
- 改動後實跑：`python3 -m unittest podcast/tests/test_postrecord_transcript.py`（56 項）、`node --test podcast/tools/sync-transcript-to-notion.test.mjs podcast/tools/build-transcript-reading-projection.test.mjs podcast/tools/build-transcript.test.mjs`、`python3 podcast/tools/postrecord-drive.test.py`、`python3 podcast/tools/runtime-manifest.test.py`、`deploy/prepare-transcript-feed.test.py`、`deploy/check-runtime-closure.py`（`PASS`，hash mismatch 0）。
- sidecar 可行性：用本票 head 依 §3.1 做出只含 manifest 檔的封包（471 檔），展開後在裡面跑同一套 56 項 worker 測試全過（含真的 Node 邊界、轉稿後處理與假 Notion 端到端）；`verify_runtime` 對 sidecar 樹在 `writerHost=jcv-dev` 下通過、在開發機主機名下拒絕（`WRITER_HOST_MISMATCH`）。
- 完整 `npm test` 在開發機缺 `node_modules`（`ajv`、`playwright`）的項目失敗屬既有環境限制，不算數，以 PR 的 GitHub CI 為準；`test_biaotai_*` 5 項因缺未入 Git 的集數資料，在改動前的 base 也同樣失敗。
