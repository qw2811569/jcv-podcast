# K3-R5 本機兩份必要 proof：PASS，等待 root 原05a接受覆核

真正 Node24.13.1 direct 唯一一輪，2026-10-24T08:32:32.923432+00:00 至 2026-10-24T08:32:36.160082+00:00，exit0、timeout=false。inner14案全PASS/0skip，outer file1PASS另列，不相加。controller runner226681／outer PID與PGID226741；原命令、cwd、clock、raw與PID見direct-invocation.json／stdout。只設own TMPDIR，未加wrapper、subreaper、preload或reapassist，controller cleanup為空。

原L4 wrapper PGID226805／descendant226812的原strict processGroupAlive=false斷言通過；source coordinator owned_reap為descendant/status9，worker_exit0、timeout=false、children_error=null、drained=true。這是source自己的協調結果。已知outer/L4/negative PIDs收尾/proc均不存在；沒有額外API或sleep capability probe。

必要 unavailable 對照唯一一輪：從實際最終Python字串抽取，僅exact own-proc-children open注入FileNotFoundError並計Popen；不改source或native作者harness。內coordinator125／外assert0，Popen0、worker_exit=null、children_error非空、drained=false、OWN_CHILDREN_UNAVAILABLE cause。完整inner stdout/stderr於assert前保存，5s inner/10s outer bounded，均未timeout；執行腳本、抽出原字串、注入派生字串、argv/PID/clock/runtime均保在本目錄。這是新controller原件，不補稱原作者有完整inner stream。

helper/test、三readonly regions、37原封件、18native/index/tree以及root84/main/candidate HEAD全部前後exact；TMPDIR空。pins-before/after、proof-summary與manifest給逐件核對。原Cloud兩RED/超run/誤名及原local14PASS未變、不歸因環境。沒有重跑card/rescue或額外probe。

原result.json的raw_footer_lines欄位為空，是controller只辨TAP #前綴，實際raw為Node spec ℹ前綴；保原result不覆，metadata-parser-note及proof-summary從同一原流正確分出14/1，未重跑。

僅本機proof交付，不自簽source接受、fullK/S2/native/formal。root沿原05a做最後窄審。
