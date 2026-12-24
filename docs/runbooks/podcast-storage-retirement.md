# Podcast 施工副本容量退休

本人2026-10-26再要求清掉暫存並接續施工。清理不另起整棵備份，也不影響既有source工單額度。

1. 新增副本前先量根碟與目標目錄。只讀覆核優先 `git show`／指定原件；需要執行時只帶必要檔案與既有依賴，不重抄歷史集數、fonts與render成品。
2. 只退休已結束且無現用依賴的具名副本。核對讀得到的程序cwd／fd／maps；同UID程序讀不到時可用既有 `sudo -n` 唯讀核查，不讀env或憑證，不把程序競態誤當整批停止。
3. 乾淨Git工作副本須核HEAD／index、所有tracked原bytes及mode、完整untracked／ignored。保留指向HEAD的ref，使用 `git worktree remove`，不用force、不刪branch、不prune其他人的登記。
4. 只有 `node_modules` symlink 的副本，先記原target，只unlink該link；不跟隨、不刪共用依賴。未提交修改、ignored原料／凍結包／驗收產物不當cache，先逐byte冷封與驗回才可移除。
5. 獨立歷史source/replay快照可以SHA256去重冷封：每檔bytes／mode／symlink target列inventory，archive每個object核SHA，刪前再核原件；還原需寫出獨立檔案，不能讓不同source版本共用可寫hardlink。保留archive／inventory／還原程式與回執。
6. 目前main／整合R2／K2及仍使用的normal runtime不因清理改HEAD、index或內容；不碰已錄／已發布原件、鎖、unknown ownership及其他repo。回報allocated回收估計及 `df` 實讀可用量，兩者分列。

本輪具名執行、原件與還原入口：[storage-cleanup](../../podcast/review/system-completion-2026-10-26/storage-cleanup/)。工作樹移除由Git重建；冷封快照由其中 `restore-cold-snapshots.py ARCHIVE 新目錄` 還原，禁止覆寫既有目錄。

2026-10-29輪：[round-20261029](../../podcast/review/system-completion-2026-10-26/storage-cleanup/round-20261029/README.md)；`retire-round.py preflight` 先列阻點，`apply LABELS.json` 依點名執行並自動重試被依賴擋住的副本。殭屍程序（狀態Z）不持有cwd／fd，不當作使用中；其他讀不到的程序照樣停。FinMind研究共用閘的 `~/.local/state/jcv-finmind-research/config.json` 以純路徑釘批准source（如 `jcv-podcast.worktrees/research-gate-pinned-61be6aef`），沒有symlink或unit可查，退休前一併當依賴掃描；試行期間不得退休。

## Drive feed 現用釘版保留（Codex-40）

- `~/.local/share/jcv-podcast/drive-feed/releases/<40位release SHA>/` 是正式用途的開發feed source，不是施工worktree。含15筆必要source、`source-manifest.json`與`SHA256SUMS`；檔案0444／目錄0555。安裝unit的WorkingDirectory、ExecStartPre、ExecStart均指此處，unit固定SHA256SUMS的SHA；任何source漂移啟動失敗。
- `~/.local/state/jcv-podcast/drive-feed/{state,runs}/` 在repo外；state／lock inode／unknown intent／原上傳manifest與model receipt均保留，不作cache。舊`podcast/data/drive-feed`若存在，B段須先核使用程序、停feed後逐byte封存／驗回，不能從空state重置舊額度。
- 現用與回退版本都須保留；退休前查effective units／drop-ins、程序cwd／fd／maps與B段安裝收據。不因原release worktree改分支／移除而退休此source。P1 launcher、identity adapter、Bridge WebSocket既有依賴另列，禁止連帶刪除。
- 還原從相同Git commit以`deploy/install-drive-feed.py`寫到新的空目錄，逐筆驗原manifest／SHA256SUMS／unit錨點；不覆寫現有pin，也不使用可寫hardlink。

## v4 寫稿端選股被帳釘住的必留資料（JP-89）

清理施工副本或執行資料時，下列四處路徑可能已被正式帳的 `source_refs` 釘住 SHA-256，**禁止當暫存或快取刪除**：

- `podcast/data/ambush-data/`（選股料 CSV、資料說明檔與 `.raw-run/` 內的收盤原檔）
- `podcast/data/drive-received/`（各集收稿輪次的 `candidate-review.md`、`broadcast-script.md`、`receipt.json`）
- `podcast/ep*/research-mainline-verifier-tool-*`（各集發行時釘住的核對工具不可變複本）
- `podcast/data/strategy-evaluation/research-mainline-owner-corrections/`（改判發行檔、結算、行情證據、收據與發布名單複本）

## 執行產物改成忽略後的備份（JP-81，2026-11-25）

- JP-74 清單第 3 項的 158 筆執行產物（260 個檔）已寫進根目錄 `.gitignore`，檔案留在原地、沒有刪。主工作目錄要更新到含這些規則的版本（JP-74 清單第 6、7 項）才生效；生效後它們不會出現在 `git status`，`~/.local/bin/jcv-backup-refs.sh` 的快照也收不到（它用 `git add -A`，會跳過被忽略的檔）。
- 現有 260 個檔的備份在 GitHub `refs/backup/jcv-code-dev-20261122/`：257 個在 `snap/jcv-podcast`，另外 3 個在 `stash/0` 的第三個 parent（`stash/0^3`，stash 放未追蹤檔的地方）。這種 ref 一般 clone 抓不到，要指名抓；在另一個空 repo 抓，不要動共用 repo：

  ```bash
  git init /tmp/p3-restore
  git -C /tmp/p3-restore fetch https://github.com/qw2811569/jcv-podcast.git '+refs/backup/jcv-code-dev-20261122/*:refs/restore/*'
  git -C /tmp/p3-restore show 'refs/restore/snap/jcv-podcast:<檔案路徑>'   # 那 3 個檔改用 refs/restore/stash/0^3:<檔案路徑>
  ```

- **`podcast/review/drive-writing/` 要另外備份。** 它是 `podcast/tools/receive-drive-drafts.py` 沒指定 `--output-root` 時的輸出位置（相對於那支程式所在的工作樹），以後在開發機新收的稿不會再進快照。收完一輪就把該輪的 `<集>/<UTC 時間>/` 打包，照 `docs/ops/RESTORE.md` 第 7 節先比對秘密，再放 GitHub Release、附 `SHA256SUMS`，並更新該檔第 1 節；下載驗回才算備份完成。
- **手動再跑 `jcv-backup-refs.sh` 一定要換新的 `BACKUP_NS`。** 預設值是 `refs/backup/jcv-code-dev-20261122`，而且每條 ref 都用 `+`（強制推送）：規則生效後沿用預設值加 `--push`，只要主工作目錄還有別的未提交檔，GitHub 上的 `snap/jcv-podcast` 就會被換成一份沒有這批檔的快照。`stash/0` 同理，stash 變了就會被換掉。
- **同時要設 `BACKUP_REPOS`。** 不設的話，這支腳本會把 P1、P4、自媒體、jcv-ops 等 repo 的未提交檔一起推上去；那些不歸 P3 管。只備份 P3 的寫法如下，分兩段貼，而且**兩段要在同一個 shell 跑**。`${…:?}` 是防呆：變數空的就直接報錯停住。這支腳本把空字串當成沒設，會走回預設名字和全部 repo，所以不要拿掉。

  ```bash
  P3=/home/chenkuichen/app/jcv-podcast
  NS=refs/backup/jcv-code-dev-$(date +%Y%m%d-%H%M)
  git -C "${P3:?}" ls-remote --exit-code origin "${NS:?}/*"; echo "exit=$?"
  BACKUP_REPOS="${P3:?}" BACKUP_NS="${NS:?}" ~/.local/bin/jcv-backup-refs.sh   # 不推，但會在本機留下快照物件
  ```

  印出 `exit=2`（名字沒用過），而且看過 `PLAN`、`SKIP` 的內容，才貼第二段。`exit=0` 是名字用過了，其他數字是沒查到，都先停。

  ```bash
  BACKUP_REPOS="${P3:?}" BACKUP_NS="${NS:?}" ~/.local/bin/jcv-backup-refs.sh --push
  ```

- git 把被忽略的檔當成可丟（已在暫存 repo 實測）：`git worktree remove` 不用 force 就會連它一起刪，切到有追蹤同一路徑的版本時會直接蓋掉，兩者都不警告。退休工作樹前照上面第 3、4 點核完 ignored。
