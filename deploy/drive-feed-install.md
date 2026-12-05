# 開發端 Drive feed 安裝與受控 EP68 重放

Codex-40 修 #57。A 段只交 source／本機測試／正式唯讀，B 段經 Claude 審過才安裝／切換；本人已授權同範圍部署與 2026-11-01(Sun) 一次試放，不重問。正式 writer 不安裝此 feed。

## 既有對應物

- #57 的 `drive-cycle.py` → `wait-drive-session.py` → `read-drive-formal-inputs.mjs`／`prepare-drive-session.mjs` → P1 `launch-codex.sh`。保留原 packet ID、模型順序與未知結果即停；不另造 uploader。
- #41／EP68 `.tmp/codex15/source` 的 source pin 改為永久用途的 `~/.local/share/jcv-podcast/drive-feed/releases/<完整release SHA>/`。沿既有 manifest逐byte核對、runtime-pin錨點及storage-retirement規則，沒有第二個checkout／hardlink。
- P1 `/home/chenkuichen/app/test/scripts/launch-codex.sh`、`scripts/lib/provider-identity-from-output.mjs` 與 `node_modules/ws/wrapper.mjs` 是顯式外部依賴；不修改、不搬憑證。只讀正式原件的Bridge沿既有operator入口。

## 釘版與安裝（B 段命令；A 未執行安裝）

先核 metadata、共用check、核准release完整SHA與同SHA CI。核原unit／drop-ins／enabled/active、重複transient與in-flight；將舊unit原bytes與狀態存入本輪收據。既有state若在`podcast/data/drive-feed`不可當空的：先唯讀核對、沿退休日誌封存驗回並將同一intent／lock inode保留到repo外；有執行中或未知結果便停，不重設額度。

```bash
python3 deploy/install-drive-feed.py --repository /mnt/data/worktrees/p3-v3-06-release --release-sha <核准40位SHA> --unit-output <本輪全新絕對路徑>/units
systemd-analyze --user verify <本輪全新絕對路徑>/units/jcv-podcast-drive-feed.service <本輪全新絕對路徑>/units/jcv-podcast-drive-feed.timer
install -d -m 700 /home/chenkuichen/.config/systemd/user
install -m 644 <本輪全新絕對路徑>/units/jcv-podcast-drive-feed.service <本輪全新絕對路徑>/units/jcv-podcast-drive-feed.timer /home/chenkuichen/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now jcv-podcast-drive-feed.timer
systemctl --user show jcv-podcast-drive-feed.timer --property=ActiveState,NextElapseUSecRealtime
systemctl --user cat jcv-podcast-drive-feed.service
```

Codex-44 候選 installer 只讀 Git object 的16筆必要檔（原15筆＋previous-friday.mjs；現用15檔未重釘版，待Claude裁定）；來源worktree的dirty bytes不會被帶入。輸出`source-manifest.json`（release SHA、每筆bytes/SHA）與`SHA256SUMS`；檔案0444／目錄0555。unit固定SHA256SUMS的SHA，先核hash清單本身，再`sha256sum --strict --check`全部檔案；不符由systemd停止，尚未執行Drive／model／state。既有pin漂移不覆寫。unit輸出路徑也不覆寫。manifest／unit候選一併存B段收據及回退包。

state/lock=`~/.local/state/jcv-podcast/drive-feed/state`，runs=`~/.local/state/jcv-podcast/drive-feed/runs`。週三15:35／週五15:35首批＋18:40同集補料 Asia/Taipei、Persistent=false、22500秒上限／MemoryMax4G／CPU100%／Tasks256；confirmed休市及非slot留no-op。只保留現用與回退pin，保留規則見`docs/runbooks/podcast-storage-retirement.md`。

## 週日一次 EP68 重放（B 段；A 禁止真上傳）

自然slot不接受日期override。新增成對旗標`--replay-manifest`／`--replay-manifest-sha256`僅接受EP68、2026-10-30(Fri)、slot=fri、phase=writing、ready=true／dryrun=false的真原料manifest。每筆local bytes／SHA與目的folder先核；不重新收集、改日期或捏造新集。

B段先讀回舊EP68結果／Drive已存在檔／唯一packet，核原先未完成嘗試與剩餘額度；無法判定舊mutation就停。選已驗原件所產生的`upload-manifest.json`並固定SHA（不是Codex-27的array格式手動清單，不接受dryrun）。若原manifest已缺或not-ready，先用唯讀正式snapshot及既有builder產生可驗manifest；核心研究全缺仍不得放料。先保原packet before raw；未新增授權，不改本次source bytes。

```bash
cd /home/chenkuichen/.local/share/jcv-podcast/drive-feed/releases/<核准SHA>
# 先逐一執行effective unit的兩條ExecStartPre，不能跳過SHA gate。
/usr/bin/env -i HOME=/home/chenkuichen TZ=Asia/Taipei PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/home/chenkuichen/.local/bin:/usr/local/bin:/usr/bin:/bin /usr/bin/python3 podcast/tools/drive-cycle.py --state-root /home/chenkuichen/.local/state/jcv-podcast/drive-feed/state --run-root /home/chenkuichen/.local/state/jcv-podcast/drive-feed/runs --replay-manifest <已驗原manifest絕對路徑> --replay-manifest-sha256 <原bytes的SHA256>
```

固定state key=`ep68-2026-10-30-replay`，與invocation日期／manifest SHA無關；DONE、STOPPED及未知intent不重跑、不換root／刪lock。模型順序`gpt-6.1-sol`→`gpt-6-sol`→`gpt-5.6-sol`，只有明證pre-execution at capacity且0 mutation才可換下一個，每模型一次。

只寫正式inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`與method `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`；測試inbox `1VU0w…`拒絕。原件同名唯一且同SHA只reuse；不同或重名STOP。method唯一同名不同SHA才更新一次。唯一packet `1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`最後處理，相同bytes只reuse，不同才更新一次；逐檔raw讀回後才DONE。不create第二packet，不寫Notion。真上傳／Notion／自然slot／正式切換各自驗收。

## 回退

```bash
systemctl --user disable --now jcv-podcast-drive-feed.timer
systemctl --user stop jcv-podcast-drive-feed.service
# 按安裝前原bytes還原unit/drop-ins（若原不存在才移除新unit），不得直接刪現用pin。
systemctl --user daemon-reload
systemctl --user show jcv-podcast-drive-feed.timer --property=LoadState,ActiveState
```

保留全部state、lock inode、intent、runs與Drive原件；未知外部結果先讀回，不能盲重送。restore只還原原enabled/active；清理依retirement runbook，P1共享依賴保留。

method_preflight 暫時傳輸錯誤最多三次後終止時，人工重放先核原slot沒有upload intent，交owner批准具名重放；現行replay CLI只接受EP68，EP69不可刪state／lock硬重送。feed收據及協調行均須明列method_gaps（檔名或空陣列），不能以研究原件已送達代規則已接線。

外部路徑沿用 `PODCAST_WORKSPACE_ROOT` 與 `PODCAST_ENV_FILE`。候選 unit 的 `env -i` 只保留這兩個路徑設定，部署者用 systemd 的 `Environment=` 明確提供絕對路徑；不把憑證內容放進 unit。不提供 workspace 時會明確報錯，不回退舊 P1 位置。本次只修改 repo 範本，不改已安裝 unit 或主機設定。


2026-11-06 候選變更：週五研究原件15:20檢查，缺件照首批START-HERE交現有原件；週三保持等研究至16:30的原等待窗。兩批key分別為YYYY-MM-DD-fri-1／fri-2，第二批須首批DONE原件再驗，不覆蓋首批，不換集。讀回恢復沿原--recover-key，必須匹配feed_number與packet身分。舊同日單階段狀態不自動遷移或清鎖。此段說明候選source，沒有安裝或切換證據。
# mac-mini（launchd）

Host gate 在 `drive-cycle.py`：Linux 仍核對 GCE 開發機 name 與 project；Mac 不看 hostname，從 `/usr/sbin/ioreg -rd1 -c IOPlatformExpertDevice` 讀 `IOPlatformUUID`。由本人在 Mac 的執行帳號下建立 `~/.config/jcv-podcast/dev-hosts.json`，限制為 **本人擁有的普通檔、0600、不可用符號連結、不得帶 ACL**。範例 UUID 須換成實機值（不提交到 Git）：

```json
{"mac_io_platform_uuids":["01234567-89ab-4cde-8123-456789abcdef"]}
```

`DEVELOPMENT_HOST_REQUIRED` 為缺檔或 UUID 讀不到／未列名；`DEV_HOST_ALLOWLIST_UNSAFE` 為檔種、權限、owner 或安全開啟失敗；`DEV_HOST_ALLOWLIST_INVALID` 為 JSON 或 UUID 格式不符。

### SSD 正式根（A-1210 候選；未經 HA 放行不安裝）

- 正式原件只從 `/Volumes/JCV-Projects/runtime/jcv-podcast/podcast` 讀（固定常數，無 override），舊 `~/app/jcv-podcast` 不再接受。release 只放 `/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/<完整 SHA>/`；plist 的 argv 與 `WorkingDirectory` 都指向它。
- reader 依序核：卷已掛載 → `diskutil` 的掛載點與 APFS → **ownership 已啟用** → 受審固定 pin `MAC_FORMAL_HOST_UUID_SHA256`／`MAC_FORMAL_VOLUME_UUID_SHA256`（UUID 原始 16 bytes 的 SHA-256）→ 整條目錄同卷、owner、無 group/world 寫入 → Git 實際解析的 top-level、git-dir、common-dir、objects 都在本 clone。pin 為 `None` 時一律 `FORMAL_MAC_BINDING_UNSET`；pin 只能由 HA 提供綁定後用受審變更填入，不從當次掛載自動取得。
- 拒件代碼：`FORMAL_MAC_VOLUME_NOT_MOUNTED`（掛載點不存在或未掛載）、`FORMAL_MAC_VOLUME_MISMATCH`（錯卷、非 APFS、跨卷子目錄或檔案）、`FORMAL_MAC_VOLUME_OWNERSHIP_DISABLED`、`FORMAL_MAC_VOLUME_IDENTITY_UNREADABLE`、`FORMAL_MAC_BINDING_UNSET`、`FORMAL_MAC_HOST_MISMATCH`、`FORMAL_MAC_ROOT_MISSING`（卷在、clone 或 `podcast/` 缺）、`FORMAL_MAC_ROOT_UNREADABLE`、`FORMAL_MAC_ROOT_UNSAFE`、`FORMAL_MAC_CLONE_NOT_INDEPENDENT`。都是終止，不在既有重試白名單。
- 輸出隔離：collector（snapshot 與所有 diagnostics）、wait（run 根）、prepare（packet）、cards、wrapper（state）在第一次建目錄前拒絕落在 SSD 正式 clone 或舊 `~/app/jcv-podcast` 內（`FORMAL_OUTPUT_INSIDE_RUNTIME`／`STATE_INSIDE_FORMAL_RUNTIME`）。
- 唯一設定入口 `~/.config/jcv/portfolio-dashboard/portfolio-runtime.env`：installer 只接受這一條（`MAC_CONFIG_ENTRY_NOT_CANONICAL`），實裝前只核 metadata。

```sh
/opt/homebrew/bin/python3 deploy/install-drive-feed.py --platform macos --dry-run \
  --repository "$PWD" --release-sha FULL_REVIEWED_SHA \
  --workspace-root /Volumes/JCV-Projects/runtime/podcast-workspace/caa7535ec \
  --unit-output /絕對/隔離/候選目錄
```

`--releases-root` 在 macOS 只能是上述 SSD 路徑（`MAC_RELEASES_ROOT_NOT_APPROVED`）；`--unit-output` 必填且不得在 `~/Library/LaunchAgents`（`MAC_UNIT_OUTPUT_MUST_BE_ISOLATED`），候選 plist 由 HA 審後在合切窗內自行放入。`--dry-run` 只輸出 plist，不落檔、不啟動。

### 三種「只驗不跑」不要混用

| 入口 | 範圍 | 不能證明 |
|---|---|---|
| `drive-cycle.py --verify-only`（既有） | 離線盤點 slot、registry、本機鏡像原件；不碰 host gate | 正式原件可讀、設定讀權 |
| wrapper `--probe-config`（plist 的同一段 wrapper 加此旗標，以 job 身分執行） | 唯一設定入口的 path／physical／metadata／ACL／以本身分 `open()`（不讀任何 byte），分欄回報與 EUID／groups；不需 release、正式 clone 或 state | 啟動鏈、reader、mirror／weekly 的讀權 |
| wrapper `--probe-launch` | release 位置＋SUMS、state 位置、cutover、設定入口、release 內 reader 的 `source_context(True)` | 不跑排程、模型、Drive，不代表整個 slot 流程通過 |

排程時段若設定入口不合格：先驗 release bytes，再寫 `state/preflight/<日期>-<slot>.STOPPED.json`（每 slot 唯一，已存在就不再告警），週五沿 release 內既有 `alert_friday_stop`（協調紀錄＋同一通知管道），週三只寫協調紀錄；然後停止，不執行 feed。

Mac 安裝／乾跑都要求乾淨的來源工作樹；plist 裡的 wrapper 和檔案清單取自指定 SHA，不執行當前工作樹的 wrapper。第一次實際準備會建立 `state/`、`runs/`、`logs/` 與 `cutover.json`，記錄時間、來源及未複製舊 state。JP-90 的 EP76 週五時段在舊機從未跑過（11/25 16:26 已停機），故這次用新 state，不搬 `/Volumes/JCV-Projects/jcv-code-dev/local/state/jcv-podcast/drive-feed` 舊 JSON。若已存在沒有切換標記的 state，不覆蓋、先人工核對。

若 `runs/` 已有紀錄，但 `state/` 遺失或沒有任何具名時段收據，wrapper 會報 `MAC_FEED_STATE_MISSING_AFTER_RUN`，不自動重傳；先讀回 Drive 核對、恢復正確 state，再由主控處理。不曾有 run 的初次切換正常放行。

若要送出週五 STOP 的 Telegram 告警，安裝時加 `--telegram-channel-config /絕對路徑/telegram-channel.json`，指向本人已配置的 channel JSON（不是 env 憑證檔）。安裝器只建立新連結，不讀設定內容、不覆蓋既有設定；乾跑只檢查路徑，不建立連結。沒指定、且本機沒有 channel 設定檔時，安裝輸出會警告 `MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED`，週五 STOP 只留本機紀錄。

LaunchAgent 每週三 15:35、週五 15:35／18:40 啟動。launchd 用主機時區觸發，wrapper 以 Taipei 時間再核一次：**只接受該分鐘**，醒太晚的補跑記 `SKIP_MISSED_LAUNCHD_SLOT`，不啟動 feed。週五 18:40 仍保留原有合法首批補投判斷。22500 秒從 wrapper 啟動起算（含驗檔）；到期終止 feed 群組、已知子孫及帶本次一次性標記的孤兒程序（不記錄 `ps` 原始輸出）。比對 plist 釘住的 `SHA256SUMS` 後再逐檔驗證；umask 077、原 6 個環境設定外只加本機程序清理標記。標準輸出／錯誤及週五本機協調紀錄在 `~/.local/state/jcv-podcast/drive-feed/logs/`。

P1 workspace 與 bridge env 檔可以分開指定；不改 P1。Mac 的唯讀 Apps 從排程 PATH 找 `codex`，只啟用內建 Apps。正式機路徑和 bridge 的身分檢查不改。

JP-87：只有 Codex 結構化事件證明所有嘗試都未進入 item、且至少一次因用量上限被拒，feed 才記 `RETRYABLE`。Codex 0.172.0 預建的空結果檔不是已開始的證據。不重置同 slot 的模型上限；週五下一時段可照原有補投規則重新準備。鏡像保留 intent 和待上傳資料；同一批次最多啟動三次，額度拒絕達上限、已開始或無法證明時，要人工核對，不能盲重傳。Bridge 診斷與上傳的嘗試歷史會先遮蔽憑證樣式字串。
