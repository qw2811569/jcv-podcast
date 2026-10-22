# R2 續作：B1/B2 原 consumer 缺陷修正

本人 2026-10-22 最新指示「你怎麼自行中斷作業」：原續作要求仍有效。主責不得把單包輪次額度當整體停工指示；先前退件與測試原件保持。此次承接兩個已有明確反例的實作缺陷，不重開 native 設計、不包 wrapper 或改驗收契約。

- Owner：Claude 同一 Anthropic Cloud session `session_014ssXXWA8Muu1wDgc3uyMPS` 實作；Codex 主責跑原 consumer 反例與驗收；Pi 依原 launcher 審 exact diff、spec compliance、task quality。
- Base：`0c7d58c07ea75bfc1a77426a7c0bba9a8ca55200`（production 等於 `eaea2bf`）。Cloud 分支 `claude/p3-r2-b1b2-uz7ct5`；本機只整合隔離 WIP 分支 `p3/b3-r2-completion-20261022`。
- Ownership：production 僅 `scripts/friday-operator/native_adapter.py`、`native_transaction.py`、`native_systemd.py`；該目錄必要 `test_native_*.py`；交付報告 `podcast/review/construction-cloud-2026-10-22/B1-B2-report.md`。你不是唯一作業者，不回復別人的編輯，不改外部 checkout。
- Binding：原 v2／v2.1、完整 Capture／Permit／SOURCE28、原 baseline、原 FD/inode custody、owner activation 裁示保持。不得改 native_capture／native_trust／native_entry、manifest pins、workflow、nativeAllowed/formal 或正式 writer；不啟停 VM。

B1：從 root 的 frozen plan、當前 expected Capture、root 已接受的本 leg prefix 及已驗 immutable restore history，獨立核對「真正會執行」的 referenceSpec，必須在第一個對應 Ref/Unref 前拒絕 backend 自洽但錯誤的 unit、operation selection、leg、acquire pairing、GC、source binding、causes。不可呼叫 backend `_reference_spec` 作為 root 授權 oracle。apply G 明綁 guard-acquire、N 明綁 file outcome；release 明綁 own acquire；restore action.causes/leg 與有效 spec／選定 acquire 一致。沿既有 `_Boundary.check_intent`／closed table 接點，不建第二套 parser／framework。凍結 ancestry，pure prediction/replay 仍零 I/O。

B2：`native_systemd._reference_release` 最後 manager drain/ListJobs 可能耗盡期限，`bus.unref(unit)` 緊前重新 `_deadline_check`；保留單次 Unref、未知 partial 不重送。正例維持原行為。

原件全部在 base 可讀：`r2-completion-20261022/pi-T1-final/pi-review.md` §2 B1/B2、`T1-final-pi-counterexamples.py/json`、`T1-final-receipt.json`、`root-R2-v2.1-addendum.md`。後者六套各25/31/29/22/22/110 exit0、0skip，但原反例仍 RED，不能借綠數量代驗收。

驗收命令（完整 checkout、核定非零 owner；無 native user-manager 副作用）：`sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin /usr/bin/python3 -I -B <checkout>/scripts/friday-operator/test_native_adapter.py`；同入口跑 transaction、typed_restore_canonical、unit_reference 的 PureTests。Cloud 自己環境缺 Node／user manager 要如實回報，不安裝或以 root 結果冒 owner 結果。

必要負例：實際 NativeSession/backend 經 durable INTENT，保持 action/digest 合法，只一致改 backend spec 的各 binding，錯誤 Ref/Unref calls 必須為0；相同 consumer execute/restore/recover，apply G/N 與 fresh／same restore 皆有正例。helper 最後 jobs/drain 跨 deadline 要 AUTHORITY_EXPIRED 且 Unref0；加 GC 與 non-GC 兩支。不可只測新 validator 或硬塞成功 outcome。保留原 foreign-runtime file outcome durable、root HELD prefix replay、zero-I/O、foreign bytes/inode、原 activation/ABSENT/custody。

Done：原兩個 RED 在相同注入點轉綠，covering tests 完成、來源 before/after exact；Pi 審 exact diff 清楚接受窄 source，主責才依既有流程考慮 pins。全 native C1／PROPS12／loaded Environment／approved baseline 是後續獨立 gate，不得借本包消失。

失敗／回滾：回收確切 log／source／first side effect，修正根因；不提高權限、不弱化負例、不吞拒絕、不無限重試。不把元件失敗當整體授權撤回，主責持續處理下一個明確問題。main 保持 `0fc991e`，本包只推 WIP；不能驗收的 commit 不合 main/M2。交付 exact SHA/tree、changed paths、命令／exit/count/skip、測不到之處。
