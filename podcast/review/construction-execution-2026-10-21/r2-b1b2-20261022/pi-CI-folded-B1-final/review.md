# ACCEPT_NARROW_CI_FOLDED_STEP_NAME_FINAL

## Subject／結論

只複審前報告 `c62e07e6027747566ed84e7393d0bdc19f7bd82c9d20d8fe42380b00d61f9ce6` 的唯一 B1（folded content internal tab），不重審已認通的整包。

回收 commit：`14794cb90e852c1c58fe949eeeb270c9b1ac440b`。

| source 路徑 | 本次接受的精確 SHA256 |
|---|---|
| `scripts/friday-operator/native_trust.py` | `daaf57be80b595b293b4875fbdc55dc84367304935a948fc94c9aadc0daea6c9` |
| `scripts/friday-operator/test_native_trust.py` | `08c2e9c02eb85e68f43d438f2abe6f1363374175a0829ffb698c5c08ef5fcd52` |

- **Spec：ACCEPT（窄 source delta）**。整行 no-tab 條件足以關閉原 B1；exact name、順序、內容 spaces／`#` 均未放寬或改值。
- **Quality：ACCEPT（窄 source delta）**。一處 predicate 替換、既有新增負例方法內增加兩個 subtests；無新方法、framework 或依賴，沒有要求第二次 source correction。
- **Blocking：無。B1 CLOSED。**

本人只使用 `task_read`／`task_write`，未執行測試、命令、hash 計算或 AST 比對，未操作工作樹、VM、CI、pins 或模型。執行結果歸屬交付 raw／Root 證據，不冒稱本人實跑。

## 完整閱讀及定點核對

已 FULL 讀 correction 兩份 Python、22 行 `cb3-to-correction.patch`、11 項 `correction-SHA256SUMS`、三份短 log 及各自 exit、run-tree 兩檔 SHA、workdir，以及前報告、定點修正單、Root before 反例與 retrieval。工具回傳的各檔 SHA 與清單／retrieval 相符；不是本人另行計算。

patch SHA256：`62b26b73d051d61004c0a255dece6d251cd2841bc976360b36c4d1fb017f6c82`。

1. `_folded_plain` 唯一 source 差分是將 `line[column] != "\t"` 改成 `"\t" not in line`。內容行收錄前，第一內容行與每條續行都經過此條件；`a\tb` 與 `b\tc` 均必須以 `CI_WORKFLOW_FOLDED_DIALECT` 拒收。這是 Root 明訂的窄 dialect，不是宣稱 YAML 標準禁止內容 tab。
2. 等縮排、深於 key、非空內容及行尾空白等原 guard 均保留；block 結束判定、`lines.append(line[indent:])` 與 `" ".join(lines)` 未改。合法內容只是去除固定縮排，每個 physical line break 仍精確折成一個空格，內部雙 spaces 與 `#` 不被 normalize。
3. `_workflow_jobs` 的 header／explicit-name／uses／literal 邏輯與 `_verify_ci` 的 exact string 相等、cursor 順序比對未變；M1 常數仍是 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。沒有修改 workflow、required commands、source/custody/release gate 或授權邊界。
4. test patch 只有在 `test_unsupported_folded_shapes_refuse` 的字典增加 first-content-line／continuation internal-tab 兩項；原負例、固定 API names、M1 fragment、spaces／`#` positive、截短／刪改 token／交換順序／漏 step assertions 均保留。依本次精確 patch 與前次已讀基線，原 51 方法及斷言沒有新增變更，仍為 51+5=56 方法；本輪沒有重作 AST 證明。
5. 共享負例 assertion 仍允許 `FOLDED|STEP` dialect code；兩條新輸入在現 source 明確走 folded guard，且獨立反例 raw 記 exact `CI_WORKFLOW_FOLDED_DIALECT`，足以驗原 B1，無需因此再改 source。

## 原件支持的執行結果（非本人實跑）

- Root `Pi-B1-internal-tab-before.json`：原 `724235d8696298998bd5bbb76dd0dfe4bdf9814f30b3ec7ff59e31fe06c06cf5` 接受兩反例，分別得到 `a\tb c`、`a b\tc`；原件保留，沒有用 after 結果重造 before。
- `two-counterexamples-after.log`：同兩類 internal-tab 反例均記 `REFUSED CI_WORKFLOW_FOLDED_DIALECT`；positive 為 `'echo  a b  #c'`，exit=0。
- `targeted5-after.log`：四個 folded 方法及 exact/order verifier 方法全部 ok，`Ran 5 tests`／`OK`，exit=0。
- `full56-after.log`：逐方法全部 ok，`Ran 56 tests`／`OK`，exit=0，無 skip。
- 三份 raw 均記 UID1001／GID1002、Groups 空、五類 caps 全零、NoNewPrivs=1、Python 3.13.16／Node v22.22.0。`run-tree-two-files.sha256` 的兩 SHA 與本報告 subject 相同；`workdir.txt` 記新目錄 `/tmp/p3-folded-B1-QktJn0`。
- retrieval 明記 `sourceApplied:false`、`nativeAccepted:false`。brief 說明因舊 tmp 清除被 policy 擋而由 Root 用 mktemp 安全接續；本輪可讀原件支持新 workdir／執行身分／結果，沒有提供完整接續 shell transcript，故不冒稱已逐命令驗證該過程或解除任何 policy。

## 範圍、缺項與後續 gate

原 `724/d711` 的 M1、流程 exact、原方法保留與真 Root20 Ref／CI5 same-data source delta 結論沿用前報告；**不是新 daaf 的 replay 證明**。本包沒有新 daaf same-data replay 原件，不提前宣稱該層完成，也不以它或未來 CI6／Native 尚未發生退回本 source。

前報告缺件聲明原樣有效：作者初次七個環境 errors、早期 null-input replay raw 未交；`m1-fast-body.txt` 只有 hash 報告而非完整 body bytes；原 replay 四份 inputs、其他三 jobs 完整 tree/log raw、Root 本地 stdout／版本 raw 不在本輪可讀包。不把摘要或本輪短 suite 補稱成那些原件，這些不是本次 B1 source blocker。除既有可 defer 原件／文案缺項外，沒有新增 minor 修正要求。

由 Root 沿原流程做新版本 same-data replay、exact repin、new freeze 與完整 CI6；各 gate 分別驗收。Native／Permit／Stage／formal 未批准，Stage 未啟動；不新增通用 YAML 支援或另開修正包。

若主責在後續 exact 私有副本需要核對套用結果，可用原 nonroot fixture 環境執行下列既有短命令（本包已有成功 raw，不要求為本 review 重跑）：

```sh
python3 -I -B scripts/friday-operator/test_native_trust.py FoldedRunStepNameTests CompleteValidatorTests.test_ci_real_fast_api_folded_step_name_exact_and_ordered
python3 -I -B scripts/friday-operator/test_native_trust.py
```

預期仍 targeted5／full56、無 skip；保留新 raw／exit，勿覆寫歷史。新 replay／repin／freeze／CI6 的具體受控命令不在本輪資料包，沿 Root 既有入口，不在此猜造。
