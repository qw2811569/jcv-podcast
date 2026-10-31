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
