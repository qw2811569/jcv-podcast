# Native 候選驗證與停止點

狀態：**WIP／whole B3 REJECT，禁止 native release**。本人裁示
`B3-RESTORE-ACTIVATION-20261021` 已實作為原 baseline 加逐筆受證 activation
的回退目標；完整 Capture、foreign CAS、原 FD／inode custody 與 restore Permit
仍保留。這份候選有下列本機證據，尚有一項已重現的 major 缺口。

當版 source 由 `NATIVE-SOURCE.json` 的六個 production SHA 定位。原
`SOURCE.json`／28 sources 保持 exact、`nativeAllowed:false`、`formal:false`。
六個 native 檔、原 28 檔與兩份 manifest 共 36 檔純 closure 驗證通過；runtime
manifest 在原 471 筆之外加入這 36 筆，共 507。這不是 installed bootstrap 證據。

開發機的同版本機測試分別通過：

| 入口 | 案例 | 證據層 |
| --- | ---: | --- |
| test_native_trust.py | 26 | 私有／synthetic trust contracts |
| test_native_capture.py | 26 | 完整 Capture contracts |
| test_native_transaction.py | 30 | 私有真 FS／FD／flock／WAL |
| test_native_adapter.py | 22 | 原 root orchestration／pure closure |
| test_native_systemd.py | 33 | 純 timer protocol／kernel contracts |
| test_native_ci.py | 103 | manager／reload／reference／retire 純協定與私有 FS |
| test_native_restore_canonical.py | 22 | 原 restore，真 Git／FS／FD／WAL |
| test_native_typed_restore_canonical.py | 7 | 原 execute→commit→fresh restore 與六個拒絕案例 |

各入口均 exit 0、0 skip；不把重複的 fixture／案例加成 unique 數，也不把
synthetic manager／issuer 當原生 host 驗收。完整 typed 正例的 projector 有零 I/O
tripwire，並實際配置 outside-product 磁碟空間，驗既有 freeBytes semantic；
approved baseline 與 Plan.before 仍 exact。原 SOURCE28 的 run-checks.py 回歸
71＋5＋3 案亦通過，來源未變。

friday-operator-ci workflow 已接原回歸、五個 native 核心入口與新增 CI 入口。
test_native_ci.py 明列 pure/protocol classes；各檔 NativePrivateTests 需要真正
root→非零 owner／user manager，另行執行。CI 沒有 sudo 或放寬隔離，未執行的
原生案例不計為 skip／PASS。既有私有 UUID 原生 helper 證據只涵蓋相同 helper
SHA 的 Load／Ref／Start／Stop／Unref／Retire 與清理，不代完整 NativeSession。

**仍阻擋 B3 的 R2：** 新 unit file CAS→LoadUnit→RefUnit，以及 undo
file CAS→Unref→RetireUnit 的內部操作之間沒有逐子步完整 Boundary／封存 outcome。
真私有 FS 反例在第一個 file CAS 後寫入 unrelated runtime；LoadUnit／RefUnit
仍先執行，最後 after:unit 才 FULL_CAPTURE_DRIFT／HELD。外來 bytes 保留，
「下一個 manager mutation 應完全未呼叫」的 regression 實際 exit 1。
這個 RED 保留，其他綠燈不解除它。

完整收據、原失敗、root／Pi review 與後續封閉工單在 P3 開發 checkout 的
`podcast/review/construction-execution-2026-10-21/resume-20261021/`，尤其
`typed-unit-boundary-current-red.json`、`typed-restore-root-review.md`、
`R2-next-work-order.md`。依原施工清單 B3／Z0 停止點，本輪不自動擴建新 driver。
本候選不合 M2，不送正式切換；M2 兩 workflow 同版 CI、必要跨 family 差分、
P2 同版原生交付、D1／D2／D3 仍須各自證據。
