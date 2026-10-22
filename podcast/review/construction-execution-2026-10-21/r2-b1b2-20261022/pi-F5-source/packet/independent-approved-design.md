# 獨立跨 family 設計審查：F5 staging deadline service fixture library

## 判定：ACCEPT_DESIGN（附 4 項必要的契約收斂，見 §2–§5 的 C1–C4）

- 這是設計審查，**不是**現碼、native 正例或未來 operator-release 的接受。
- 依據：root 分支 `origin/p3/b3-r2-completion-20261022` 的 `a30d3f54331cecbf854509d38ce82eaebd3d6701`，目錄 `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/`：
  - `F5-staging-service-prep-work-order.md`；
  - `pi-staging-service-reference-design/review.md`，SHA256 實算為 `8cc8d0b219cbf78cacfbc51c195379eaf62e286984610bc8913742290f3213f2`，與宣稱值相符。
- 我也實讀了 `9c7621d` 的 `native_entry.verified_modules`、`native_trust.recheck_capture_policy`／`_host_document`，以及 tracked template `deploy/systemd-user-formal/jcv-podcast@.service`。
- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI。
- 我只做靜態閱讀，沒有碰 VM、CI 或 native，也沒有改任何程式。

我沒有發現違反凍結 gate 的地方：
- SOURCE28、五欄 Capture、Permit、三個 CLI action、候選 pure getter、原 approved baseline、FD／inode、activation、coverage 都不變；
- 舊 timer 的 Ref allowlist、before 與 missing 分支不放寬；
- N 保持缺席；
- 沒有新 executable、driver、wrapper 或 factory。

所以**不需要本人重新批准**。下列 C1–C4 是讓實作與驗收不留模糊的最小收斂，不是新的 authority。

## 1. 模板實讀：v1 可支援的形狀

`jcv-podcast@.service`（tracked formal 版）的內容：

- 有 4 行**靜態** `Environment=`：`PODCAST_NOTIFY_ISOLATE_SECONDARY=1`、`TZ=Asia/Taipei`、`PODCAST_DISABLE_DESKTOP_ALERT=1`、`PATH=…`。這幾行都沒有 `%` specifier，也沒有 `EnvironmentFile`。
- `%i` 只出現在 `Description`、`ExecStartPre`、`ExecStart`、`ExecStopPost`、`StandardOutput`、`StandardError`。
- 沒有 `[Install]`，也沒有 Wants／Requires。

這符合 Pi §3 的 v1 限制（拒絕 EnvironmentFile、Environment 中的 specifier、未模型化的 dependency）。

對 F5 的意義：
- `Exec*` 與 `append:` 檔只在服務**執行**時才會生效。RefUnit 只是載入，不會建立 log 檔，也不會跑 node。所以「載入不產生 FS 副作用」在模板層面成立；但這只是介面預期，仍必須由 native 的 jobs、Invocation、cgroup、FS 監聽實證。
- 預期的 Environment 應是：模板這 4 項（照原順序），再加上 pinFile drop-in 的 2 個 pin。模板本身沒有 pin，所以 pin 只能來自已批准的 pinFile drop-in。
- **缺件（不是缺陷）：** staging 實際安裝的 template／drop-in bytes 仍未取得，pinFile 是否就是 `jcv-podcast@.service.d/…` 的唯一 drop-in 也要真 bytes 才能確認。在那之前不能假設 native 正例。

## 2. Root carrier（長連線 SSH Python context）：是合法的 root library 呼叫環境，不違反「無新 driver」

**判斷：** 不新增檔案、daemon、CLI action、旗標或 `python -c` 分派器，由 root operator 逐字輸入固定語句，並沿用已驗的 `verified_modules()`。這屬於 Pi §2 要求的「既有 operator 的 library 呼叫環境」，不是新 driver。authority 來自 root 本身與 bootstrap 已驗的 bytes，不是一個可被 caller 選擇的 factory。

靜態核對 entry 的行為：
- `runpy.run_path(path)` 預設 `__name__="<run_path>"`，所以**不會**執行 `main()`（`native_entry.py:262`）；
- `__file__` 會被設成給定的路徑，以通過 `Path(__file__).absolute() == root/"native_entry.py"`（`:162`）；
- 每個 module 都注入了 `_BOOTSTRAP_RECHECK`／`_BOOTSTRAP_PROVENANCE`（`:181-201`）。

**C1（必要收斂，寫入接線文件與驗收）：**
1. REPL 必須以固定 argv `python3 -I -B`（root、互動、有 TTY）啟動，否則 `verified_modules` 會以 `ISOLATED_PYTHON_ENTRY_REQUIRED` 拒絕（`:170`）。`-I` 同時排除 cwd、user site、`PYTHONSTARTUP` 與環境變數。cwd 應放在 repo 與 vault 範圍之外（例如 `/`）。
2. run_path 的路徑必須是 root 安裝 artifact 的**絕對、非 symlink** 路徑，與 pins 一致；只能 `import runpy`，不得修改 `sys.path`，不得從 checkout import。
3. 在同一個 REPL 中，若再次呼叫 `verified_modules()` 會產生新的 module 集合。prep 的 receiver 檢查必須用**同一份注入 map** 的 `_CapturePolicy` 型別，拒絕跨集合的 policy（Pi 的「錯 module 同名 type」）。
4. SSH 中斷、SIGHUP、REPL 結束都視為 parent death，只能記為 LOST／UNKNOWN_PARTIAL。不得換成 tmux、systemd-run 或其他會延續生命的承載，因為那等於新的 supervisor。
5. 互動 REPL 在結束時可能寫入 `/root/.python_history`（site 與 readline 的行為）。它在 repo 與 vault 之外，不影響 audit；建議驗收時在 transcript 註明，不必改程式。
6. 由 root 保存原始語句與 transcript 的 hash。輸出只有 public static 欄位與 hash，不印 Environment、Capture 或私有記錄。

**第一個副作用：** 從 `run_path` 到 `load_capture_host_policy` 都是唯讀。第一個寫入是 prep 自己 journal 的 INTENT（vault 私有 namespace）。第一個 manager mutation 是**唯一一次** `RefUnit(jcv-podcast@friday-cards-deadline.service)`，發生在 fresh metadata、custody、兩次 NoSuchUnit 與零 jobs 都在 Ref 前再驗過之後。

## 3. releaseRefs 只追加的推進：封閉且無循環，但要補一項 journal 語意

**沒有批准與 release 的循環：** prep 不讀 release，正常 `verify_release` 也拒絕 prep namespace 的 Ref（同 C3）。候選的 `receipt.policySha256` 本來就排除 releaseRefs（`native_capture` 的 receipt policy 與 `_policy` 都排除），所以在 releaseRefs 為空時採到的 baseline，與之後已登錄的 host policy，stable hash 一致。不需要「raw host 檔永遠不變」這種不可能的條件。

**現碼位置：** `native_trust.recheck_capture_policy`（`9c7621d:327-335`）要求 raw SHA 與 witness 完全不變，這是給**候選首尾**用的，必須保持嚴格。prep 不能重用它來容忍追加，否則合法登錄 releaseRefs 之後 prep 就永遠無法 close。

**C2（必要收斂）：** prep 的 policy 重驗要用自己的 `index-advance` 檢查，可重用 `trust._host_document` 做嚴格讀取（已含 root custody 與 `_validate_ref`）。規則：
1. 新 doc 除了 `releaseRefs` 以外的所有 HOST_KEYS 與 stable policy，都必須與**上一個已接受狀態**逐字等值；
2. 上一個狀態的每個 releaseRefs entry 都必須原樣存在（不得刪除或重綁）；
3. 新增的 entry 必須是 SAFE_ID、原本的 3 個欄位，在 vault 內但不在 `candidates/` 或 `staging-service-prep/`；以 Ref 讀回原件並核 bytes 與 SHA；strict JSON 的 `schema=="friday-native-release/v1"`、`id==key`、`scope=="staging"`，而且它的 baselineRef 也不在上述兩個 namespace；
4. **不驗** plan、CI、reviews、時間窗，也不簽發任何 Permit。那些是正常 `verify_release` 的工作，prep 不需要 plan bytes，因此不需要 placeholder Permit。

**需要明確寫出的語意：** 要偵測「新增之後又重綁」，比較基準必須是**上一個已接受狀態**，而不是 acquisition 原件。所以 `check()` 或 `close()` 在通過 index-advance 時，要追加一筆 `INDEX_ADVANCE` journal 記錄（含 seq、prev hash、新 raw SHA 與 witness）。這只是 vault 私有寫入：沒有 manager 呼叫，不改 deadline，不改 expected。工單把 `check()` 寫成「只讀／不續期」，我建議改寫為「不 Ref、不 Unref、不續期，只准追加 INDEX_ADVANCE 或 CHECK journal」。任何其他漂移（非 root、刪除、重綁、其他鍵變動、未知 raw 變化）都拒絕並保持 HELD，不 Unref、也不自動 close。

## 4. Root staging base fixtures：不取代 B3 的 N-missing 目標，也沒有偽造 loaded pins

**判斷：** 舊十個 timer、template 與 pins 是獨立記錄的 P3 隔離測試準備。這十個 lane 的 service 因為 timer 的 Triggers 被**真正載入**，Environment 是 manager 實讀的；prep 讓 deadline service 也被真正載入。這不是把 disk pins 抄成 loaded pins。

N 仍缺席，B3 的 missing → file-only CAS → full Boundary → Ref 路徑完全保留。這就是我在 `native-acceptance-sequencing-review.md` §2.4 所說「真實引用、另行記錄」的路線，而且沒有預裝 N，所以不構成 O2 的目標替換。其他 lane、pin、capture 或 audit 的缺口仍是真實 gate，F5 不是十一 lane loader。

**C3（必要收斂，fixture 與 plan 層，作者不必改 source）：**
1. 「服務不會執行」要能從 bytes 驗證：fixture 的 timer 與三個 target timer 的 bytes 只能有遠未來的 `OnCalendar` 加 `Persistent=false`，不得有 `OnBootSec`、`OnStartupSec`、`OnActiveSec`、`OnUnitActiveSec`、`OnUnitInactiveSec`。tracked 的 deadline timer 雖然也是 `Persistent=false`，但它的 `OnCalendar` 是每週五；staging 的 fixture bytes 必須另行審查，而且會透過 release 的 `unitRefs`／`unit_shas` 被綁定。
2. 這些 fixture 的 TimerStart 屬於 F5 之外的準備步驟，必須在候選採集之前完成並記錄。之後候選與 approved baseline 照實反映這些 staging fixture 狀態，只能作為 staging plan 的 baseline，**不得**沿用到 formal。
3. **native 驗證義務（不是缺陷）：** restore 時 N 的 `gc=True` release 會在 prep 仍持有 deadline service 的情況下進行。依 systemd 的依賴方向，是 timer 參照 service，service 不參照 timer，所以預期不阻擋 N 的 GC，但這必須由 native 實證。若實際上 N 沒有被 GC，就是原 R-s1 的 HELD，不能用 prep 先 close 來換取 GC。
4. 遇到既有 unit、active writer 或 sibling 衝突就中止整個窗口，不停止別人的 service。

## 5. 期限可行性與 namespace

**C4（必要收斂）：**
1. 固定 3600 秒的窗口必須涵蓋：候選、人工批准、同 subject 的雙 family release reviews、apply 與 restore（Pi §5）。同 tree CI 不依賴 baseline，應在 prep 之前完成，否則窗口幾乎一定不夠。若趕不上就 blocked 後 close，不續期。這是排程上的風險，不是契約缺陷。
2. `_validate_ref` 對 vault 內第一段為 `staging-service-prep` 的路徑要拒絕。這會讓 releaseRefs（經 `_host_document`）與 `verify_release` 的所有 Ref 都自動拒絕。prep 自己用另外的私有 reader；candidate namespace 的既有規則不能被弱化。

## 6. 結論與界線

**ACCEPT_DESIGN**，限 Pi 設計全文加上 C1–C4。
- **工程 Done**：新 prep source 與 tests 經差分審查、root repin、同 tree CI。
- **native fixture Done**：真 staging 的 Ref、typed service、Environment、Refs、audit、candidate 與 close／GC 證據都齊備。
- **whole B3／D1 Done**：還需要正常批准、apply、restore，以及 N 原分支成功。

這三層不能由前一層推論後一層。本審不授權任何 Permit、release、VM 操作、formal 或部署。實際安裝的 bytes、metadata、loaded Environment、approved baseline、final matrix 都仍是 gate。
