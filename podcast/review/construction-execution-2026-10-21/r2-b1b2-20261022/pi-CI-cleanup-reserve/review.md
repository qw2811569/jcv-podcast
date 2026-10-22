# CI cleanup reserve 窄差分靜態審查

## CI_CLEANUP_RESERVE_ACCEPT

僅接受 `exact-budget-diff.patch` 的四檔 source-only 一致性修正；未發現本差分的阻擋項。不代表 native、GitHub CI、loaded50 或正式 release 接受。未執行命令、測試、網路或部署；未重開 G1/F6，也未審 C1v3。

## 差分與語義

- `.github/workflows/friday-operator-ci.yml`：唯一修改為 operator job timeout 50→45。完整 setup、loaded budget/source witness、16 條 operator 命令（run-checks＋15 native suites）及末尾 checkout/tree witness 均保留；沒有刪測試、條件跳過或放寬失敗處理。
- `scripts/friday-operator/native_trust.py`：required 四 job 一律固定45分鐘，沒有以小於等於45取代 exact policy，因此 operator20/49/50 仍拒。19條 required commands（3 npm＋run-checks＋15 native suites）、M1 fast-body digest、完整命令與步驟驗證、G1 checkout/tree/log 綁定及 skip policy 均未改。
- `scripts/ci/test_p3_ci.py`：由 podcast 第一個 timeout 改取兩 workflow 所有固定縮排數值 timeout 的最大值，再檢查 runner ≥ max＋5；對本案既有 workflow dialect 正確涵蓋各 job。仍保留 runner ≤60 與其他 admission 邊界。
- `scripts/friday-operator/test_native_trust.py`：正例切至實際45；負例 operator20/49/50、other job50 均有實際 mutation 非空斷言並要求 `CI_WORKFLOW_TIMEOUT`，步驟 bypass 負例保留。

`before.json` 記錄 runner50、podcast三job45、operator50，原先最大值50確實無5分鐘差額；`after.json` 記錄四job45、runner50，恢復靜態5分鐘差額。unit 原件仍為 `RuntimeMaxSec=50min`、`TimeoutStopSec=30`、`KillMode=control-group`、`SendSIGKILL=yes`；本 patch 不動 VM unit/controller/cleanup 實作。workflow 的 loaded50 readback 仍要求實載精確50分鐘及 active/cgroup/root-owned source witness，未用 source 推論取代 native gate。

## 封包與 raw SHA 核對

以下為 `task_read` 回傳的檔案 SHA256：

| 檔案 | SHA256 |
|---|---|
| exact-budget-diff.patch | d5b1919b6cd6d5e560f4501c39a7244efc2f65bafb47f53b14962b7f9fccca5c |
| before.json | 94a8ea593bc66fe11e077b157164794bf8da3715322fb01b42fc7a760726791d |
| after.json | c7e39f23a0c7deedee1e150650980b2749b11464d6f71e86ba0edf73dfbb0c58 |
| friday-operator-ci.yml | 8693a3492c60e6921733c6f297465497fc7c0a8fc7cbd8e42ed3b06bf7ff8a29 |
| native_trust.py | a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d |
| test_native_trust.py | f33f5bd33e3210079286116ce05dab5ab5fdfa3be260f649c36f5b9f2b17ec8e |
| test_p3_ci.py | 103e4d6911a15517ac70e0cbf65f5896ce98a8932249c41c829eda95b8b07a21 |
| jcv-p3-ci-runner.service | c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47 |

兩份 raw log 的工具 SHA 均與 `after.json.tests[].rawSha256` 完全一致：

- trust：`cf90d84b00399b3874068cf29a43392fe026d416fd386ed8db81a0d57532b36b`；raw 為51 tests、OK，未列 skip。
- admission：`f1d3cbb20f163ae5e2fff4defbe5e5555b64befbe115d13f5522afb4216ccf1a`；raw 為9 tests、OK，未列 skip。

`after.json` 兩命令 exit 均為0，與 raw 結果一致。其 `sourceBefore`/`sourceAfter` 八筆完全相同，表示收據記錄的是測試前後穩定，不是修補前後零變更；可讀到的 workflow、trust、unit 原件 SHA 與兩組欄位相符。

## 證據限制／未解風險

- 缺修補前 workflow 完整 bytes 與 `podcast-ci.yml` 原件，因此 `before.json` 的 operator SHA `b2bd3482dd4619ca07c2b23c03fea0acf5b62a2b5a12a0ddbfdcc146271b6e69`、podcast SHA `84715d8820138209b8cd72fb9ae2ee20f9fe2e0eab845b44b9a6760338e44465` 不能在本 worker 獨立重算；它們是 root 收據記錄，不冒充原件驗證。M1 body 保留的判斷依四檔 patch 無 podcast 變更、trust M1 guard 未改及提供的正例 raw PASS；不是重新取得 M1 原件的 native 證明。
- 其餘五個 stable source 模組沒有原件可讀，只核對收據內前後相等；未宣稱全樹 independently hashed。
- 50−45只恢復預算差額，不證明實際清場完成或本輪 loaded50/same-tree full CI 已成功；沿原驗收流程保留待證，無須因此改 VM/controller 或追加一般一致性修正批准。

## 建議主責驗收

在 exact source tree、沿既有非 root 隔離環境重跑：

```sh
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/ci/test_p3_ci.py
```

要求51＋9 tests、exit0、0skip，保留 raw SHA 及測試前後 exact-source SHA；沿既有同樹 CI／loaded50／cleanup 驗收入口接續，不以本靜態 ACCEPT 代替。
