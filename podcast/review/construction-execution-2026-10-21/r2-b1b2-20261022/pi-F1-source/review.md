# F1–F3 exact source 窄複審

- **Spec verdict：REVISE**
- **Quality verdict：REVISE**
- Subject：`066f92a94ce612acd79ced5db23e404276804f0d` → `446acef646f6ae94df8fc1aeb5a2bbcbf64fc684`。
- 本人只讀批准封包、只寫此報告；沒有執行任何測試、命令、metadata 查詢或部署。下列新增反例是依實碼推導、交 root 執行的 consumer tests，不冒稱實跑。Root/Pi 同 OpenAI，此報告不是跨 family 簽字，更不是 operator-release approval。

## 1. 審查依據與 exact bytes

先完整讀 `approved-design-review.md`、`independent-F1-source-review-work-order.md`、`exact-diff.patch`，再完整追四 production、三 tests、`NATIVE-INTEGRATION.md`、實作工單及三個 canonical contracts。另讀 source context、root checkpoint、local schema probe、staging terminated 收據。以下路徑除 packet 證據外均相對 P3 repo。

| Subject | 封包工具回傳 SHA256 |
|---|---|
| approved-design-review.md | `bc90980f7a42447ce072c97a998fba4d706bfa4eb76ce25e99866a8380f2e459` |
| exact-diff.patch | `c65bc49a12a9dc80636ac1bd0ece43698ea551d799924d11dd1048c18d5b0a59` |
| native_entry.py | `cc5ba3c37d6508d425a4ac4263e8da842224d1493df3f7407145105e84d926c9` |
| native_adapter.py | `4c749c6548cacd7d68563aeb3f341a54a9edf0a49464c8eb2546f5ff4b2dc611` |
| native_capture.py | `2492a4f14894e0c133e7b955589a353bb5e3d7c61188fa18a5ec8bb2e7c21912` |
| native_trust.py | `4cb30a5d677853e386020b321b70d15e476469ee8c95b66772924d410897b818` |
| test_native_adapter.py | `3670612c92839362b3e89ef94d68fc30be9917389ab2fffaf2e5ae47180c034c` |
| test_native_capture.py | `49a9d6cb1800372c839ae6a5f6d665bca19734c5947ae3c242d8635e1c57c786` |
| test_native_trust.py | `015625c11ecb14244ea01b9991d6f1f14afca00d0bb44e173fcfa65169eed530` |

Canonical `friday_operator.py`／`native_collector.py`／`capture_guard.py` 分別為 `3d8e255f…`／`2763e678…`／`03a2d8b2…`，與 adapter 固定 digest 相符（依工具回傳值靜態核對）。未改 SOURCE28、五欄 Capture、Permit、原 baseline、FD/inode、activation 或 coverage。

## 2. Findings

### R1 — P1：所有帶原合法 schema 的 local launcher 被誤送 Cloud branch

**位置：** `scripts/friday-operator/native_trust.py`，`_verify_reviews` 新增分支（diff 新行 964 起），`if "schema" in launch:` → 要求 `CLOUD_LAUNCH_SCHEMA`。`test_native_trust.py::CompleteValidatorTests.review_fixture` 沒放 legacy schema，故既有正例未覆蓋此回歸。

**確證：** `packet/local-launch-schema-probe.json` SHA256 `15816cebb87d0f27a0fb6e940ba9fb51697fc5ba6c9d4ee66c1feb3c8b59425b` 已記錄真 `_verify_reviews` consumer：schemaless 對照前後皆接受；只對 codex、只對 claude、兩者都加 `schema:"friday-operator-launcher/v1"`，066 均接受，446 均 `REVIEW_LAUNCHER_INVALID`。這是 root 實跑證據，不是本 worker 重跑。

**First side effect／影響界線：** verifier 已讀 custody evidence，隨即拒絕；不發 Permit、不進 backend/WAL/product mutation。是正常 legal local release proof 的相容性回歸，不是 Cloud 權限繞過。

**最小修法：** 以 Cloud exact schema（及 Cloud-only 欄位）明確分類，不以任何 `schema` 的存在判 Cloud。保留原合法 local schema／schemaless 及四 argv consumer；未知 Cloud 版本、混入 cloudRefs、local/Cloud kind confusion 繼續拒絕。新增 codex／claude／both 三個 legacy schema 正例和對照，更新 Ref bytes/SHA 及 aggregate pair，不能只改 in-memory launcher 而留下舊 Ref。

### R2 — P2：候選 intrinsic source 將 Git symlink 與 live regular file 判成 exact

**位置：** `native_capture.py::_RealReader._source_facts`（diff 新行 460–482）pin loop：只要求 live `type==file`，比 SHA 與 index tuple，再用 `bool(live["mode"] & 0o111) == (row["mode"] == "100755")`。沒有要求 Git mode 為 `100644/100755`；`_git_rows` 明確容許 `120000`。`_candidate_source` 以該 `exact` 同時填三 bool，`_read_samples` 據此設定 source coverage，`collect_candidate` 據此可給 COMPLETE。

**實際可成立的反例：** 在既有 `candidate_host()` 真 Git/FS fixture，令 manifest 所 pin 的 `runtime.py` 在 HEAD/index 是 symlink，link bytes 為 `one\n`；live 改成非 executable regular file，內容仍為 `one\n`。HEAD blob 的 bytes/hash、manifest digest、live bytes/hash 都相等；`120000 == 100755` 為 false，live executable 也 false，故三 bool 全 true、無 SOURCE_LIVE_CLOSURE_DRIFT。Git status 的 type-change 雖如實保留，並沒有參與 intrinsic exact 判定。這不是任意 dirty EP 資料問題，而是 **被 runtime manifest pin 的 source 自身 type drift**。

下節提供可直接跑的真 `collect_candidate`／`seal_candidate` 反例。這是新 candidate 觀察契約的缺陷；不宣稱正常 phase comparator 被改掉，也不宣稱 candidate 能直接取得 Permit。

**First side effect：** reader 做唯讀 Git/FS 查詢；第一次寫入為 `seal_candidate` → `_exclusive_write` 的候選 `.capture.json` O_EXCL create，接著寫帶 COMPLETE 的 sidecar。原 approved baseline／product 不被覆寫，但 source evidence 被錯標 exact。

**最小修法：** pin row 必驗 Git/live type 相容：現有 manifest 若只准 regular，明確要求 Git mode 在 `100644/100755`，symlink 一律 false/gap 或 static refusal；若要支援 link，另外以 live symlink target bytes/mode 做封閉比較，不能拿 regular content 冒 link。manifest 自身的 live mode/type 也須比對（目前 own 分支只驗 hash/index，chmod executable 亦不影響 exact）。補 type-swap 與 manifest mode drift consumer negatives；保留正常 expected comparator。此反例不要求全 repo 無 dirty，也不憑空要求把所有 EP/runtime 收進 manifest。

### R3 — P2：穩定 foreign writer 可被候選標 COMPLETE，未作 busy refusal

**位置：** `native_capture.py::_read_samples` 最後的 writers/coverage mapping，以及 `collect_candidate` 的 `complete = (not ...contract_gaps and all(...coverage...) and all(...source...))`；`seal_candidate` 只把 result REFUSED 映射 BLOCKED。

**實際 trace：** 四 audit 都成功且回傳同一非空 foreign proc row 時，`audit_clean=True`，`rootProcFdCgroupFresh/allLocksAndLeases=True` 是「有觀察」而非「無 writer」。該 proc 留在 `snapshot.writers.proc`，但未產生 gap，`collect_candidate` 完全不讀 writers/services，仍可 COMPLETE。穩定 foreign flock/非空 cgroup/active service 亦未進此分類 predicate。現有 `test_candidate_marker_busy_and_race_refuse` 只驗 marker、epoch race、target syntax，沒有 foreign audit consumer。

**規格／影響界線：** approved design §2.4 明定 busy 不得當可批准完整 baseline。原本 canonical guard `_validate` 不驗 idle；正常 `native_adapter.validate_plan` 最後仍呼叫原 `_operator._idle`，會拒絕此 writer。因此這是 acquisition 分類／拒絕契約缺陷，**不是已證 apply 或 Permit bypass**，也不是主張刪除 foreign rows。

**First side effect：** 同 R2，私有 capture/sidecar exclusive create；CLI 目前可回 CANDIDATE_UNREVIEWED／COMPLETE／exit0，並非 BLOCKED。manager/product mutation 仍為零。

**最小修法：** canonical 化後對候選另作原 idle 語義的只讀 check（無 lease exclusion）；busy 給 static refusal，保留真觀察、不清 gaps/coverage/rows。不保留 Capture 時可沿現有 REFUSED+document=None 分支；若要保存合法 busy Capture，須一併放寬 `seal_candidate` 的「REFUSED iff document=None」內部限制，讓 REFUSED 可帶原完整 document，stdout 仍 BLOCKED。補穩定 foreign proc、producer flock、active service consumer 與 mutation=0；不要用 marker 測試代稱 foreign writer 驗收。

### R4 — P2：sealed acquisition sidecar 丟掉已取得的 custody witnesses

**位置：** `native_adapter.py::first_baseline_candidate` 的 `provenance` 建構；`native_capture.py::seal_candidate` 的 `sidecar["input"]` 和 `current`；對照 `native_trust.first_baseline_input` 已回傳 `witness`、policy `_private` 已保存 `witness`。

**確切缺口：** adapter 只交 policy path/rawSHA/policySHA 與 closure digest；sink input 只交 path/rawSHA/bytes/target，沒有 `target["witness"]`；bootstrap custody witness 沒傳入 sidecar。`current` 也沒有實拍 current tree identity。approved design §2.3/§3 要求 acquisition sidecar 綁原 input/policy/bootstrap hash/witness 及 current HEAD/tree/index/manifest，而不只內容 hash。

**Consumer 反例：** 現有 `candidate_host` 已供 `target["witness"]=[1]`，真 `seal_candidate` 成功後 JSON 的 `sidecar["input"]` 不含它；同樣 bytes 的 root input inode 替換可由 `recheck_first_baseline_input` 當場偵測，但一旦採集程序結束，sealed provenance 無法告知此次讀到的是哪個原 inode/witness。這不等於 recheck 沒做，也不等於能自動批准；是交付後 acquisition provenance 丟失。下節反例會實際讀 sealed sidecar 檢查缺欄。

**First side effect：** 缺資訊是在 adapter 的純資料建構及 sink sidecar 序列化時丟棄；其落盤點是 `.sidecar.json` 的 exclusive create。沒有任何 approved-file write。

**最小修法：** 不動五欄 Capture，把已有 input/policy witnesses 轉成 JSON list 原值放 sidecar；從同一 verified bootstrap closure 暴露唯讀、不可由 envelope 選取的 bootstrap/artifact witness data，與現有 recheck 一起綁入 provenance；由實拍 current Git head 驗 tree 並保存。不得把 prospective target.tree 冒充 current.tree。新增 sealed-sidecar 欄位/bytes/inode substitution consumer，維持 bounded/no-follow/fsync/readback 與 private-only。

## 3. 交 root 執行的新增 consumer 反例

在 exact446 P3 checkout，以原 nonzero owner、clear-groups 環境執行。這些片段不改 source，不需安裝；使用既有 fixture 的 SYNTHETIC host edges，但實際 Git/index/inventory、canonical guard、collect 與私有 sink 都是真 consumer。**本人未執行。**

### R2／R3／R4：同一個 targeted probe

```sh
python3 -I -B - <<'PY'
import copy, importlib.util, json, pathlib, sys
from unittest import mock
p = pathlib.Path('scripts/friday-operator/test_native_capture.py').resolve()
s = importlib.util.spec_from_file_location('f1_candidate_probe', p)
t = importlib.util.module_from_spec(s); sys.modules[s.name] = t; s.loader.exec_module(t)
case = t.NativeCaptureTests(); cm, C = t.capture_mod, t.contracts

# R2: Git symlink blob == live regular bytes; no mocked source/Capture/result.
with case.candidate_host() as h:
    runtime = h.repo / 'runtime.py'
    runtime.unlink(); runtime.symlink_to('one\n')
    h.git('add', 'runtime.py'); h.git('commit', '-qm', 'symlink source')
    head = h.git('rev-parse', 'HEAD')
    target = copy.deepcopy(h.target)
    target['target'] = {'head': head, 'tree': h.git('rev-parse', 'HEAD^{tree}')}
    runtime.unlink(); runtime.write_bytes(b'one\n'); runtime.chmod(0o644)
    got = cm.collect_candidate(dict(h.cfg), C, target)
    assert got['document'] is not None, got
    source = got['document']['snapshot']['source']
    assert all(source[k] for k in ('liveCommittedExact','closureExact','observedIndexLiveExact')), source
    assert 'SOURCE_LIVE_CLOSURE_DRIFT' not in got['document']['contract_gaps']
    assert got['result'] == 'COMPLETE', got['result']
    public = cm.seal_candidate(dict(h.cfg), C, target, got, {})
    side = json.loads((h.vault/'candidates'/(public['candidate']+'.sidecar.json')).read_bytes())
    assert side['result'] == 'COMPLETE'
    # R4: supplied acquisition witness was lost in the actual sealed artifact.
    assert 'witness' in target and 'witness' not in side['input']
    print('R2/R4 reproduced: source type drift COMPLETE; input witness absent')

# R3: consistent successful audits observing a foreign writer (not an audit gap).
with case.candidate_host() as h:
    proc = {'pid':7331, 'startTicks':'1', 'laneProcess':False,
            'writePathShas':['d'*64], 'cgroupSha':'e'*64}
    with mock.patch.object(cm._RealReader, '_audit',
                           lambda self, props: ([dict(proc)], [], {})):
        got = cm.collect_candidate(dict(h.cfg), C, h.target)
    assert got['document'] is not None, got
    assert got['document']['snapshot']['writers']['proc'] == [proc]
    assert got['result'] == 'COMPLETE', got['result']
    public = cm.seal_candidate(dict(h.cfg), C, h.target, got, {})
    assert public['status'] == 'CANDIDATE_UNREVIEWED'
    print('R3 reproduced: observed foreign writer COMPLETE')
PY
```

修正後，R2/R3 中「目前錯誤結果」assert 應失敗；將其改成正規 refusal/gap expectations 後納入 suite。R4 改驗完整 witness 等於原值。foreign flock 原生測試另外由 root 在私有非 product fixture 做，不能把上面的 audit spy 說成真 kernel witness。

### R1：legacy local schema consumer（需維持 aggregate exact Ref）

```sh
python3 -I -B - <<'PY'
import hashlib, importlib.util, json, pathlib, sys
p = pathlib.Path('scripts/friday-operator/test_native_trust.py').resolve()
s = importlib.util.spec_from_file_location('f1_local_probe', p)
t = importlib.util.module_from_spec(s); sys.modules[s.name] = t; s.loader.exec_module(t)
for providers in ((), ('codex',), ('claude',), ('codex','claude')):
    case = t.CompleteValidatorTests(); case.setUp()
    try:
        reviews, digest = case.review_fixture()
        aggregate = json.loads(case.memory[reviews['aggregateRef']['path']])
        for pair in aggregate['reviews']:
            if pair['provider'] not in providers: continue
            ref = next(r for r in reviews['launcherRefs'] if r['path'] == pair['launcher']['path'])
            body = json.loads(case.memory[ref['path']])
            body['schema'] = 'friday-operator-launcher/v1'
            raw = json.dumps(body, sort_keys=True).encode()
            case.memory[ref['path']] = raw
            ref.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            pair['launcher'] = dict(ref)
        ar = json.dumps(aggregate, sort_keys=True).encode()
        ref = reviews['aggregateRef']; case.memory[ref['path']] = ar
        ref.update(bytes=len(ar), sha256=hashlib.sha256(ar).hexdigest())
        try:
            t.trust._verify_reviews(reviews, pathlib.Path('/SYNTHETIC'), t.contracts,
                                    {}, case.source, digest)
            print(providers, 'ACCEPT')
        except t.operator.Refused as exc:
            print(providers, str(exc))
    finally:
        case.tearDown()
PY
```

446 預期 schemaless ACCEPT，其餘三列 REVIEW_LAUNCHER_INVALID；修正後合法四列都應 ACCEPT，Cloud malformed negatives 仍拒絕。這些輸出只是 synthetic review evidence parser 驗收，不是 release permit。

## 4. 已繼續追完的完整路徑／未另報成缺陷的項目

### Candidate composition

`native_entry.main`：raw SHA → strict JSON → exact inspect-only envelope → `verified_modules` 驗 SOURCE28＋六 native closure 後才 exec → adapter。apply/restore candidate 在 module load 前拒絕。adapter `_modules` 重驗 bootstrap → distinct `_CapturePolicy` → 固定 vault input／pure Git preflight／既存 target objects → 真 `_RealReader.read_candidate` → closure/policy/input recheck → 固定 sink。正常 `host_session` 保留 release verifier、derive_request、TrustedGate、approved-only NativeCapture 和 backend；候選不構造這些物件。

Reader 共用原兩 whole samples／四 audit／首尾 metadata／每 Git boundary index witness／manager epoch／保守 freeBytes。候選傳 phase=None、baseline=None，`_absence_allowance` 回空，`lexists` marker 拒絕；沒有 new lease/exclusion。normal `read` 與 `_current_source` expected head/manifest/pin/export/digest comparator 保留。`collect_candidate` 用原五欄 Capture、guard encoding/validation；不能 canonical 化時留 refusal sidecar，不補 loaded lanes。

Sink 是固定 namespace、0700/root/same-device、0600 exclusive no-follow create、full-write loop、file+dir fsync、same-FD 與獨立 no-follow readback，最後核 candidate directory identity；無 mkdir、approved baseline write、releaseRefs update。現有 tests 實際涵蓋 symlink/mode/owner/collision/oversize/fsync/readback failure。但 parent-swap、short/zero write 等設計要求尚缺完整 consumer tests；僅列待補驗證，不因未測而杜撰已發生 overwrite 漏洞。

### Cloud proof（沒有停在 R1）

完整追 `_verify_reviews` → `_verify_cloud_launch` → `_doc_ref/_read_ref/_read_regular` → `verify_release` → `TrustedGate._fresh/authorize/revalidate`：

- 共用兩 family、同輪／head/tree/Plan digest／NATIVE operator-release ACCEPT、兩不同 raw hashes、aggregate exact pair Refs 仍先驗；Cloud 僅 claude/anthropic。
- 新 launcher/cloudRefs exact keys；五 receipt refs 都進 observed；creation 有 CLI 2.1.306、PTY/local exit0、實際 `--cloud` brief contents/SHA，非 local argv 或 brief path；subject/head/tree/plan/round 綁定。
- message ack 綁同 session；model 檢 `lastServedModel` 的 served-Claude 格式、Cloud kind；environment 支援明列兩種 root projection 並綁同 session。requested alias 不足；不把 creation ack 或 worker idle 當完成。
- root reviewBinding 綁 subject 原始 SHA、exact round/head/tree/plan、base、Git report branch/commit/path/blob、report/rawRef，另讀 fullDiffRef，排除 author sessions；時間先後也有檢查。
- 原件 refs/read witnesses 留在 release private observed；launcher hash 間接綁 cloudRefs，binding hash 間接綁 fullDiffRef；`_fresh` 重新走完整 verify_release，並非只重讀一個 normalized boolean。

**沒有另報 Cloud trust bypass：** fullDiffRef 本體沒有在此 parser 解析成 Git patch、reportCommit 也在這裡僅驗格式，不能單憑這兩點就說作者能繞 root approval。這個分支明確信任 root 獨立取得／核查後發布的 custody binding，而非任意作者 JSON；真 Git report/full-diff attribution 必在該 root 工序完成。封包未供那個未來 release 的實際 binding 或製作工序，不能假設它必缺或已完成。`workerStatus` 不必 idle，只要 report 真已 Git 交付。也未捏造 history API／remote exit／fallback。

現有 Cloud 正例是標明 SYNTHETIC 的 typed consumer；actual source-only specimen rejection test 有 exact SHA assertions，但 specimen 原件不在本讀檔包內，這次只靜態審 test 與 root 收據，不冒稱親驗官方 session／實際 release proof。未新增有實際可證的 Cloud finding；這不是授予真 Cloud release ACCEPT。

## 5. 已證／靜態／待驗界線與建議驗收

**封包已證（root，不是我實跑）：** `F1-checkpoint-root-receipt.json` 記載 capture40、trust37、adapter28 全 PASS/0skip，六 production hashes 前後一致；local schema probe 為已確認 RED。staging 收據只證 instance `3948745368206475401` TERMINATED。

**本次靜態可證：** R2 type confusion、R3 busy COMPLETE predicate、R4 sidecar witness omission，及上述 envelope/type/approval/sampling/Cloud ref 追蹤。R2/R3 的 executable probes 仍需 root 回傳 raw log；若診斷有差異，保留原結果再交下一輪，不聲稱新增反例已跑通。

**不是 code bug／不可消掉的 gate：** pins 已知暫 stale，待 source review 後 root repin；完整 final matrix 尚未跑本身不是 bug。已知 M1 service 真 not-loaded、N fragments absent 及 VM TERMINATED 均保持 true gate，不補 Environment、不 Load/Ref 當 getter、不宣稱正式壞。缺真 candidate native acquisition、合法 loaded pins、獨立 root byte-identical approval、同 source/tree/CI/Plan digest/round 的真跨 family release review、final同tree CI、D1/D2。正式／內容／持倉看板不在 scope。

請 root 先跑本節 probes／加入對應 consumer regression，最小修正後再跑既有入口，保持 nonzero owner/clear-groups 並保存 raw log、exit、counts、skip、before/after hashes：

```sh
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/test_native_ci.py
python3 -I -B scripts/friday-operator/run-checks.py
```

同時保留 normal phase、local legal/schema、Cloud typed-negative/source-only refusal、candidate apply/restore/verify_release/TrustedGate 拒絕及 manager/product mutation=0 驗證。source bytes 凍結、Pi＋另一真 Claude 窄審通過後，由 root repin，排一次完整同 tree 原 matrix/CI；不在此輪啟動 VM 或重跑正在執行的完整矩陣。
