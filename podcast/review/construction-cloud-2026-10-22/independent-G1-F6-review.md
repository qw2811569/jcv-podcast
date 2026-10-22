# 獨立跨 family 窄 source 審查：G1（CI checkout witness）與 F6（/proc 串流 receiver）

## 判定（兩項分開）

| 差分 | 判定 | 一句話理由 |
|---|---|---|
| **G1** `ece8701..6f543f2` | **G1_SOURCE_ACCEPT** | 四個 job 只在最後追加同一個唯讀 witness step，使用原生 `${{ job.check_run_id }}` 的值。`_verify_ci` 把 API source head 與實際 checkout head 拆開：PR merge 必須有一對真 parents 且含 source，並以 tree 完全相等作對應。原 M1 fast body 是新 body 的精確前綴，新 SHA 精確固定。沒有刪掉任何 test、命令、timeout 或負例。另有一項非阻擋的強化建議（N1）。 |
| **F6** `5e0b93f..b4c8b9f`（只限 `native_capture.py`／`test_native_capture.py`） | **ACCEPT_NARROW_F6_SOURCE** | 只把 `_RealReader.proc` 換成 `_StreamingProcPath`：用 `os.scandir` 串流，讓列舉用的 FD 活到原 SOURCE28 迴圈讀完；沒有 self／FD skip，沒有偽裝 NativeBackend，沒有吞掉 FD_RACE，collector 不變。consumer 測試涵蓋 self、RO／RW、foreign、PID reuse、owned lease、early stop、例外不洩漏。 |

兩項都只是 source 接受，**不授權** operator-release、Permit、CI 綠燈、staging 或 formal。真 workflow job、check_run_id 與 job ID 的實際對映、整機 Capture、NativeSession 都還 pending。

F5 本輪不審。`5e0b93f..b4c8b9f` 中同時含有 `native_systemd.py`／`test_native_unit_reference.py` 的 F5 變更，**不在**本次簽字範圍內，要等 F5 修正後的 checkpoint 再審窄差分。

## 1. 身分與 exact subject

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI；我不是作者。
- root 整合點：`origin/p3/b3-r2-completion-20261022` @ `515707039bbd23e1c0c03eb159226b028fb2c0aa`。我實算確認，下列檔案在 `5157070` 與各自審查 head 的 bytes **完全相同**。

**G1 @ `6f543f2`：**

| 檔案 | SHA256 |
|---|---|
| `.github/workflows/podcast-ci.yml` | `84715d88…44465` |
| `.github/workflows/friday-operator-ci.yml` | `b2bd3482…b6e69` |
| `scripts/ci/p3-checkout-witness.py` | `49b67a31…c09c` |
| `scripts/ci/test_p3_checkout_witness.py` | `0f6ed973…7718` |
| `scripts/friday-operator/native_trust.py` | `12fd195f…6d68` |
| `scripts/friday-operator/test_native_trust.py` | `88afd035…0393` |

**F6 @ `b4c8b9f`：**

| 檔案 | SHA256 |
|---|---|
| `native_capture.py` | `f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d` |
| `test_native_capture.py` | `8cdb43deeb1a8afa56f98841fe604b063972f4dc5972a7b64c86c7129a6b8dfa` |

**實讀：**
- G1 工單；完整 diff；witness 全文；`_verify_ci` 的 checkout 綁定區塊；兩份 workflow 的四個 job 結構；G1 測試結構；GitHub job context 文件中 `check_run_id` 的定義，依工單引述的官方連結。
- F6：Pi 的 `pi-CI-budget-proc-design/review.md`；root 的 `native-proc-self-audit-root-probe.json`；原 SOURCE28 `native_collector.proc_audit`（`:235-265`）；F6 diff 與測試。

**實跑（本容器，uid 0，detached worktree，沒有 cherry-pick 進任何分支）：**
- `scripts/ci/test_p3_checkout_witness.py`：**Ran 5，OK**。這是真私有 Git／FS fixture。
- `test_native_trust.py`：45 個中，G1／CI 相關的 8 個全部 ok，包括 `test_g1_real_checkout_head_may_be_a_bound_pr_merge`、`test_g1_unrelated_merge_or_mismatched_checkout_evidence_refuses`、F4／CI 負例。另有 14 個 fail／error，都是**環境因素**：我以 uid 0 執行，舊 custody 測試要求非零 owner，回報 `HOST_OWNER_INVALID`、`CUSTODY_WRITABLE_OR_NOT_ROOT`、`GIT_ENV_UNSAFE`。這些與 G1 無關，root 以 owner 身分跑 45 個全部 PASS（轉述）。
- `test_native_capture.py`：F6 的 `RealReaderProcLifetimeTests` **9 個全部 ok**。其餘 24 個 fail 是本容器帶有 11 個 `GIT_*` 環境變數，被 reader 以 `GIT_ENV_UNSAFE` 拒絕，屬環境因素。root 以 owner 身分跑 capture 56 個全部 PASS（轉述，原件 `F6-G1-root-components.json` 稍後同步）。
- M1 parser probe：用 `6f543f2` 真的 `_workflow_jobs` 解析兩版 podcast-ci：
  - 舊 fast body 的 SHA 為 `be1b6a0b…18a0`（等於原 pin）；
  - 新 body 的 SHA 為 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`，等於新的 `M1_FAST_SHA256`；
  - 舊 body 是新 body 的**精確前綴**，新增部分只有 witness step；
  - 兩份 workflow 都可被解析，沒有觸發 bypass、shell 或 dialect 拒絕。

**沒做：** 沒有跑 22 分鐘 matrix、VM、真 CI、metadata 或 GitHub API；沒有修改 source、pins、coverage 或 SOURCE28。

## 2. G1 逐點

1. **check_run_id 是原生值，不是猜的：** `P3_CHECK_RUN_ID: ${{ job.check_run_id }}`。witness 要求它是正整數字串，否則以 `CHECKOUT_JOB_IDENTITY` 讓該 job 失敗，沒有預設值，也沒有改寫。`_verify_ci` 的 identity 改為 `(job.id, run_id, run_attempt)`，與 checkout／tree Ref 的 `job_id` 必須相等；值不同就拒絕，不會偷偷換掉。check_run_id 與 job ID 的實際對映由 root 用真 API 的 `check_run_url` 完成（pending）。
2. **source 與 checkout 分開：**
   - `P3_SOURCE_HEAD = github.event.pull_request.head.sha || github.sha`：push 與 dispatch 時就是 `github.sha`，屬於 direct；PR 時是 PR head。
   - witness 自己讀 `HEAD`、`HEAD^{tree}`、`cat-file commit` 的 parents，要求 `head == source` 或「恰兩個 parents 且 source 在其中」。
   - verifier 要求 API 的 run 與 job `head_sha == source.head`；direct 或 merge 二擇一（merge 必須有兩個不同的 SHA40 parents、含 source、checkout 與 tree Ref 的 parents 和 sourceHead 一致）；**而且** checkout tree 與 tree Ref 的 tree 都等於 approved source tree，逐列 `(path, mode, type, blob)` 完全等值。
   - 這符合 C1：merge SHA 不同時用 tree 對應，而不是要求錯誤的 SHA 字面相同。
   - 操作上的結果：只有在 PR 已包含 base、merge 沒有引入變更時才可能通過；否則 tree 不同就拒絕，這是正確的嚴格行為。
3. **每個檔案的真讀取：**
   - 透過 no-follow 的 parent FD 鏈開啟；regular file 用 `O_NOFOLLOW` FD 讀，前後 signature 必須相同；
   - 可執行位元與 `100755` 一致；symlink 用 `readlink` 取內容；
   - 以 Git blob header 計算 SHA1，必須等於 tree 中的 blob；
   - 單檔 64 MiB、總計 1 GiB、20000 列的上限；
   - 讀完後重新走一次 parent 比對 inode，pathname signature 也要相同；
   - 最後重讀 HEAD 與整份 `ls-tree`，必須不變；
   - 輸出 checkout JSON、每列 `P3_TREE_ROW`，以及 `rowsSha256` seal。
   - 不 fetch、不呼叫 API、不用 token 或 sudo、不改 checkout。`fetch-depth: 1` 下 `cat-file commit HEAD` 仍可讀到 parents，不需要 fetch。
4. **位置與 job 預設：** 四個 job 都只在最後一個 step 之後追加 witness。沒有 job 層級的 `defaults.working-directory`（`podcast-ci.yml:101` 只是另一個 step 的設定），所以 `rev-parse --show-toplevel == cwd` 成立。step 沿用預設的 success 條件；若前面的測試改動了 tracked 檔，witness 會以 `CHECKOUT_BLOB_DRIFT` 失敗，這是更嚴格的行為。
5. **不是 B3 driver：** 這是唯讀 CI script，與 native entry 及 closure 無關，也不增加 authority。

**N1（非阻擋，強化建議）：** `_verify_ci` 對 log 的綁定仍是**子字串**：`source.head`、`checkout_head`、`source.tree`、`str(job.id)` 都在 log 中出現即可。它沒有解析 witness 的 `p3-ci-checkout/v1`／`p3-ci-tree-seal/v1` JSON 行，也沒有比對 `rowsSha256` 與 tree Ref rows 的 digest。

目前的安全性來自兩點：tree SHA 是內容定址，所以 tree 相等即代表 rows 相等；以及 root 對 checkout／tree Ref 的 custody。工單說「不能事後把候選 Git tree 當作已觀察到的 checkout tree」，若要讓 verifier 本身就能區分「已觀察」與「由候選推導」，建議下一次修改這個區塊時：解析上述兩行 JSON，要求 `checkoutHead`、`tree`、`parents`、`sourceHead`、`check_run_id`、run、attempt 與 Ref 等值，並要求 `rowsSha256 == sha256(canonical tree rows)`。

這不是現在就能繞過的反例：substring 加上內容定址的 tree，加上 root custody，仍然是 fail-closed。

## 3. F6 逐點

1. **生命週期：** `_StreamingProcPath(type(Path()))` 只覆寫 `iterdir`，用 `with os.scandir(self)` 逐筆 yield 同型別的 path；`/` 運算保持同一 class。
   - 原 collector 對 `/proc` 根目錄使用 `sorted(b.proc.iterdir())`，會完全耗盡 generator 並關閉 FD；
   - 每個 PID 的 `for fd in (p/'fd').iterdir()` 則是邊列舉邊做 readlink 和 fdinfo，列舉 FD 在這期間保持開啟，所以 self 掃描不再出現原 `FD_RACE`。
2. **沒有 skip 或偽裝：** `_RealReader` 的型別不變，不符合 collector 的 `type(b) is NativeBackend` 條件，所以 self **不會**被跳過。測試斷言 reader 不是 NativeBackend；自己的 RO repo FD 不是 writer，自己的 O_RDWR repo FD 會成為 writer row；owned-lease holder 自己的 writer 與 lock row 都照實保留。
3. **錯誤不被吞掉：**
   - foreign FD 在 PID 還活著時消失 → 原 `FD_RACE`；
   - 可觀測的 PID reuse → `PID_REUSED`；
   - PID 在列舉中途退出 → 走原本的 `break`／`p.exists()` 路徑。
   - 迭代中途的 `next()` 錯誤落在原外層的 `FileNotFoundError`／`ProcessLookupError` 處理，與舊版用 listdir 的語意相同。
4. **不洩漏 FD：** 正常耗盡時 with 區塊結束；`break` 與例外時 generator 被釋放而關閉。這依賴 CPython 的即時 finalization，Pi 有特別要求以測試證明，`test_early_stop_and_exceptions_leave_no_listing_fd` 與 `test_pid_exit_during_fd_iteration_stops_early_without_fd_leak` 都有驗證，且在我這裡實跑通過。
5. **synthetic 標示誠實：** 只有 PID 根列舉與兩個時序 hook 標為 SYNTHETIC；FD 相關 syscall、foreign child、flock 都是真的。
6. **界線：** root 的 euid 0 收據顯示，**整機**掃描在原版與新版都仍是 `FD_RACE`（背景程序造成的真實競態）。F6 不宣稱整機可通過，也沒有擴大或縮小原本的 gap／coverage 行為。這仍是真實 gate。

## 4. 未驗與 pending

- G1：真四 job 的實跑、`job.check_run_id` 與 API job ID 的實際對映、merge／full-tree 關聯、loaded 50、cleanup；N1 是否採納。
- F6：整機 `/proc` 的 FD_RACE 仍是 gate；NativeSession 與完整 Capture 尚未驗。
- 兩項都還需要：F5 修正後的整合、repin、一次 final portable matrix 與 same-tree CI。缺的這些只是 pending，不構成 source 缺陷。

## 5. 結論

- **G1_SOURCE_ACCEPT**：限上表六個 G1 檔案的 exact bytes，附 N1 建議。
- **ACCEPT_NARROW_F6_SOURCE**：限 `native_capture.py`（`f6916b61…`）與 `test_native_capture.py`（`8cdb43de…`）。

兩項都不涵蓋 F5，也不授權 operator-release、Permit、CI、staging、formal 或部署。
