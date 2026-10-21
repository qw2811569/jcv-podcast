# T1 原件複審 — REJECT，僅封存未接受的差分

來源：`20693dc53b05d133947a71045e8103b8f04deb6b` + `T1.diff`；真 Codex Cloud `task_e_6ad8f89480248323a890ecc7e518d8e0`。四檔 ownership 符合，沒有改 SOURCE28、manifest、trust、entry 或部署。以下判斷不以 Cloud 的 UID0 環境拒絕代替本機產品驗證。

1. **實際回歸。** root 依原 owner `setpriv --clear-groups` 執行：adapter25、transaction31 過，canonical22 有 **21 errors**，全部在第一個合法 step 被 `CLOSED_ACTION_SEQUENCE_INVALID` 拒絕。`_Boundary(session)` 未帶 table，但 production restore／recovery 仍使用這條建構；新 `check_intent` 無條件要求 table，因此 fresh restore 也無法成立。不能把這組產品錯誤歸給 UID0。
2. **D1 僅部分，而且負例沒有走 consumer。** 新增測試直接呼叫 `_Boundary` API，沒有讓實際 `NativeBackend.step` 收到竄改後的 action，不能證零 mutation。hook 未核 transaction、beforeSubject、sealed digest；`getattr` 缺 hook 時直接繞過。restore 仍由 backend 選 action，root 未先派完整表。
3. **R2 原工單主要內容未實作。** guard Ref／Unref 仍為 loop，unit CAS 後仍複合 Load／Ref，retire 仍複合；holder 原 bus／epoch／witness、file ABSENT/cached fragment、單步 release/GC、COMMITTED→fresh restore 與各 cutpoint 均缺。Cloud 報告也明列未完成；不以本包的 green25/31 簽 R2。

原件：[root receipt](T1-root-first-receipt.json)、[canonical raw log](T1-root-first-test_native_restore_canonical.py.log)、[完整 Cloud diff](T1.diff)。全部 source-before/after exact、0 skip。

Claude 對 O1 修正版的獨立審核仍是 REVISE；C1/C2/C3/C4/C5/C6 保留。其 N/H/L 建議把部分 LoadUnit 分類為 getter，**未獲接受**：原工單明訂非載入 reader，不因原 reader 的 load-on-read 行為就默許新 manager 副作用。SOURCE28、coverage 或 baseline 均不得偷改。本機唯讀 GetUnit 顯示 deadline service 未 loaded，只是開發機快照，尚未觀察真正批准的 release baseline；不能由此推稱正式 baseline 壞掉。

本包只剩一次定點修正額度；由已授權的真 Claude Cloud 接續，保持同一 T1 交付範圍。若仍不能成立，保存精確 blocker，依原有界工單封存，不再追加 wrapper 或同題重派。原 T1 差分只推 WIP review branch，不合 main/M2、不觸發新 CI、不部署。
