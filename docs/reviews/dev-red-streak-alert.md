# JP-88：開發機排程連紅 3 輪，協調檔寫一行

**結論：做好了，還沒裝。裝上後，開發機的資料鏡像、週榜材料、Drive 放料這三支，任何一支連續失敗 3 輪，一小時內協調檔會多一行，寫明哪支、從什麼時候開始、錯在哪；同一段只寫一次，恢復時再寫一行。不發手機、不叫模型、不碰正式機，三支既有的 unit 檔一個字都不用改，只多一支每小時檢查。** 拿真的 journal（systemd 的執行紀錄）重播：鏡像 11/13 08:10 開始紅，這套 09:25 就會寫出來；實際上拖到 11/25 盤點才有人知道。

裝的指令在第 3 節，由 Assistant 另外安排。本票沒有 enable、沒有重裝任何開發機排程。

## 1. 會看到哪一行

用 11/03 以後的真 journal 重播（`--replay-since 2026-11-03`，2026-11-25 跑）：

```
- 2026-11-11(Wed) 16:25:00 +0800 dev-red-streak ⚠ jcv-podcast-drive-feed 連續失敗 3 輪，至少從 2026-11-04(Wed) 16:30:06 起；錯誤：STOPPED prepare: READINESS_ERROR_STOP_SEE_LOG
- 2026-11-13(Fri) 09:25:00 +0800 dev-red-streak ⚠ jcv-podcast-blocked-data-mirror 連續失敗 3 輪，從 2026-11-13(Fri) 08:10:01 起；錯誤：subprocess.CalledProcessError: Command '['node', '…/blocked-data-calendar.mjs', 'calendar', '…/holidaySchedule-2026-11-13.json', '2026-11-13']' returned non-zero exit status 1.
- 2026-11-20(Fri) 17:25:00 +0800 dev-red-streak 已恢復 jcv-podcast-drive-feed：2026-11-20(Fri) 16:30:22 成功；這段至少從 2026-11-04(Wed) 16:30:06 起，共失敗 7 輪
- 2026-11-23(Mon) 19:25:00 +0800 dev-red-streak ⚠ jcv-podcast-weekly-market 連續失敗 3 輪，從 2026-11-23(Mon) 18:20:14 起；錯誤：ValueError: UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: …/weekly-20261123T182000254706+0800
```

- 開頭跟 `gcp-spend ⚠` 同一種格式，所以 `grep '⚠'` 一次就看得到全部。
- 「至少從」＝ journal 最早的紀錄就已經是紅的，真正的起點可能更早。
- 鏡像 11/13 那行停在「休市表程式失敗」，因為鏡像把子程式的錯誤訊息收走了，journal 裡只有這一句。中途死因換成 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED` 不會另寫一行，因為還是同一段連紅。

**裝上後的第一次檢查會馬上寫兩行**（`--dry-run`，13:05 的現況）：鏡像連紅 266 輪、週榜連紅 12 輪。這是補喊，不是誤報。盤點寫 264 輪，多的兩輪是 12:10、12:40。放料目前只紅 1 輪，不會寫。

## 2. 改了什麼

| 檔案 | 內容 |
| --- | --- |
| `podcast/tools/dev-red-streak.py`（新） | 檢查程式，只用 Python 標準庫、單檔 |
| `podcast/tools/dev-red-streak.test.py`（新） | 32 項測試，已加進 `podcast-ci.yml` 的離線測試那一步 |
| `deploy/systemd-user/jcv-podcast-dev-red-streak.service`、`.timer`（新） | 每小時 25 分跑一次 |
| `podcast/tools/previous-friday-inventory.json` | 兩個新檔登記成「不讀節目登記檔」，不登記 CI 會紅 |

**要改的開發機 unit 檔：既有的 0 個，新增 2 個**（上表的 `.service`、`.timer`）。

### 怎麼判斷

1. 讀 systemd 自己記的啟動結果（journal 裡每輪一筆 `JOB_RESULT`）：`done` 算綠；`canceled`（人工取消）那類，和「沒做事就 exit 0」的輪次（`OUTSIDE_COLLECTION_WINDOW`、`BUSY_SHARED_MIRROR_LOCK`、`NO_SLOT`、`MARKET_CLOSED`）不算一輪；其他都算紅。不排除後者的話，白天手動跑一次週榜、程式發現時間不對就結束，會被寫成「已恢復」。三支都是 `Type=oneshot`，一輪一筆。
2. 從最後一輪往回數，遇到綠就停。滿 3 輪、這段還沒喊過，就寫一行。
3. 喊過的那段之後出現綠，寫「已恢復」，下一段重新算。
4. 錯誤那一行：依序取收據 JSON 的 `reason`／`error`、Python 例外那行、最後一行輸出、systemd 的 exit code；逾時或被砍就寫 `systemd Result=timeout` 這種。長路徑縮成 `…/檔名`，網址參數、token、帳密遮掉，最多 200 字。

### 既有對應物

| 既有 | 怎麼用 |
| --- | --- |
| `lib/lane-health-watch.mjs`（正式機 lane 監看） | 沿用規則：往回數到綠為止、一段只喊一次、恢復另記、先確認狀態寫得進去才喊、檔案鎖防重入。**沒有直接 import**，因為一 import 會帶進 112 個檔，包含手機通知和收稿；要抽共用就得改正式清單的指紋，會跟著下次部署上正式機，超出「只做開發機」 |
| `lib/production-notify.mjs` | 不用，它是手機通知 |
| `dev-channel-poller.py` 的 `poll_health`、`append_note` | 沿用「第 3 次才喊」和「上鎖、單次附加」的寫法 |
| `drive-cycle.py` 的 `alert_friday_stop` | 不動。它喊「週五這次放料停了」，這支喊「連續 3 輪都沒成」，會同時存在 |
| `gcp-spend ⚠` | 沿用行首格式 |

### 為什麼是每小時檢查，不用 `ExecStopPost`

`ExecStopPost`（服務結束時順便跑一段）要動到三支 unit：改本體，每支都得重新釘版安裝；改用附加設定檔（drop-in）不用重裝，但三支都要多一個檔，起點也只能從裝的那天算起，而且它拿不到錯誤訊息，還是要回頭讀 journal。獨立一支的話，檢查壞了完全影響不到那三支。代價是最慢晚一小時；另外，紅滿 3 輪但在下一次檢查前就自己好了，不會寫。

## 3. 安裝（Assistant 安排，只在 jcv-code-dev）

`SHA` 填合進 release 的完整 commit。

```bash
SHA=填完整的40碼
REPO=/home/chenkuichen/app/jcv-podcast
PIN=$HOME/.local/share/jcv-podcast/dev-red-streak/releases/$SHA
git -C "$REPO" fetch origin release/p3-drive-flow-v3
mkdir -p "$PIN"
git -C "$REPO" archive "$SHA" podcast/tools/dev-red-streak.py deploy/systemd-user/jcv-podcast-dev-red-streak.service deploy/systemd-user/jcv-podcast-dev-red-streak.timer | tar -x -C "$PIN"
sed "s#@SOURCE_ROOT@#$PIN#g" "$PIN/deploy/systemd-user/jcv-podcast-dev-red-streak.service" > ~/.config/systemd/user/jcv-podcast-dev-red-streak.service
cp "$PIN/deploy/systemd-user/jcv-podcast-dev-red-streak.timer" ~/.config/systemd/user/
systemd-analyze --user verify ~/.config/systemd/user/jcv-podcast-dev-red-streak.service ~/.config/systemd/user/jcv-podcast-dev-red-streak.timer
```

先看會寫什麼（不寫任何檔）：

```bash
python3 "$PIN/podcast/tools/dev-red-streak.py" --dry-run --state-file ~/.local/state/jcv-podcast/dev-red-streak/state.json
```

開：

```bash
systemctl --user daemon-reload
systemctl --user enable --now jcv-podcast-dev-red-streak.timer
systemctl --user list-timers jcv-podcast-dev-red-streak.timer
```

驗：下一個 25 分過後，`journalctl --user -u jcv-podcast-dev-red-streak -n 5` 要有 `"status": "CHECKED"`，協調檔有對應的行。

停用：`systemctl --user disable --now jcv-podcast-dev-red-streak.timer`。狀態檔留著不刪，不然重開會把現在這段再喊一次。

狀態目錄 `~/.local/state/jcv-podcast/dev-red-streak` 由 unit 的 `StateDirectory=` 自己建，被刪掉也會補。

## 4. 壞了會怎樣

| 狀況 | 結果 |
| --- | --- |
| 協調檔不存在或寫不進去 | 檢查 exit 0，journal 留 `COORDINATION_UNAVAILABLE`；那行記成「還沒喊」，下一小時再試。不會自己建檔，因為檔不在多半是路徑錯 |
| 讀不到某支的 journal | 其他支照查，檢查 exit 1（`systemctl --user --failed` 看得到） |
| 狀態檔寫不進去 | 停在寫協調檔之前、exit 1，免得每小時重寫同一行 |
| 狀態檔壞掉 | 原檔改名 `state.corrupt` 留著，最多重複一行 |
| 檢查自己沒跑 | **沒人會喊**。維護時順手看 `systemctl --user --failed` 和 `list-timers` |

## 5. Mac mini 維護時怎麼用

**這支跟著三支服務待在開發機，Mac mini 不用裝，也裝不起來**（macOS 沒有 systemd 和 journalctl）。Mac mini 是「看的那一端」。下面的指令都在開發機上跑，本票沒有設 Mac mini 到開發機的連線。

開工先看現況，這條最準：

```bash
python3 ~/.local/share/jcv-podcast/dev-red-streak/releases/*/podcast/tools/dev-red-streak.py --dry-run --state-file /tmp/none.json
```

`written` 和 `errors` **都是空的**，才算三支都沒有連紅 3 輪；`written` 有幾行就是幾支在紅；`errors` 有東西是讀不到 journal，等於沒查到，不是沒事。用不存在的狀態檔，是為了讓已經喊過的也列出來。`releases/` 底下若有兩版以上，把 `*` 換成 `.service` 裡寫的那個 commit。

再看協調檔裡喊過什麼：

```bash
grep -E 'dev-red-streak (⚠|已恢復) jcv-podcast-blocked-data-mirror' /home/chenkuichen/app/test/.tmp/session-coordination.md | tail -n 1
grep -E 'dev-red-streak (⚠|已恢復) jcv-podcast-weekly-market' /home/chenkuichen/app/test/.tmp/session-coordination.md | tail -n 1
grep -E 'dev-red-streak (⚠|已恢復) jcv-podcast-drive-feed' /home/chenkuichen/app/test/.tmp/session-coordination.md | tail -n 1
```

**每一支各看自己的最後一行**：是 `⚠` 就是還在紅，是「已恢復」就是好了。不能只看整份的最後一行，例如 11/20 最後一行是放料「已恢復」，當時鏡像已經紅了一週。

回頭查歷史：`--replay-since 2026-11-13`。

看到 `⚠` 之後：`journalctl --user -u <那支> -n 40` 看全文，再照 `deploy/blocked-data-mirror.md`、`deploy/weekly-market-materials.md`、`deploy/drive-feed-install.md` 處理。遇到 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED` 不刪 intent、不重送，先唯讀核 Drive。

- 要多看一支：在 `.service` 的 `ExecStart` 後面加 `--unit 名稱.service`。一旦寫了 `--unit`，內建的三支就不算，要一起列。
- 開發機哪天關掉，三支服務和這支檢查會一起停，**關機不會有人喊**。
- 真的要把三支搬到 Mac mini（還沒決定），只有 `load_runs()`、`mark_idle()`、`round_error()` 三個函式碰 journal，換成讀 launchd 的紀錄即可，判斷和寫入不用動。macOS 沒有實測。

## 6. 驗證

- `python3 podcast/tools/dev-red-streak.test.py`：32 項過。涵蓋連紅 2 輪不寫、3 輪寫一次、第 4 輪與同一輪重查不重寫、恢復寫一行、再紅再寫、沒做事的輪次不算恢復、協調檔不存在／是目錄／唯讀、狀態檔壞掉或寫不進、journal 讀不到、一支出錯不拖累其他支、取消不算一輪、過長被切開的行接回去、遮秘密。測試跑的是真的命令列，只有 `journalctl` 是假的。
- 真 systemd 演練（開發機，用完即刪的暫時 unit 和暫存協調檔，沙箱設定照 `.service`）：綠 → 紅 2 輪不寫 → 第 3 輪寫 1 行 → 第 4 輪不重寫 → 「沒做事就 exit 0」連 20 輪不算恢復 → 拿掉協調檔後轉綠，檢查 exit 0 → 放回協調檔，補寫 1 行「已恢復」→ 再查不重寫。
- 這個演練抓到一個單元測試看不出來的洞：程式結束太快時，journal 那行沒有輪次編號，只剩 unit 名，所以改成用「unit＋該輪起訖時間」認行，測試也照真的樣子改。
- 三支服務真實的 289 輪紅燈（鏡像 269、週榜 12、放料 8），每一輪都抓得到真正的錯誤行，沒有一輪退回 `code=exited`。
- 範本填好路徑後 `systemd-analyze --user verify` 沒有訊息。
- `deploy/check-runtime-closure.py`：PASS，正式清單沒有動。

## 7. 沒有證明的

- 還沒裝，沒有自然跑過一次 25 分的排程。
- exit 0 但內容有缺（例如鏡像只抓到一半）不算紅，這支看不出來。
- timer 被關掉、根本沒有跑，也看不出來：沒跑就沒有新的一輪。
- 週一遇休市，週榜會整天紅（`NO_TRADING_DAYS`、exit 2），會喊一次；週二接著真的壞，因為是同一段，不會再喊。2026 年剩下的日子沒有週一休市。
- 以後三支新增第五種「沒做事就 exit 0」的狀態，要回來加進 `IDLE`；測試只擋得到現有四種被改名。
- 放料只印 `BUSY`、沒有原因時，錯誤行會是 `code=exited, status=3`。
- 5 毫秒內就結束的程式（演練用 shell 試出來的），journal 可能連 unit 名都沒有：錯誤行會退回 `code=exited`，「沒做事」也認不出來。三支都是 Python 程式，同樣「印一行就結束」試 40 次沒有遺失。
- macOS。
