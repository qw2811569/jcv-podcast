# JP-99 正式機操作卡

只交 MacBook Home Assistant。PR 同一 head 的 `fast` 綠、審查 0 blocker／0 major、正式變更已核准才執行。下列時間都是台北時間。這張卡不部署 v9。禁止用 sudo、清鎖、刪 state 或備份、碰 mac-mini drive-feed。每個命令區塊用 Bash，非零就停，別把下一段一起貼上去。

| 項目 | 建議 |
| --- | --- |
| 錄前 timer、逐字稿 4.2 | 11/27（五）22:14–22:26，同一次停六支 timer，前提是 v9 已 `DEPLOYED_VERIFIED`。 |
| 逐字稿 4.3 | 不建議今晚開。11/28（六）07:44–07:56，先完成早上的 dry-run 與現場檢查，再啟用。 |
| 路線 A | **不做。** EP70 校對版及 EP71、72 未校對稿已在頁尾，與正式機收據吻合。沒有傳 sidecar、實寫或回退動作。 |
| U3 週二對帳單 | **本次不做。** 只放 repo 檔，12/1 後再決定何時啟用；不裝、不開。 |
| `transcript-drive` | **本次不做。** 本人 11/19 已取消；不裝、不開。 |

## 1. 星期五 22:14 進場

把操作卡目錄原樣放到正式帳號的新目錄 `$HOME/.local/share/jcv-podcast-after-v9/`，不蓋舊包。傳輸及寫入只由 Home Assistant 做。先核對 v9 回執和上一份 `jcv-podcast-v9` 的驗收結果，確認不再有其他人操作同一組 unit，不開手動 lane。若 v9 未完整驗收或時窗錯過，當晚停止，不自動順延。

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

預期 3 筆 `OK`、`V9_DEPLOYED_VERIFIED`、六支原 timer active，postrecord disabled/inactive。`release` 每 5 分鐘跑一次，其他五支若有任何 NEXT 落在 22:14–22:26，或任一 podcast service 正在跑、已入列或正式 tick lock 存在，都不要動。核對 mainline-deadline NEXT 是 11/28 00:05。`gate` 只讀 v9 的 state 與 release 收據，不跑 `ctl status`，因為封包的控制器連 `status` 都會開 command lock，例外時還可能寫 state。

## 2. 星期五 22:18 前，換錄前排程與 4.2 設定

```bash
bash "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh" apply
```

腳本核對舊 C/E/D 指紋及舊 timer `bf51ce2a…`，備份四檔，再一次停六支 timer，等工作自然退出。22:18 前才停，22:20 前才換，22:21 前才重新啟動，22:22 前要通過讀回。檔案在原目錄原子換名，依次換設定、兩個設定 pin、錄前 unit，再 `daemon-reload`、啟動同六支。正式 release manifest pin 不變，`first_auto_episode=73`、`backfill=[]`；不開 postrecord。

預期 `JP99_APPLIED`，設定 SHA 從 `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5` 改為 `c0b3087bcab3c852c30a06f01f70e60f4affff74d27fa52929d7c51b2f2c26da`，錄前 timer 變為 `f66a127e112bf58860a63e57b70afa7a9dc232aab453491bb3d818b9051eefd7`。讀回 `NeedDaemonReload=no`、錄前 NEXT 12/2（三）18:52，`TimersCalendar` 為週三、週五各 18:52、21:20；不補跑今晚兩次。`release` 應有 NEXT，其餘照進場時的 calendar。再跑下面唯讀檢查：

```bash
set -euo pipefail
source "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh"
test "$(ctl show "$T" -p NeedDaemonReload --value)" = no
check_pins "$NEW" "$AFTER"
date -Is
ctl show jcv-podcast@release.service -p Result -p ExecMainStartTimestamp -p ExecMainExitTimestamp
```

在換好後最多 7 分鐘內讀到一輪**換檔後才開始**的 `release`，要 `Result=success`，不是上一輪收據。可在 22:26 後唯讀確認，不要為此手動啟動。若只差自然 tick，先等，不能先開 4.3。下面的 EP73 dry-run 可從 22:22 起做；22:23 前沒開始就留到週六。每次最長 180 秒。

```bash
set -euo pipefail
source "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh"
gate
check_pins "$NEW" "$AFTER"
cd "$R/podcast"
dry() {
  timeout 180s env TZ=Asia/Taipei PYTHONDONTWRITEBYTECODE=1 \
    PATH="$HOME/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin" \
    PODCAST_VM_CONFIG_SHA256="$NEW" PODCAST_VM_MANIFEST_SHA256="$M" \
    /usr/bin/python3 tools/run-postrecord-transcript.py --episode "$1" --dry-run
}
dry ep73
```

EP73 預期 `mode=dry-run`、`notion_writes=0`、`plan=download-asr-append`、`tail_state=none`、`page_id=41b41c31-5276-81cd-92db-fd71088b8d2d`。已有逐字稿則核對頁尾與收據再決定；`RECORDING_WINDOW` 即沒驗到，`held`、不明標題、RSS／憑證／來源不符均停，不跑 4.3。dry-run 會用暫存目錄，不建正式工作紀錄，不寫 Notion。

**回退：** 換檔中失敗，EXIT trap 先停 timer、等工作退出、復原四檔並核備份、`daemon-reload`、重新啟動原六支，預期 `JP99_ROLLED_BACK`。若未換檔，只恢復原六支。`JP99_ROLLBACK_FAILED`、斷線未見結果或回退超時：保留現場，不重試 apply，不自行起 timer；讀回 active／jobs、四檔 hash 並交 owner。已印 `JP99_APPLIED` 但讀回不符，可在仍有至少四分鐘的核准空窗、postrecord disabled、service 全閒，且四檔仍是本次內容時，執行：

```bash
bash "$HOME/.local/share/jcv-podcast-after-v9/after-v9.sh" restore
```

回退預期 `JP99_ROLLED_BACK`、六支 active、原 SHA 全吻合，錄前 NEXT 恢復舊表。22:22 後未有足夠時間就保留現場另約；不在 00:05 前後做。v9 `resume` 成功後絕不能跑 v9 控制器 `rollback`。JP-99 只回退這四個檔，不能回退程式、已送通知或已追加的 Notion 內容。

## 3. 星期六早上，4.3 開 postrecord

今晚若 22:44–22:56 啟用，首輪最快 22:50。EP73、74、75 排在可能剛上架的 EP76 前面，今晚不能承諾做完 EP76；任何轉稿跨過 00:05 都可能和 mainline-deadline 共用資源。22:14–22:26 已留給換檔，不能把首次寫入夾在同一時段。週六早上仍有相同的待補順序，但能更早備齊讀回並避開 00:05，當班也有時間看首輪結果。不要手動以 EP76 插隊。

週六 07:14–07:26 重新跑第 2 節的 `gate`、`check_pins` 及 `dry` 定義；逐條跑 `dry ep73`、`dry ep74`、`dry ep75`。預期頁面為 EP73 `41b41c31-5276-81cd-92db-fd71088b8d2d`、EP74／75 與當晨的節目頁相符，`notion_writes=0`，`download-asr-append` 或已存在且可核實的 `keep-existing`／`already-done`。也跑 `dry ep76`；若尚無 RSS 證明，先核對公開 RSS，確認尚未上架才允許 `WAITING_RSS_PROOF` 類缺件。若已上架，照其他集核頁面及 plan。若有 >76 的已上架候選，或任何異常，先停、回報。程式依集數由小到大挑 RSS 已證明的集，一次最多做一集；EP76 等 RSS，不必另案手動補。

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

回退 4.3：`systemctl --user disable --now jcv-podcast-postrecord.timer`，再用 `systemctl --user show jcv-podcast-postrecord.timer -p UnitFileState -p ActiveState` 核對 `disabled`／`inactive`。不要 stop 正在跑的 service，等其自然退出。**第一輪開始後不能保證阻止寫入；Notion 第一次追加（含錯誤行）之後沒有程式回退。** 頁面若需修改交原寫稿端，不由操作卡刪除。若再要撤 4.2，須等逐字稿與原六支服務閒下來，另約安全窗。

## 4. 路線 A 和舊集

EP70–72 已完成，補寫新增用時 **0 分鐘**。核對用封包在 `prod-requests/jcv-podcast-transcript/`，保留於 mac-mini；不傳正式機，不開 sidecar，不發任何 Notion 寫入命令。若頁尾與 11/27 匯出或收據不符，只回報，不重新開嘗試額度。

EP34、35、37、40、46、47、48、53：查過正式 repo 各集目錄，無本地音檔；Firstory 八集均有正確前綴及音檔 enclosure，從正式機只做 HEAD 均回 `200 audio/mpeg`。現行程式的 `first_auto_episode` 最小是 70，手動 `backfill` 也只接受 EP66／69；`--episode` 同樣要通過選集，不能直接補這八集。其中 EP34／35／37 還缺正式 registry 條目。要另票補來源登記與具名允許清單，逐集乾跑頁尾，不降低正式設定門檻。八集音檔共約 181 分鐘，粗估純轉稿約 3.9–4.2 小時；另留驗收及重試，排半天到一天。不在本次啟用範圍。

## 5. 到底要多久

正式機兩個首次成功實例：EP71 純轉稿 32 分 35 秒，EP72 25 分 37 秒；從 unit 啟動到 Notion 讀回 33 分 07 秒／26 分 08 秒。無積件、非錄音禁跑窗、首次成功時，RSS 上架證明至頁尾約 **26–43 分鐘**（最多再等一個 10 分鐘 tick）；錄完到上架缺同集的錄畢時刻，**查不到**，不能把上述數字當作錄完到頁尾。週五 22:00 前、積件、重試都會增加等候。EP70–72 的歷史工作合計約 59 分半（EP70 已有稿，17 秒跳過）；不是本次待做工作。若週六 07:50 起跑，三集積件按約 26–33 分鐘／集及輪次等待，先排約 1.5–2.2 小時；EP76 已上架且在其後成功時，四集約 2–3 小時。這是排程預估，不是承諾。
