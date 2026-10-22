# G1 B1/B2 修正窄複審

## 判定：REVISE

原 B1 的 raw witness 消費及 B2 的完整 row 比較已實質修復；但「所有 context 的數字欄位拒 bool」仍漏掉 API run document 的 `run_attempt`，有現有 consumer 最小反例，因此本輪尚不授 `G1_SOURCE_ACCEPT`。

範圍：brief 指定 `855d1f2..c3122b6` 兩檔差分，配合 root `3f65d179` 封包內完整 producer／workflows／consumer／tests 靜態追查。未執行程式、測試、shell、Git、VM 或 CI；commit 關係引用 brief，未獨立查 Git。不重開 F6，也不將 F5 C1–C3 納為 G1 阻擋。Root／Pi 不是獨立跨 family 簽字；本次新差分仍須獨立 Claude 審查。

## 唯一剩餘阻擋：G1-B1 型別閉環漏掉 API run attempt

位置：`scripts/friday-operator/native_trust.py::_verify_ci` 的 `runs`／`run_by_id` 與 `CI_RUN_JOB_CHECKOUT_BINDING`；對照新增 `_ci_checkout_witness` 的 `CI_WITNESS_CONTEXT`。

新增 helper 嚴格檢查 job 的 `id/run_id/run_attempt`、兩 projection 的 `job_id/run_id/attempt`、raw header 與 seal 的整數 context；但它沒有收到 API run document。外層對 API run 只驗成功狀態及值相等：

```python
run.get("run_attempt") == job.get("run_attempt")
```

沒有 `type(run["run_attempt"]) is int`。因此 attempt 1 的真格式 job／header／seal／projections 不需改動，只把 API run 的 `run_attempt` 改為 JSON `true`，就仍符合全部 guards。`_strict_json` 允許 JSON bool，Python 的 `True == 1` 又為真；其後沒有其他 run attempt 型別檢查。

**最小現有 consumer 反例（靜態推導，未實跑）：**在 `CompleteValidatorTests` 的既有 fixture context：

```python
ci = self.g1_merge_ci_fixture()
ref = ci["runRefs"][0]
doc = json.loads(self.memory[ref["path"]])
doc["run_attempt"] = True
ci["runRefs"][0] = self.ref("g1-bool-api-run-attempt", doc)
self.verify_ci(ci)  # 靜態追查：仍會通過；應拒絕
```

這使用一致的新 Ref，不靠破壞 Ref hash，也不偽造 producer 或改動 source。它不是證明可把 attempt 2 冒充為 attempt 1，而是 API context 的非法型別仍被當作完整、相符證據接受，未達本輪明定的 typed-context／已觀測 drift 拒絕界線。

**最小修正：**在建立 `run_by_id`／進行數值對映前，對每份 API run 的 `id`、`run_attempt` 要求正的 exact `int`（拒 bool），再保留原值相等檢查。補上述 consumer regression；與既有 job、projection、header、seal 的 bool 拒絕測試一起涵蓋。無須新 driver、泛化 API 或改 producer／workflow。請主責先確認本版的拒絕斷言為 RED，再證修正後 GREEN。

## 已確認修復的部分

### Producer → raw log → native consumer

- 兩份 workflow 四個原 job 的最後一步仍是 `Actual checkout and complete source tree`，以 `job.check_run_id` 及 event source head 呼叫原唯讀 producer；本輪 patch 沒有修改 workflow、producer、原 tests／commands／timeouts 或 checkout 行為。
- `p3-checkout-witness.py::collect/main` 從實際 Git HEAD／commit parents／tree 和 tracked 檔案實讀產生 identity、全部六欄 rows、entries／bytes／canonical JSON ordered-list digest；regular／exec／symlink、no-follow、blob equality、前後 drift 與 bounds 均保留。
- `_verify_ci` 現在實際呼叫 `_ci_checkout_witness`，不再用整份 log 的四個 token 搜尋取代 witness。helper 要求 API 唯一指定 step、唯一 witness Run header，並限定該 step／Run 區段內完整 header→rows→seal；缺件、重複、可辨識的跨 step 記錄與 post-cleanup 移入均拒。
- gh job／step prefix 會核對 job 名與 API step；plain API 的 timestamp／BOM／Run group／post-cleanup 方言有處理及 fixture。跨 job log 交換、錯 raw run／attempt、錯 projection identity 等都有拒絕路徑。未把 synthetic dialect test 說成已讀到本版真 CI witness。
- raw repository／job／run／attempt／source／checkout／parents／tree 與 API／projections 綁定。`check_run_id` 以 exact API `check_run_url` 對映，不要求等於 workflow job ID；正例的兩種 ID 確實不同。
- direct head 與真正兩 parent PR merge 的合法分支保留；merge 仍要求 source parent，且 actual tree 與 approved source 相同，沒有退回要求 merge SHA 字面等於 source SHA。

### B2 完整 rows 與 seal

- `actual == expected == _rows(tree.get("rows"), ...)` 比較完整六欄，不再只比較 path／mode／type／blob；raw rows、source rows、tree projection 的 bytes／SHA256 差異均會拒絕。
- `_rows` 拒重複 path、非法 schema／mode／blob／hash 及 bool bytes；helper 限 rows 數、逐檔／總 bytes，核 entries／total，並重算 raw row 序列的 canonical hash。只換 row 順序但保留原 seal 會拒絕。
- header／seal context 相等與 exact key sets、count／total／digest 的型別檢查均存在。原先「只有 projections 聲稱有 native witness」的缺口已補上；上述 API run attempt 是剩餘型別缺口，不否定這些修復。

## 封包證據核對

工具回傳 SHA256：

| 檔案 | SHA256 |
|---|---|
| `packet/exact-G1-correction-diff.patch` | `2d3322a32f6aa2ddf91ec5d5fa7288639504ba3562141e49d83b6aede81e20b7` |
| `packet/native_trust.py` | `16ea179c0accd34d0b27fe8ddd230f57e4df328098f637116709c6ed38dd04bf` |
| `packet/test_native_trust.py` | `c86f19311774f93f37ceee5dc3d19de2f27508700745c45a141b934d49ede7f3` |
| `packet/final-trust-raw.log` | `fc53a1cb182100bce950f097534a605a4c17a1598ad5ac101c8d4c48db07d74a` |

- before 收據記錄兩原 consumer 反例均被收；after 收據的 trust SHA 與本次 source 相同，記錄同點分別拒 `CI_WITNESS_INCOMPLETE`／`CI_CHECKOUT_FULL_TREE_MISMATCH`。這些是 Root 跑真 consumer、synthetic envelopes 的收據，不是我的重跑或 native acceptance。
- `G1-final-root-receipt.json` 的 `rawSha256` 與上表獨立 raw 相同；raw 列出 50 tests、全部 ok、無 skip，尾端 `Ran 50 tests in 0.652s / OK`，與 final 收據相符。
- final 收據六份 production source 的 before／after 值逐項相同；其中 trust SHA 與本次讀檔相同。未宣稱獨立讀取未交付的其餘 source 原件。
- `G1-intermediate-receipt-correction.json` 已明確撤銷中途 49-test raw 第一 entry 的接受用途；本輪不使用該 entry，也不重建舊 log。其第二 portable entry 僅有更正文件聲明，未拿來替代本輪 final 證據。
- 50-test GREEN 不涵蓋上列新反例；現有 bool 測試只突變 raw header／seal attempt，沒有突變 API run attempt。

## 主責建議驗收與保留界線

在授權的非正式 exact 工作樹，新增上述 API run context regression，先本版 RED、最小修正後 GREEN，再執行：

```sh
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B -m unittest discover -s scripts/ci -p 'test_p3_checkout_witness.py'
```

保存新的獨立 raw、exact source／tests SHA 與 source before／after；source 差分須再經本輪窄複審。整合／repin 後仍須原完整 portable matrix，不得用 targeted tests 取代。

尚未證明：本版修正後新反例的實跑、獨立 Claude 新差分簽字、同版四個真 job 的完整 raw witness／API／merge/full-tree association、loaded50／cleanup 與正式受控 native/session 驗收。這些 pending 不被冒充為本輪 source bug，也不能以 source/component 結果宣稱 CI 綠燈。

本報告不授 Permit、operator-release、native、CI、VM、staging、部署或 formal 權限；F6 既有窄接受不變，F5 另案接續。
