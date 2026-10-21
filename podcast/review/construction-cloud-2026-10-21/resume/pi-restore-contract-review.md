# Pi r2 有界複核

## 分層結論／證據

- **N1 symlink hook：ACCEPT_NARROW。**
- **N2 first-Git index：ACCEPT_NARROW。**
- **Owned lease：8-key／catalog 分離、atomic key、完整比較可收；projector 整體 REVISE**（下列新反例）。
- **Restore：反例成立；B 須明訂 native 最終恢復契約修訂後施工，現在不能宣稱 RESTORED。**
- **B3_ENGINE＝REJECT_INCOMPLETE；不授部署。** 本複核不是 Claude／跨 family 簽字。

已讀指定相關 source、測試與收據。`r2-native-local-tests.json` 記錄六套 26/23/25/24/21/2＝121、exit0；`r2-source-closure.json` 記錄36路徑純 bytes closure PASS，且 engineering/native accepted 均 false。我未執行任何測試，也未重新計算封包 SHA；工具回報的六模組 SHA 與 closure 列值相符。原28來源未在本包逐檔重驗，不能把 closure 收據升格成 host integration。

## 1. r1 定點修復

**N1** `native_trust.py::_pure_git_preflight` 現以 hooks directory FD、`os.stat(..., follow_symlinks=False)` 逐項要求 regular，再判 executable／sample。symlink 不論目標 executable 與否均在第一個 Git 前拒絕；未知類型亦拒。`test_symlink_hook_refuses_before_git_runs` 有 subprocess sentinel、零呼叫斷言，另驗 executable sample 可過、真 hook 拒絕。原 r1 漏口關閉；不擴稱一般 concurrent namespace custody 完成。

**N2** `native_capture.py::_RealReader.read.sample` 在首次 Git 前 `_begin_index_witness()`；`_git_result` 每次 query 後與 sample 尾端核 bytes＋完整 inventory row，最後以原 witness 建 `git:index`。第一次 A→B 不再成為兩 pass 的新 baseline。新增 replacement 反證及真私有 Git status 無副作用正例吻合修法。這些測試不是完整 inspect／RealReader 正向驗收，亦不是能撤銷已發生副作用的機制。

## 2. Owned lease：可收部分與新缺陷

`_Lease._row` 恰為 `{path,fd,dev,ino,mode,uid,gid,sha256}`；`_lease_value` 不加 bytes。`_owned_marker_effects` 另建 file catalog row 並補 bytes，符合 `_validate_phase`，Cloud 的 PHASE_LEASE 問題已定點修正。`predict` 將 private_catalog／private_observations 的 path 當整個 key，未把 `unit:/a/b` 拆成巢狀路徑；ABSENT 以刪 key 表達。`_Boundary.check` 先 complete＋完整 semantic comparison，再於私有 idle view 減去 exact own rows，未削掉完整 Capture 的 foreign 資料。

兩個 `test_native_owned_lease.py` 確有真 FD/flock、marker，以及 production phase validator；第二例驗 catalog 等於真 `_path_row`。但它們用 approval fixture，沒有 `_RealReader.read`／observe／Boundary 全鏈。adapter 的 owned-row 測試更用簡化 lease row、mock collector、假 `lease.check`，只證比較／idle seam，不證 production phase 或 host。

### 新 I-LEASE：marker dirty 一律預測為 untracked

位置：`native_transaction.py::_owned_marker_effects(publish=True)`：

```
dirty['status'][rel]='??'
dirty['untracked']=sorted(dirty['untracked']+[rel])
```

最小反例：私有真 Git repo 先 commit `.gitignore`，規則僅忽略 `podcast/data/.production-tick.lock`；marker 起初 absent，父目錄已有、其餘資料穩定。publish 後 RealReader 的 `status --ignored=matching` 觀察 `!!`，`ls-files --others --exclude-standard` 不含 marker，而 `--others --ignored --exclude-standard` 含它。projector 卻寫 `??`、加入 untracked、不更新 ignoredCollisions。故即使8-key合法，完整 subject／boundary 仍拒絕。這是新 projector 的 source 缺陷，不以外部簽字缺件掩蓋；未聲稱正式 repo 的 ignore 規則已查證。

最小修法：在 mutation 前以受封存的 before Git/ignore 資料確定分類，typed intent 綁定 dirty 欄位精確投影；無法支持的 tracked/ignored/目錄摺疊情況在 publish 前拒絕，不可改採 fresh dirty 或忽略比較。補 ignored 與普通 untracked 兩例，經真 Git 觀察驗完整 dirty/catalog/runtime/projector，再做 production phase＋完整 boundary。

**仍缺真正 full Capture positive**：未替換 metadata、peer、root proc/fd/cgroup、systemd 等 host edges 的 RealReader→canonical validation→observe→Boundary，涵蓋 guard／marker／release／close。現有真 Git＋synthetic host algorithm、真 FD 與嚴格 synthetic boundary 不足代替。

## 3. Restore 契約判斷

`private-timer-lifecycle-probe.py/json` 使用 UUID 私有 transient units、RefUnit 保物件，兩次各自 subscribe-before-call、matching job done、雙 properties readback。收據的 active/enabled/SubState 回原值，但 InvocationID 由 `c64c…` 變 `67e2…`；兩 unit 清理結果均 not-found/inactive。helper SHA 與本包一致。它直接呼叫 `_protocol`，不是 root→sealed nonzero child／NativeSession，不能升格該整合證明；但已足以構成「功能恢復≠原完整 properties」的具體反例。官方 readonly 性質是提案引用，本輪未網查。

`canonical-capture_guard.py::_semantic` 保留 unitProperties，只移除既定三項；`native_adapter.py::NativeSession._recover`、`restore` 最後仍與 release.baseline semantic 全等。因此若前面障礙均修完，這條 stop/start 歷史仍不能通過最終等式；目前可能更早 HELD，不能說已實跑到該錯誤。

**A** 保持原 baseline 等式、授權前拒絕不可逆 identity 操作是合法保守方案；但須拒絕整份相關計畫，不能跳過必要 timer actions 後稱 Friday 完成。

**B** 與 §4 的 attributable manager outcome 方向相容，但把 RESTORED 從「原 baseline」改成「原 baseline＋受證 activation 歷史」不是單純消除程式錯誤，須明訂 native 驗收契約修訂；不需也不得改原 SOURCE／28 schema。

最小可審設計：固定版本的 root typed restore-target projector，以 immutable original baseline＋驗證 sealed apply/undo history 推導完整目標；每筆 undo 綁原 apply sequence、before/after、job/unit/operation/source/PID/start、完整 properties proof。只准固定可歸因欄位，LastTrigger／foreign 事件無法歸因即 HELD。不得把 helper 整包 properties 或 fresh Capture 當任意 after 授權。

確切變更：兩處 `RESTORE_BASELINE_MISMATCH` 的 RHS 改為上述獨立推導目標；backend `restore_owned` 不得再直接指定 `originalExpected` 當結果，須逐 undo 經 intent→barrier→mutation→typed predict→barrier→durable outcome，讓 `_replay` 可重建。同時收緊 timer outcome/interface 與 `predict` 的 proof 驗證；StepResult／Capture／Permit 可不加欄位。保留 `_Boundary.check`、observe subject、`_semantic` 的全量比較與 foreign CAS，不能新增 normalization。

既知 ff effects、WAL、inode custody/restore 等仍未完成，沿舊帳維持 engine REJECT，不重列為本輪新增缺陷。

## 主責驗收建議

僅開發工作樹跑，非部署授權：

```sh
for s in trust capture systemd transaction adapter owned_lease; do
  python3 -I -B scripts/friday-operator/test_native_${s}.py || exit 1
done
python3 -I -B scripts/friday-operator/run-checks.py
```

先補 I-LEASE 反例與 full Capture positive；B 的契約／typed proof 獲審後，再補 activation undo、foreign事件保全、standalone restore／crash 驗收。private timer probe 只在另行授權的私有 dev user-manager 執行，不碰正式或 staging。
