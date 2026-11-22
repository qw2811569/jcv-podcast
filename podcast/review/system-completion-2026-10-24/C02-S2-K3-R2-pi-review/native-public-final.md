**裁定：INCOMPLETE，尚不簽 `SOURCE_CHILD_START_GUARD_ACCEPTED`。**

一次四案 harness **4/4 PASS**：
- 原 L4 同形 wrapper／descendant：記錄真正 owned PGID，subreaper 回收後實測 `processGroupAlive(PGID)===false`。
- accepted／candidate 真 legacy 正常行為一致。
- G6 在自己的350ms界線內快速 reject 原 ENOENT。
- S2 真 owned-FD cleanup：EBADF、原 error identity、groupgone、inheritedFD可用。

**必要修正收斂為三個 test hunks：**
1. 原 L4 改驗同一 owned PGID strictgone；另一個 terminal child不能替代。
2. writer kill後第二次 close等待及finally都加deadline。
3. G6兩模式各加自己的350ms bounded race。

未發現合作 guard／FD ownership範圍內必須追加的 helper source修正；不擴充惡意hook平台需求。但外部probe成功不能抹掉原測試缺項，也不推翻Cloud rescue RED。

報告：
`podcast/review/system-completion-2026-10-24/C02-S2-K3-R2-pi-review/report.md`

兩source、兩HEAD及必要原件pins保持exact；未重跑三suite、未改產品。
