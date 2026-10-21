# R2 剩餘封閉交付

來源：本次隔離 `cc910b80a7b55c195db146f79aa8072fa6e39031`／tree `21abaec86e64f0a3f2858358a1806ac49f6da45c`。whole B3 仍 REJECT；本次只完成 HELD 前綴消費與 timer 複合請求拒絕。後續不重新派這兩項已驗差分，也不重包同一個 native wrapper。

Owner：root 先封閉可實作協定，再派一輪實作，root/Pi 原件複審及原要求的跨 family。來源允許範圍維持 native_transaction／native_capture／native_systemd 與必要 tests；只有被新 primitive 明確影響才改 adapter。SOURCE／28、原 baseline／Capture schema／Permit／原 FD custody／activation owner 決策不變；外部 checkout 不改。

1. 先把真正非載入 reader 做完整且真原生對照。每個 getter 只 GetUnit／已回傳 object path 的 typed Get；MainPID 原生型別是 u，本 host zero timestamps 的 canonical 是空字串（不能沿退件稿 n/a 猜）。保留 inactive service Result、InvocationID、Environment loaded pins、loaded/transient discovery、兩次完整 Capture/audit。root → configured nonzero owner 必須走原封閉 sealed child，讀原 owner bus 與 manager epoch，不讀 root bus。不允許 GetUnit 後 name-show。
2. 固定 unit-file CAS → 單 RefUnit，restore file CAS → 單 UnrefUnit；guard acquire／close 的各 reference 也各自一筆。每個 primitive 完成獨立 durable intent、完整 Boundary／Permit／原 lease、固定 mutation、pure typed prediction、完整 after barrier、durable outcome／checkpoint，才下一步。不要把舊 run_unit_load 的 Load／Ref／Unref 整包換名。
3. named ABSENT、cached FragmentPath、unitBytes、unit inventory、catalog aliases／receipts 與 projector 必須同一規則；file ABSENT 而 manager loaded 是必驗中間態。原批准資料形狀不合就拒絕，不補填舊 baseline 或鬆 semantic normalization。
4. 原 reference holder 的 bus FD/socket inode、unique sender、manager owner epoch、原 control/source descriptors、pid/start 及 current held refs 必須綁窄 witness；check 唯讀，lost FD 不重取。existing release 比較當前 sealed properties；new-unit GC 要有原 creation／activation cause、只釋 own ref、UnitRemoved 及兩次非載入讀回。foreign refs／無 GC／缺 witness／unknown partial 均 HELD。私有實驗顯示短暫 foreign ref 加入撤離沒有所監聽 signals；不能偽造連續排除不可見 race 的證明，需要更強保證時先明列原生能力缺口。
5. 在本次原 RED 的同注入點，foreign runtime 後任何下一個 manager mutation 都必須未呼叫；先前 file outcome 已 durable，root 已能獨立 replay。各切點另驗 inactive service Result／foreign guard inode／expiry／lost originalFD、missing/tampered witness、LastTrigger、ambiguous partial，保留 foreign bytes/inode。原 full execute→commit→fresh restore、原 inode/ABSENT、owner-derived activation 與零 I/O replay 同版必過。

Done：上述原件與同 source 正反例齊全、root/Pi 及必要跨 family 接受，才差分取入 Friday `0c6bde3`，重建同樹 source／plan／review／CI 綁定。現有 mock、元件103或 prototype79 都不代完整 native positive。接著仍須同樹兩 workflow 專用 CI、P2 same-source native、D1/D2；10/23 D3 自然觸發留當日。若此封閉設計仍不能成立，按原 B3／Z0 保存確切 blocker，不自動增加 wrapper、放寬 gate 或再派同題。
