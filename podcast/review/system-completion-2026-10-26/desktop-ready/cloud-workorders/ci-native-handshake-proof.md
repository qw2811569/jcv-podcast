# NP-HANDSHAKE-PROOF：限定test-only時序證明

準備稿待Root讀取／封版／派送。原Pi finalizer SOURCE REJECT、normal trial NO；本票修其明示proof缺口，不以試跑替代，不重開舊3dev/final或改19PASS/RED/0trial。

Cloud owner不是唯一作業者；不回退他人、不再派模型/Cloud；GitHub/VM/controller/labels/資源/provider/外部checkout只讀。Root封未接受tree `a25948f0a95de35076bf10cdc8f247cab40cd7f2`作input；先核真seed/manifest，不稱已採用。

產品**只改** `scripts/ci/podcast-desktop-preflight.test.py`。helper SHA `d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64`、兩YAML與原7CI pins全部readonly。原19methods/assert全保、禁skip/filter；只強化matrix及專屬觀察/落證helpers，交其餘18method/body與readonly exact證。

## 唯一可驗方案

保存 `orig_discover=SUP.discover_owned`，以test wrapper**先呼原函式、原樣return**，只讀其真table、runs與provenance，不fake return、不手塞owned、不改權限。fixture有3個真direct children及獨立baseline foreign；兩個barrier恰為 `allow_escape`、`allow_parent_exit`，均先closed。

1. tree child先產孫程序並記其真PID；孫程序等待allow_escape。三direct皆報ready並仍活。observer核指定孫程序PID/start_ticks已在**原discover產出**的owned及provenance，parent/child ticks對當次/proc；保該原件後才放allow_escape，不能只看grandchild檔存在或any(provenance)。
2. 孫程序真執行setpgrp或setsid，再write-once ack：PID/start_ticks/PGID/SID。observer讀回ack，獨立用原proc_identity再核same PID/ticks；setpgrp需新PGID=grandPID、SID仍原值；setsid需PGID=SID=grandPID。核實後才進下一步，不以mode標籤或sleep代ack。
3. normal版此時才放allow_parent_exit，三direct合法退出，由原helper收尾孫程序。fault版保持allow_parent_exit閉合，**下一次monitor**才注入窄OSError；三direct與已改group/session孫程序仍活，走同原finalizer。兩版同一fixture機制，matrix限定normal/fault×setpgrp/setsid四case，不擴矩陣。
4. 核3direct真OS重疊；指定grand identity在finalizer的實際waitpid結果（waited==該PID，不只list非空）、direct waited、residual/unknown空、normal三exit0／fault首primary保留。foreign PID/ticks仍原、alive，最後只能由fixture自行wait；不能先替supervisor掃own殘留再宣稱成功。
5. 每case在teardown前，於Root唯一新evidence prefix `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-handshake-proof/` 用不覆寫run/case目錄保存：orig-discover指定edge、兩barrier時序、child ack與外observer/proc讀回、3direct/foreign身份、waitpid/終態、全部stdout/stderr、完整capture log與由log逐byte重建的六streams/receipt、SHA與assert結果。dev/final不能覆同檔；測試失敗亦保負件。fixture額外善後須另記，不能補成helper完成。

wrapper finally還原；禁止mock Popen/kill/wait/proc。原parent-ticks table反例照跑，不做真PIDreuse；workspace沿byte-exact launcher snapshot，禁stub。

## 額度／交付

新票**1dev指定兩methods＋封版1final全19＋原Pi1由Root執行**：

dev：`python3 -I -B scripts/ci/podcast-desktop-preflight.test.py SupervisorContracts.test_finalizer_real_normal_and_monitor_fault SupervisorContracts.test_parent_edge_identity_pin`

final：`python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`

僅synthetic OS/Git selftests，0真Node suite/GitHub/provider/trial。保每次argv/stdin/PID/時序/runtime/pins/完整streams/footer/exit及case證。dev/final RED即停，freeze後0改版重驗。

交唯一diff、readonly/body、四case時序/readback及final原件；Root/Pi接受才決定原單次trial。缺指定identity/provenance/escape ack/proc/waitpid、fake owned、減斷言、漏raw/foreign或超scope即退。只回退此test delta，舊cap/負件全保。

## Root工件傳輸封定

Apps另票已真遇Cloud `diff_too_large`，不是本人授權失效。本票source/test額度不變：僅新增可逆工件封裝，不新增任何suite執行。每case完整raw先落本票prefix的raw/下；第一dev前僅可在本checkout `.git/info/exclude` 加這一個新prefix/raw/精確排除，不忽略任何產品/tests或其他owner；保原排除前件。raw仍保filesystem，不stage/commit進diff。

dev/final後將raw/全 regular files以stdlib壓成tar.gz，包成可讀base64文字（76列換行）存prefix的archive/；另存原相對path/mode/bytes/SHA清單。完整解碼/解壓逐件SHA讀回後才視為可交工件；不截流/省測試/捏造proof，也不刪原raw。封裝前後helper/test/products/readonly pins exact不變。這是metadata/artifact讀回，不是額外dev/final或產品改版；若封裝失敗保負件，不重跑suite。Cloud diff只承載test delta、完整可還原archive及小ledger，不把全runtime/store複製入樹。Root回收後驗實actual source及每件原raw，0真native trial直到原Pi窄source接受。
