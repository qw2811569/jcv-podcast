請沿原 independent Claude Cloud 身分，分開審兩個窄 source 差分：G1_SOURCE_ACCEPT / REVISE，以及 ACCEPT_NARROW_F6_SOURCE / REVISE。F5 正依你 d07eecf 及 Pi 399f045c 的完整REVISE修正中；本輪不要重審舊 F5，等 corrected checkpoint 再收其窄差分。作者不得當自己的審核。

Root 遠端施工分支已推 `515707039bbd23e1c0c03eb159226b028fb2c0aa`。G1 exact `ece8701..6f543f2` 的兩份 workflows、scripts/ci/p3-checkout-witness.py／其test、native_trust._verify_ci checkout binding＋M1_FAST_SHA256及G1tests；F6 exact `5e0b93f..b4c8b9f` 只有 native_capture.py/test_native_capture.py。Root整合點的各該source與上述提交相同，F5其餘變更不在本輪簽字內。

G1 先讀同 root 分支 podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/G1-CI-checkout-work-order.md／preparation.json／root-tests.json，再讀exactdiff及真consumer。原施工C1明文要求「PR merge ref SHA不同時以明確tree對應，不要求錯誤的SHA字面相同」；目前G1保留Actions default PR merge checkout，四job只最後追加唯讀完整tree witness；M1全部原fastbody是exact prefix，新完整body SHA繼續精確固定，tests/命令/timeouts/negative不刪。

特別核：原生job.check_run_id值而非猜job ID，Root未來用真API check_run_url對映，若值不同現gate拒絕不能偷改；run/attempt/job/source事件head與actual HEAD/parents/tree、每個真檔案mode/type/blob/bytes/SHA/上下界/FD讀回與seal、完整rows/log/context綁定。GitHub官方 job context https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context 。read-only script不fetch/API/sudo/VM，不是B3 driver。

F6 先讀已接受proc設計 pi-CI-budget-proc-design/review.md、Root euid0 native-proc-self-audit-root-probe.json、作者F6-proc-fd-lifetime-report.md，並追原SOURCE28 collector。重點固定StreamingProcPath生命週期，self/RO/RW/foreign FD/PID reuse/owned lease/early stop/error不洩漏；PID根列舉synthetic要如實。沒有self/FD skip、NativeBackend型態偽裝或吞FD_RACE。Root現已獨立owner跑capture56/portable139全PASS、0skip，原件F6-G1-root-components.json在Root稍後同步；不冒整機或NativeSession。

不跑22分鐘matrix，不操作VM/CI/metadata、不修改source/pins/coverage/SOURCE28。可做小型portable反例，發現確切source問題給consumer反例或明確路徑；缺真job/native本身維持pending。source-only ACCEPT不授operator-release/Permit/CI/staging/formal。

交付僅 podcast/review/construction-cloud-2026-10-22/independent-G1-F6-review.md 及 -seal.json，精確SHA/範圍/實讀與實跑/未驗項分開寫，commit/push原review分支。你不是唯一工作者，不回退別人、不cherry-pick implementation進source分支。
