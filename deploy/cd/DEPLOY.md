# 放料自動換版操作說明（podcast-drive-feed）

範圍：分支 `base/jp73-drive-feed`，排程 `jcv-podcast-drive-feed`。
`runtime_root`：`/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed`。
`keep_releases` 設為 `1000`，不會自動刪任何舊版本；刪舊版須本人同意。

## 一、怎麼登記起點（adopt）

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
     --repo qw2811569/jcv-podcast --component podcast-drive-feed --sha <CURRENT_SHA> \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --only-component
   # 確認輸出無誤後加上 --apply
   ```

## 二、怎麼開

1. 核對 `deploy/cd.json` 的 SHA-256，填入 `registry.json` 的 `approved_contract_sha256`。
2. 跑一次乾跑檢查，確認沒有報錯：
   ```sh
   /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py run --dry-run
   ```
3. 確認隔離環境演練收據齊全後，由 t8 把 `registry.json` 的 `enabled` 改為 `true`。
4. 之後合併到 `base/jp73-drive-feed` 且 `fast`、`app-python313` 全綠，在非禁裝時段十分鐘內自動換版。
5. 結束碼約定：`75`＝正在忙（下一輪自動再試）；`76`＝要人看過（例如 plist 多出非預期差異，或真檔重跑有未寫原因的差異）。

## 三、怎麼關

- **暫停自動換版**：把 `registry.json` 對應條目的 `enabled` 改回 `false`。現有放料排程會照舊運作，不受影響。
- **解除連兩次失敗的熔斷**：查明原因修好後執行：
  ```sh
  /usr/bin/python3 -I /Volumes/JCV-Projects/runtime/jcv-ops/cd-puller/current/cd_puller.py unpause \
    --component podcast-drive-feed
  ```

## 四、怎麼退

1. 確認排程目前不是正在執行（`launchctl print gui/$(id -u)/jcv-podcast-drive-feed`）。
2. 使用最近一次交易日誌裡的備份退回前一版並驗證：
   ```sh
   /usr/bin/python3 -I -B /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current/deploy/cd/feed_release.py rollback \
     --runtime-root /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed \
     --prev-release-dir=/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/<PREV_SHA> \
     --link /Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/current \
     --prev-sha=<PREV_SHA>
   ```
3. 若被砍在 `bootout` 和 `bootstrap` 中間，排程會暫時未載入；直接重跑同一個 `rollback` 指令就能把舊設定載回來。
4. 退回前沒動過檔時，`rollback` 會回報 `NOTHING_TO_ROLL_BACK`，什麼都不會改；重跑也不會壞。

## 五、壞了看哪裡

- **換版引擎收據與狀態**：`/Volumes/JCV-Projects/runtime/_cd/receipts/` 與 `/Volumes/JCV-Projects/runtime/_cd/state.json`。
- **放料交易日誌與舊 plist 備份**：`<runtime_root>/.cd-journal/latest.json` 及該筆資料夾內的 `journal.json`、`backup.plist`。
- **真檔重跑收據與待補原因**：`/Volumes/JCV-Projects/tools/replay-receipts/drive-feed/` 與 `<runtime_root>/.cd-replay-state/`。
- **排程狀態**：`launchctl print gui/$(id -u)/jcv-podcast-drive-feed`。
- **放料自身執行紀錄**：`~/.local/state/jcv-podcast/drive-feed/logs/`（換版程式絕不碰 `state/`、`runs/`、`logs/` 與帳本）。
