# P3 real-clear-groups：兩項獨立窄審

## Verdict

- **SOURCE：ACCEPT_NARROW_SOURCE_C2BD293**
- **METADATA_OPERATOR：ACCEPT_EXACT_METADATA_OPERATOR_PACKET**

本次未發現阻擋這兩項窄交付的缺陷。這不是套用收據、idle 證明、新樹 native CI ACCEPT 或正式部署批准；apply 的既有先決條件不可省略。

## 1. 精確簽署標的

SOURCE candidate：`c2bd2935abf1a2e40db8ab6b2f8f00d151348a03`；before 固定 `19d9da8610152a845991db1d6875d6239f261cb4`。三個 private-after source SHA256（以讀檔工具回傳的實際檔案雜湊為據）：

| 路徑 | after SHA256 |
|---|---|
| `scripts/ci/jcv-p3-ci-runner.service` | `f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e` |
| `.github/workflows/friday-operator-ci.yml` | `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618` |
| `scripts/ci/test_p3_ci.py` | `3bce63ca478e67dc2fdcd3cae0c63dd52713077cdcf6df8d12e9a276ee8224cb` |

METADATA_OPERATOR：

- `CI-real-groups-metadata-operator.py` SHA256：`44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2`。
- 私有 prepared：`/var/lib/jcv-podcast-ci-maintenance/20261022T115418Z-e2db973c/prepared.json`，306031 bytes；SHA256：`851d8a73b33ffe4b412f3fbed92b1b85eee2e5ed93db78ba28aa9e4a487306c1`。
- prepared 的雜湊及內容一致性依 Root audit／root_read 安全測試收據，不冒稱模型讀過私有 metadata。
- old unit：`c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47`；new unit 即上述 **f604**，與 SOURCE unit 相同。
- 公開逐 key summary SHA256：`9646fb4bf2067b2c9f3b01eba0ed24613d380f300fdf40785487d245e075d0fa`；Root exact audit SHA256：`420701b2265f0fc975612d7126533bf15932facdd84c64112adbd494c43e75b8`。

## 2. SOURCE 審查依據

已完整讀三份 before、三份 after、patch、作者報告、全部提供的測試 logs、consumer 抽出程式及 wrapper。

- unit 僅替換 ExecStart 一行；`!` 只讓固定 setpriv 自行處理身分切換，沒有 `+`、額外 wrapper 或移除 sandbox。固定 argv 包含 reuid／regid、clear-groups、inh／ambient／bounding 全清及 no-new-privs。User／Group、檔案與 peer 隔離、CPU6–7、MemoryMax4G、KillMode、50min 都保留。
- operator budget 在長 suite 前讀真 self 與 MainPID 的四欄 Uid／Gid、groups、五組 caps、NNP，並交叉 `pwd`／`os.*`。缺欄、重複、格式不符或非預期值均拒絕。
- 保留既有 non-loading GetUnit、typed runtime=3000000000、active／MainPID／cgroup 與 root-owned no-follow fragment/drop-ins 讀回；新增 NeedDaemonReload=false、ExecStartEx 的 v255 signature／十欄形狀／固定 path+argv+no-setuid／執行中 PID 檢查。fragment SHA 必須等於 checkout unit；setpriv 的 root-owned、不可 group/other 寫入及 binary hash 也有讀回。
- guard 維持原 9 個測試，只擴充既有 security case：section-aware 有效行、唯一 ExecStart、固定 User／Group、拒絕續行及十個內嵌 drift subtests。外部 11 個 unit mutants 全拒絕，還原後 guard 通過。
- 作者 guard9／trust51 與 Root guard9／trust51 logs 均 PASS。Root 初次私有 copy 缺原 cloud specimen 的 1 ERROR，不解讀成 source 缺陷或成功；root-receipt 記錄補入原 19d fixture 且 sourceChanges=false 後 51 PASS。初次 ERROR 原始 log 未在本次 allowlist，未冒稱直接讀過。
- consumer positive log 的 `/proc`、pwd、setpriv、版本／檔案讀取是真實的；wrapper 明確只替換 busctl reply，不能拿它證明 CI host D-Bus。作者報告為一個 positive 加十五個 negative；本包提供 positive raw、完整 consumer 與 wrapper，十五個 negative 的逐案 stderr 不在 allowlist，故其逐案結果僅按作者報告標示。

原 Native6、20 tests、SOURCE28、closure36、runtime507、M1 fast body、19 commands、45+50min 不在這個 delta 中改規格。提供的 workflow before/after 與 patch 保留既有 suite commands；其餘全樹 byte-exact 主張來自作者 archive 比對，並非本模型重做全樹驗證。舊矩陣不能替代新樹完整 CI。

## 3. METADATA_OPERATOR 審查依據

已完整讀 operator、prepared public summary、Root exact audit、8-test source/raw/JSON、readonly-witness helper，及本地 component raw/audit。

- prepare 為 API-only；summary 的 idle=null、cloudMutation=false 正確，不偷渡 idle 宣稱。
- apply 開既有 wake.lock，NBEX 失敗 exit75，不強解、不另立鎖。quiet 讀四 repo active jobs、四 lane demand 與 RUNNING 時四 lane native；demand 非 list、native coverage 不完整、active 非 bool 或 helper exception 均不能得到 idle。本路徑只呼叫 witness 的 wake／active_jobs／native，不呼叫該 helper 歷史 cold_stop。
- apply 核兩份 pi／claude review report 的實際 SHA、operator SHA、root_read prepared SHA、before/after、external helper hashes 及原 server fingerprint。另要求第三輪 `allFourTerminal=true` 且 head=19d；這是執行時 gate，不是本次已確認四 job 終局。
- stop 即前再次 describe 比 metadata／fingerprint 並重新 quiet；stop 後須確為 TERMINATED、完整 before 與 fingerprint 未變，且再次 quiet，才 setMetadata。
- 使用官方 setMetadata POST 傳已核對的 server fingerprint，不是 gcloud 新取 fingerprint 後 merge。412 沒有 retry/merge；wire test 驗證一個 POST 及所傳 fingerprint。
- packet 固定 f604，並驗 old unit hash 與唯一 ExecStart 替換；固定八個 bundle members，其他七個解碼 bytes 不變。Root audit 確認只有 `p3-parallel-bundle`／`startup-script` 改，startup 只替換唯一 bundle hash，其餘 metadata bytes exact。公開 summary 的完整 12-key 前後 SHA 與此相符。
- bundle SHA：`82214ed11331f4affae73b03492bf711154192e524799e5819b7c7f4a970d0bd` → `99a63c11adb36bee6fc4cbbc2756c56772b09303e642a21313a344f155c97809`；startup SHA：`29f099da2865c569179eb8cf0c1e81d3fab336a8de975b021fe120ee2cb18ee0` → `624f36d6f1e7d3373c5057fd4e4fa9886cbefd11805fbef68bd3e35574c81b22`。
- Root custody audit 為 root0700 目錄／root0600 prepared；root_read 檢祖先 owner/permissions、no-follow regular file 及大小。此為受控 custody，不宣稱作業系統 immutable bit。
- 出錯只在仍 TERMINATED 且完整 observed==after 才以當次 fingerprint CAS 回 before；外來 metadata 不覆蓋。離線測試涵蓋 activity／review／terminal／fingerprint 拒絕、412 不重試、foreign preservation、exact-after rollback 及 two-key/member preservation，8 PASS。cloud calls mocked，不能當真 stop／CAS／rollback 已驗。

## 4. 保留界線與未解風險

- 本次僅讀批准檔案並寫此 review；未執行 shell、測試、網路、VM 操作或 dispatch，未修改 source。SOURCE 及 host 更新依本包仍未套用。
- 本地 UUID systemd255 component raw 的 after 確有 groups=[]、五 caps=0、NNP=1，以及 sandbox probes；before 原始 FAILED 是 baseline 被誤套 after-only cap 斷言，audit 保留並釐清。這不是 f604 CI runner installed/loaded 證明。
- 尚缺：獨立 Claude exact 簽字完成收據、第三輪四 jobs 終局原件、apply 當下 locked idle、真 metadata CAS/readback、新自然 boot、新 runner 真 busctl/proc/fragment、loaded50 與新樹完整四-job CI／cleanup 證據。這些是既有後續 gate，非以 synthetic/component 取代。
- 不操作正式 P3 writer、staging 或其他 repo runtime；不宣稱 full CI、正式部署、內容製作或發布完成。任何標的 bytes/hash 改動均不沿用本 exact 簽署。

## 5. 建議主責驗收（本模型未執行）

在開發機的受控完整 private-after tree、保留原 fixture 與原受控非 root／clear-groups 環境下：

```sh
python3 -I -B scripts/ci/test_p3_ci.py
python3 -I -B scripts/friday-operator/test_native_trust.py
```

在原封包位置（需要既有 Root custody reader 與 candidate 原件）：

```sh
python3 -I -B podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-real-groups-metadata-safety-tests.py
```

先核本節所列三個 after source／operator／prepared hashes，收齊另一份獨立 exact review 與四-job 終局，再由既有 operator gates 決定是否可 apply；不要手動 stop/start 或繞過鎖。套用後保持等待自然新 boot，沿原驗收入口取得真 identity/budget/checkout witness 及既有完整 19 commands、四-job/cleanup 證據後另簽 native 結論。
