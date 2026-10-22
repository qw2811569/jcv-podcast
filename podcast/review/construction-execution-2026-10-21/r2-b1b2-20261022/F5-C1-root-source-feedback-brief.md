# C1 WIP 536c8b1e：Root 實碼與 consumer 回饋

Root 已讀完 8163cb3→eaaf6dc 的 native_systemd 差分；同版 portable174 PASS／0skip，六 source 前後相同。五個實際 pre-Unref 語意點（tail jobs、tail Refs、TAIL 後 config、commit 後 config／PropertiesChanged）均真注入、Unref0／HELD／childAlive。這是私有真 kernel FS／inotify／SCM_RIGHTS、synthetic host/bus authority，不是 native 接受。

先將兩項既有規格的實作缺口交原作者，與原三個 coverage mutant 一起窄修；不重開 v3 設計、不改 Capture／Permit／SOURCE28／Boundary，不加 driver／CLI／新 selector。

1. **Ref 前缺 watch 可行性測試。** 已採納的前輪 Pi §3.1 明寫「prepare 階段（Ref 之前）先做一次武裝的可行性測試，隨即關閉」。目前 `_prep_arm_watch` 只在 close 被呼叫。Root 在原 prepare consumer 注入 arm 失敗後，prepare 仍回 HELD、armCalls=0、真 synthetic Ref trace=1；close 才以 PREP_WATCH_GAP／Unref0 拒絕。請在唯一 Ref 前依同 ctx/host/verified provenance 做 bounded feasibility arm／核對／清理，故障在 Ref0 拒，正常 probe 輔助 FD 全關、不把 probe 當持有期 watch 或吞掉 close 真武裝。用同點負例與正常唯一 Ref／Unref驗證。

2. **拒絕分支吞掉 sink failure，沒有明示 pending prefix。** Root 在300筆已收 job＋foreign Ref 的拒絕分支，只讓 HELD journal append 失敗。對外仍僅 `REFERENCE_NOT_OWNED`、state HELD，sinkFailure=1、pendingReceivedEvents=300、無 durable HELD；`_keep_held` 的 `except Exception: pass` 蓋掉存證失敗。已接受 v3/Pi §3/§6 要明列 source/sink gap，不能把 missing record 當完整。請保留真 HELD／Unref0／childAlive、完整原 ledger/cursor，並使 sink failure 明確可見（例如保留原錯誤 chain 的明確例外/診斷），不可丟 pending prefix、改成假 RELEASED、殺 holder 或重新 Ref/Unref。post-Unref 不確定狀態維持 UNKNOWN_PARTIAL。無須改 canonical Capture 或 journal 既定 authority。

原件：`F5-C1-wip-root-gap-probes-corrected.json` 與 `F5-C1-root-gap-probes.py`，helper536c8b1e，source before/after相同。第一次 exploratory JSON 的 refCount=0 是 Root 讀錯 fake bus event tag（實際是 `('reference',unit,True)`），該欄不採；corrected 真實為1。第一次 import 舊 fixture 的setup也因process umask002產生0664而正當拒，沒有進到反例；新的受控 fixture明確umask022，未chmod任何真開發檔。

舊第六次 ListJobs 在 v3 已是 Unref 後（Root trace `unrefs_at_injection=1`），原 ordinal 輸出不能冒 pre-Unref regression，也不能冒同點GREEN。Root `F5-C1-root-semantic-probe.py` 明確用相同操作語意定位，五點皆在 mutation前。請保留原負證與trace，不靠讀取數消失或fixture介面TypeError當修通。

Pi source 審與獨立 Claude 審接續同 WIP；你不中斷目前工作、先保留三個新測試與mutation結果，併上以上最小修正再交小checkpoint。長 matrix／pin／CI／VM仍由Root在source接受後安排。


--- ROOT ACTUAL RECEIPT ---
{
  "at": "2026-10-22T07:52:52.931170+00:00",
  "sourceBefore": "536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab",
  "sourceAfter": "536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab",
  "sourceStable": true,
  "scope": "actual prep protocol; synthetic host/bus and kernel/journal faults",
  "actualManagerCalls": 0,
  "nativeAccepted": false,
  "results": [
    {
      "case": "watch_unavailable_before_prepare",
      "prepareError": null,
      "armAttemptsBeforeRefReturned": 0,
      "refCount": 1,
      "unrefCount": 0,
      "closeError": "PREP_WATCH_GAP",
      "state": "HELD_REQUIRES_OWNER"
    },
    {
      "case": "journal_failure_during_refused_close",
      "errorReturned": "REFERENCE_NOT_OWNED",
      "sinkFailures": 1,
      "pendingReceivedEvents": 300,
      "state": "HELD_REQUIRES_OWNER",
      "unrefCount": 0,
      "childAlive": true,
      "durableStages": [
        "INTENT",
        "REF_ATTEMPTED",
        "READY",
        "CLOSE_INTENT"
      ]
    }
  ]
}
