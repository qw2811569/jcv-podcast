# P3 排隊 admission refresh（一次唯讀）

2026-10-23 15:59:34 UTC，具名等待事實是：同repo原生runner API只有 **runner156 `jcv-ci-1-p3`，online、busy=true**，該回應沒有空閒registered runner。忙於哪個job未查、未證；不猜其他任務、owner hold、VM outage或controller auth故障。

- 正確deployed `/home/chenkuichen/.local/share/jcv-ci-control/per-repo-20261017-g1/p3-hold.json` 不存在；control BASE的 `wake-stop.json` 也不存在，沒有reason/timestamp可列。
- 原生service：inactive/dead、MainPID0、Resultsuccess、exit0；最近一輪15:58:06–15:59:02 UTC。timer active/waiting。
- controller receipts只讀最後129090B完整行（≤131072B），範圍15:21:02–15:59:02。只存P3安全狀態／cleanup及指定兩個job的本H demand；其他任務只有計數，未保存ID或身分。
- 最新15:59:02 `p3-runner-active` 的demand包含 manual fast120471084575／run39970356054與auto operator120470049384／run39970058002，head皆為f121923dbff2d12d067d3d3b47c8538159008307；otherDemandCount0只是其他queued demand計數，不證明當前busy runner沒有在跑別的job。
- 既有registered receipt中的cleanup／active資料僅引用原時間，沒有冒充本次fresh guest status。沒有呼叫guest／serial，也沒執行controller入口。
- 同reporunners只有一次原生gh GET，nativeExit0；raw357B，SHA256 `28f3cd0f69a2bcd4d8ae11300da18b2ba5e320135966ffff9fd38b90195fd13a`。

原兩job由既有watcher續讀終局；不wake/register/audit/stop、清鎖／marker、改cfg/metadata、VM操作、source修補、取消／重投。這份只判排隊觀察，不是sourceCI／native／formal接受。
