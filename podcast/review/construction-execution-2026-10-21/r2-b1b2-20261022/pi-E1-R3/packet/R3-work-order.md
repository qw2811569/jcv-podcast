# R3：timer 的實際目標也必須在副作用前綁到 root action

這是原工程目標內已實證的新缺陷，不是新增產品功能或 native framework；不是 B1/B2 diff 新引入，但 whole B3 不能因 B1 窄修通過便遺漏它。root 同版 checkpoint 實際 consumer 反例已 RED，三個 production source SHA 與 B1/B2 報告相同。

Owner：Claude 同一 Cloud 實作；root 同點 RED→GREEN，Pi 原件審查。Ownership：native_adapter.py、native_transaction.py 的既有 before-intent／timer 接點及必要 test_native_*.py／R3-timer-report.md。你不是唯一作業者，不回復他人改動；SOURCE28、Capture/schema、Permit、baseline、原 FD/inode/activation、manifest pins／正式 writer 不變。

實際觸發：保留 root 批准的 action（recording-preflight resume active=True）及合法 sealed digest，讓 backend `_timer_spec` 一致只把 `spec.unit` 改成另一個現行 inactive 的 postclose timer。`step` preflight 仍只比 backend 自己，root `_Boundary.check_intent` 尚不核 timerSpec。production `_timer` 使用 `spec.unit` 送出 StartUnit(postclose)，到完整 after-Boundary 才 FULL_CAPTURE_DRIFT／HELD。root原件：timer-authority-before.json；tier 是真 NativeSession/backend/Git/FS/WAL＋synthetic manager，非 native bus。wrongStartSent=true、sourceStable=true。

修正：沿既有 root hook／closed table，在第一個 timer manager/file mutation 前，從 root 已批准 action、現行 frozen Capture 與 pinned helper 推導真正 target、operation/no-op、source 與必要 file policy／scope；不能只比 backend spec 自己同意，不新增通用 runner/parser。timerSpec.unit 必須等於 action.lane 的固定 unit；noop 不能吞掉必要操作；source/fileOperation/files 不得選到表外副作用。restore-timer 若走同類有效 spec，亦要在 action/history 既定語意內關閉相同實際目標／operation 漏洞，保留原 activation 回退裁示。不是授權額外 Start/Stop。

原注入點必須在錯 StartUnit 前拒絕、該點以後 manager calls=[]；正常 apply/fresh/same restore 保持。測試走真正 consumer/sealed INTENT，不只測 validator；補合法 action＋錯 timerSpec.unit/noop/source/operation 的可達負例，並核 restore 對應接點。原 B1/B2／foreign drift／zero-I/O／inodes/ABSENT保護維持。

先保存 B1/B2/E1 完整結果與獨立 commit；本 R3 另作小 commit，於 C1 已批准表示修正之前或在其分支上清楚獨立。不要在正在跑的 covering suite 中途改 production bytes。以現有明確工程缺陷繼續，不需要本人重複批准一般 bug fix；不藉此放寬 C1/原件/loaded pins gate。回收 exact SHA／test commands/exit/count/skip、原失敗與最終接受界線。
