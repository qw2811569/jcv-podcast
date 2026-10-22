繼續既有 independent Claude Cloud reviewer 身分，請做窄 source 審核，不做 implementation。

作者交付 origin/claude/p3-r2-c1-absence-uz7ct5 @ 5e0b93f6ca98b266c6a1c33b759ca1b85131a89e。審查 exact 3daa37a..5e0b93f 的四 production/test 差分與 F5 報告，不重審已接受 F1–F4。Root 分支 origin/p3/b3-r2-completion-20261022 @ f82eb2b6361756b880fb0b5db7574377dbcf74a3 已有你 a871f76 的設計接受與 Root 採用 C1–C4 的全文。

先讀 root 分支：
- podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/F5-staging-service-prep-work-order.md
- 同目錄 F5-design-consolidation-C1-C4.md
- 同目錄 pi-staging-service-reference-design/review.md
- 你原 independent-F5-design-review.md。

再讀作者 checkpoint 的 native_systemd.py、native_trust.py、test_native_unit_reference.py、test_native_trust.py 及 podcast/review/construction-cloud-2026-10-22/F5-staging-service-prep-report.md／raw/f5-staging-service-prep。重點是實際 consumer 路徑、first Ref 前完整拒絕、opaque handle 與 lost/held 不混淆、Ref/Unref 同 connection/epoch/deadline、signals fresh serial、close 最後 boundary、C1–C4 是否真正落實、全域 _validate_ref 是否先拒 prep namespace、release index 比較 last accepted baseline 且先 durable 後採用、固定 v1 parser 是否在既有真 template/drop-in 格式上可達。

對作者自述或純 mock 測試保持獨立。需要時可做小型 portable counterexample；不跑 22 分鐘 matrix，不操作 VM/systemd manager/CI/metadata，不修改 source/pins/coverage/SOURCE28，不加 wrapper/新 CLI。缺 native 證據本身屬 pending，不因 pending 否決 source；找到具體 source/契約衝突則 REVISE 並附同點反例或清楚可重現路徑。

另請順手審 root 新增的 .github/workflows/friday-operator-ci.yml（SHA 3b98303e8c2814bd7878f2827b420fe3b65878d00f73364347b10d84805f6bcc），Pi 已 source ACCEPT；檢查固定 nonloading bus read/cgroup/source read witness，不能將尚未跑真 job 當已 loaded50。workflow 不修改其他 job/guest/controller/VM。

交付只限 podcast/review/construction-cloud-2026-10-22/independent-F5-source-review.md 與其 -seal.json；用明確 ACCEPT_NARROW_F5_SOURCE / REVISE 和 CI_WORKFLOW_ACCEPT / REVISE 分開判定。註明 exact subject/source/diff SHA、實讀範圍／測試與未驗項；不自稱 native、operator-release、CI 或部署完成。請 commit/push 回你原 review 分支，保留原件。不要 cherry-pick 作者 implementation 進你的 source；可用 detached read/worktree/temp snapshot 審查，避免之後 merge 重複或衝突。你並非唯一工作者，不回退別人的改動。
