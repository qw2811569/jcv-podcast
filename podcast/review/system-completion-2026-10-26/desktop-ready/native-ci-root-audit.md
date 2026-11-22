# NativeCI 候選唯讀核對

結論：**REJECT_SOURCE_INCOMPLETE_BEFORE_TRIAL；不建議採本版三個新產品檔後消耗唯一真trial。** 已封版hosted退休單檔可分帳窄接受；它不補三個新檔的下列缺口。

本次只讀，0測試／Cloud／模型／CI／環境或產品改寫。沒有執行候選程式或重跑作者selftests。Graph對新paths缺覆蓋，依父已核結果直接讀native source。

## Subject與已核原件

- task `task_e_6adf69e7fa54832388796a6cbba2b27a`，seed `0e2faef12cdf511bf42690c257e648fc7461b27d`，Root已一次取完整diff71859B；native根目錄為 `cloud/ci-native-parallel/native/`。
- `candidate.json` 24個檔的bytes／SHA逐件讀回相符；4產品＋20proof。全文讀新supervisor421行、selftests233行、新YAML80行；讀final／dev1 raw、dev2–4與final metadata/footer及isolation/source/final報告。
- 既存raw分帳：dev1 exit1／11tests，dev2、dev3各exit0／11tests；dev4與final各exit0／12tests。final實際Python3.11.15、Node22.22.2，argv `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`。這些是作者Cloud focused結果，沒有本輪新執行、真Node三組或native接受。
- hosted退休檔2472B、SHA `7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7`正確；原7CI/controller pins在final metadata與工單相符。

以下source行號均以本subject的native檔為準。

## P1：真job會在Cloud作者workspace專屬assertion停住

`.github/workflows/podcast-desktop-preflight-native.yml:44–47` checkout `fetch-depth:1`，`:73–74` 必跑全部focused selftests。

`scripts/ci/podcast-desktop-preflight.test.py:215–229` 卻硬執行 `git diff --name-only 14a933e76e84c4115870e50f22d35fdccfac7fb5 --`，並要求差分集合精確等於4產品＋工單。

新的GitHub shallow checkout沒有要求取得14a祖先物件，因此此assertion會先因bad object非零；即使補深度，Root source-only採用／後續合版也未必恰是這5path。這項是在Cloud作者workspace的提交邊界校驗，被放進每次合法GitHub runtime入口；12綠不能證helper可達。

最小修正方向：保留提交差分assertion與其原件，但把它放回具名submission驗證入口；native runtime selftests核實際checkout／封版manifest及執行契約，不依作者untracked狀態或假設固定提交差分。不能刪斷言或把缺base／不同合法tree變成假PASS；只補fetch-depth不足以閉後續合版適用性。

## P1：job log沒有可回收的receipt正文

`scripts/ci/podcast-desktop-preflight.py:348–354` 對6個stdout/stderr streams產生完整base64 chunks，這部分有原bytes結構。可是`:385–388`只把完整receipt寫到output/receipt.json，stdout僅印 `JCV_RECEIPT path=... bytes=... sha256=...`；`:413` main丟掉返回的receipt。

YAML無後續cat／chunk receipt或artifact步驟。原guest結束會清scratch，因此Root可從GitHub log還原stream，卻不能還原PID／OS重疊snapshot、各exit、primary／cleanup、source pins等本次驗收核心正文。path＋SHA不能代取得原件。

selftest `:64–89` 的roundtrip讀函式回傳receipt中的raw物件，僅 `assertIn("JCV_RAW_CHUNK", log)`；它沒有從實際log重建receipt，所以此缺口未被12selftests覆蓋。

最小修正方向：將完整receipt以閉合且可逐byte重建的chunks輸出到job log，包含總bytes／SHA；focused selftest要從capture的真正log重建stream與receipt並核exit／overlap／cleanup。成功、nonzero與signal路徑都需保原件，不能只補成功的cat。

## P1：活著的own adopted descendant可漏清卻overall0

`supervisor:321–335`對own SID的adopted children做 `waitpid(pid, WNOHANG)`，即使回 `waited=0`（child仍活）也只記錄；`:359–364` residual只查原PGID，未把仍活adopted child或未完成reap列為失敗。

具體靜態反例：自有孫程序執行setpgrp形成新PGID但保原SID；直屬Node之後exit0。原PGID已空，`:302–314`不會向該孫程序TERM／KILL；subreaper若成功會收養它，`:329–332`得到waited0，最後原PGID residual空、direct exits0，仍可能overall0而own child存活。可同時讓另兩個正常Node先滿足overlap，因此不是靠缺overlap自然擋住。

這次沒有動態執行上述反例，屬實碼靜態finding。既有 `test:115–142` 孫程序都保原PGID，只證該條窄路；不能代全部own descendants。原契約是只能操作可證own程序，不能把所有同帳號程序當自有。

最小修正方向：明確追蹤從自有direct children產生、仍可證provenance的descendants／新PGID；對活著／waited0的own adopted child有界清理並反覆reap，或至少判INCOMPLETE／非零，不能抬綠。foreign PGID／無法證明owner的PID不殺不reap。加新PGID descendant與foreign保留的真finite反例，不用縮窄原cleanup斷言。

## P2：一般例外沒有finally收掉已啟程序

`supervisor:218–255`只局部捕Popen例外；group_dir.mkdir、stream open、proc/I/O或後續raw／pin讀取等仍可在已啟第一組後拋出。`:389–391` finally只還原signal handlers，沒有對已啟runs做有界kill/wait。main對OSError會exit2，內部cleanup與receipt可能缺件，直到原guest做外層cgroup清場。

原guest清場仍有價值，但不能代本supervisor宣稱自己已kill/reap。最低需在finally保已啟direct／own descendants的終態，保原primary exception與secondary cleanup結果，且可輸出已有streams。既有early-Popen-failure selftest不涵蓋mkdir/open／監督中I/O例外。

## 可保留的窄成果與限制

- 新YAML真是一個P3 labels job、40min、原runtime readback、一次npm ci，CLI實參 `--repo "$GITHUB_WORKSPACE" --output "$output" --deadline-seconds 900`與helper parser對應。三組固定12檔、直接Popen／start_new_session、分離tmp/output、stream file避免PIPE死鎖等方向成立。
- isolation-census保作者的static分析，不外推已實際跑三組。product_specs實際選shared repo cwd；workdir雖建立但未用於產品cwd。原unit允許job工作樹寫入，所以「checkout shared read-only」是使用約束，並非OS已設唯讀。需要以具名fixture/import寫入位置證明隔離；pins只涵蓋23檔，不是整棵checkout不變的證明。
- selftests證Python synthetic overlap；真Node argv／start ticks／同時活躍、GitHub runner assignment／account是否放行、原guest清場及原required4／M1仍各待原件。hosted billing負件保原。

## Root裁定建議

保本版4dev與final及12PASS原件，原封版不改、0重跑、0trial。hosted退自動events的exact單檔可獨立窄接受；三個新檔不採進正式可執行subject。

若Root依最新既有施工授權續作，先將上述提交/runtime邊界、receipt出口、own-descendant／exception cleanup整理成同一張具名整合修復與有限正負證明；保舊source/輪次與本次REJECT，不能把新整合方案當舊4dev歸零。再用真正同版的原Pi與Root接受決定是否值得消耗一次原生trial。
