# 研究主線週五排程（候選）

由 t8／HA 在 mac-mini 操作。EP86（2027-01-01）起改由寫稿端選股、程式核對入帳，週五台北時間 **18:30、20:10、21:10** 各跑一次（18:30 與 20:10 只核對，21:10 核對過才發行入帳；21:10 若遇鎖被占、料抓不到或執行例外，同一支內每 5 分鐘自動重試至 21:45）。週六的 `mainline-deadline` 保留。不要恢復已退役的 `mainline-preflight`。程式換版、安裝與退回都避開 [CD 禁止時段](../cd.json)，週三 15:00–19:30、週五 15:00–23:00 禁止換版。

## 安裝順序（v4 切換）

1. 在安全維護時段（例如 12/26 02:00 後、12/31 前；確認 EP84 漏發已記好、沒有寫入中工作），保存現版、設定、帳本和 pin 的私有還原點。
2. **先換程式**：部署含 v4 支援與新排程設定的版本，核對 runtime manifest 與 `PODCAST_VM_MANIFEST_SHA256`。先用排程環境實跑一次 `build-ambush-data.py` 補好歷史財報快取，避免首次跑 18:30 時抓料過慢。
3. **再切規則**：執行 `node podcast/tools/switch-research-mainline-policy.mjs --to v4 --dry-run`，核對只動 `active_policy_ref` 三行後，再跑 `--write`。舊程式不認得 v4，不可先切規則再換程式。
4. **最後改排程**：把 `local.jcv.podcast.mainline-weekly.plist` 換成週五 **18:30、20:10、21:10** 三次並重新載入。三步在同一個維護時段完成，中間沒有週五即無空窗。

## 安裝前

1. 核對受審版本與同版 CI、JP-55 歷史補結算與回顧的實際進度、主機時區及 writer 身分。確認週五有正確的 active 集、研究主線輸入與既有模型 launcher。缺開獎鎖會阻擋該週結算。已滿四週的回顧區塊可延後結算，仍不可用排程補造舊鎖。
2. 依[換版手冊](../cd/DEPLOY.md)進維護，確認各 lane 已停、沒有寫入中工作，保存現版、設定和 pin 的私有還原點。先部署含新 wrapper 的版本，確認 runtime manifest 與主機的 `PODCAST_VM_MANIFEST_SHA256` 相符。
3. 確認既有 `.host-runtime/bin/jcv-podcast-lane.sh` 可接受 `mainline-weekly` 且會寫入 `~/Library/Logs/jcv-podcast/mainline-weekly.log`。若主機有額外白名單或已有同名工作，先停下核對。

## 主機設定與載入

1. 由 t8／HA 在正式根的 `.podcast-local.json` 將 `mainline-weekly` 加入 `enabledLanes`，保留原項目。以更新後檔案的 SHA-256 同步主機 pin 檔內的 `PODCAST_VM_CONFIG_SHA256`。不要把內容放進 repo 或回執。
2. 已使用 CD 基準的主機依[換版手冊第六節](../cd/DEPLOY.md)為相同版本重建基準。沿用正式 launcher 的執行身分及 pin 環境，在正式根用主機既有 Node 執行 `node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only mainline-weekly`，確認 `ok` 與版本。這一步不啟動選股。
3. 從審定版本的本目錄操作。確認以下目的檔及同名工作均不存在，核對 ProgramArguments 後再載入。每步失敗即停，不用 kickstart 試跑。

```sh
set -eu
label=local.jcv.podcast.mainline-weekly
domain="gui/$(id -u)"
dest="$HOME/Library/LaunchAgents/$label.plist"
test ! -e "$dest" && test ! -L "$dest" || exit 1
plutil -extract ProgramArguments json -o - "$label.plist"
install -m 644 "$label.plist" "$dest"
launchctl bootstrap "$domain" "$dest"
launchctl print "$domain/$label" >/dev/null
```

4. 依維護流程確認主機設定、基準及舊 lane 正常後解除維護。下次週五分別核對兩次自然觸發的日誌、結束碼與正式根 `podcast/data/vm-runtime/mainline-weekly/` 逐輪回執及 `latest.json`，並核對 prod-check、結算索引與發行原件。載入成功不能代替自然輪。首次排程之前巡檢可能顯示 `empty`。若工作超過十分鐘仍在執行，等終端回執寫完再核對巡檢結果。
5. **換版前另驗新工作。** 目前 CD 的 `LAUNCHD_LANE_JOBS` 和 `SUPPORTED_LANES` 尚未列入候選排程。由 t8／HA 在安裝後確認主機已採用週五延長的禁止窗。自動換版尚未涵蓋這項忙碌檢查時，維持人工把關。遇延遲喚醒、多週待結或超時，先暫停換版，核對 launchd 已非執行中且本輪已結束，不能只看 23:00。每次換版後重跑步驟 2 的唯讀驗證。待正式載入後，另案將新工作納入 CD 忙碌檢查和換版後驗證，再恢復自動換版。
6. `COMMAND_FAILED` 且 `diagnostic=BLOCKED` 時查當輪日誌的步驟與來源集。缺鎖交主控核對，只有 JP-55 具名工具適用的歷史集才可依原裁示處理。若有 `deferred`，逐項查舊週未完成的結算。即使整輪回傳非零碼，`issuance_steps_completed: true` 仍代表本週發行與預檢指令已跑完。另核對當週發行檔、索引、提交紀錄及完整 checker，確認是否真的發行。若其他步驟失敗，核對停止位置及未執行的步驟。任何失敗都先核對已寫入的原件，不清鎖、不覆寫，不把程序成功當成選股已發行。

## 退回

- **帳上尚無任何 v4 發行或改判紀錄時**：先執行 `node podcast/tools/switch-research-mainline-policy.mjs --to v3 --dry-run` 再 `--write` 切回 v3，然後退回程式，最後改回舊排程並重新載入。**不可先退程式再切規則**（舊版會刪除 `policy-v4.json` 導致整本帳驗不過）。
- **帳上已有 v4 紀錄後（EP86 入帳或 EP84 補登之後）不能退回，只能往前修。**

1. 在安全時段重新進入維護，確認本輪與其他寫入均已結束。對已載入的本工作執行 `launchctl bootout "gui/$(id -u)/local.jcv.podcast.mainline-weekly"`，確認已卸載，將本次安裝的 plist 移至私有備份區。
2. 先切回 v3（指令見上），再由 t8／HA 還原相容的 `enabledLanes` 與設定 pin，核對設定 SHA-256。若需回退程式，依換版手冊第六節先確認基準與前版相容（且帳上尚無 v4 紀錄），依手冊退回並核對 manifest pin。遇到 pin 不符即停。
3. 改回舊排程並重新載入，確認原有 lane 驗證通過才解除維護，保留週五執行回執與帳本，已發行、已結算資料不退回。

## 改判工具中斷後收尾（--resume）

- 一般情況：重跑 `record-research-mainline-correction.mjs` 時加上 `--resume`，必須帶與中斷那次**完全相同的內容**（`--ruling-file`、`--issuance` 或 `--from-round`／`--ambush-data`、`--picks-file`、`--received-review`）。工具會比對輸入雜湊與已暫存的發行檔／`pending-index.json`，不一致會拒絕執行並提示「中斷的那次內容不同，先用原來的內容收尾」。
- 若中斷後換過程式版本、導致預設的核對工具雜湊不同，加上 `--checker-tool data/strategy-evaluation/research-mainline-owner-corrections/<NNNNNN>/verifier-tool.py`（改填實際的補登編號資料夾）即可沿用當時暫存的核對工具完成收尾。
- 若中斷後已有別集入帳或別筆更正寫進帳本，導致 `--resume` 因 `pending-index.json` 與目前帳本不一致被拒：
  1. 先逐集確認目前正式帳本上各集都通過 checker（例如：`node podcast/tools/check-research-mainline-strategy.mjs <epNN>`，以帳上已發行／已結算的集數逐一核對）。
  2. 將未被帳本引用的中斷暫存資料夾（`podcast/data/strategy-evaluation/research-mainline-owner-corrections/<NNNNNN>/`）整個移到私有備份區保存（不要直接刪除原件）。
  3. 確認沒有殘留鎖後，重新用 `record-research-mainline-correction.mjs` 先 `--dry-run` 預覽，再 `--write` 重新補登。
