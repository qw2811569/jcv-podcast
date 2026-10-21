# R2 封閉協定 v1 — 供本輪施工審核

Base cc910b8；沿 R2-remaining-work-order，不改 SOURCE/28、Capture schema、Permit、immutable original baseline 或 owner activation 裁示。O1 只補非載入 owner 讀取；T1 按下列固定 primitive 做最小拆分，不再新增通用 runner/session/wrapper。

## 固定 primitive 與動作順序

1. guard-acquire 僅 acquire 已核 producer flock；由 root/ backend 同一 plan.before 派生依 unit 名排序的 guard-reference-acquire，每一動作只一個 RefUnit；不把整個 reference loop 包在 acquire。
2. unit-file action 僅一個已批准 unit fragment CAS。該完整 after Capture 的 unitProperties 可以仍為 MISSING；獨立 durable outcome/checkpoint 完成才進入 unit-reference-acquire。後者使用同一原 owner connection 的單一 RefUnit；對原 missing unit，RefUnit 自行 load+hold，不先 LoadUnit，也不呼叫第二次 RefUnit。
3. restore-unit-file CAS 只把該 transaction 的 after image 還回 original inode/ABSENT；unit 仍由同一 holder 引用，cached FragmentPath 可指向已無檔案。完成該 outcome/barrier 才做 restore-reference-release，只在原 connection 送一次 UnrefUnit，對新 unit 必須收到精確 UnitRemoved 及兩次 GetUnit NoSuchUnit；不得再跑原 RetireUnit 的 Load/Ref/Unref 整包。
4. guard-reference-release 逐個原 holder 釋 own reference，不能連同 guard-close loop；existing unit release 前後比較當前 sealed properties，不拿 acquisition properties 蓋掉已驗 timer transitions。最後 guard-close 僅釋原 producer flock。
5. root closed action validation 必須獨立依已批准 plan/immutable history 定義以上 sequence、unit、operation 及 cause，不能無條件接受 backend 自報 substep。可變更 native_adapter 僅限這個必要接點。不得將新 primitive 視為外來任意 action。

每個 primitive 同一條既有 step 流程：durable intent -> full _Boundary (原 Permit/完整 Capture/checked original lease+ref) -> 單一固定 mutation -> independently typed pure prediction -> full after _Boundary -> durable outcome+checkpoint -> 下一 primitive。INTENT 未有可獨立證明 outcome 的中途失敗保持 HELD/ambiguous，不借 fresh state 續跑、不重送副作用。HELD 前的已驗 prefix 仍交 root 從 sealed intent/pinned witness zero-I/O 重播；after boundary 發現 foreign 變動時，只可保存該單 primitive 已證 owned effect，不以其它 fresh 值補 outcome。無獨立證明則 pending intent 明示 HELD，不能捏造成 DONE。

## Capture 與 projector 共同形狀

O1 不用 name-based show，兩次完整 read/audit 仍在。MainPID u；timestamp 0 canonical 空字串；inactive service Result/InvocationID 保留；Environment pin/type strict；discovery 含 configured/loaded/transient/unit-file names。

file CAS 後 missing-unit manager 仍 not-found；snapshot.units/private_catalog 只有實際新 file row 改變。restore file ABSENT、manager loaded 中間態必須可捕捉：FragmentPath 指向原 unit path，而 reader 用實際 _row 明示 named ABSENT，snapshot.units 和 alias/catalog presentations 同步；不能為 gate 而忽略 cached path 或拷 baseline。GC 後 GetUnit missing、FragmentPath 空，回原 immutable catalog 的 named-ABSENT/omission 規則，projector 與 real reader 一致。若原批准 baseline 形狀不符即拒絕，不自動 normalize/reapprove。

## 原 reference custody

holder proof/check/release 加窄 typed witness，不改 Capture schema。綁 configured owner、原 source/control FDs、child PID/start、original bus FD/socket dev+ino、unique sender、org.freedesktop.systemd1 GetNameOwner epoch、unit object path 和持有 unit references。原 FD 丟失/重用、sender/manager epoch 改變即 HELD，不重新 open/Ref。check 僅 GetUnit/typed Get/GetNameOwner/descriptor checks，不呼叫 Ref/Unref。release 比對當前 sealed properties 和原 witness，在原 connection 只送 own Unref。Refs 額外窄 witness 只證當次觀察；保持不可見 foreign ref 加撤無 signal 的能力界線，不宣稱連續排除不可觀察 ABA。

對新 unit GC 必須有原 creation file/ref 以及 activation Start/Stop 原件 cause、原 reference witness、UnitRemoved、兩次非載入 NoSuchUnit；foreign refs 仍在／未 GC／unknown partial 一律 HELD，絕不釋 foreign refs。原封閉 parent->owner source-sealed helper 模式不變。

## 驗證及 Done

原注入點（new unit file CAS 後 foreign runtime write）須得到：first file outcome durable、rootReplayedHeldPrefix true、任何後續 LoadUnit/RefUnit/UnrefUnit 均未呼叫、foreign bytes/inode exact。對 guard 每個 ref、restore-file -> Unref 間再做同類 drift/expiry/lostFD/service Result/LastTrigger/missing-tampered witness/partial cutpoint。新測試要真走 consumer/backend/helper 協定，不做 token 斷言或自造完成收據。

同 source 原 canonical22/typed7、原 inode/ABSENT、owner activation、zero-I/O replay、prototype79、全 source36/pins，及必要新 cases 皆須重跑。mock manager 僅元件證據；root 私有 UUID native 需真對照 owner bus/type/custody/單 Ref/單 Unref/GC/cleanup。root/Pi 與必要真跨 family 接受後才合 Friday 0c6bde3。必要跨 family 缺席則明示待驗，不冒簽；staging/formal/D3 仍另外各層驗收。

限制：完整節目/外部 P2/10-23 自然觸發不能由此設計代簽。本輪一個實作包與一次定點修正，若原生能力仍無法支持要求，保存確切缺口，不加 wrapper 或更改 authority。
