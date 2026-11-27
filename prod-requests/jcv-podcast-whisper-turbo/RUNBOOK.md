# JP-102 正式機逐字稿換模型

MacBook Home Assistant 執行。日期 **2026-11-28（六）**，下列時間均為台北時間。只接受 JP-99 今晚 4.2 成功後、同一份 v9 runtime；不部署程式。JP-102 同一 PR head 的 `fast` 綠、Codex 審查 0 blocker／0 major、助理交付同版封包後才進場。**07:14–07:26 切換；07:44 才可依 JP-99 開 4.3。** 本卡不寫 Notion；4.3 開啟後則會依既有授權寫頁尾。

## 1. 07:14 唯讀進場

只由 Home Assistant 把核准版封包原樣傳到正式帳號的新目錄 `$HOME/.local/share/jcv-podcast-whisper-turbo`，不覆蓋舊包。原 JP-99 目錄保留。從當班回執核對 JP-99 `JP99_APPLIED`、六項 loaded pin 驗證、變更後才啟動的第一輪 release `Result=success`。確認週六 00:05 mainline-deadline 已完成，沒有手動 lane、其他部署者、待續跑的 postrecord 工作或前次失敗的 JP-102。查 `podcast/data/postrecord-jobs/ep*/state.json` 只報集數、狀態和起訖；遇見 EP73 起的既有未完成 generation 或 admission 阻擋就停，不混用新舊模型、不清鎖。

```bash
set -euo pipefail
export TZ=Asia/Taipei
Q="$HOME/.local/share/jcv-podcast-whisper-turbo"
cd "$Q"
sha256sum -c PACKAGE-SHA256SUMS
bash prepare.sh check
source ./switch.sh
read_timers
```

`switch.sh` 可在同一個 `set -euo pipefail` Bash 重複 `source`（§1、§4 讀回、§4 開表前共三次）；每次都先核本封包 `PACKAGE-SHA256SUMS` 與 JP-99 三支 helper 的 SHA，任一不符或與本 shell 先前載入的 JP-99 基線不同（舊版／混版）就讓該 shell 失敗退出，換新終端從 §1 重來，不改檔湊過。JP-99 4.2 基線存 `JP99_CONFIG`，Turbo 指紋只存 `TURBO_NEW`，每次 `source` 都清空，須再跑 `check_turbo` 才有值。

預期封包各檔 `OK`，`V9_DEPLOYED_VERIFIED`、`JP102_JP99_4_2_OK c0b3087b…`、`READ_ONLY writes 0`。六支原 timer active、已裝 postrecord timer disabled/inactive 且 service inactive、錄前 timer SHA 仍為 JP-99 的 `f66a127e…`。除每五分鐘的 release 外，其他 timer 的 NEXT 都得在 07:26:30 之後；盤點與換檔前都要閒置。磁碟至少 HF cache 所在檔案系統 5 GiB、`/tmp` 256 MiB；要有 `ffmpeg`，venv 須為 faster-whisper 1.2.1、CTranslate2 4.4 至 5.0 之前且支援 CPU int8。記錄版本與空間；任一條不符就停，不裝套件、不重開排程。先備妥操作者，再進場，07:14:45 未開始下載則停。

## 2. 下載與離線試轉

從封包目錄依序執行，每段成功才跑下一段。

```bash
bash prepare.sh
```

固定公開的 `deepdml/faster-whisper-large-v3-turbo-ct2@4df90f75321148c3a29a9e2351b7ddf8f5b115a8`，由 HTTPS 下載 [model.tsv](model.tsv) 五檔共 1,621,665,983 bytes。只用匿名請求；401／403 或要求 token 就停並回報。先寫 cache 內私有暫存目錄，每檔大小和 SHA256 全對才移入正式 snapshot 路徑；若路徑已存在，只核原件、不覆蓋。預期五行 `JP102_MODEL_FILE_OK`、07:18:50 前 `JP102_MODEL_READY`。超時、檔案不齊或 SHA 不符時，不碰正式設定；留暫存給當班查，不撿未驗檔或連其他 revision。

```bash
bash smoke.sh
```

07:19:00 前開始。從 Firstory EP75 公開 enclosure 擷取 00:00–02:00，保留音檔和片段 SHA。用正式 wrapper、原提示詞、`language=zh`、OpenCC `s2twp`、CPU/int8 離線轉稿；同 service 的 4 CPU 配額、8 GiB 記憶體限制。只寫 `/tmp/jcv-jp102-smoke.*`，沒有 RSS 選集、Notion、通知或正式 job。預期非空 SRT、`lang=zh`、有繁體字且 OpenCC 再轉不變，07:21:45 前印 `JP102_SMOKE_OK … seconds=N notion_writes=0`。在暫存稿聽核至少一句確有繁體字的語音、沒有重複幻聽，記下音檔 SHA、總牆鐘秒數及異常；不得以強制語言欄位或轉字測試代替聽核。超時、輸出空白或不符就停，保持 large-v3 與 postrecord 禁用；回報當班，不自動改跑別的模型或時間。不得開始 `apply`。

## 3. 07:22 前開始換三檔

```bash
bash switch.sh apply
```

備份 `.podcast-local.json`、`drive-receive-pins.env`、`runtime-pin.conf` 的原始 bytes、檔案權限及五支 calendar timer 的 NEXT。備份放封包內 `work/backup`，只印 SHA，不印檔案內容。一次停六支；最多等三輪自然退出。有未退出工作、入列 job、tick lock 或未預期 timer 都不換。只改 `postrecord.model`、`postrecord.model_files`（五檔）與兩個設定 pin；原 manifest SHA、錄前 unit、選集和 writer 不動。原子換檔、`daemon-reload` 後，先用 systemd 已載入的指紋跑五支 lane + receiver 的 `--verify-only`；另驗 disabled postrecord service 用的實際 EnvironmentFile pin。不啟動 service 做驗證。成功才恢復六支 timer；calendar NEXT 要等於備份。

預期六行 `JP99_VERIFY_ONLY_OK`、`JP99_EFFECTIVE_PINS_VERIFIED 6`、`JP102_POSTRECORD_EFFECTIVE_PIN_OK`、`JP102_APPLIED OLD=… NEW=… BACKUP=…`。記 OLD、NEW、換檔時間、NEXT 與備份目錄；**postrecord 仍 disabled/inactive**。換檔階段上限 95 秒，成功標記最晚 07:23:45。過程失敗自動有界回原 large-v3；只接受三檔各自原版或這次新版，未知內容即停，不要求六支全已恢復。沿用 JP-99（`359ba31e`）的 `restore`：三檔仍逐 byte 等於備份（例如停表後 release 剛起跑、drain 逾時）時印 `JP99_RESTORE_PATH=resume_untouched`，只確認六支 timer 無未完 job 後直接恢復六支，不再停表、不等 drain、不換檔、不 reload；任一檔已換則印 `JP99_RESTORE_PATH=revert_files`，停六支、等自然退出、換回、`daemon-reload` 後恢復。若操作者在成功標記後、07:24:15 前發現異常，可手動回退一次：

```bash
bash switch.sh restore
```

預期三檔 SHA／bytes 還原、原六支 active，calendar NEXT 不變，`NeedDaemonReload=no`、舊 loaded pins 核對成功、`JP102_ROLLED_BACK`。回退最多 100 秒，另留結束逾時指令時間、07:26 硬截止。若超時、`JP102_ROLLBACK_FAILED` 或斷線沒看到終態，只讀 `systemctl --user list-timers --all 'jcv-podcast*'`、`systemctl --user list-jobs` 和三檔 SHA，保留證據交 owner；已送給 systemd 的 job 不保證因 timeout 取消。不清鎖、不殺服務、不重跑 apply、不逾時補寫、不碰 v9 controller rollback。

## 4. 07:26 後讀回，07:44 才准開 4.3

**JP-99 的週六 dry-run 改放在 07:26–07:42，只讀，不延長切換窗口。** apply 後最多 7 分鐘要見自然啟動的 release `Result=success`；須核對啟動與退出時間，不接受舊收據。不為驗證手動 start。在另一終端讀回 release，不阻塞下面的 dry-run。

```bash
set -euo pipefail
export TZ=Asia/Taipei
Q="$HOME/.local/share/jcv-podcast-whisper-turbo"
bash "$Q/switch.sh" verify                 # JP102_TURBO_PINS_OK <new sha>
source "$Q/switch.sh"
check_turbo                               # 設 TURBO_NEW；NEW 此時才等於它
test "$TURBO_NEW" != "$JP99_CONFIG"
ctl show jcv-podcast@release.service -p Result -p ExecMainStartTimestamp -p ExecMainExitTimestamp
cd "$R/podcast"
dry() {
  timeout -k 2s 175s env TZ=Asia/Taipei PYTHONDONTWRITEBYTECODE=1 \
    PATH="$HOME/.local/share/node-v24.13.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin" \
    PODCAST_VM_CONFIG_SHA256="${TURBO_NEW:?}" PODCAST_VM_MANIFEST_SHA256="$M" \
    /usr/bin/python3 -B "$JP99/dry-postrecord.py" "$R/podcast" "$1"
}
dry ep73
dry ep74
dry ep75
dry ep76
```

逐集核 JP-99 §3 的預期頁面與 plan；預期 `notion_writes=0`，若 EP76 尚未上架則 `JP99_EP76_WAITING_RSS`。不得改跑原 CLI 的 `--dry-run`：失敗路徑可能送通知。四次須全部在 07:42 前得出結果；07:30 前須開始第一輪。沒看到成功 release、dry-run 有疑點或未在時限內完成，就保留 timer disabled，回報 owner；07:26 後不跑晨間 restore。

### 4.3 首輪只放一輪（07:44–07:56）

**首集抽查通過前只准首輪。** timer 每 10 分鐘一輪；停 timer 擋不住已起跑的 service，所以首輪一起跑就停表，讓它自然跑完，08:00 起不得有第二輪。

1. **07:44 起、enable 前先武裝停表守衛。** 同一 shell（已 `source` 並 `check_turbo`）執行：

```bash
bash "$Q/switch.sh" first-run-arm
```

它核 Turbo 三檔與 pin、postrecord 仍 disabled/inactive、閒置，記下 service 目前的 `InvocationID`，再以 `setsid` 脫離終端啟動守衛（log `$Q/work/first-run.log`）。預期 `JP102_FIRST_RUN_GUARD_ARMED base=… log=…`。守衛每秒讀 service：看到新的 `InvocationID` 或任何 activating/active 狀態，立刻 `disable --now jcv-podcast-postrecord.timer`；07:55:30 前都沒看到也照停。只停 timer，**不 stop／kill service**。停後核 timer `disabled`／`inactive`、無 NEXT、只容許首輪本身一個 start job、無 timer job，印 `JP102_FIRST_RUN_HELD invocation=…`；不符印 `JP102_FIRST_RUN_HOLD_FAILED`。終端斷線不影響守衛。log 已存在（本日已武裝過）或武裝失敗就不開表。

2. **07:46 前 enable。** 進 JP-99 §3 的 enable 區塊，但**把開頭的 `source …/after-v9.sh`、`gate`、`idle`、`check_pins "$NEW" "$AFTER"` 換成下列五行**。後面的 service/timer SHA 比對、07:44–07:46 命令窗口、`enable --now`、讀回 07:50 NEXT 全部照舊；不要手動 start service。

```bash
source "$HOME/.local/share/jcv-podcast-whisper-turbo/switch.sh"
check_turbo
first_run_watching                        # 守衛仍在跑，否則不開
idle
test "$(date +%F)" = 2026-11-28
```

3. **07:50 後看守衛。** `tail -n 5 "$Q/work/first-run.log"`。首輪起跑後數秒內應有 `JP102_FIRST_RUN_HELD invocation=<新ID>`；首輪未起則 07:55:30 後有 `invocation=none`。**07:56:00 前**再唯讀核一次：

```bash
systemctl --user show jcv-podcast-postrecord.timer -p UnitFileState -p ActiveState -p NextElapseUSecRealtime
systemctl --user list-jobs --no-legend --plain | grep jcv-podcast-postrecord || true
```

須 `disabled`／`inactive`、NEXT 空或 `n/a`，至多一個首輪 service start job。log 沒有 `HELD`、守衛已不在或讀回不明，07:56 前手動執行 `systemctl --user disable --now jcv-podcast-postrecord.timer` 並重核；仍不明就停查、保留證據交 owner，後續輪次一律 HOLD。不論哪種情形，**抽查通過前不重開 timer、不手動 start、不補跑**。

如果 JP-102 沒開始換檔或在窗內已明確回退，**不能**用 JP-102 讀回，也不自動改走 large-v3 開 4.3。由當班 owner 確認 JP-99 仍完整，另決定是否照原 JP-99 卡執行。終態不明時一律不開。

**回退界線：** `enable --now` 放行從 07:50 起的正式寫入。過了 07:26，沒有本卡的晨間自動回退。4.3 已開時，先用 JP-99 的 `disable --now …timer` 阻止下一輪；它不能取消已啟動的 service，等自然退出。**從第一次 Notion 追加起（含錯誤行），三檔還原也不能回退頁面；從第一次建立 generation 起也不能自動用另一模型續同一工作。**

## 5. 第一集完成後抽查（唯讀）

1. 第一集以 `NOTION_READBACK_VERIFIED` 的實際成功收據為準（可能不是 EP73，`EXISTING_TRANSCRIPT_KEPT` 不算）。記集數、generation、同一份 RSS 音檔 SHA、`handoff` 與新 `readback` 的頁 ID、轉稿 SHA 及 ASR stage 起訖秒數，核 `readback.summary_path` 的 `live_state=synced`。從 `stages.asr.outputs` 按其 SHA 讀 `audio.srt`，再與實際頁尾只讀對照；不重跑 writer。若在此之前有一集未完成、只有錯誤行或出現 `BLOCKED`，也報異常，不視為抽查通過。
2. 同音檔選開頭／中段／後段各約 60–90 秒的說話段：從 01:00、正中、結尾前 02:00 起找完整句，避開純音樂。先記三段起訖與理由，再對照，不按模型表現換段。參考優先用經人工按相同上架音檔聽校的稿；若無，用 MacBook mlx 或舊 large-v3 同音源同段輸出，記模型與 SHA，這時結果是**相對差異**，不是實際錯字率。沒有參考則保留「待驗」，先從音檔人工聽出三段，不拿口播草稿湊數。另聽核每段股名、數字、買賣／否定、是否漏整句或亂重複，特別是兩份機器稿不一致的地方。
3. 把同樣的音訊邊界對齊，分別另存純 UTF-8 字句（去 SRT 編號、時間、講者標籤等；不得修正辨識用字），播放邊界聽清楚再裁。以下在本機或隔離目錄算，不改原稿，不寫 Notion。

六份樣本固定放 `$HOME/.local/share/jcv-podcast-whisper-turbo/work/cer/`：`ref-1.txt`、`turbo-1.txt`、`ref-2.txt`、`turbo-2.txt`、`ref-3.txt`、`turbo-3.txt`（1／2／3 為開頭／中段／後段）。指令用封包絕對路徑，與目前工作目錄無關（§4 停在 `$R/podcast` 也可直接跑）：

```bash
Q="$HOME/.local/share/jcv-podcast-whisper-turbo"; CER="$Q/work/cer"
mkdir -p -m 700 "$CER"   # 放入上述六份純文字後再跑
"$HOME/app/jcv-podcast/.venv/bin/python3" -B "$Q/cer.py" \
  "$CER/ref-1.txt" "$CER/turbo-1.txt" "$CER/ref-2.txt" \
  "$CER/turbo-2.txt" "$CER/ref-3.txt" "$CER/turbo-3.txt"
```

以 NFKC、OpenCC s2twp、忽略大小寫／標點／空白，保留中文字、英文字母及數字。用 Levenshtein `(替換＋刪除＋插入)/參考字數`；三段至少 600 字，整體 CER **≤12%**、單段 **≤20%** 且沒有足以改變原意的股名、數量或買賣方向錯誤才通過。用機器稿當參考若超門檻，保守先停後續輪次；逐項聽原音區分哪邊錯，若未取得足量人工參考，不當作通過。保留三段結果、人工核對與頁尾讀回 SHA，不附全文。

### 通過後才恢復排程

首輪 service 須已自然退出（`ActiveState=inactive`、無 job、無 tick lock），且上列抽查全過（含足量人工聽核；只有機器參考稿不算過），才由 owner 另約無排程衝突的核定空窗重開 timer：同樣 `source` 本封包、`check_turbo`、`idle`，照 JP-99 §3 的 unit SHA 比對後 `enable --now`，讀回 NEXT 落在核定空窗後。首輪無 `NOTION_READBACK_VERIFIED` 成功件、只有錯誤行、`BLOCKED`／`INTERRUPTED` 或抽查未過，均維持停表，不自動補跑、不清狀態。

### 不合格怎麼處理

timer 已由首輪守衛停住；先核仍為 `disabled`／`inactive`，若不是就依 JP-99 §3 停 postrecord timer（只阻止未起跑的輪次），等 service、job、tick lock 自然退出。回報 owner；要退 large-v3 由 Home Assistant 另約無排程衝突的安全窗口，重新核 NEXT，用原封包與備份：

```bash
bash "$HOME/.local/share/jcv-podcast-whisper-turbo/switch.sh" restore-later \
  'YYYY-MM-DD HH:MM:SS' 'YYYY-MM-DD HH:MM:SS'
```

兩個參數換成當班核准的台北時窗，最長 12 分鐘，進場後至少尚有 120 秒。原備份不改，另存本次 calendar NEXT；回退同樣最多 100 秒，不能逾核准截止。預期 `JP102_ROLLED_BACK` 後原六支 timer 恢復，但 **不重開 postrecord**；有既有 turbo generation 的集，選集／處理方式由 owner 另決定，`SOURCE_CHANGED` 不靠刪 state 或重設重試額度解。已寫的頁尾，交原寫稿端由原音與 block ID 判斷要標註或人工修正受影響稿件；保留節目頁前綴、原本內容及當時讀回。不得刪整頁、拿 large-v3 直接覆寫或再追加一份、不清 receipt。
