Root 已完整讀獨立 Claude `a871f76` 的 F5設計審：ACCEPT_DESIGN，採其 C1–C4。原8ccPi設計與Root工單保留，此為必要明確化，不加新entry/driver/一般人批准。

C1：既有SSH operator互動TTY以sudo後真root `/usr/bin/python3 -I -B -i` 啟動，cwd `/`（repo/vault外），只fixedabsolute非symlink installed entry的runpy.run_path→同次verified_modules map→同maptrust._CapturePolicy→prep。不能改sys.path/從checkout載入／把另一mappolicy混入；同REPL保持object。中斷/HUP/exit皆LOST，不換tmux/systemd-run/supervisor維生。Root留固定語句/transcript hashes，privateENV/Capture不stdout/Cloud；python_history在外部範圍如實記載。

C2：check() 是「零Ref／Unref／續期／產品寫入」，允許只追加CHECK或INDEX_ADVANCE私有journal。index比較基準為上一次已接受index，acquisition原始raw/witness永久留；舊refs不可刪/重綁、其他HOSTKEYS/stablepolicy exact。新增Ref SAFE_ID/三欄/vaultrootcustody/hashbytes，strict JSON schema friday-native-release/v1、id匹配、scope staging，baselineRef不能在candidates或staging-service-prep。這個index-advance不驗plan/CI/reviews/timewindow、不產Permit；正常gate獨立全驗。新rawSHA/witness/seq/prevhash先durable才成下次比較基準，避免新增後再重綁漏驗。原candidate recheck_capture_policy仍fullraw嚴格。

C3：Root fixture與target三timer bytes只遠未來OnCalendar +Persistent=false，無OnBoot/Startup/Active/UnitActive/UnitInactiveSec。Root初始十timer準備獨立記錄，N保持absent；這只是stagingfixture baseline，不給formal沿用。Ntimer在prep還持有service時的restore gc=true必真證，若不GC留原HELD，不能先closeprep去湊GC。既有writer/unit/sibling衝突就中止，不停別人。

C4：整份same-treeCI先完成才進3600s prep窗口。Root在剩至少300s時不再開始新的apply／review等待，預留正常restore＋close；期限到後不得自動Unref／續期，不能把「blocked後close」解成越過frozendeadline允許Unref。進B3者仍原獨立recoveryPermit；超時／未知partial依原HELD/LOST保存，不宣稱cleanup。_validate_ref全域拒vault第一段staging-service-prep；prep私有reader分離，candidate規則不弱化。

原公開prepare失敗若Ref已送，要可由原opaque本機handle／例外附同handle診斷並留下真stage，不可exception finally關bus/kill卻寫RELEASED。沒有增加caller選unit/path/expected/deadline或可JSON重建authority的介面。
