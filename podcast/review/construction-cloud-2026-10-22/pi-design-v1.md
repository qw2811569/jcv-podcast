# Pi — R2 封閉協定設計複核

## 結論：REVISE

僅審設計，不是 engineering/native Done。O1 非載入讀取、T1 單副作用拆分及 fail-closed 方向可實作；不須新增通用 runner/session/wrapper，也不須改 SOURCE/28、Capture schema、Permit 或 owner activation 裁示。但 v1 尚未封閉 **commit → fresh restore 的 reference 生命週期與相應 root 動作表**。這直接決定 fresh restore 能否既通過正例，又不把已失去的原 holder 偽裝成仍受 custody，應先補協定再施工。

這是同 OpenAI 角色的 source 複核，不是跨 family 接受。未執行命令、測試、native 探測或部署。

## 讀取範圍與版本

已先完整讀 `packet/R2-protocol.md`、`packet/original-work-order.md`、`packet/owner-decision.json`，再讀四份 source。以下路徑均相對本次 `pi-design/`；接點用確切 symbol，不虛報行號。

- 協定 SHA256：`910684e1f4332fca274c6ba4011e728fc65507f0e376e0c5a29bd9487ae1ef88`
- 原工單 SHA256：`3609664305dbabaef54edf82edbb2e73f8e38a05925c2f348e1e0c20dff0ffd4`
- owner 裁示 SHA256：`bb34258f2b39f362bb38c3512ba29ae33c128f2b638461831fd173e38a241b4f`
- `packet/native_adapter.py`：`55c90e89abe30c79562b7da25419c50f0e0b3a760e3b079964e18cbf71a2b145`
- `packet/native_capture.py`：`cd84a057833be605c2bb91a9ef692d5a360035dd5790185f0841c338a0f2fe05`
- `packet/native_systemd.py`：`6753dd690e22e6655ebc67d8d6ef083c864f8cf10fe2f9027e23eb79bba8a0c7`
- `packet/native_transaction.py`：`60f471e80c6953feaf2178c1a9b45c1422c9f902783b5989b073494d6bba75cf`

## Critical — C1：fresh restore 的原 holder 與授權動作尚未封閉

**協定項：固定順序 1、3、4、5；原 reference custody；驗證及 Done。**

v1 將 guard references 從同一 `plan.before` 派生，並在 guard-close 前逐個 release；新 unit 又須由其原 holder 在 restore-file barrier 後單次 Unref。它沒有明定成功 commit 時新 unit 的 reference 是否仍存活、由誰持有，以及 fresh restore 如何取得可合法釋放的 reference。

現有 source 明確顯示這不是單純把複合函式拆開就會成立：

- `native_adapter.NativeSession.execute` 最後執行 `guard-close`；`host_session(..., operation='restore')` 建立全新的 collector/backend。
- `native_transaction.mutate('guard-close')` 呼叫 `_close_references`，釋放當時全部 holder。
- `_acquire_active_references` 只遍歷輸入 Capture 的 active timers；若依 v1 固定使用原 `plan.before`，原 missing deadline 不在其中。
- `_reference_open_history` 在 committed release 後不再含該 unit；`_restore_spec` 的 retire 分支卻要求該 unit 仍有 open reference。
- `restore_lease` 只建立新 producer lease，不接回 reference holder；新 backend 的 `_unit_references` 是空的。
- `native_systemd._reference_child` 的 parent EOF／死亡會關閉原 bus；持有的 reference 不會因 WAL 中仍有 ready proof 而存活。

**須補一份有限狀態／動作表，明定：**

1. apply 成功尾端，哪些 holder 必須完成 release、哪些（若有）仍存活，以及 parent/control/source FD 的實際持有者。
2. fresh restore 的前置狀態及 reference-acquire 動作從哪份 immutable committed history 派生；新 unit 不得因原 baseline missing 而漏列。
3. 若允許在「前次已受證正常 release」之後，用獨立 restore Permit 取得新的 restore-owned reference，須明定其新 intent、creation/activation cause、單次 RefUnit、current sealed properties 與新 witness；它不是前次 holder 的延續。**原 FD 丟失、未受證 disconnect 或 unknown partial 不可走此路補取。**若不允許新取得，就須證明既有封閉架構如何跨 fresh restore 保持同一原 holder；不能用歷史 JSON 代替活 FD，也不能另加 wrapper 偷渡。
4. root 對此完整 apply/restore action 表獨立驗證；fresh restore 必須有完整正例，而非只驗同 process `_recover`。

以上可在既有能力邊界內作有限補充；本評審不替 owner 選擇新的 custody authority。

## Important — 實作前應固定的協定解釋與 source 接點

### I1：root closed action 與每個 ref 單獨 WAL

**協定項：固定順序 1–5、每個 primitive 的共同流程。**

- root 接點：`native_adapter.closed_actions`、`NativeSession.execute`、`_replay`、`_restore_history`／`_finish_restore`。
- backend 接點：`native_transaction._SPECIAL`、`_RESTORE_KINDS`、`actions`、`intent`、`step`、`mutate`、`predict`、`undo_actions`、`_reference_open_history`、`_load_native_witnesses`。

現有 root 只比較正常 actions，guard/尾段由固定 tuple 包住；`_replay` 未獨立限定每個 intent 的 action/unit/cause 是否就是 root 預期下一步。不能僅擴充 backend allowlist，再讓 root 無條件相信 backend 回傳的子步驟。

請在封閉表明定 reference-acquire 的適用 unit、已有 guard reference 的處理與零 reference 情況。現有 `_reference_payload` 僅接受限定 timer，`_hold_reference` 拒絕同一 unit 重複 holder；因此不能把「每次 unit-file 後 acquire」含糊實作成對所有 fragment 一律重取。排序按 unit 名，不能依 backend 臨場 discovery 決定權限。

`_acquire_active_references`／`_close_references` 不得再在單一 mutation 內送多個 Ref/Unref。每個固定 Ref/Unref 都要自己的 intent、完整 before/after Boundary、typed prediction、outcome/checkpoint；空 Capture effect 也不能省略該副作用 WAL。唯讀 `check`、GetUnit、typed Get、GetNameOwner 不須遞迴 journal。

### I2：真正非載入 owner reader

**協定項：Capture 共同形狀 O1；原工單 1。**

- `native_capture._RealReader._units` 現在是 name-based `systemctl show`，另讀一次 Environment。
- `native_systemd._show`、`_environment`、`_unit_load_show` 同樣仍以名稱 show；`_SDBus`／`_ManagerBus` 是 typed owner-bus 讀取的既有擴充接點。

O1 必須涵蓋實際 consumer 與 helper 的讀取路徑，不可只換 collector，或 GetUnit 後又回名稱 show。root 必須使用 configured nonzero owner 的原 source-sealed child，不讀 root user bus。保留兩次完整 sample/audit、configured/loaded/transient/unit-file discovery、Environment 的嚴格型別與 pins 驗證。

MainPID 原生為 `u`，零 timestamp canonical 為空字串；timer/service 真正不適用欄位才可作原規定投影。inactive service 的 Result、InvocationID 不得清空。此處是 getter 修正，不是要求對每次唯讀 query 新增 WAL。

### I3：file ABSENT／manager loaded 與獨立 file outcome

**協定項：固定順序 2、3；Capture 與 projector 共同形狀。**

- 拆分接點：`native_transaction._unit_spec`／`_unit_scope`／`_unit`／`_unit_projection`；`_restore_spec`／`_restore_scope`／`_restore_native`／`_restore_unit_projection`。
- 形狀接點：`native_capture._row`、`_RealReader._units`／`read`；`native_transaction._catalog_presentations`、`_write_bytes_effect`、`predict`、`_file_restore_projection`。

目前 `_unit` 把 file CAS、`run_unit_load`、額外 `_hold_reference` 混在一起；restore 則把 file CAS、drop reference、RetireUnit 混在一起。新 file-only outcome 不得先推定 loaded；單 RefUnit 自行 load+hold，不能再保留 Load/Ref/Unref 整包。

restore-file 後 cached FragmentPath 仍須保留，reader 必須按實際 `_row` 增列 named ABSENT，不能沿用不存在的舊 file row。catalog、snapshot.units、aliases 與 receipt hash/entries 必須一致。GC 後才依 immutable original catalog 恢復 explicit ABSENT／omission 形狀。現有 `predict` 的 ABSENT 分支偏向 restore 時直接套 original shape，需區分這兩個中間態；不能提前刪掉 cached path 的 ABSENT presentation 來通關。

### I4：original holder、當前 properties 與 GC cause

**協定項：原 reference custody 全節；固定順序 3、4。**

- `native_systemd.UnitReference._identity`／`check`／`close`、`_reference_child`／`_reference_command`／`_reference_acquire`。
- `native_transaction._reference_ready`／`_reference_release`、`_check_references`／`_drop_reference`、`_retire_activation`／`_activation_events`。

現有 witness 有 child/control/source 身分，但未綁原 bus FD/socket、unique sender、manager owner epoch 及 unit object path；`check` 也沒有完整 unit/reference 唯讀驗證。應增窄 typed witness，不能塞進 Capture 改 schema。

release 的 before properties 必須來自當前 sealed expected，ready/acquisition properties 只作身分及歷史證據，不能覆蓋已驗 Start/Stop/Reload。新 unit 的單次 own Unref 之前應已安裝對正確 sender/epoch/path 的 UnitRemoved 監聽，之後取得精確 UnitRemoved 與兩次非載入 NoSuchUnit。creation file/ref cause，以及確實發生過的 activation Start/Stop 原件須綁 immutable history；未 activation 情況也須有封閉分支，不能自造 Start/Stop。

foreign ref 仍在、未 GC、epoch/FD 丟失或缺證一律 HELD，不釋 foreign refs。HELD 是權限／結果狀態，不等於保證 child 死亡後原生 reference 仍物理存活；disconnect 的隱含 own-ref 釋放也不能冒充已受證 release。

### I5：unknown partial、HELD prefix 與 fresh restore 的 checkpoint

**協定項：每個 primitive 共同流程；驗證及 Done；原工單 5。**

- `native_transaction.step`、`recover`、`_verified_history`、`_seal_native_witness`、`_freeze_reference_prefixes`。
- `native_adapter.NativeSession._replay`、`execute`／`_recover`。

mutation 前 INTENT 無法取得獨立 outcome 時，必須留 pending/ambiguous，不重送、不 fresh-adopt、不自動釋 ref。已有可靠 file-only proof、但 full after 發現 foreign drift 時，只保留該 file effect，不採用其它 fresh 欄位。

目前 `step` 的 after-boundary failure 會附 outcome 寫 HELD，卻不更新 checkpoint；`_verified_history` 又強制 replay 結果等於 checkpoint。因此要明確區分「root 當場 zero-I/O replay 已驗 prefix」、「可載入的 durable prefix」與「可繼續 restore 的完整 committed history」，不能以第一項冒稱後兩項。實作應維持 WAL/outcome/checkpoint 的指定提交順序；outcome 已 durable 但 checkpoint 中斷仍不得重送 mutation。

owner activation 裁示保持不變：`derive_restore_target` 只能由 immutable baseline 加已驗 owned activation undo history 推導；不得用 fresh manager 值當 restore target，也不得恢復成不容許受證新 activation 的舊終態比較。

## 原生 ABA 能力界線

接受協定已明說的限制：foreign reference 短暫加入又撤離，可能沒有可監聽 signal。當次 Refs/typed reads、原 sender/FD/manager epoch、UnitRemoved 與兩次 NoSuchUnit，只能證明相應觀察及受證 own 動作，**不能證明整段時間連續排除不可觀察的 foreign-ref ABA**。不得把「未見 signal」寫成「從未發生」；若驗收另要求這種強保證，應保留確切 native blocker，不能改 SOURCE28、鬆 schema 或製造證明。

## 建議主責驗收

worker 無 shell，以下均未執行。

1. 先補 C1 與 I1 的封閉表，root/Pi 重審；保留同版真跨 family 接受要求。
2. 在獲授權開發 checkout 執行 `git diff --check`；使用專案既有測試入口，重跑同 source canonical22、typed7、prototype79、全 source36/pins，以及新增 consumer/backend/helper 正反例。確認實際收集案例數，不能以零測試通過代驗收。
3. 原 foreign-runtime 注入點：first file outcome durable、`rootReplayedHeldPrefix == true`、後續 LoadUnit/RefUnit/UnrefUnit 呼叫數皆零、foreign bytes/inode exact。
4. 每個 guard ref、file→Ref、restore-file→Unref、release→guard-close 的 drift/expiry/lostFD、Result/InvocationID/LastTrigger、missing/tampered witness、unknown partial 與 durability cutpoint；逐筆核 WAL 與原 FD，不只比 token。
5. 真走完整 execute→commit→fresh restore，驗原 inode/ABSENT、owner-derived activation、root closed action 拒絕插入/重排/重複/換 unit/cause、zero-I/O prediction，以及 C1 選定的 holder 生命週期。
6. 另由主責在授權 root 私有 UUID native 環境驗 owner bus/type、MainPID `u`、zero timestamps、單 Ref/單 Unref、UnitRemoved/GC、foreign refs 與 cleanup。mock 只能算元件證據；不得操作 staging/formal 充當本輪測試。

**缺什麼：**packet 未含測試檔、測試入口清單、native CLI／fixture provisioning 指令與原 canonical SOURCE28 實體；因此無法誠實提供上述 suites／root UUID 的可直接執行精確命令，或驗證既有測試數與 native 型別／bus 能力。請主責提供實際命令及同 source 收據；本輪不讀清單外檔、不推測命令，不代簽 Friday 合入、CI、P2、D1/D2/D3 或正式授權。
