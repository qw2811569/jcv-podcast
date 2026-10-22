# G1／F6 窄範圍 source review

| 窄包 | 判定 |
|---|---|
| G1（Root `ece8701..6f543f2`） | **REVISE**（尚不授 `G1_SOURCE_ACCEPT`） |
| F6（Claude 作者 `5e0b93f..b4c8b9f`） | **ACCEPT_NARROW_F6_SOURCE** |

整合點：`515707039bbd23e1c0c03eb159226b028fb2c0aa`。本輪只讀白名單、靜態追 consumer；未執行任何程式、測試、shell、VM 或 CI。Root／Pi 同屬 OpenAI，不構成獨立跨 family 簽字。不重審 F1–F4，不以 snapshot 內 F5 舊問題阻擋這兩個窄包。

## G1：兩項 source 阻擋

### G1-B1：新增 witness 的原始 log／seal 尚未進入驗證鏈

位置：`scripts/friday-operator/native_trust.py::_verify_ci`，checkout binding、full-tree 與 `CI_CHECKOUT_LOG_BINDING` 區塊；對照 `scripts/ci/p3-checkout-witness.py::main`。

producer 正確輸出 `p3-ci-checkout/v1`、全部 `P3_TREE_ROW` 與 `p3-ci-tree-seal/v1`。但 consumer 不解析這些記錄，也不驗 `rowsSha256`、entries、bytes，僅在整份 log 搜尋 source head／checkout head／tree／job ID 四個子字串。新增的 merge parents、sourceHead 與 run/attempt 身分只在兩份 projection 相互比較，未與該 job 真正輸出的 witness／seal 綁定。`repository`、`job`、`check_run_id` 亦未被消費。

**最小現有 consumer 反例（靜態推導，未實跑）：**

```python
# 在 CompleteValidatorTests 的既有 fixture context 內：
ci = self.g1_merge_ci_fixture()
self.verify_ci(ci)
```

這正是目前新增的 positive test。它的 logs 只有 head/tree/id、命令與 metrics，再附上一行 merge head，沒有任何 checkout schema、tree row 或 seal，仍會通過 `_verify_ci`。此外，把兩份 projection 的 parents 同步改成另一組 `["7" * 40, self.head]`，不改原 log，也仍滿足所有新增 guards。這不是缺真 job 的問題，而是現有 source 接受沒有新 witness 的證據格式。

**最小修正方向：**在現有驗證路徑嚴格消費對應 witness step 的唯一 header／完整 rows／唯一 seal；將其 repository、job、run、attempt、source、actual head、parents、tree 綁到 projections 與 API job/run，重算 seal/count/total。缺件、重複、截斷、跨 step／job／attempt 拼接須拒絕。check-run 與 job ID 用實際 API `check_run_url` 等對映，不新增數字相等假設。保留合法 direct checkout 與合法 PR merge 的差別，不退回要求 merge SHA 字面等於 source SHA，也不需要新 driver 或放寬 gate。

### G1-B2：full-tree 比較遺漏新 witness 實讀的 bytes／SHA256

位置：同一 `_verify_ci` 的 `expected_rows` 與 `CI_CHECKOUT_FULL_TREE_MISMATCH`。

`_rows` 雖驗證六欄 schema，實際 equality 卻只投影 `(path, mode, type, blob)`。因此完整 row 的 bytes／SHA256 可以與 approved source 不同而通過；新 producer 的實讀 SHA256 不能因此被視為已由 release consumer 驗證。

**最小 consumer 反例（同上 fixture context；未實跑）：**

```python
ci = self.g1_merge_ci_fixture()
ref = ci["treeRefs"][0]
doc = json.loads(self.memory[ref["path"]])
doc["rows"][0]["bytes"] += 1
doc["rows"][0]["sha256"] = "0" * 64
ci["treeRefs"][0] = self.ref("g1-wrong-read-bytes", doc)
self.verify_ci(ci)  # 目前沒有 guard 能拒絕這個差異
```

這裡換用一致的新 Ref，不依賴破壞 Ref hash，也沒有改 approved source。即使保留 blob ID，矛盾的實讀 bytes/hash 仍應拒絕，不能以聲稱 blob 相同取代驗證 witness 自己的內容。

**最小修正方向：**比較完整逐 path row（包括 bytes、SHA256），並與 B1 的原 log rows／seal 相同；在 consumer 明確驗 row/file/total bounds。補上只改 bytes、只改 SHA256、缺 row／重複 row／多 row、錯 seal/count/total、錯 context/run/attempt/parents 與錯 check-run API 對映的拒絕測試。現有 positive fixture 應產出真實格式的新 witness，而不是用四個 token 代替。

以上是 G1 新增 checkout 證據的 consumer 閉環要求，不是重開 F1–F4 或 F5，也不是要求先取得 native 結果才准 source review。

### G1 已確認的正面部分

- exact diff 只在四個原 job 最後追加唯讀 witness；checkout 仍為預設 PR merge，原 tests／commands／timeouts／negative gates 未被刪改。
- preparation 記錄原 fast body 為 exact prefix；完整新 body 的 pinned SHA 與 source 常數同為 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。本輪未執行 hash 重算。
- witness 的 parent FD walk／regular leaf 均 no-follow；symlink 讀 link bytes 而不讀 target，驗 Git blob、regular/executable/type、前後 metadata 與 parent identity。file/total/row bounds、Git 前後檢查及 finally 關 FD 均存在。
- merge 分支要求 source 在兩個不同 parents 中，兩 projection 的 actual head/tree 相同且 tree 對 approved source；方向正確，不能只退回 parent 關係或字面 SHA equality。
- `G1-root-tests.json` 報告 5 個真私有 Git/FS tests、45 trust tests、0 skip、sourceStable；其完整 raw logs 未在白名單內，本輪僅引用收據，不聲稱重跑。這些 tests 沒有覆蓋上述缺口。

## F6：接受所交付最小 source 差分

審查 `F6-approved-design-review.md`、工單、Root euid=0 原件、作者報告、exact diff、完整 `native_capture.py`／tests，以及原 `native_collector.py` consumer。

- production 差分只有新增 `_StreamingProcPath.iterdir` 和固定 `self.proc = _StreamingProcPath("/proc")`；沒有 caller-selectable proc root、全域 monkeypatch、NativeBackend 偽裝、self/PID/FD exclusion 或新增 catch/retry。
- 原 collector 的 PID 根 `sorted(...)` 只耗盡 PID paths；FD consumer 仍直接 `for fd in (p/'fd').iterdir()`。generator 在 `with os.scandir(self)` 中 yield，最後一筆 FD 被 readlink/fdinfo 消費時 listing FD 仍活著，解決自造的已關 enumeration FD 問題；沒有 list/sort FD entries。
- 原 `FD_RACE`、`PID_REUSED`、permission gap 與既有 PID 真退出路徑不變；`_audit` 仍使用原 proc/kernel-lock/cgroup consumers。SOURCE28 collector 的工具回傳 SHA 為 `2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2`，與 Root 原件一致。
- 新九個 consumer tests 涵蓋固定 receiver、plain Path regression、重複 self idle、own RO／RW／close、真 foreign child writer、活 PID 真 close FD 的 FD_RACE、可觀測 PID reuse、真 child exit 的 early stop、owned producer flock/write row，以及 break／exception／permission refusal 後 FD 數不變。`__main__` 有納入新類別。PID 根的私有 symlink 列舉與 reuse/timing hooks 明標 SYNTHETIC；未把它們說成整機 native。
- listing FD 釋放測試符合目前 CPython 的 consumer 使用方式；不能擴張為「任意 caller 保留 suspended generator 時，break 都會自動 close」的通用承諾。production consumer 沒有保留該 iterator。
- Root 收據明列 euid=0：原 self FD_RACE、prototype idle `[]`、own RW 被觀察；whole-host original/prototype 均 FD_RACE。這只是原型 component 證據，不是本版 installed／NativeSession acceptance。

F6 封包實檔：`native_capture.py` 工具回傳 SHA `f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d`；`test_native_capture.py` 為 `8cdb43deeb1a8afa56f98841fe604b063972f4dc5972a7b64c86c7129a6b8dfa`；exact patch 為 `b04350d9fe002e8ed70c935fb3457fd4dc4fb83c96a738be87fb841c3b8f1e1e`。採作者報告第二輪 9 新例／56 capture tests 的版本，不沿用第一輪 53 計數。報告中的 F5 audit 接線不在 F6 production diff，另案審查。

## 主責驗收與保留邊界

在授權的非正式工作樹，以修正後 frozen exact source／重 pin 版本執行；本輪未跑：

```sh
python3 -I -B -m unittest discover -s scripts/ci -p 'test_p3_checkout_witness.py'
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/test_native_owned_lease.py
python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
python3 -I -B scripts/friday-operator/run-checks.py
```

先新增並實跑 G1-B1/B2 反例，證實修正前拒絕斷言失敗、修正後通過；F6 重複跑生命週期測試，所有 skip/gap 如實保留。最後仍須原完整 portable matrix，不能只靠上述 targeted commands。

缺件／尚未證明：修正後 G1 consumer、同 frozen 版本完整 matrix、四個原生 job 的 actual merge/full-tree/raw-seal/API association、loaded50 與 cleanup、以及正式受控 native/session 驗收。實際 job 接續時依原流程保留完整 API 與 log：

```sh
gh run view "$RUN_ID" --repo qw2811569/jcv-podcast --json headSha,event,status,conclusion,jobs
gh run view "$RUN_ID" --repo qw2811569/jcv-podcast --log
```

不把未有真 job／整機 race 當 source bug；也不把 source/component tests 當 CI 綠燈。F6 的窄接受不授 Permit、operator-release、CI、staging、部署或 formal。獨立 Claude Cloud 差分簽字仍須另取得。
