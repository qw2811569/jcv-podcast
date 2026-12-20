# mac-mini lane-health 設計與換版卡草稿

預計 2026-12-29 隨 JP-60 換版。新增常駐排程先取得本人核准，由 HA／t8 執行。這份卡未安裝、未啟動任何工作。

## 接線與告警

沿用主機的 `.host-runtime/bin/jcv-podcast-lane.sh` 載入 pin、維護檢查、執行身分與日誌。在原本啟動 Node 的位置，將下列五條 lane 交給 `podcast/tools/run-mac-health-lane.sh`。每輪共用一個新的 `INVOCATION_ID`，依序呼叫 `lane-health-watch.mjs --begin`、原本的 `run-temporary-vm-lane.mjs --mode production-vm`、帶 `SERVICE_RESULT`／`EXIT_CODE`／`EXIT_STATUS` 的 `lane-health-watch.mjs --lane`。前後鉤子各限 30 秒，獨立巡查限 60 秒。只有這三次檢查設定 `PODCAST_DISABLE_DESKTOP_ALERT=1` 與 `PODCAST_NOTIFY_ISOLATE_SECONDARY=1`。原工作沿用主機的桌面與其他通知設定。鉤子出錯會留下錯誤，保留原工作結束碼。其他工作沿原路執行。

獨立 LaunchAgent 經同一主機入口傳入 `lane-health`，只跑不帶參數的看門狗。沿用既有 `postclose` writer、來源與設定檢查。對照 systemd 首輪與間隔各五分鐘、不追補，launchd 用 `StartInterval=300`，不設 `RunAtLoad`。起算點是載入，睡眠時可能跳過，沒有 systemd 的開機時間及十秒精度保證。

- 跟 Linux 共用 `data/lane-health/` 和 `production-notify`。同日同 lane 連續失敗兩輪才告警。子程序在第一份收據前就失敗，仍由結束鉤子記一輪。關機或卸載時，主機可能只向 wrapper 傳送 SIGTERM，無法保證轉交給 Node 或留下結束紀錄。退回前必須等工作結束。
- Mac 日誌在 `~/Library/Logs/jcv-podcast/`。若沒有同步寫入 Linux 使用的 `data/vm-runtime/logs/<lane>.out.log`，部分診斷會顯示原因待查。連續兩次 `release` 因共用 producer 鎖回 75，也可能按原規則觸發告警。先查 `RELEASE_PRODUCER_BUSY` 與盤後工作紀錄，不刪鎖。
- 完全沒跑或成功卻缺產出，由獨立巡查按既有 active 集截止時間告警。沒有另設每條排程的漏跑警報。已受理的同一事件去重，未受理沿用每五分鐘、最多三次的重試規則。受理不代表已讀。
- `watch.lock` 和 `worker.lock` 使用同一個非阻塞鎖函式。Linux 固定 `/usr/bin/flock`，Apple Silicon mac-mini 固定 `/opt/homebrew/bin/flock`。子程序鎖繼承的 fd 3，父程序持有至工作完成才關閉。只把指定衝突碼 75 當忙碌，找不到工具、超時、其他錯誤均不進入受保護工作。不刪鎖檔，不啟用撰稿排程。

## 安裝前與正式檔案

1. 核對合併版本、同版 CI、還原點與本人核准。依 [CD 換版卡](../cd/DEPLOY.md) 和 [禁止時段](../cd.json) 進入維護，確認沒有執行中工作。CD 的 `LAUNCHD_LANE_JOBS` 尚未含 `lane-health`，安裝後每次換版及還原都要人工查該工作已停，並核對新版本的巡查結果。私下備份 wrapper、程式、manifest 和 pin。查同名工作、plist 和其他 watchdog 均不存在。主機入口是未納入 Git 的檔案，先核對其分流、日誌、維護旗標、pin 載入方式，若與下述契約不同就停下對齊。
2. 正式根 `N=/Volumes/JCV-Projects/runtime/jcv-podcast`。隨核准版本更新 `podcast/tools/lib/{runtime-flock,lane-health-watch}.mjs`、`podcast/tools/run-podcast-author-job.mjs`、`podcast/tools/run-mac-health-lane.sh`、`deploy/vm-runtime-manifest.json`。同步主機 `~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env` 的 `PODCAST_VM_MANIFEST_SHA256`，保留其餘 pin。不要輸出設定內容。不改 `.podcast-local.json`，不把 `lane-health` 加入 `enabledLanes`。
3. 確認 `/opt/homebrew/bin/flock` 可執行且支援 `-n -E 75 3`。用主機既有 Node 與已載入的 pin 環境，從 N 執行下列唯讀檢查。五條都應為 `ok` 且 manifest 相同。任一步失敗停下。

```sh
set -eu
test -x /opt/homebrew/bin/flock
test -x /usr/bin/perl
/bin/bash -n podcast/tools/run-mac-health-lane.sh
for lane in postclose release mainline-deadline biaotai-preview recording-preflight; do
  node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only "$lane"
done
```

4. 人工更新 N 下的 `.host-runtime/bin/jcv-podcast-lane.sh`。讓 `lane-health` 通過入口名稱檢查，沿用原維護旗標（維護時 exit 75）、日誌及 pin 匯出。下段取代原本執行 lane 的分支。保留原來的日誌重導、結束碼變數和共用收尾，不要用 exec 取代主機 wrapper。將 `N`、`NODE`、`lane` 對應到該入口現有的正式根、Node 絕對路徑與第一參數。其他分支留原樣，包含 drive-receive 和 mainline-weekly。檢查 shell 語法與擁有者、權限。

```sh
case "$lane" in
  postclose|release|mainline-deadline|biaotai-preview|recording-preflight|lane-health)
    rc=0
    /bin/bash "$N/podcast/tools/run-mac-health-lane.sh" "$NODE" "$lane" || rc=$?
    ;;
  # 此處保留主機其餘分支。
esac
# 接回主機原本的 rc 日誌及結束流程，回傳該分支的結束碼。
```

5. 從審定版本的本目錄安裝。只載入一次，不手動觸發。按 CD 換版卡完成基準核對後解除維護。

```sh
set -eu
label=local.jcv.podcast.lane-health
domain="gui/$(id -u)"
dest="$HOME/Library/LaunchAgents/$label.plist"
test ! -e "$dest" && test ! -L "$dest" || exit 1
if launchctl print "$domain/$label" >/dev/null 2>&1; then exit 1; fi
plutil -lint "$label.plist"
install -m 644 "$label.plist" "$dest"
launchctl bootstrap "$domain" "$dest"
launchctl print "$domain/$label" >/dev/null
```

## 自然輪與退回

確認五條 lane 的原日誌仍各自寫入 `rc=`，並核對 `release.log` 正常輪的 `rc=0`。核對兩次自然巡查日誌、結束碼及 `podcast/data/lane-health/state.json`。逐條在下一次排程比對 `begins/<lane>.json`、`observations/<lane>/<invocation>.json` 與 `data/vm-runtime/<lane>/latest.json` 的時間與結束碼。不要製造正式故障或送測試訊息。實際有事件才查通知受理收據。

若影響原工作，回到維護，確認沒有工作執行中。只對本次新增且已載入的工作執行 `launchctl bootout "$domain/$label"`，將本次安裝的 plist 移到私有還原目錄。依換版卡成套還原 wrapper、程式、manifest 與 pin，重跑唯讀檢查、核對基準後解除維護。保留觀察紀錄、事件狀態及鎖檔。
