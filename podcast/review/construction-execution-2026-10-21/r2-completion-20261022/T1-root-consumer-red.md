# T1 新增的兩個實際 consumer RED

來源為未接受 WIP `0bd04633795efddc17c91c5797e2ff1ad27f27ea`。兩次都用既有 typed canonical fixture 的實際 `NativeSession.execute`／`NativeBackend`，真 Git／FS／FD／WAL，manager 明示 SYNTHETIC；不是直接呼叫 cursor API。owner 1001／1002、groups=[]、`python3 -I -B`。沒有正式或 VM 操作。

1. **sealed INTENT beforeSubject 被換掉。** 原 backend 先 durable append 合法 `guard-acquire` INTENT，測試只竄改返回物件的 beforeSubject，action／kind／sequence 不動。root 新 hook 沒有拒絕；實際先送 RefUnit 到既有 recording-preflight timer，之後 `predict` 才因 OUTCOME_BINDING_INVALID 拒絕，最後因 WAL_AMBIGUOUS_INTENT 保持 HELD。`zeroManagerMutation=false`、exit1，source-before/after exact。[原件](T1-intent-tamper.json)、[可重跑 probe](T1-intent-tamper-probe.py)。這證明不是單純 fixture 的空 table 問題。
2. **原 R2 file CAS 注入點仍 RED。** new unit file CAS 後注入 unrelated runtime bytes；第一個 file outcome 已 durable、root independently replayed HELD prefix、zero-I/O prediction16，但仍送 LoadUnit／RefUnit，`nextManagerMutationStopped=false`、exit1；foreign bytes 保留。[原件](T1-first-unit-boundary.json)、[probe](T1-first-unit-boundary-probe.py)。只把 root replay 探針的 result 參數位置適配新 `_replay`；原 `initial-unit-boundary` 檔未覆寫。

這兩項已用官方 cloud followup 送至同一 Claude session，沒有新開施工包或增加修正額度。[派送](T1-fix-root-red-submit.json)。最終修正版需在同注入點真正 RED→GREEN；不能只新增 direct-API 測試或用舊版綠燈代簽。
