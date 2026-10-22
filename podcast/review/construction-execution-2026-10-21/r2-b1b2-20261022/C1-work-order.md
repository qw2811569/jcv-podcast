# C1：落實本人批准的「尚未載入」canonical 標記

本人裁示 `B3-MANAGER-ABSENCE-20261022`：設定檔寫好、系統尚未讀入時，記成「尚未載入」並繼續下一步；每步照常檢查，驗證通過才算完成。完整原話見 owner-decision-manager-absence.json；這不是假定默許。原 SOURCE28、Capture schema、Permit、immutable baseline、原 FD/inode 與既有 activation 裁示均不變。

Owner：同一 Claude Anthropic Cloud 實作；root 取得真 diff／實跑 consumer 與原生原件，Pi 依既有 launcher 審查。你不是唯一作業者，不回復別人的變更、不改外部 checkout。

先完成正在跑的 B1/B2／E1 covering run，保存原始結果並 commit/push final source、tests、report。**不要在這輪測試中途改其 production bytes。** 再從該最終 SHA 開獨立分支 `claude/p3-r2-c1-absence-uz7ct5` 做本包；原 B1/B2 分支 final SHA 留存可審。若有真正 source 失敗先修根因並保留原件，不跳過它。

本包 production ownership：native_systemd.py、native_capture.py；只有新標記與 root/predictor 共同形狀明確影響的必要接點才改 native_adapter.py／native_transaction.py。必要 test_native_*.py 與 C1-absence-report.md。禁止改 SOURCE.json／source28、native_entry.py／native_trust.py、manifest pins、workflow、nativeAllowed/formal／正式 writer；不啟停 VM。

最小實作義務：新 N file-only CAS 完成後，原 owner／manager epoch 的精確 GetUnit NoSuchUnit 可對映到已批准 baseline 中相同 missing row，明示這是 canonical absence sentinel，不能稱十二欄出自本次 Properties.Get。實際檔案 inventory／已批准 unit bytes／該步預測與 observation 維持相符；Ref 仍為下一筆獨立 primitive，每一步完整 before/after Boundary、原 Permit／custody、durable outcome/checkpoint 皆保留。不以事先 Ref、載入式 getter、忽略欄位或改 baseline 解套。

將這個表示與原 named ABSENT／cached FragmentPath projector 同形；保留原 after-file 外來 runtime 注入零下一個 manager mutation、root HELD prefix replay。實讀 NoSuchUnit 的窄 witness 與 canonical sentinel 必須分清，不造 native property。只准已批准新 N 的合法過渡切點；其他 unexpected known-fragment not-loaded／錯 name/path/epoch/source／不是原 missing baseline／不符本步 file CAS 仍拒絕。loaded Environment 缺席仍 coverage 不足，不能從 disk pins 補。

必要驗收：實際 observer→Reader→Capture/phase→root Boundary consumer，證 file-only afterBoundary 正常通過後才單 Ref；wrong unit／missing witness／foreign drift／unexpected known fragment 不會因此放行；loaded typed row 原樣；held not-found stub 與 cached FragmentPath/ABSENT／GC 路徑維持。保留B1/B2授權與期限反例、fresh/same restore、inode/activation/zero-I/O。mock manager 明標 synthetic，不能冒 native positive。

先交一份精確設計／接線報告（可隨第一個小 commit），列 raw NoSuch witness 如何綁 root 核准的 phase／unit／file 與原 Capture sentinel。繼續具體實作與 consumer 測例，不另開通用 framework。root/Pi 審真差分；完整 baseline／PROPS12／loaded pins 的真實相容性照原 gate 補證，未觀察不可推為壞掉。交付 exact SHA/tree、scope、命令/exit/count/skip、可重現的剩餘問題，不能只交一份 blocker 報告即停掉已授權可修部分。
