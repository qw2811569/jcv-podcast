# G1 API run context exact-int 窄複審

## 判定：G1_SOURCE_ACCEPT

本輪唯一剩餘阻擋已修復；未發現同範圍新 consumer 反例。

範圍為 brief 指定 `d3957b1..638f2a8`、兩檔共 11 新增行；以 `packet/exact-run-context-diff.patch` 及完整 source/tests 靜態追查。commit 關係依 brief，未獨立查 Git。前輪 `0996a03c8564fa8be03e5974d26bf27b194b83773fba4fa17d6c8b2358950ca8` 已確認的 B1/B2 raw/context/fullrows 閉環維持，不重新擴 scope；F5 設計與 native pending 不列為 G1 bug。

## 修正核對

- `scripts/friday-operator/native_trust.py::_verify_ci` 在 `run_by_id` 建立之前，對**每份** API run 的 `id`、`run_attempt` 要求 `type(value) is int` 且 `value > 0`，失敗統一拒絕 `CI_RUN_CONTEXT`。
- 因而 API `run_attempt: true` 不再利用 Python `True == 1` 通過後續 job binding。bool、字串、浮點、非正整數、缺欄及 list/dict 均不能通過此 guard；型別判斷先行短路，非整數不進入大小比較，unhashable run id 也不會流入 dict key 建立。
- 原有 run 去重、API run/job/projection 值綁定及 raw witness consumer 均保留。合法正整數 context 不被轉型、不改值；direct head／合法 PR merge 路徑未被改動。
- 新增 `test_g1_api_run_context_requires_positive_exact_integers`，從完整 merge fixture 只突變 API run 並重建 Ref，呼叫真正 `_verify_ci`；七個 subcases 為 id 的 bool/zero/string/list 與 attempt 的 bool/zero/string，逐一要求精確 `^CI_RUN_CONTEXT$`。不是靠 Ref drift 或泛化例外讓測試假綠。七 subcases 是一個 test method，不冒稱七個獨立 tests。

## 封包證據

工具回傳 SHA256：

| 檔案（相對本報告目錄） | SHA256 |
|---|---|
| `packet/exact-run-context-diff.patch` | `21a2074927822d58b7bd3c4ec2667599fb549dee66b31082bec5795913877b34` |
| `packet/native_trust.py` | `c4f41f5724b5bda3ff9c5ffcf48c0c06312b73ab433d09afad784a4fb9d89aed` |
| `packet/test_native_trust.py` | `a7f16ed863e6ff550d1855bccb6e874ee5a64c18266265a4e65f2356e84133b2` |
| `packet/raw-51.log` | `ad2555c5045b2c948f62e1211e3b726e4a5af7ad9e3072142233c3af1ace8e99` |

- `G1-run-bool-before.json` 記錄舊 trust `16ea179c…` 接受；該 SHA 與前輪受審版一致。`G1-run-bool-after.json` 記錄本版拒絕、error 為 `CI_RUN_CONTEXT`，trust SHA 與本次讀檔一致。
- 上述是主責提供的 `REAL_CI_CONSUMER_SYNTHETIC_ENVELOPE` 收據，兩者均明示 `nativeAccepted:false`；不是本 worker 重跑或 native acceptance。封包未附同點 probe 的執行腳本，故同點操作來源依主責收據／brief；本輪另以 source 與新增 regression 核對拒絕機制。
- 獨立 `raw-51.log` 含新增 regression 及既有正例，列出 51 tests 全部 `ok`、無 skip，結尾為 `Ran 51 tests in 0.679s / OK`。其 SHA 與 root receipt 的 `rawSha256` 相同；root 記錄 exit 0。
- root receipt 六份 production source 的 before/after 值逐項相同，trust SHA 也符合本次 source。其餘五份原件未在本輪 allowlist 中，不宣稱獨立重讀驗證。

## 權限、未解風險與後續驗收

本輪只讀檔並寫本報告；未執行測試、shell、CI、VM 或改碼。此接受僅限 G1 source，**不授 Permit、operator-release、CI、native、VM、staging、部署或 formal 權限**。Pi／Root 不構成獨立跨 family 雙簽；仍缺本輪獨立 Claude 複審，以及既有同版真 CI／native／loaded50／cleanup 等受控驗收證據，均不得由本報告替代。

建議主責於授權的非正式 exact 工作樹確認 source/tests SHA，再執行並保存新 raw：

```sh
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B -m unittest discover -s scripts/ci -p 'test_p3_checkout_witness.py'
```

整合／repin 後仍依原完整 portable matrix 驗收，保留 source 前後 SHA；targeted GREEN 不代表真 CI/native 或部署通過。
