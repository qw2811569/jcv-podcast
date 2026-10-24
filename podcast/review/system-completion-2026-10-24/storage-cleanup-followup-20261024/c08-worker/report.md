# 本輪暫存容量唯讀盤點

已找到可交root回收候選 **669,511,680B（約669.5MB）**：三個byteexact browser payload重複副本660,615,168B，加2167個完全空的Playwright暫存樹8,896,512B。**本worker零刪除，實際回收0B。** 這不是30GB清理成果，也不重算前批6,128,201,728B。

inventory初始df（du後捕捉）：/dev/root可用30,619,267,072B、89%；/mnt/data可用9,001,615,360B、96%。本次掃描的/tmp、main/.tmp、三P3樹與.cache都在/dev/root，不能把/mnt/data的下降歸給這輪C11。

| 可回收候選（root操作） | apparent B | allocated B | 恢復性／活動核對 |
|---|---:|---:|---|
|/tmp/pr1451-browsers-j9Nu8A/chromium-1217|385756533|386805760|同名~/.cache/ms-playwright canonical全檔exact；nlink1、不同inode；無cwd/fd/argv/maps引用|
|/tmp/pr1451-browsers-j9Nu8A/chromium_headless_shell-1217|267716541|268673024|同名~/.cache/ms-playwright canonical全檔exact；nlink1、不同inode；無cwd/fd/argv/maps引用|
|/tmp/pr1451-browsers-j9Nu8A/ffmpeg-1011|5127582|5136384|同名~/.cache/ms-playwright canonical全檔exact；nlink1、不同inode；無cwd/fd/argv/maps引用|

三個payload合600個檔案（307/289/4），相對路徑集與逐檔SHA均exact。保留受保護canonical cache與/tmp/pr1451-browsers-j9Nu8A/.links，不刪整個cache。歷史2026-10-17-pr1451-ci-chromium.md只有描述此臨時路徑作空目錄negative的原件；有界runtime scripts/shared-deps未見硬引用。若以後要復原同一臨時路徑，可從同名canonical複製回去，原manifest可驗600檔exact。這只證canonical可重建與本次活動檢查，刪前root仍需重查inode與新consumer，不用重新問本人。

空tree精確allowlist在inventory.json的empty_playwright_temp_candidates.rows，2167個、總目錄配置8,896,512B，逐個存path/dev/inode/mtime及子目錄；無檔案、無symlink、無活動引用。只適合由root用rmdir從空leaf向上移除，遇非空／inode變更／新引用就保留。另10個非空或有引用的browser temp列HOLD。Playwright producer已讀installed browserType.js161/169行的mkdtemp及tempDirectories接線，不靠名稱猜用途。

最大範圍與HOLD：

| 範圍 | fresh allocated B | 判讀 |
|---|---:|---|
|/tmp|25,324,761,088|有permission-denied子目錄，因此是可讀範圍的du；不能整個/tmp清|
|/tmp/claude-1001|9,220,538,368|含P1歷史source快照、uncommitted壓縮檔、archive分片及hook-root apt模擬樹；原件唯一性未核，HOLD|
|/tmp/a05-e2e-review-f6c0ags0|1,539,502,080|scratch測試／舊source狀態，非純cache；HOLD|
|/tmp/a05-formal-codex-rmVomTR7|1,536,966,656|e2e/smoke/work/patch含測試原件；HOLD|
|/tmp/ep64-r7-lane3-qa 與 -portable|2,565,955,584|舊QA snapshot與source／卡片，不能當browsercache；HOLD|
|main/.tmp|1,682,726,912|混有正式來源bundle536,854,528B、staging source.tar.gz291,053,568B與branch-close完整副本740,700,160B；原生gate/歷史依賴未退休，HOLD|
|rootR2工作樹|1,008,881,664|tracked檔配置932,413,440B；untracked約21.65MB是本輪原件；ignored58.38MB為受保護EP66母帶|
|C11 R2完整工作樹|935,292,928|tracked檔配置929,357,824B；約1.15MB untracked原件；原13driver仍引用，HOLD|
|C11 R3 sparse工作樹|45,236,224|tracked檔配置42,090,496B，untracked約2.74MB原件；421件已凍結，HOLD|
|~/.cache|14,547,193,856|HF4,712,685,568B、codebase-memory4,261,302,272B、ms-playwright1,941,716,992B均保護|
|~/.cache/jcv-podcast|2,553,458,688|R6 dirty/untracked source tree與固定Chrome155歷史依賴；同前段權威結論，HOLD|
|~/.cache/p3-phase2b-c-20261015-on5p0ov2|894,808,064|state.tar.gz/expected快照不是今日source可重造同bytes；HOLD|

不是本輪PNG測試留下的巨檔：/tmp沒有png-bound-或png-input-limit-目錄；64MiB+1是Node記憶體Buffer，file案例是ftruncate sparse檔且t.after刪除；zipbomb是1MiB記憶體→1039B壓縮原料，沒有落大payload。本輪兩C11工作樹／rootR2未找到64MiB以上sparse殘檔。/tmp六個card-reconcile殘留合111,992,832B，mtime是10/17–18，並非本輪；仍可能含舊測試唯一receipt，列HOLD，不因prefix就刪。

活躍程序只讀cwd、fd、maps與個別路徑argv，沒有讀／印env或憑證值；排除shell script正文造成的假browser引用。最後三payload再核無引用，>=1MiB deleted-open files也沒找到。可讀範圍內不能看到所有權限受限程序／子目錄，所以這不證全機絕無活動；root操作前再核精確候選。

450個保護項重核exact：C11 R3的421原件＋4source＋manifest、C11 R2四source、ASR原20項（含母帶／ASR／main稿與原六pins）。未改任何source、worktree、原證據、模型或cache。pins.json留完整保護hash；inventory.json留du/stat、600file/canonical pins、emptytree inode清單與liveness。

同窗df available淨變：/dev/root -14,438,400B，/mnt/data -262,144B。這是全機同窗寫入／他方作業淨變，不能當本worker回收；本worker只新增這三份小證據檔，actual reclaimed仍0B。先前6.13GB回收沿原收據，不合併報新成果。
