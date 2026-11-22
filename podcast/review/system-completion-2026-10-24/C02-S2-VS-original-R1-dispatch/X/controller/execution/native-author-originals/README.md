# X original R1 author evidence

This directory preserves the unfiltered native Node 22 raw streams and the exact four-file hashes for three development commands and the single frozen final command.

The frozen final was started exactly once. It became partial: the web-session worker left two race-driver children spinning after their owning test cases had already printed PASS, and the focused process did not terminate. The parent was terminated after more than ten minutes; `final/exit-code.txt` is therefore `1`. Per the work order, the final was not rerun and no production, test, expected, or fixture byte was changed afterward.

`dev-2` preserves the earlier full-suite RED (126 pass, 1 fail) caused by the old test double invoking `onSpawn` outside `startGuard`. `dev-3` proves the corrected K3 start/PID test and the new per-target adoption fence test (2/2 pass). This is not a claim that the final acceptance gate passed.
