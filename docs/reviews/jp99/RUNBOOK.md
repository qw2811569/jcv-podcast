# JP-99 正式機操作卡

只交 MacBook Home Assistant。PR 同一 head 的 `fast` 綠、審查 0 blocker／0 major、正式變更已核准才執行。下列時間都是台北時間。這張卡不部署 v9。禁止用 sudo、清鎖、刪 state 或備份、碰 mac-mini drive-feed。每個命令區塊用 Bash，非零就停，別把下一段一起貼上去。

| 項目 | 建議 |
| --- | --- |
| 錄前 timer、逐字稿 4.2 | **11/28（六）06:44–06:56**（週六修正版，取代原 11/27 22:14–22:26），同一次停六支 timer，前提是 v9 已 `DEPLOYED_VERIFIED`、同一新 head `fast` 綠且 R3 0 blocker／0 major。 |
| 逐字稿 4.3 | 11/28（六）07:44–07:46 前啟用，交 JP-102（Turbo）依其操作卡執行；07:14–07:26 專留 JP-102 換模型。 |
| 路線 A | **不做。** EP70 校對版及 EP71、72 未校對稿已在頁尾，與正式機收據吻合。沒有傳 sidecar、實寫或回退動作。 |
| U3 週二對帳單 | **本次不做。** 只放 repo 檔，12/1 後再決定何時啟用；不裝、不開。 |
| `transcript-drive` | **本次不做。** 本人 11/19 已取消；不裝、不開。 |

## 1. 星期六 06:44 進場

把操作卡目錄原樣放到正式帳號的新目錄 `$HOME/.local/share/jcv-podcast-after-v9/`，不蓋舊包。傳輸及寫入只由 Home Assistant 做。先核對 v9 回執和上一份 `jcv-podcast-v9` 的驗收結果，確認不再有其他人操作同一組 unit，不開手動 lane。若 v9 未完整驗收或時窗錯過，當次停止，不自動順延，時窗不重疊。

```bash
set -euo pipefail
export TZ=Asia/Taipei
P="$HOME/.local/share/jcv-podcast-after-v9"
cd "$P"
sha256sum -c PACKAGE-SHA256SUMS
source ./after-v9.sh
echo 'READ_ONLY writes 0'
gate
idle
read_timers
```

預期 5 筆 `OK`、`V9_DEPLOYED_VERIFIED`、六支原 timer active，postrecord disabled/inactive。`release` 每 5 分鐘跑一次，任一 podcast service 正在跑、已入列或正式 tick lock 存在，都不要動。`apply` 進場會逐字核五支日曆 timer 的 NEXT，須完全等於：收稿 12/2 13:35、`biaotai-preview` 12/4 16:10、`mainline-deadline` 12/5 00:05（代表 01:35 最後一輪已過）、`postclose` 12/1 18:30、錄前 12/1 20:00；另核 `release` 下一個 monotonic tick 距現在超過 60 秒，不足就等下一輪過後再下 `apply`（仍須 06:48 前）。`gate` 讀 v9 的 state、release 收據、指紋與 timer，全部通過才印成功。不跑 `ctl status`，因為封包的控制器連 `status` 都會開 command lock，例外時還可能寫 state。

## 2. 星期六 06:48 前，換錄前排程與 4.2 設定

```bash
bash "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh" apply
```

腳本核對舊 C/E/D 指紋及舊 timer `bf51ce2a…`，備份四檔與五支 calendar timer 的舊 NEXT，再一次停六支 timer，等工作自然退出。06:48:00 前才停，06:50:00 前才換。檔案在原目錄原子換名，依次換設定、兩個設定 pin、錄前 unit，再 `daemon-reload`。06:50:25 前開始 `--verify-only`；需見五支 lane 及 receiver 共六行 `JP99_VERIFY_ONLY_OK`，最後 `JP99_EFFECTIVE_PINS_VERIFIED 6`。驗證從 systemd 載入的 `Environment` 取 lane pin，receiver 從 systemd 指定的唯一 `EnvironmentFile` 取 pin，拒絕檔案覆寫／解除設定等異常；不啟動 service，不執行收稿或發通知，不印環境內容。06:51:25 前通過才重新啟動六支 timer，06:52:00 前完成讀回。正式 release manifest pin 不變，`first_auto_episode=73`、`backfill=[]`；不開 postrecord。

預期 `JP99_APPLIED`，設定 SHA 從 `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5` 改為 `c0b3087bcab3c852c30a06f01f70e60f4affff74d27fa52929d7c51b2f2c26da`，錄前 timer 變為 `f66a127e112bf58860a63e57b70afa7a9dc232aab453491bb3d818b9051eefd7`。讀回 `NeedDaemonReload=no`、錄前 NEXT 12/2（三）18:52，`TimersCalendar` 為週三、週五各 18:52、21:20；不補跑。`release` 應有 NEXT，其餘照進場時的 calendar。再跑下面唯讀檢查：

```bash
set -euo pipefail
source "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh"
test "$(ctl show "$T" -p NeedDaemonReload --value)" = no
check_pins "$NEW" "$AFTER"
date -Is
ctl show jcv-podcast@release.service -p Result -p ExecMainStartTimestamp -p ExecMainExitTimestamp
```

在換好後最多 7 分鐘內讀到一輪**換檔後才開始**的 `release`，要 `Result=success`，不是上一輪收據。讀回可跨過 06:56，唯讀確認，不要為此手動啟動。舊收據或單獨的 `JP99_APPLIED` 都不足以放行 JP-102。若只差自然 tick，先等，不能先開 4.3。下面的 EP73 dry-run 改由 07:26–07:42 的 JP-102 Turbo 段以 Turbo 生效 pin 執行（首集 07:30 前開始）；本段不在 06:44–06:56 內跑。每次最長 180 秒。

```bash
set -euo pipefail
source "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh"
gate
check_pins "$NEW" "$AFTER"
cd "$R/podcast"
dry() {
  timeout -k 2s 175s env TZ=Asia/Taipei PYTHONDONTWRITEBYTECODE=1 \
    PATH="$HOME/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin" \
    PODCAST_VM_CONFIG_SHA256="$NEW" PODCAST_VM_MANIFEST_SHA256="$M" \
    /usr/bin/python3 -B "$P/dry-postrecord.py" "$R/podcast" "$1"
}
dry ep73
```

EP73 預期 `mode=dry-run`、`notion_writes=0`、`plan=download-asr-append`、`tail_state=none`、`page_id=41b41c31-5276-81cd-92db-fd71088b8d2d`。已有逐字稿則核對頁尾與收據再決定。`held`、不明標題、錄音禁跑窗、RSS／憑證／來源不符或逾時均停，不跑 4.3。這裡用側包 helper 直接呼叫 v9 的唯讀函式，僅在暫存目錄留下短期檔案，不建正式工作或通知狀態、不發 Telegram、不寫 Notion。**不要改跑原 CLI 的 `--dry-run`**：v9 的 CLI 在設定、RSS 或讀 Notion 等例外時會呼叫 `notify_event`，可能建立正式通知狀態、送 Telegram；helper 刻意不經那一層，失敗只顯示 `JP99_DRY_RUN_FAILED` 與錯誤類別。

**回退：** 換檔中失敗，EXIT trap 用獨立的回退檢查，不要求原六支都 active。核 v9 身分與備份，postrecord 必須 disabled／inactive，四檔只接受各自的原版或本次新版，未知內容即停。

- **四檔全都逐 byte 等於備份**（例如停表後 `release` 剛起跑、drain 逾時）：確認六支 timer 沒有未完成的 job（最多等 3 秒），直接 `start` 原六支並驗收；**不再 stop、不等 service drain、不換檔、不 reload**，已起跑的 `release` 自然退出。stderr 會印 `JP99_RESTORE_PATH=resume_untouched`。
- **任一檔已換成新版**：印 `JP99_RESTORE_PATH=revert_files`，停六支、等工作自然退出、換回已換的檔、`daemon-reload` 後恢復六支。

整趟回退最多 100 秒，另留最多 2 秒結束超時指令，並按剩餘時間收緊，**06:56:00 硬截止**（非 11/28 當日一律拒絕）；等工作退出最多 3 輪、約 27 秒。排程命令若已送到 systemd，逾時不保證撤回該 job。若要手動回退，限 11/28 06:44 起、06:54 前，指令如下：

```bash
bash "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh" restore
```

四檔 SHA 全吻合、六支 active 且 `NeedDaemonReload=no`、五支 calendar 的 NEXT 等於備份（錄前 12/1 20:00），且 release 有 monotonic NEXT，才印 `JP99_ROLLED_BACK`。若印 `JP99_ROLLBACK_FAILED`、遇到超時、已過手動窗口或斷線沒看到終態，只讀 `systemctl --user list-timers --all 'jcv-podcast*'`、`systemctl --user list-jobs` 及四檔 SHA，保留備份交 owner；不清鎖、不強制結束服務、不重跑 apply、不自行重新啟動 timer。另約時窗須另核舊 NEXT。v9 `resume` 成功後絕不能跑 v9 控制器 `rollback`。JP-99 只回退這四個檔，不能回退程式、已送通知或已追加的 Notion 內容。

## 3. 星期六早上，4.3 開 postrecord

> **週六修正版：** 本節 4.3 由 JP-102 在 Turbo 自然 `release`、EP73–76 dry-run 與首輪停表演練全過後執行：07:44:00–07:46:00 前啟用、讀回 NEXT 07:50；確認首輪 service 起跑後立即 `disable --now` timer，08:00 下一個 tick 前驗回 `disabled/inactive` 且無下一輪 job；首個 Turbo 成功收據、頁尾讀回與抽查都過才放行後續輪次。以下為原 large-v3 版指令與說明，模型 pin 以 JP-102 操作卡為準。

**`enable --now` 後，首輪起就會在條件符合時把未校對逐字稿或錯誤行追加到 Notion 頁尾。** 這是 JP-58 於 11/19 核准的用途。停 timer 只能擋下一輪，已經起跑的那輪擋不住，也不能撤回已追加的內容。

（原評估）週五晚若 22:44–22:56 啟用，首輪最快 22:50。EP73、74、75 排在可能剛上架的 EP76 前面，今晚不能承諾做完 EP76；任何轉稿跨過 00:05 都可能和 mainline-deadline 共用資源。22:14–22:26 已留給換檔，不能把首次寫入夾在同一時段。週六早上仍有相同的待補順序，但能更早備齊讀回並避開 00:05，當班也有時間看首輪結果。不要手動以 EP76 插隊。

週六 07:26–07:42（JP-102 Turbo 段）重新跑第 2 節含 `gate`、`check_pins` 及 `dry` 定義的區塊，再逐條跑 `dry ep74`、`dry ep75`、`dry ep76`。預期頁面為 EP73 `41b41c31-5276-81cd-92db-fd71088b8d2d`、EP74／75 與當晨的節目頁相符，`notion_writes=0`，`download-asr-append` 或已存在且可核實的 `keep-existing`／`already-done`。對 EP76，helper **先唯讀取 Firstory RSS**；RSS 確實沒有該集，或有該集且先依 TARGET 核過 registry `air_date`、`pubDate` 與 guid／enclosure 欄位、日期合理但尚未到，才回 `JP99_EP76_WAITING_RSS`，不呼叫 dry-run，也不查 Notion。重複、欄位畸形、registry 缺項、早於播出日或晚於現在一天以上一律停（`JP99_DRY_RUN_FAILED`），不當成等待。通過完整上架證明才以同一份 RSS 跑 dry-run，照其他集核頁面與 plan。RSS 失敗、重複或無法判定時停止，不當成未上架。若有 >76 的已上架候選，或任何異常，先停、回報。程式依集數由小到大挑 RSS 已證明的集，一次最多做一集；EP76 等 RSS，不必另案手動補。

07:44 起做下列一段，**07:46 前**才能下 enable 指令，保留到 07:50 首輪前的回退時間。開前確認週六 mainline-deadline 已結束、當班無長任務，正式排程表允許啟動及隨後的轉稿。不 `start` service。

```bash
set -euo pipefail
source "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh"
gate
idle
check_pins "$NEW" "$AFTER"
J=jcv-podcast-postrecord
for suffix in service timer; do
  f="$U/$J.$suffix"
  test "$(ctl show "$J.$suffix" -p FragmentPath --value)" = "$f"
  test -z "$(ctl show "$J.$suffix" -p DropInPaths --value)"
  test "$(ctl show "$J.$suffix" -p NeedDaemonReload --value)" = no
  cmp -s "$f" "$R/deploy/systemd-user-formal/$J.$suffix"
done
printf '%s  %s\n' \
  '0ebe86606f2f04492ab49a556cb92aeac8d75c9b00d5b1b0f322b1eda2deb288' "$U/$J.timer" \
  '9b19d1b8a2b2a05c782d0cf5e2f1b77ae62cedf808abd64f73f2d89e8189a25a' "$U/$J.service" | sha256sum -c -
test "$(date +%F)" = 2026-11-28
now=$(date +%H%M%S); test "$now" -ge 074400 && test "$now" -lt 074600 || exit 2
ctl enable --now "$J.timer"
ctl is-enabled "$J.timer"
ctl is-active "$J.timer"
ctl list-timers --all --no-pager "$J.timer"
next=$(ctl show "$J.timer" -p NextElapseUSecRealtime --value)
test "$(date -d "$next" +%F/%H:%M)" = 2026-11-28/07:50
```

預期兩筆 `OK`、`enabled`、`active`、NEXT 07:50。啟用或讀回異常，07:50 前執行下方回退，不重試啟用。07:50 後查進度，一集有真收據後才判定下一集；別在同時手跑逐字稿。

```bash
TZ=Asia/Taipei journalctl --user -u jcv-podcast-postrecord.service \
  --since '2026-11-28 07:44:00' -o short-iso --no-pager _COMM=systemd
cd "$HOME/app/jcv-podcast/podcast"
python3 -B - <<'PY'
import json
from pathlib import Path
for ep in ('ep73','ep74','ep75','ep76'):
    root = Path('data/postrecord-jobs')/ep
    for name in ('state.json','admission.json','page-error-line.json'):
        p = root/name
        if p.is_file():
            d = json.loads(p.read_bytes())
            print(str(p), d.get('status'), d.get('hold_reason'))
PY
```

`NOTION_READBACK_VERIFIED` 才是追加成功，另核 `readback.summary_path` 的 `live_state=synced`、頁面 ID 及逐字稿 SHA。`EXISTING_TRANSCRIPT_KEPT` 是保留，不重寫。`RETRY_WAIT` 保留原額度；`BLOCKED`、`INTERRUPTED` 或只有錯誤行都不算完成，停查原因，不清狀態。收據與時間回報予助理。若 07:50 首輪啟動，到 08:40 仍無任何成功收據則唯讀查一次進度，超過 unit 的 7500 秒上限或有中斷就停查，不強制結束 worker。

停用 4.3：

```bash
systemctl --user disable --now jcv-podcast-postrecord.timer
systemctl --user show jcv-podcast-postrecord.timer -p UnitFileState -p ActiveState
```

須看到 `disabled`／`inactive`。不要 stop 正在跑的 service，等其自然退出。**Notion 第一次追加（含錯誤行）之後沒有程式回退。** 頁面若需修改交原寫稿端，不由操作卡刪除。若再要撤 4.2，須等逐字稿與原六支服務閒下來，另約安全窗。

## 3a. 交接 JP-102（07:14–07:26 專留）

交付：JP-99 新 head、本封包 `PACKAGE-SHA256SUMS` 的 SHA256、其中 `after-v9.sh`／`verify-effective.py`／`dry-postrecord.py` 三行 SHA、4.2 生效 pin（`c0b3087b…`）、六支 timer 讀回，以及換檔後才開始、已退出且 `Result=success` 的自然 `release` 收據。#194 須在 `source` 前逐字比對這組 helper SHA，拒絕舊版或混版；JP-102 沿用 `restore` 回復自己的三檔備份時，四檔都等於備份即走 `resume_untouched`，不再二次停表。任一條件未過，JP-102 與 4.3 一起停，不順延、不重疊。

## 4. 路線 A 和舊集

EP70–72 已完成，補寫新增用時 **0 分鐘**。核對用封包在 `prod-requests/jcv-podcast-transcript/`，保留於 mac-mini；不傳正式機，不開 sidecar，不發任何 Notion 寫入命令。若頁尾與 11/27 匯出或收據不符，只回報，不重新開嘗試額度。

EP34、35、37、40、46、47、48、53：查過正式 repo 各集目錄，無本地音檔；Firstory 八集均有正確前綴及音檔 enclosure，從正式機只做 HEAD 均回 `200 audio/mpeg`。現行程式的 `first_auto_episode` 最小是 70，手動 `backfill` 也只接受 EP66／69；`--episode` 同樣要通過選集，不能直接補這八集。其中 EP34／35／37 還缺正式 registry 條目。要另票補來源登記與具名允許清單，逐集乾跑頁尾，不降低正式設定門檻。八集音檔共約 181 分鐘，粗估純轉稿約 3.9–4.2 小時；另留驗收及重試，排半天到一天。不在本次啟用範圍。

## 5. 到底要多久

正式機兩個首次成功實例：EP71 純轉稿 32 分 35 秒，EP72 25 分 37 秒；從 unit 啟動到 Notion 讀回 33 分 07 秒／26 分 08 秒。無積件、非錄音禁跑窗、首次成功時，RSS 上架證明至頁尾約 **26–43 分鐘**（最多再等一個 10 分鐘 tick）；錄完到上架缺同集的錄畢時刻，**查不到**，不能把上述數字當作錄完到頁尾。週五 22:00 前、積件、重試都會增加等候。EP70–72 的歷史工作合計約 59 分半（EP70 已有稿，17 秒跳過）；不是本次待做工作。若週六 07:50 起跑，三集積件按約 26–33 分鐘／集及輪次等待，先排約 1.5–2.2 小時；EP76 已上架且在其後成功時，四集約 2–3 小時。這是排程預估，不是承諾。
