# Root capture v2 使用頁

純 metadata 工具，v1 `5d21e60b…` 原封；無產品功能、重試、stage／exclude／Git ref／網路操作。Root 先封 controller、manifest、suite 與 fixture 版本，再交作者同一完整 closure。這些 CLI 不替代產品／native／formal 驗收。

manifest **恰為下列欄位**，只有 `engine` 可省略（預設 node-test）。path 為 repo root 的 clean relative regular file，拒 symlink 祖先／末件；`snapshot_paths ⊆ source_owner_paths ⊆ source_paths`，均非空。所有 source 全量 before/after pins；僅 owned snapshot 複製進 archive，其餘須符合 `dependency_ref` 的實際 Git blob，僅記 bytes／SHA／mode／blob／ref。ref 限精確40hex commit/tree，不猜 private context。

```json
{
  "unit": "review/example",
  "engine": "python-script",
  "max_dev": 1,
  "source_paths": ["tests/conformance.test.py", "product.py", "golden.json"],
  "source_owner_paths": ["tests/conformance.test.py"],
  "snapshot_paths": ["tests/conformance.test.py"],
  "dependency_ref": "ROOT_SEALED_40_HEX_COMMIT_OR_TREE",
  "dev_tests": ["tests/conformance.test.py"],
  "final_tests": ["tests/conformance.test.py"],
  "required_cases": ["golden", "subject", "later"],
  "golden_case_ids": ["golden"],
  "require_all_cases_pass": false,
  "outbound_limit_bytes": 4000000
}
```

`max_dev` 僅1或4，final1；dev/final tests 必須相同完整清單且屬 source_paths。node-test 固定 `node --test --test-concurrency=1 <tests>`；python-script 恰一 `.test.py`，固定 `sys.executable -I -B <test>`。不接受 arbitrary argv／shell。產品作者的 accepted tests／goldens 放非 owner 依賴並由 Git ref 凍結；只有該票真 owned 新產品／test 可 snapshot。

Root **seed開始時**在實際 `.git/info/exclude`（或原 custom index bootstrap）加精確 `/<unit>/raw/`；v2 只檢查，不代寫。HEAD／dependency tree／目前 index 若已含該 unit raw 即拒，exclude不能救 tracked raw。不要刪舊595份原件。

```bash
python3 -I -B path/node-source-capture-v2.py \
  --manifest root-manifest.json --manifest-sha256 ROOT_SEALED_SHA256 \
  --mode capture --stage dev
# final 只改 --stage final；dev 自動配置 dev-1…，不允 caller 指定洗輪次。
```

兩個 proof env `PODCAST_NATIVE_PROOF_ROOT`／`PODCAST_APPS_TRANSPORT_PROOF_ROOT` 都是本輪 `<unit>/raw/<stage>/cases`；fixture 在 teardown前保存真原件與 `index.json`。index 恰 `schema/cases`，schema **`podcast-conformance-case-index/v1`**；cases 非空、ID恰 required，case恰 `case_id/status/evidence`，ref恰 `path/bytes/sha256`：

```json
{"schema":"podcast-conformance-case-index/v1","cases":[
  {"case_id":"golden","status":"PASS","evidence":[
    {"path":"golden/observed.json","bytes":273,"sha256":"ACTUAL_64_HEX_SHA256"}
  ]}
]}
```

path 相對 cases root、不得為 index 自身或逃逸／symlink；bytes／SHA須吻合。每case至少一份 **非空 bytes** regular 原件，可另列0byte streams。狀態只有 PASS／EXPECTED_RED／NOT_REACHED／HARNESS_ERROR；golden 至少一且全 PASS。baseline 可帶 EXPECTED_RED／NOT_REACHED，child exit1照留，不冒全綠；產品票封 `require_all_cases_pass=true`。HARNESS_ERROR／缺 case/index/inventory 均是證據退件。

有效完整例在 `node-source-capture-v2-offline/examples/cases/index.json`：機械保留真 offline fake child 的 golden／subject／later 三case及bytes/SHA原件，只示範metadata契約，不代產品golden。

pre-intent metadata 拒絕：0 suite、不吃來源輪次。launch intent O_EXCL 後原 full stdout/stderr 收至 exit/footer；不首RED kill。正常 child退出但證據缺／HARNESS_ERROR／pins漂移＝**CAPTURE_COMPLETE_PROOF_REJECT**，吃一輪，剩明定額度可修 harness；final intent 後禁止改版再跑。timeout／signal／未 reap／stdio不全＝**EXECUTION_UNKNOWN**，禁止再 launch；前 intent 缺 outcome 同樣封鎖。Popen前最後 intent 與 OS launch 間的中斷不自動重送，保占位供Root查原件。900s 上限；只 TERM/KILL 自己 launch PGID／bounded direct wait，escaped cleanup UNKNOWN。

每輪自動封 gzip/base64＋regular-only inventory，含完整 raw、case index/證據、selected snapshots、receipt；解碼逐件核 bytes／SHA／mode。pack失敗不重跑suite、不刪raw。以下皆 metadata，stage用 **dev-1** 或 **final**：

```bash
python3 -I -B path/node-source-capture-v2.py --manifest root-manifest.json \
  --manifest-sha256 ROOT_SEALED_SHA256 --mode validate --stage final
# --mode pack：由已封 raw inventory 建包或驗既有包；0 suite。
# --mode admission：同驗archive/cases、final seal、source/current-index及outbound；0 suite。
```

作者僅明列 `git add -- <source_owner_paths> <unit>/manifest.sealed.json <unit>/<stage>.intent.json <unit>/<stage>.outcome.json <unit>/archive/<stage>.tar.gz.base64 <unit>/archive/<stage>.manifest.json`，final加 `final-source-seal.json`；**不可 add -A／整raw／capture.lock**。admission拒任何其他cached路徑、未完整stage的必需件、index/current bytes不符及 cached binary diff 超 `outbound_limit_bytes`；大包停留原件，不刪資料或換unit洗cap。archive 是交付原件，outcome／intent／seal是外層綁定。

封版controller：**21,301B／SHA256 `73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a`**。`node-source-capture-v2-offline/handoff.json` 列全95次CLI：封版PASS母體51，另首mode負件4、size反例fixture負件40均保原件。只跑自有fake child與Git fixture，不跑真Node／產品／模型／網路，不改本repo index／exclude／refs。controller metadata ACCEPT、suite真exit、baseline完整性及產品全PASS分帳。
