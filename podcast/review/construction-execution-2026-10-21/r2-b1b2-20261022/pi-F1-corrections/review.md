# F1 R1–R4／Q1–Q2／F4 修正差分窄複審

- **Spec：ACCEPT_NARROW_F1_F4_SOURCE**
- **Quality：ACCEPT_NARROW_F1_F4_SOURCE**
- Subject：`446acef646f6ae94df8fc1aeb5a2bbcbf64fc684` → `9c7621d96a6ffa2263df0410c59fa2b55c937bd2`。
- **本差分未發現真正未解的 blocking major。** 原 R1–R4 已關閉，Q1/Q2 已補有效 consumer tests；不重審已接受 B4/R2 整包。

本人只用批准檔案的 task_read／task_write，未執行命令、測試、MCP、VM、CI、部署或派工。Root/Pi 同 OpenAI，不是跨 family 簽字；本判定不是 operator-release、Permit 或 native approval。

## 1. Exact bytes

先完整讀 original-Pi-review、independent-Claude-review-with-addendum、approved-design-review、exact-correction-diff，再追四 production、三 tests、workflow、canonical operator/collector/guard 及封包收據。下列 SHA256 是讀檔工具回傳值，不冒稱自行執行 sha256sum。

| packet 檔 | SHA256 |
|---|---|
| subject.json | `873311a8ad8d975270b54377c49af985d0669950089e10fa4ebd1b9557d8e3ed` |
| exact-correction-diff.patch | `762453bc187692b9413e973e4006094e44dd1917d89159e679e072bf9ac3acf1` |
| native_entry.py | `001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a` |
| native_adapter.py | `ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6` |
| native_capture.py | `5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa` |
| native_trust.py | `262ca60cd7c28ebd8dafa8e86575d84fa7a870d02e12987c4e11b7ea39a557ef` |
| test_native_adapter.py | `590dc1aace7962aa8f6161c829134fad4e005b77f3cf5b91b4a1208c937abe92` |
| test_native_capture.py | `ae18f585c15f3c6effcb4375ab2335679a4ce09af27de347d514cfb6236ac75f` |
| test_native_trust.py | `3868319fab3840ca8a960c48df8582f9c2227a9fd8ee071a24eb04e38b8b3178` |
| friday-operator-ci.yml | `7a05278b00619b947a10dff8bf0b2601873629e419a0156f640899549589b023` |

canonical operator／collector／guard 的工具 SHA 與 adapter 固定 digest 一致：`3d8e255f…1402`／`2763e678…d3c2`／`03a2d8b2…b800`。systemd `b05ef68c…d9a5`、transaction `9c4e919e…935e` 不在差分；兩者完整原件本包未提供，未冒稱重讀，沿用 subject／root 六 SHA 收據。

## 2. 原 findings：actual code、反例與 first side effect

### R1 CLOSED — local schema 與 Cloud kind

`native_trust._verify_reviews` 現以 **exact `CLOUD_LAUNCH_SCHEMA`** 才進 Cloud consumer，仍限 claude。其他只容許 schema absent 或 `friday-operator-launcher/v1`，且不得帶 cloudRefs；原 local 四 argv、family、exit、round/head/tree/plan/report/rawRef bindings 保留。未知 schema 不會回落成合法 local。

真 consumer regression 先重算 launcher Ref 與 aggregate pair，涵蓋 codex／claude／both／schemaless 四正例，以及 unknown/local-with-cloudRefs／malformed Cloud 負例。root `local-launch-schema-after-R1-F4.json` 記錄新 trust 四合法 case 均 ACCEPT，與實碼一致。

**反例結果：** 原合法 schema 被錯送 Cloud 的反例已不成立。非法 kind 在 verifier 唯讀階段拒絕，尚無 Permit/backend/WAL/product write。

### R2 CLOSED — source type/mode

`native_capture._source_facts(strict=True)` 在原 hash/index/live-file/x-bit conjunction 上，加被 pin Git mode 必為 `100644/100755`；manifest 自身也比 Git regular mode、live type/hash/x-bit、index tuple。`_candidate_source` 的三 bool 仍出自 intrinsic facts，不收 caller bool。

**原真反例：** HEAD/index `120000` symlink 的 link bytes 與 live 0644 regular bytes 同為 `one\n`，現在 strict mode predicate 為 false；三 bool false、`SOURCE_LIVE_CLOSURE_DRIFT`、GAPPED。manifest chmod +x 亦為 GAPPED。正常 `_current_source` 仍使用非 strict facts 加原 expected phase comparator；沒有把候選收緊偷偷變成正常 phase 放寬。

**First side effect：** 採集為唯讀；第一個候選寫入仍是 `seal_candidate → _exclusive_write` 的私有 `.capture.json` O_EXCL create，接續 GAPPED sidecar，不寫 approved/product。

### R3 CLOSED — stable foreign writer

`collect_candidate` 在 canonical Capture validation 後，對 snapshot 的私有 copy 呼叫同 canonical `operator._idle`；production `_contracts()` 確實供應該 operator。canonical `_idle` 檢 services active/pid/cgroupPids 及 writers proc/cgroup/gaps/locks，並核 lease exclusion。候選讀取沒有 own lease，沒有先刪 foreign rows、改 coverage 或借正常 transaction 的 owned-row subtraction。

**原真反例：** 四 audit 穩定觀察同一 foreign proc，現為 `REFUSED/WRITER_OR_AUDIT_GAP`，sink public BLOCKED。新增 tests 亦涵蓋 cgroup、active service 與真私有 flock：flock 使用真 `fcntl` 與 canonical `/proc/locks` reader，其他 host/audit 邊界仍明標 SYNTHETIC，不是 whole native proof。

**First side effect：** busy 在 sink 前拒絕合法 Capture 輸出；沿原 `document=None` refusal 契約，第一個寫入只有私有 refusal sidecar，無假 COMPLETE、無 product mutation。

### R4 CLOSED — acquisition witnesses/current tree

`native_entry.verified_modules` 從同一已驗 closure 的 bootstrap/raws/witnesses 建立逐層 `MappingProxyType`、tuple witnesses，與 bundle/recheck 一起注入 pinned modules。adapter 沒有新增 envelope/caller provenance 入口；要求 bootstrap/files 與 bundle 名稱集合一致，並在採集後再跑 `_modules()` closure recheck、policy recheck、input recheck，才構造 sidecar provenance。

adapter 保留 policy rawSHA/witness/policySHA、bootstrap path/rawSHA/witness/artifactRoot、逐檔 SHA/witness 與 closure digest；sink 保留 input witness。`_read_samples` 對**實拍 head**執行固定 `rev-parse head^{tree}`，把 tree 放入兩個完整 sample 的相等比較，`collect → seal` 傳 `currentTree`，而非抄 prospective target.tree。

**反例結果：** 原 sealed input witness omission 已消失；不同 prospective tree 的真 Git case 驗 actual current tree；第二 sample tree 改變被 CAPTURE_RACE 拒絕。Q2 的實際 fstat witness／同 bytes 新 inode case另見下節，不能只拿直接傳入 `[1]` 的 sink fixture 當可信 custody 正例。

**First side effect：** provenance 建構仍是純資料；完整五欄 Capture 不增欄，新增 witness/tree 只落私有 sidecar。缺注入 provenance 在 policy read 前拒絕。沒有批准發布、baseline overwrite 或新 authority。

## 3. Q1/Q2：不是 mock 掉正在驗的方法

- **Q1 CLOSED：** `test_q1_namespace_replaced_between_first_write_and_final_walk_is_not_sealed` wrapper 先調真 `_exclusive_write`，再真 rename candidates、建新 0700 namespace；第二次寫仍經舊 dirfd，真 `seal_candidate` 最後重新 walk/identity 比對拒絕 `CANDIDATE_SINK_CUSTODY`。新 namespace 空、product/approved baseline 不變；partial 舊目錄產物未當成功封存。
- **Q2 CLOSED：** `FirstBaselineEndToEndTests` 正例使用真 adapter → 真 load_capture_host_policy → 真 first_baseline_input/Git objects → 真 collect/two samples/canonical guard → 真 seal/readback。替代的是明列的 root custody、bootstrap fixture、metadata/manager/peer/audit 邊界，不是這五個 composition methods。驗 input/policy 的真 fstat witnesses、封存 hash/五欄、公私邊界、baseline/index bytes+inode 不變及 forbidden gate/backend 等未呼叫。
- drift 負例的 collect wrapper **先調真 collect**，才做同 bytes input inode replacement 或 policy raw drift；真 adapter rechecks 在 sink 前分別拒絕，candidate directory 空。另有真 verified_modules 注入測試驗同 provenance object 與 read-only mapping；它的 stub source 只測注入，不冒充完整 closure/native composition。

## 4. F4：workflow 與 closed CI consumer 同步

實際 workflow 只把 friday-operator timeout 20→**50**，並在原六 native suites 後加九個無條件 portable suites：owned_lease、owner_observer、backup_streaming、ff_canonical、git_ff、git_undo、marker_git、restore_canonical、typed_restore_canonical。沒有新增 sudo、step if、continue-on-error、測試 command filter 或 skip；原 trigger paths filters 保留不變，不能說整份 YAML 沒有 paths filter。

`native_trust.REQUIRED_JOBS` 仍固定原四 jobs；`REQUIRED_COMMANDS` 固定十九條（3 npm、run-checks、15 native suites），不是從 descriptor 自選。`_workflow_jobs` 只接受 operator50，其餘 required jobs45。`_verify_ci` 實際 consumer 還要求：

1. descriptor requiredJobs/requiredCommands 與固定集合全等；workflow 必含所有命令，bytes 綁 source rows。
2. 四真 job/checkout/tree/run bindings、success steps 與 workflow step 順序；每條 required command 在其 owner job log 恰一次、不得錯放其他 job。
3. 整份 normalized log 的所有 `Ran…OK` 序列與 pythonCounts 完全相等、不得 skipped；原 Node metrics/skip gate 保留。

新增 trust tests 真的進 `_verify_ci`，非只測集合 membership：typed/observer/lease log 遺漏、requiredCommands 遺漏、pythonCounts 改短、workflow typed step 遺漏皆拒絕，另測 timeout 與 bypass。**pythonCounts 是 aggregate log 序列核對，不是固定每 suite case 數或 unique-test 證明**；synthetic CI fixture 的 `[3,4]` 不能當真十五 suite metrics。本差分不以 descriptor 少列命令取得通過，亦未將 parser ACCEPT 當 native CI ACCEPT。

root parser 收據記 50 ACCEPT、20/45/49/51 REFUSED，與 exact regex 一致。原 test_native_ci pure-membership112 未在差分內；這不是本人重跑112。另一份 podcast workflow 原件不在本包，其三 job45要求可從 verifier 與 timeout negative test追到，不冒稱獨立實讀其完整 YAML。

## 5. 證據強度與仍然關閉的 authority

root `F1-R2-R4-root-receipt.json`（SHA `1a98cec0328d0dcdef2cb2397bfcb520dfae55215c53db594f7d93179507d883`）記 capture47／adapter32／trust42，均 exit0、0skip，六 source SHA 前後一致。after-counterexamples 收據（SHA `f78825eabdc40eaae30b907fd21238a78a65b8cac869696a7e2c806046c273f6`）記原 R2 GAPPED、R3 REFUSED/BLOCKED、R4 witness/current-tree bound，並標 wholeNative:false。before 收據 exit0 意義是舊 bug 重現，不是產品 PASS。

以上是**root 收據佐證＋本次實碼靜態核查**；raw logs／獨立 probe scripts 不在 allowlist，本人沒有重跑或親驗 logs。不能加總成 unique/full-native，也不能把446舊完整矩陣搬成9c全綠。

Cloud 除 R1 discriminator/常數外無重寫；原 typed-synthetic/source-only 界線保留，source-only Cloud ACCEPT 仍不能代 operator-release。root custody binding 的真 Git/full-diff/report attribution 與獨立官方收據仍須實際完成；沒有證據可以把未來 publisher 尚未交付捏成現行 bypass。

**缺什麼／非 source bug：** 同 exact source 的獨立 Claude delta ACCEPT、本次 source 完成後的 root repin/bootstrap 安裝、最終同 tree 完整 matrix/CI、CI VM 真 loaded50、合法 native loaded pins/完整候選與獨立 byte-identical baseline approval、同 source/tree/CI/Plan digest/round 的真 release reviews 及 D1/D2。已知 stale pins、原446矩陣的4個 Cloud環境錯與受控 native-prep 缺口不能冒充修好，也不因此撤銷本次 source 窄 ACCEPT。candidate 仍不可 Permit/apply/autoapprove/覆原 baseline；不新增本人重批一般工程的要求。

## 6. 建議主責驗收

現有三個 root 綠收據可保留，不為本報告盲目重跑。待真獨立 Claude 同 diff 審畢、source 凍結及 root repin 後，在原 nonzero-owner/clear-groups 環境沿既有入口驗收，保存 raw logs、exit/counts/skip 與六 SHA 前後值：

```sh
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_ci.py
python3 -I -B scripts/friday-operator/run-checks.py
```

再由主責排一次 frozen same-tree 原完整 matrix 與四 required jobs（operator 含全15 native suites），取真 checkout tree/logs/metrics；另案取得 CI loaded50 與 native-prep/approval 收據。本 worker 不啟 VM、不觸 CI、不發布 baseline。
