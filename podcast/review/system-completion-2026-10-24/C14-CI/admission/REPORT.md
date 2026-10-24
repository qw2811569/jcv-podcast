# C14 排隊 admission 唯讀診斷

2026-10-24 00:42:34 UTC，舊 manual fast job120471084575/run39970356054仍queued、runner_id0、head=f121923dbff2d12d067d3d3b47c8538159008307，等待約10小時11分鐘。本repo原生runner API count0，同repo in_progress runs空，queued runs只有上述run；不能稱runner busy或VM outage。

P3 deployed hold不存在；global `/home/chenkuichen/.local/share/jcv-ci-control/wake-stop.json`存在，at=2026-10-23(Fri)17:01:10 UTC、owner=visual-webkit-apply2、oracleSHA=a193635f5c2786378e8aea4004114523879fd2ce1ae2f610eeb0504aa57fa9b7。原JSON另存，未改marker。

controller timer active/waiting；service最後00:42:05 UTC success/exit0，journal顯示00:30起自然輪次可success，但receipt最後更新00:34:48 UTC是held。先前00:22–00:29有gcloud rc1負證；沒有查其stderr，所以不能把它定義為現行auth或VM故障。P3最近有界demand receipt在前日16:15:20 UTC仍含原fast job，這是歷史demand；當下真queued API另外證明需求仍存在。

可確認的等待條件是沒有registered P3 runner及global stop marker與held原件並存；不能僅靠這些宣稱marker是唯一根因。未查guest當下VM/runner service或marker owner任務是否結束，也沒追controller每個success為何未新增receipt。最窄下一範圍：由root核marker owner任務的有效hold與釋放條件，再唯讀核當前installed controller global stop/held路徑；若需修/解除，應在P1 CI controller責任範圍另具名授權及CAS核對，不讓C14 source票清除別人的marker。

本票無wake/register/cancel/clear-lock/VM操作，未改P1 checkout。所有查詢argv、exit、時間、stdout/stderr與hash見evidence.json及各原件；舊CI結果仍是歷史負件，本票沒有dispatch新CI。

Installed controller精確定位：wake.py:119–134及SHA見release-entry-readonly.json。line129 HOLD.exists()即log held/return，位於P3 guarded_demand之前，因此當前marker會阻止全lane demand admission。此marker沒有expiry/reason欄位，沒有自動到期證據。installed controller及per-repo source未見合法release/owner-status入口；--status仍先跑spend且可serial status，不拿來當純唯讀入口。所需外部gate是owner=visual-webkit-apply2核其工作與持有狀態、授權後依原owner release流程處理；本票不自行unlink。

後續更正（root本輪交來的native快照，非此票重新查VM）：shared context revision86/check PASS、SHA f862d58d249724f874a3a7b4113150b1b8c08c6b22819b34a330372a266592aa。CI owner已C3 boot，四READY缺P2而R3退出；HOLD保留原05f0994a…、wake.lock自由、VM fresh RUNNING。新權威交接 /home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-24-visual-gate-apply3.md。本票早前marker/queued/held快照保留原時間，不拿來聲稱後續TERMINATED或目前outage；P3仍不得清HOLD/盲重入，owner exact-review補救另案。
