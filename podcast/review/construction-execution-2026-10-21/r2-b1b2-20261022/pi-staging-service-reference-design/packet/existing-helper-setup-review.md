# loaded-pin native setup 窄審

## 結論：REVISE

**指定的「private UUID timer → 真 deadline service」前置，在本包 exact helper 上不可用；會在建立 child／呼叫 manager 前拒絕。** 不應上 staging 試圖繞過。未找到兼具「N timer 保持 missing、真 deadline Environment、現 helper、零新增 authority」的可用前置；保留真 gate，native 正例仍 PENDING。這不停止已授權的 F 修正、獨立 Claude 複審、repin 與同 tree CI。

一般隔離 fixture 準備已在既有施工／受控 staging D1 授權內，不需反覆重批。問題不是少一次一般批准，而是這個 peer 不在現 helper 的閉合契約內。若選擇改為**獨立預裝 N**，才需要本人對 B3 目標取捨的新裁示（方案 B）；本審不採用它。

只讀設計審；未執行測試、連 VM、改 source／規格／pins／baseline。root／Pi 同 OpenAI，不算跨 family 簽字。F 新實作與四 finding 不在本審重審範圍。

## 1. 證據與閉合呼叫鏈

本包關鍵 SHA256：

- `packet/native_systemd.py`：`b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5`
- `packet/native_adapter.py`：`4c749c6548cacd7d68563aeb3f341a54a9edf0a49464c8eb2546f5ff4b2dc611`
- `packet/native_capture.py`：`2492a4f14894e0c133e7b955589a353bb5e3d7c61188fa18a5ec8bb2e7c21912`
- `packet/actual-staging-M1.json`：`f670b8cc81d2a022328cc4bc2ceba3dc90350a83d9c79c6580401b0193c3a9ae`

M1 收據記錄 staging instance `3948745368206475401`、owner `chenkuichen/1001:1002`、deadline service GetUnit 失敗，以及三個列明位置的 N fragment 不存在；不是本 worker 的 live 觀察。它不證明全機 zero jobs／無 writer，也不證明 host installed helper 等於本包 bytes。

以下為**函式內行號，def 行算 1，含空行／註解**，配函式名稱定位；不是未經工具產生的全檔絕對行號。

| 實際 helper／caller | 決定性接線／拒絕點 |
|---|---|
| `native_systemd.py::run_unit_reference` 第 9–12 行 | 組 payload，先 `_reference_payload(payload)`，其後才取 source／建立 memfd。不能把失敗解釋成 manager dependency 未實現。 |
| `native_systemd.py::_reference_payload` 第 11–14、27–31 行 | 名稱只能固定 P3 **timer** 或 private UUID timer；missing policy 又要求 `_LOAD_UNIT`（N 或 private-**load** UUID timer）及 exact `_MISSING_TIMER`，呼叫 `_unit_load_policy(... operation='LoadUnit')`。不能直接 Ref 真 deadline **service**。 |
| `native_systemd.py::_unit_load_policy` 第 7–15 行 | `service` 對 N 才是 `jcv-podcast@friday-cards-deadline.service`；private 則固定 `unit[:-6]+'.service'`。`services not in ([], [service])` 即 `SYSTEMD_LOAD_UNSUPPORTED`。故 private `Unit=真deadline` 必拒絕；省略 Unit 也只是同 UUID 隱含 service，不會改指真 lane。 |
| `native_systemd.py::_reference_acquire` 第 23–33 行 | missing 分支先以 GetUnit 證不存在、核完整 file inventory，再單次 `RefUnit(timer)`，兩次 typed read 該 timer。這是明確 mutation／hold，不是 getter；其 proof 不讀 peer service Environment。 |
| `native_adapter.py::closed_apply_table` 第 10–19 行 | 只有原 baseline 缺 N 時，N 的 file action 後才排 `unit-reference-acquire`；不是 baseline 取得入口，也沒有 private fixture action。 |
| `native_adapter.py::_Boundary._reference_authority` | `unit-reference-acquire` 必須是新 N、exact missing、前一個 root-proven outcome 為該 N 的 `creates=True`，再綁 release unitRef bytes。不能把 setup 或 private UUID 冒成這段 B3 成果。 |

其他路徑也不補洞：`run_unit_load` 共用同一 `_unit_load_policy`；`run_manager_reload` 要求 before 已 loaded／真 loaded pins；loaded-reference 分支的 `policy=None` 要求真 loaded before，不能假填 before 或先用未授權 loader 製造它。直接呼叫 `_LoadBus`、換 peer bytes 後跳過 policy、另包 driver／wrapper 都不是本設計的合法替代。

### 真 fixtures 能證什麼

- `test_native_unit_reference.py::NativePrivateTests.test_reference_survives_start_stop_and_releases_only_owned_connection`：建立 `service=unit[:-6]+'.service'`，timer 的 `Unit=` 指該 same-UUID service；service 為 `ExecStart=/usr/bin/true`。其 caller 使用 `run_unit_reference(... policy=policy)` 的 missing 分支，**沒有** private→P3 peer 正例。
- `test_native_unit_load.py::NativePrivateTests.test_real_closed_memfd_load_and_retire_uuid_without_start_or_reload` 同樣只用 same-UUID peer。排序審另已指出舊 inactive LoadUnit fixture 的 GC 前提不成立；不以它冒持久引用證據。
- reference NativePrivate 測試還會 StartUnit／StopUnit，故**不可整套拿到本次 zero-jobs／zero-ExecStart setup 窗跑**。timer 延後一小時不是零 activation 的證明。

### getter、coverage 與 audit 邊界

`native_capture._RealReader._units` 固定觀察真 deadline 實例，只有 loaded object 的真 Environment 才產生該 lane pins；`_read_samples` 原式 `allLoadedPins=set(loaded)==set(C.LANES)` 不變。adapter `_complete`／`validate_plan` 仍要求完整 coverage／全 11 lane pins。private service 的 Environment 不能移給真 lane。

`_RealReader._audit` 把 proc／kernel-lock／cgroup 交原 collector；`_read_samples` 保留四 audit、兩 whole samples。private timer 不在自動 `jcv-podcast` discovery prefix，但若在 unitDirs，其檔案仍入 catalog；**這不表示 holder process 會被 audit 忽略**。原 `source/friday-r14-collector/native_collector.py` 的 proc/cgroup 實作不在本包，不能證明這種 holder 對原 writer/busy 判定無影響。也不能因 `_reference_acquire` 的 `foreignJobs=[]`（僅該 timer 的監控）就聲稱全部 P3 零 jobs。不得新增排除項來使前置過關。

`B3-MANAGER-ABSENCE-20261022` 僅允許受控 N file-only CAS 後、manager 無物件的 canonical missing row，須留真 NoSuchUnit／disk inventory。它不授權補真 service Environment、改 allLoadedPins 或跳過 after-Boundary。候選路徑無 approved phase／baseline，不能借用這個 allowance。

## 2. 兩個可審方案（不直接重問一般施工授權）

### A．保留契約，工程續行、native 明列 pending【建議現在採用】

不建立指真 lane 的 private timer，不預裝 N；完成 F／source review／CI 等已授權工程。候選若缺 loaded pins，就保留 GAPPED／REFUSED 原件，不批准 baseline、不發 Permit、不宣稱 whole B3 或 D1 正例完成。

- 差異：無；SOURCE28、Capture／coverage、immutable baseline、N-missing B3 目標均保留。
- 下一最小驗證：**離線純 policy 負例**，不用 VM。以現有 private-load fixture 為底，只把 timer `Unit=` 改成真 deadline，重算 UTF-8 bytes／SHA 與 row；用完整同 owner file_state 呼叫原 `_unit_load_policy`，預期 exact `SYSTEMD_LOAD_UNSUPPORTED`。控制組 same-UUID peer 應過。這是測拒絕，不是新增 wrapper／helper 或 runtime authority；不需新一般批准。
- 真 manager 是否會自然 load 任意 peer 不是此路的下一步：payload 已先拒絕，不能靠 live D-Bus 一般語義翻案。

### B．本人明確改選「獨立預裝 N，再取第一個候選」【NEEDS_OWNER_DECISION，尚未採用】

白話取捨：先把本來要由 B3 新增的 N timer，當成獨立 staging fixture 安裝並持有；不 Start／Enable。現 helper 的 **N** missing-policy 接受其正式 `Unit=真deadline`。但 Ref N 是否使真 service 持續 loaded、讀到真 pins，及 holder 是否通過原 audit，仍需 root 實測，不能先寫成功。

- 精確契約差異：baseline 從「N absent」改成「N 已存在／loaded」。`closed_apply_table` 不再排新 N 的 file-create 後 reference acquire；因此**失去 B3 missing→file-only CAS→after-Boundary→Ref 的這次真主機驗證**。不能叫它完成原 B3 missing 目標。
- 依據：原排序審 §2.4.2 已明列預安裝 N 是 operator 之外的 B3 目標變更，需 owner 決定；manager-absence 裁示只處理原受控缺席 cut，不批准這個替換。
- 不改 coverage，不動既有 approved bytes；新候選仍 UNREVIEWED，必須另經同 subject 批准。本人若選 B，須把這項 native 缺證與獨立 setup／cleanup 責任寫進收據；不能以 preinstall 借名 B3 完成。原缺席分支仍留為未驗項，除非另有合法真驗收。

## 3. Root 操作前資料／副作用核對與收尾

**方案 A 現在只做離線負例，沒有 staging mutation／cleanup。** 下列是方案 B 若獲明確裁示後的準備條件，不是現在可照跑的成功流程，也不是新可執行入口：

1. root 是唯一 operator；先沿既有 VM operator 核 fresh project／instance id／metadata、physical repo、owner passwd/home、uid/gid、user bus manager epoch、原 shared check 與 P4 前後保全。不得把共用快照或 M1 當 live 身分。
2. 固定受審 bootstrap／artifact/helper exact bytes（不得從 checkout 偷換 production module），取得真 N fragment、template、全部有效 drop-ins／pinFile 的實際 bytes、paths、mode、uid/gid、dev/ino、hash，以及完整 manager-file inventory。核 N 全搜尋路徑／wants links 原先缺席、無 shadow/drop-in/alias；原 repo HEAD/index、config/pins、六 protected、producer/marker/locks、原 baseline 均保全。
3. 副作用前記錄全部 P3 timers/services inactive、未 enabled（static service 如實標 static）、MainPID=0、cgroup 無 PID、無 jobs／writer／鎖、ExecStart 未執行的基準。M1 本身不含這些證據。只以 exclusive/no-follow、持 FD 的 exact 新 N 檔案建立；不覆寫 template／pins 或別人的檔案，不 Enable／Start／Reload。
4. 只有 B 的授權成立後，才用原 root-only `run_unit_reference` 的 N missing-policy；記完整 file-only CAS state、deadline、sealed source、child PID/startTicks/uid/gid/groups、sender／manager epoch／bus FD、Refs／proof。它是獨立 setup mutation，**不混入 candidate 的 read-only 呼叫計數／B3 WAL 成果**。
5. holder 存活期間用原 nonloading observer 讀真 deadline service 的 Properties／Environment，重核 N、全 P3 jobs／PID／cgroup／原 audit；無自然 loaded、pins 不符、原 audit busy／race 就停止，不能補 Load／Ref(service) 或加 audit 排除。候選／正常 capture 仍只 getter；setup 引用的完整生命週期必獨立記錄。不能採樣後放掉 holder，再假定批准／apply 前不會 GC 或語義漂移。
6. Cleanup 只刪此次 exclusive 建立、以原 FD／pathname/hash/dev/ino CAS 核對過的 N 檔／確實自有的新增 leaf；不刪原 template／pin/drop-in／wants siblings，不重建原 inode。依原 holder 協定對**同 connection 的 own ref** 單次 close；GC 釋放以後序 exact UnitRemoved＋兩次 nonloading NoSuchUnit 證明，並另外核真 service 回到原 manager 缺席狀態。timer release proof 不涵蓋 service GC；不奪 foreign ref、不 global reload、不靠 RetireUnit 猜回復。
7. 任一 close／GC／identity／file CAS 失敗都是未知 partial，保留原 proof／失敗／殘留清單，由 root 沿既有受控復原處理；不重送 Unref、不刪 marker／鎖、不吸收 fresh 狀態為 baseline。原檔案 bytes/inodes、timer state、P4 保全與 own child reaped 都要讀回，否則不簽 cleanup／staging accepted。已進正常交易者只走既有 authorized restore／HELD。
8. 窗口結束依原 D1 收尾並由雲 API 讀到 **TERMINATED**；只看到 stop request 不算。失敗也留下 failure／partial 與受控收尾收據，不能以關機抹成 rollback PASS；不為等 native 正例讓 staging 無限留運行。

## 4. 驗收命令與缺件

主責在正確非正式 checkout、現有非零 owner 測試環境，按當輪排程跑（本 worker 未跑）：

```text
python3 -I -B scripts/friday-operator/test_native_unit_load.py ProjectorTests
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests
python3 -I -B scripts/friday-operator/run-checks.py
```

另做 §2 A 的 exact peer-policy 離線負例，保存 payload bytes/hash、exit／static error、source 前後 SHA。不要為本審重跑正在進行的完整 matrix；不要在 staging 跑未限 selector 的 NativePrivateTests。正常候選 inspect／D1 命令待 F exact source 接受、repin／CI 與其真前提齊備後沿既有入口，不新增 setup CLI。

**缺什麼：** 原 collector proc/cgroup source（無法靜態判 holder busy）、真 template／有效 pin/drop-in bytes、host installed helper 等值、全 P3 idle/job/ExecStart 原始基準，以及（只在 B 被明選後）真 manager dependency／holder audit／cleanup 原生證據。M1 的 service-not-loaded 不因這份設計消失；本報告不補簽 native，也不把缺件轉成要求重批 F1/F4／Claude Cloud 一般工程。
