# 放料自動換版操作說明（podcast-drive-feed）

範圍：分支 `base/jp73-drive-feed`，排程 `jcv-podcast-drive-feed`。
`runtime_root`：`/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed`。
`keep_releases` 設為 `1000`：超過 1000 版才會刪；刪舊版須本人同意。

## 一、怎麼登記起點（adopt）

前置條件：`jcv-ops` 引擎須為 `2073997c` 以後的版本，`registry.json` 這一條要有 `"id": "podcast-drive-feed"`；引擎指令的 `--repo` 必填這個 id；填庫名會選到正式根那一條。

1. 先確認 `jcv-ops` 的 `registry.json` 中此條維持 `"enabled": false`，且 `release_branch` 為 `"base/jp73-drive-feed"`。
2. 先確認現行 `~/Library/LaunchAgents/jcv-podcast-drive-feed.plist` 指向哪個 40 碼版號 `<CURRENT_SHA>`，且排程不在執行。
3. 建立 `current` 符號連結指向該版本資料夾：
   ```sh
   /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py atomic-link \
     --target /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/<CURRENT_SHA> \
     --link /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current
   ```
4. 先預覽再實際寫入（只登記，不重裝）：
   ```sh
   /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py adopt \
     --repo podcast-drive-feed --component podcast-drive-feed --sha <CURRENT_SHA> \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --only-component
   # 確認輸出無誤後加上 --apply
   ```

## 二、怎麼開

1. 核對 `deploy/cd.json` 的 SHA-256，填入 `registry.json` 的 `approved_contract_sha256`（此時維持 `"enabled": false`）。
2. **第一次換版會停在 `MANUAL_GATE`**，而且引擎要先看過這條分支一輪才准核准（還沒看過會回 `GATE_SHA_NOT_IN_MIRROR`）。所以先由 `t8` 把正式 `registry.json` 的 `enabled` 改 `true`，等到放料那一筆出現 `MANUAL_GATE`、`sha` 是已審合併版號（這時什麼都還沒裝），就改回 `false`，再核准。**先前核准過、之後受控檔沒再變的話，打開不會停在這裡，會直接裝**；所以改 `true` 以前，第 4 步的演練和重跑要先做完：
   ```sh
   /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py approve-gate \
     --repo podcast-drive-feed --sha <已審合併40碼>
   ```
3. `enabled: false` 時 `run --dry-run` 會跳過這條；把登記副本和 `TMPDIR` 都放 SSD 暫存目錄，登記副本裡其他每一條都改成 `"enabled": false`，只有放料這條是 `"enabled": true` 後乾跑，確認放料那一筆結果的 `id` 和 `component` 都是 `podcast-drive-feed`、`sha` 是已審合併版號、`status` 是 `WOULD_DEPLOY`（四樣都對才算過；只看到別條的 `WOULD_DEPLOY` 不算；用完刪掉整個目錄）：
   ```sh
   mkdir -p /Volumes/JCV-Projects/tmp/feed-cd-dryrun
   # 複製正式 registry.json 到 /Volumes/JCV-Projects/tmp/feed-cd-dryrun/registry.json，其他每一條都改 false，只有放料這條改 true
   TMPDIR=/Volumes/JCV-Projects/tmp/feed-cd-dryrun /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py run \
     --registry /Volumes/JCV-Projects/tmp/feed-cd-dryrun/registry.json --dry-run
   rm -rf /Volumes/JCV-Projects/tmp/feed-cd-dryrun
   ```
4. 確認隔離演練收據齊全且乾跑四樣都對後，由 `t8` 把正式 `registry.json` 的 `enabled` 改為 `true`。演練時引擎的庫（`mirrors`）如果不在 `runtime/` 底下，要另外用正式的那個庫跑一次真檔重跑（`--draft` 不寫收據），結束碼 `0`、結果 `pass`、不同 `0` 才開：
   ```sh
   /opt/homebrew/bin/python3 -B /Volumes/JCV-Projects/tools/replay/replay.py drive-feed \
     --repo /Volumes/JCV-Projects/runtime/_cd/mirrors/qw2811569__jcv-podcast.git \
     --baseline <目前安裝的40碼> --release <已審合併40碼> --draft
   ```
5. 之後合併到 `base/jp73-drive-feed`、`fast` 與 `app-python313` 檢查全綠、改到放料會用的檔、沒有停在要人核准、又不在禁裝時段（快到禁裝時段、剩的時間不夠也會等），引擎下一輪就自己換版；只改說明書不會換版。結束碼：`75`＝正在忙（下一輪再試）；`76`＝要人看過（plist 非預期差異或真檔重跑有未寫原因的差異）。

## 三、怎麼關

- **暫停自動換版**：把 `registry.json` 對應條目的 `enabled` 改回 `false`。現有放料排程照舊運作。
- **解除連兩次失敗的熔斷**：查明原因後執行：
  ```sh
  /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py unpause \
    --component podcast-drive-feed
  ```
- **注意**：`unpause` **解不掉 `blocked_shas`**。安裝失敗或退回後，修好的內容要用**新的 commit**，不要重裝同一個失敗版號。

## 四、怎麼退

1. **先停用並等引擎該輪結束**：把 `/Volumes/JCV-Projects/runtime/_cd/registry.json` 對應條目改 `"enabled": false`，確認鎖檔無行程佔用（`lsof /Volumes/JCV-Projects/runtime/_cd/cd.lock` 無輸出），並跑 `/usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py status` 確認狀態穩定。
2. 確認排程目前不是正在執行（`launchctl print gui/$(id -u)/jcv-podcast-drive-feed`）。
3. 一律使用**固定救援入口** `.cd-state/feed_release.py`（`activate` 在 `bootout` 前會更新並設為 `0500`，不跟 `current` 走）：
   ```sh
   /usr/bin/python3 -I -B /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/.cd-state/feed_release.py rollback \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --prev-release-dir=/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/<PREV_SHA> \
     --link /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current \
     --prev-sha=<PREV_SHA>
   ```
4. 用固定救援入口跑退回版本的 `healthcheck`（確認輸出 `"ok": true` 後才可 `adopt`；**沒過不准 `adopt`**），再重新登記（先預覽再加 `--apply`）：
   ```sh
   /usr/bin/python3 -I -B /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/.cd-state/feed_release.py healthcheck \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --release-dir /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/<退回後40碼> \
     --link /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current \
     --expected-sha <退回後40碼>
   /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py adopt \
     --repo podcast-drive-feed --component podcast-drive-feed \
     --replace-from <原登記40碼> --sha <退回後40碼> \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --only-component
   ```
5. 現況已是 `--prev-sha` 時不會卸載排程或覆寫 plist／`current`：只有最新一筆交易動過檔（`mutated: true`）、`prev_sha` 相同、而且還沒記成 `ROLLED_BACK` 時，才會補跑 `--probe-launch`，通過後才更新日誌；其他情況直接回報 `NOTHING_TO_ROLL_BACK`、什麼都不寫，重跑也不會壞。

## 五、壞了看哪裡

- **看到 `JOURNAL_PREV_SHA_MISMATCH`**：立刻停手找 t11；每一次換版的舊設定備份都還在 `<runtime_root>/.cd-journal/` 各自的資料夾裡，不會被刪。
- **排程不見了怎麼辦**：沿用第四節順序——先把 `registry.json` 改 `"enabled": false`、確認 `cd.lock` 無佔用且 `cd_puller.py status` 穩定，再跑 `launchctl print gui/$(id -u)/jcv-podcast-drive-feed` 確認未載入，接著執行固定救援入口 `.cd-state/feed_release.py rollback` 載回舊設定，最後核對並 `adopt --replace-from`。
- **殘留版本資料夾（`RELEASE_EXISTS_REFUSED`）**：先確認 `current` 與現行 plist 都不是指向那一版，再對該資料夾執行 `chmod -R u+w` 後改名搬到 `<runtime_root>/.cd-state/leftover/`（不要刪）。
- **引擎收據與狀態**：`/Volumes/JCV-Projects/runtime/_cd/receipts/` 與 `/Volumes/JCV-Projects/runtime/_cd/state.json`。
- **交易日誌與舊 plist 備份**：`<runtime_root>/.cd-journal/latest.json` 及該筆資料夾內的 `journal.json`、`backup.plist`。
- **真檔重跑收據與待補原因**：`/Volumes/JCV-Projects/tools/replay-receipts/drive-feed/` 與 `<runtime_root>/.cd-replay-state/`。
- **放料自身執行紀錄**：`~/.local/state/jcv-podcast/drive-feed/logs/`（換版程式絕不碰 `state/`、`runs/`、`logs/` 與帳本）。
