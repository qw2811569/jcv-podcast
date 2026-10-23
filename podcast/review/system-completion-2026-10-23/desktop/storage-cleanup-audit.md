# C13 P3 容量、既有清理與冷存驗收

結論：現有開發機全域下載 cache 清理已自然執行，不新增 daemon／timer／P3 清理工具。P3 bytecode 的七日 age eligible 是 **0**，本機原件刪除 **0 bytes**。有容量意義的項目是六份既有 prepared source archives，合計 **1,698,414,592 allocated bytes（約 1.58 GiB）**；root 已授權舊五份先作 private draft cold custody，這輪保留全部本機原件，最新 `ee1f967` 不進冷存回收範圍。

權威原件：[容量與規則 JSON](storage-cleanup-audit.json)、[第一層 inventory](storage-cleanup-layer1-inventory.json)、[六份封存檔 metadata](storage-cleanup-prepared-archives.json)。冷存存證的執行與遠端 hash 結果另見 [custody result](storage-cold-custody-result.json)；下述只按實際讀回分層，不把 private draft 或傳完當成可刪。

## 既有能力與實際排程

本次 physical cwd 是新整合樹；host `jcv-code-dev`。共用環境 revision `84`／state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`，`shared-context.py check` PASS。未操作其他 repo、持倉看板、正式 writer、VM／GCP 部署或 P3 正式排程。

- P3 既有規則 `docs/ai-memory/claude-p3/disk-cleanup-routine.md` 要求重工作前後查空間，只清自己已用完的 scratch；A05 舊複本的歷史「留最新三份」是當次範圍，不是常態 GC 授權。這輪沒有寫外部協調檔或執行外部冷壓縮／cold-move 工具。
- 真 user unit `jcv-dev-cache-clean.timer` 已 `enabled / active / waiting`，`00,06,12,18:15` 加五分鐘隨機延遲；service 的現有 ExecStart 是 `/usr/bin/python3 -I -B /home/chenkuichen/.config/jcv-development/tools/dev-cache-clean.py --apply`。完整 [native readback](storage-cleanup-user-timer-readback.txt) 與 [unit bytes](storage-cleanup-user-unit-source.txt) 已保存。
- 12:17 service `failed / status=2` 是政策刻意回報 **`capacityAlerts:["/mnt/data"]`**，不是清理未執行或參數錯誤。該次收據已記 42 個 node compile cache 檔／221,184 allocated bytes 移除，之後因資料碟剩 17,818,697,728 bytes、低於 20 GiB 保留線而回 2；systemd 顯示的 `INVALIDARGUMENT` 不能取代程式語意。那是既有 timer 自然執行的歷史收據，不是本輪刪除量，也不把其 `availableDeltaBytes` 全算成清理收益。
- 全域政策只列 pip／npm／NuGet／VSCode／gh／node compile／Claude debug cache，沒有 P3 repo 目錄。工具另有外部 `--cold-move` 分支；這輪未呼叫，亦不改全域 policy。`systemctl --user enable --now jcv-dev-cache-clean.timer` 是既有啟用方式的記錄；目前已啟用，這輪沒有再執行。P3 today timers 仍為讀回所示的 disabled；未新增／啟用 `jcv-podcast-dev-cache-clean.timer`。

## 有界容量盤點與真正 allowlist

只對明列 P3 cache 做 lstat 計量，並依 root 第二次限縮指示對 `.tmp`／四個已知 CI output prefix 跑 `du --one-file-system --block-size=1 --max-depth=1`。沒有全磁碟 du、其他 repo 走訪或大檔全文掃描；root 隨後授權的舊五份 archive 驗證則是單獨記錄的第二階段。

| 目標 | 檔案數 | logical bytes | allocated bytes | 決定 |
|---|---:|---:|---:|---|
| 主 P3 `podcast/tools/__pycache__` | 11 | 627,126 | 651,264 | 有對應 `.py` 的 untracked cache；全部未滿七日，age eligible 0 |
| 主 P3 `podcast/tests/__pycache__` | 12 | 371,699 | 397,312 | 同上；age eligible 0 |
| 整合樹 `podcast/tools/__pycache__` | 3 | 88,992 | 98,304 | 只量不碰工作樹；age eligible 0 |
| 主 P3 `podcast/.cache/official` | 129 | 109,790,280 | 110,075,904 | **保留**；不是可任意刪的下載暫存 |
| 主 P3 `podcast/.tmp-fixtures` | 28 | 81,625 | 176,128 | **保留**；負例、來源與回歸材料的閉環未驗 |
| `/tmp/r059-job-mutations-<六碼>` | 0 | 0 | 0 | 只做該 producer 前綴的一層匹配；沒有擴掃未知 `/tmp/podcast-*` |

bytecode 全部僅約 1.09 MiB allocated，root 決定不為它新增維護面。未來若清自己產生的 bytecode，真正 allowlist 也只能是明列 cache root 下 regular、同 UID／device、單 link、untracked、對應 `.py` 還在的 `.cpython-*.pyc`，且需 fresh age／open FD／maps／cwd／producer-idle／inode 比對；目錄名稱或「gitignored」本身不能當刪除授權。本輪立即可刪清單為空。

`market-fetch.mjs:23,189` 會把 `.cache/official` 用於歷史與離線重播，缺 cache 的離線路徑明確失敗；`build-research-market-history.mjs:210` 先讀 cache 再綁 raw SHA。`podcast/.tmp/post-close/latest.json`、`.tmp/weekly-scorecard/last-success.json` 都有真 consumer。`backup-raw.mjs --check` 只核本機收據涵蓋，原碼也明說不能證明遠端此刻存在；它的 raw／校準範圍不涵蓋本次 source tar，這輪沒有執行它或借它簽封存。

硬拒項：所有 lock／lease／guard、runtime state／witness、`data/raw`／官方 cache、稿件／音檔／逐字稿、錄音與已發布事實、review／原始證據／rollback 包、Git 工作樹／`.git`、`node_modules`／`.venv`、其他 repo、持倉看板及正式系統。`.tmp` 下含 worktree／formal runtime／CI 來源，不能用年齡批次刪。

## 第一層的大項與遠端事實

主 P3 `.tmp` 合計 **3,090,087,936 allocated bytes**。其中 `branch-close-20261016` 約 740.7 MB，內含 worktree；`formal-runtime` 約 550.4 MB，含歷史正式環境工程證據，兩者都保留。六份 `p3-native-staging-*/source.tar.gz` 是下面唯一繼續作存證的封存檔，沒有遍歷其他工作樹。

| archive head | 原檔 bytes | 本輪用途 |
|---|---:|---|
| `e35de7d6c688` | 272,915,984 | root 已指定可準備 cold custody；原件保留 |
| `a20f9a95e7e1` | 275,915,907 | 同上 |
| `19d9da861015` | 281,387,655 | 同上 |
| `6dbfd958b15e` | 286,077,986 | 同上 |
| `3a2a6d1c639b` | 291,032,456 | 同上 |
| `ee1f967dab3a` | 291,047,718 | **不納入**；最新 native／staging 原 gates 尚待，保持本機 |

四個已知 CI output prefix 第一層合計分別是：`construction-cloud-2026-10-22` 344,064、`r2-b1b2-20261022` 143,331,328、`r2-completion-20261022` 3,977,216、當輪 `system-completion-2026-10-23` 26,025,984 allocated bytes；這些是稽核／CI 原件，不列刪除候選。

建立本輪 draft 前的唯讀快照：GitHub 連接工具讀回 `ee1f967` 的 run `39805166319`／`39805166224`，各 artifacts 均空；既有 `gh api` 補查 repo artifacts `total_count:0`。四個 release 有 [歷史 runtime/raw 備份](https://github.com/qw2811569/jcv-podcast/releases/tag/p3-backup-runtime-20261015)、[Git history bundle](https://github.com/qw2811569/jcv-podcast/releases/tag/p3-backup-history-20261015)、valuation 與 uncommitted snapshot，但它們不是本次五個 prepared source archives 的精確遠端讀回。原始 API 在 `storage-cleanup-github-*.json`。單有 CI success、Git commit、release asset metadata digest 或舊 local seal，都不能代替本次 full remote download SHA。

## C13-COLD-01 窄工單與驗收

Owner：root 統一整合與最終回收決定；本線只做 root 本輪明授的 cold custody。沿既有 frozen Git rows／seal／readback 與 `gh api` release assets，不建立新平台、不重壓 gzip、不重建 archive。`export-frozen-source.py` 原 creator 用 `git archive <固定head>`；本輪不重跑 creator、不改來源分支。

1. **來源驗證**：每份只接受原 creator／seal／tree-rows；核 commit→tree、全部 tracked blob／type／executable bit／bytes／SHA，重算整份原 gzip SHA／bytes。核 canonical credentials／runtime path 與已知 token／private-key signature；不能核實或有衝突就只停該檔，留 missing，不把工作樹 dirty／ignored／untracked 吸入。檢查不等於核可歷史工程／native 結果。
2. **private draft custody**：先 `gh api repos/qw2811569/jcv-podcast` 讀回 private／push，再建 `draft:true` release；逐個將原 gzip bytes 上傳為具 commit 名稱的 asset。任何 private=false、release 已 publish、原檔 inode／mtime／ctime／bytes 漂移、upload 狀態不明都停止後續該檔；不覆寫同名 asset。
3. **真讀回**：逐 asset 用其 exact ID 真下載到一個本線新建的 private task scratch，核全檔 SHA／bytes；metadata digest 只作旁證。每份完整 manifest 列原路徑、commit／tree、原 seal／rows／readback、asset ID／URL、遠端下載 SHA／bytes、待核依賴及安全 restore 方法。只有本線下載驗證 scratch 可清除；五份本機原件與最新 `ee1f967` 都保留。
4. **root 最後審核**：這輪不回收原檔。root 核 custody manifest／真讀回與「舊五份非本輪 active rollback」決定後，另給 exact-file 回收範圍。回收時仍需 fresh original SHA／file identity／無占用，任何負例均保留；不可刪父目錄、工作樹、manifest、來源證據或 latest。只核實五個 exact `.gz` 的回收上限為 **1,407,361,024 allocated bytes**，不是承諾淨釋放量。

正驗收要求：原封存與 frozen Git rows 全量相符、private draft 維持、每個遠端 asset 真下載全檔 SHA／bytes 相等、安全還原至全新空目錄且逐檔比對。負驗收要求：缺 receipt、SHA／size／member 漂移、duplicate／absolute／`..`／escaping symlink／hardlink／device、credentials/runtime 不明、外部路徑、active/latest／回滾依賴、repo 變 public、遠端缺件或下載不同 bytes，都不得進回收；本輪不對本機原件注入破壞來造測試綠燈。

安全 restore 必須先核 compressed SHA／bytes，再按 pinned tree manifest 驗全部 tar member；只還原至新建 0700 空目錄，拒絕未宣告路徑及特殊檔，不沿 symlink 寫入。使用不還原 owner／原 permissions 的方式，再按 Git mode 套回 644／755／已驗 relative symlink 並重驗；不可直接解到 repo、runtime 或 formal 目錄。native／formal 復原仍走原 owner 與原 gates。

## 空間與剩餘界線

唯讀盤點時根碟 available **35,210,891,264 bytes（約 32.79 GiB）**；`/mnt/data` **17,817,481,216 bytes（約 16.59 GiB）**，低於現有 20 GiB alert 線。資料碟只 statvfs，沒有走訪／遷移／寫入。本輪原件刪除量為 0；下載驗證 scratch 的清除另列，不能冒充 P3 原件回收，期間其他程序造成的空間變化也不歸因本線。

C07 三個凍結檔 SHA 前後一致；沒有 Git add／commit、模型、行情或正式操作。Codebase-memory 的 tools scope 為 excluded／not tracked，本輪用精確原碼與回執補足；空 graph 不當成工具不存在或已安全回收的證據。

## 本輪冷存實際完成回執

**5/5 source assets 真下載全檔 SHA／bytes 相符；全部本機原件保留。** Private repo／draft release `421481666` 最終讀回 `draft:true`、`published_at:null`：[私人 draft](https://github.com/qw2811569/jcv-podcast/releases/tag/untagged-96d5ac133dc18e2963be)。GitHub 最終 draft tag_name 為 `untagged-96d5ac133dc18e2963be`；建立時的 requested tag 另保留於原件，恢復請使用 release／asset ID，不依賴 tag alias。

| source head | asset ID | 真下載 bytes | 真下載 SHA-256 |
|---|---:|---:|---|
| `e35de7d6c688` | [668080303](https://api.github.com/repos/qw2811569/jcv-podcast/releases/assets/668080303) | 272,915,984 | `501831239e1b6077648c4fc762a76b5e9dedf89800bb76d68069201ded034961` |
| `a20f9a95e7e1` | [668084147](https://api.github.com/repos/qw2811569/jcv-podcast/releases/assets/668084147) | 275,915,907 | `e7f58c5e7f09728ca8daf35ee458ca8b11266dcd3abcd16cfce5b01fa7c4275b` |
| `19d9da861015` | [668089301](https://api.github.com/repos/qw2811569/jcv-podcast/releases/assets/668089301) | 281,387,655 | `29eec034c7ff6192e1a29e38a211c991fe8c0636546254d75a65c4c0c0a9a778` |
| `6dbfd958b15e` | [668095068](https://api.github.com/repos/qw2811569/jcv-podcast/releases/assets/668095068) | 286,077,986 | `c76e12442f107eda741123449f4a6417e92669ce740edc42bb762aa84741485b` |
| `3a2a6d1c639b` | [668096883](https://api.github.com/repos/qw2811569/jcv-podcast/releases/assets/668096883) | 291,032,456 | `451f6a8c2a02e479250692c142c2de8bf7adbb163c306240f041b54d68cf1b2e` |

[Custody manifest](storage-cold-custody-manifest.json) `24,689` bytes，SHA `16e2da344b13bc6be26ce396f18cd128e499119f826fbbe05848d76e36e39821`；manifest asset `668099425` 也已真下載比 hash。其每列都保留原路徑／commit／tree、creator／seal／rows／readback receipt 的 SHA、來源依賴及安全 restore 方法。原 receipt／tree-rows 仍是 hard-deny 保留資料；必要時依 exact Git commit 重建 rows 後核原 rows digest，不能以未驗的新來源替代。

[最終 seal](storage-cold-custody-seal.json) 記當前 API asset URL、repo private、draft、原檔 file identity、latest 原件與 C07 三檔 SHA 保全。archive member／Git row 的全量比對是本次來源驗證；沒有宣稱在 native／formal 上實際還原。

已移除的只有本線下載驗證 scratch `1,407,354,677` bytes（含五份下載及 manifest），task scratch 目錄也已清空移除；**五份來源原檔刪除 0、latest ee1f967 保留**。本輪原件回收仍待 root 依 C13-COLD-01 審核另行決定；沒有啟用或新增 timer。

最終 statvfs（2026-10-23T05:41:32.757375+00:00）：根碟 available **35,193,421,824 bytes**；資料碟 **17,817,481,216 bytes**。原件清理仍為 **0 bytes**，不把與前次快照的差額歸為回收。
