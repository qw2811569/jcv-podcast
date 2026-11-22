# 第二段有界容量清理與工作副本驗證

已實際清掉 VS Code 舊inactive安裝與extension下載cache，allocated **1,567,678,464B（約1.460GiB）**。前兩段本worker合計 **2,401,710,080B（約2.237GiB）**。未移除任何工作樹、source、原件、錄音、憑證、main .venv／ASR model／全域browser cache。

清前兩次核同UID活動FD/maps/cwd/exe/root與argv/cache環境皆無target持用；逐檔dev/inode/mtime/ctime/size及single-link核對後才刪。第二段共3,646 regular files、696 directories；單link regular allocated1,564,819,456B，含目錄配置總1,567,678,464B。`os.sync`後同窗root available增加1,583,583,232B；差15,904,768B屬並行其他變動，不算我們收益。data同窗0增量。

清理範圍：Stable04c0舊server＋同版code CLI、obsolete且非current的Claude2.1.307與舊Codex audio、三個已安裝extension的VSIX下載檔及該cache空trash。VSCode Stable6d62／2a594 server與code07 CLI仍真活用，均保留。obsolete的舊ChatGPT1.025GB及Claude.300/.301/.304仍有活程序，不能刪；current .309與新ChatGPT/audio保留。`.obsolete`、extensions.json與server lru三個metadata hashes逐byte未改；Machine/User設定、logs與session DB全保留。

## 為什麼P3工作副本這麼大

既有掃描的P3副本目錄共 **52,272,381,952 allocated bytes**；本次讀到64份Git工作樹紀錄。每次隔離checkout都複製了歷史稿件、PNG/PDF/圖卡及已tracked審查資料，不是只複製本輪改的幾個程式。前五大每樹tracked約727–731MB，其中單集稿與圖約553.5MB；另有各自data308–336MB，最大一樹另有review372MB。新R2/C14/Web/Event樹tracked約927–929MB，包含相同約553.5MB舊集稿圖與197–262MB review。

| dirname | allocated bytes（原同輪du） | 主要額外子類 |
|---|---:|---|
| bugfix-deploy-candidate | 1,505,202,176 | podcast/review 372.1MB, podcast/data 336.4MB |
| bugfix-batch | 1,147,310,080 | podcast/data 336.4MB, podcast/ep60 92.1MB |
| bugfix-accepted | 1,146,564,608 | podcast/data 336.4MB, podcast/ep60 92.1MB |
| ep64-card-rescue | 1,133,121,536 | podcast/data 308.1MB, podcast/ep60 92.1MB |
| integrate-ep64-cards | 1,127,784,448 | podcast/data 313.1MB, podcast/ep60 92.1MB |
| p3-system-completion-r2-20261024 | 997,601,280 | podcast/review 262.4MB, podcast/ep60 92.1MB |
| p3-web-resume-r2-20261024 | 933,920,768 | podcast/review 198.4MB, podcast/ep60 92.2MB |
| p3-c14-ci-r2-20261024 | 933,666,816 | podcast/review 198.4MB, podcast/ep60 92.2MB |
| p3-event-runtime-r2-20261024 | 933,359,616 | podcast/review 198.0MB, podcast/ep60 92.2MB |
| p3-event-runtime-r2-review-20261024 | 932,884,480 | podcast/review 197.3MB, podcast/ep60 92.2MB |

沒有重跑全home/data，也未再次跑全部P3工作樹du；top10是既有完整du結果，僅對這十份補podcast下一層與tracked lstat。完整子類在p3-top10-breakdown.json。

## 交root的完整移除候選

四份獨立可執行清單在 **removable-worktrees.json**：

| absolute path | HEAD | prior allocated bytes |
|---|---|---:|
| /home/chenkuichen/app/jcv-podcast.worktrees/p3-friday-integration-20261021 | 0c6bde3fdb5c4b50abdf977b5ee0b64a518dfe37 | 763,019,264 |
| /home/chenkuichen/app/jcv-podcast.worktrees/p3-m2-resume-20261021 | 0c6bde3fdb5c4b50abdf977b5ee0b64a518dfe37 | 762,998,784 |
| /home/chenkuichen/app/jcv-podcast.worktrees/research-gate-pinned-61be6aef | 61be6aef29358dc57aba4f2d418f32c22cb59350 | 730,636,288 |
| /mnt/data/worktrees/p3-friday-r4-baseline | ea8b1d216ef1341ffc4bf41cf48076feee34a41e | 733,835,264 |

四份潛在配置共2,990,489,600B；這是預計量，**本worker沒有移除工作樹，不能記為已回收**。每份都另外遍歷全部filesystem leaves，沒有任何非.git額外leaf；逐一實讀所有tracked檔，重算Git blob完全等HEAD，另記SHA256與inode/dev/size/mtime/ctime，不能只靠gitstatus。HEAD/index差異0、untracked0、ignored0；共享Git庫與現有branches保留。真git ls-remote確認當版遠端622f12f及migration61be6aef，候選HEAD有精確same或祖先保全，能以該HEAD重建。

同UID活動cwd/fd/maps/argv與相關環境路徑0hit；54個其他worktree頂層symlink逐看原始lexical target及解析後target，0指入。main tools/scripts/.superpowers/review/.tmp、shared config/user units/handoffs及52個當前受保護worker source/evidence入口做有界hard-ref掃描；三份無原路徑hit，baseline僅舊disk inventory三個描述，沒有consumer。scan類型與2MB上限詳機讀，不誇稱全host或任意外部checkout無引用。

第五 **friday-r11-peer-isolation**（HEAD35c27b40…，prior736,002,048B）另在conditional-alias-worktree.json。全4,843個tracked檔精確HEAD，唯一額外leaf是生成node_modules symlink、解析到保留的main依賴；尚未unlink。root若精確移除此生成alias、再核status即可no-force移除。原路徑提及只有歷史engineering-subject／報告／brief，不是執行driver硬引用。

root擁有Git登記及實際移除。每份仍須套原H/E固定保護名單、fresh活動複核，順序git worktree remove且不帶--force；Git拒絕即保留。原branches與遠端refs不能刪。

## 明確保留

即使source乾淨，ep64-dev-cards仍被歷史renderer直接import；friday-r13-ci-fixture仍被當前R2 release_gate.py引用；friday-r8-typed有locator import與依賴alias鏈；friday-r12-ci-compat與ep65-flow-r5-integrated各有原driver固定ROOT/cwd/tools。這些不列可刪。其他篩查出的dirty、untracked或ignored regular原件全部保留；不為湊5–15份而放寬。

/mnt/data/P3舊工作樹約734MB多是tracked舊集稿圖；P4 v34的5.53GB .tmp是歷史harness與receipt，.retired5.89GB是舊repo/節目/課程原資料，都不能當cache盲刪。P1工作樹由別的活用owner稽核／清理，本worker不碰。C13五舊tar的remote-custody已於前日回收，不能在本輪重報或擴用到其他archive；unique cold／archive／quarantine保留。

## 收據與限制

cleanup-result.json、before-files.json.gz、cleanup-plan.json及cleanup-scoped.py保存真刪除；p3-top10-breakdown.json保存工作副本說明；removable-worktrees.json與每份*-exact-files.json.gz為交root採用的source回收封件。活動引用原件為0600。artifact-pins.json涵蓋本worker2輸出。

全檔hash driver首次誤將atime包含進stat_result相等而在AGENTS.md讀取後停止；harness-atime-correction.json保留錯誤與修正。改以dev/inode/mode/uid/gid/nlink/size/blocks/mtime/ctime驗身份後完整通過；該次錯誤不是產品RED，也沒有任何source或worktree刪除。
