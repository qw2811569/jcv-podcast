# Pi bounded FF source review

**判定：REVISE（2 項 important）；B3_ENGINE 仍為 REJECT_INCOMPLETE。**

本次僅靜態讀取批准封包，未執行任何測試、Git、host metadata 或部署操作；這是同 family 角色複核，不是 Claude／跨 family 簽字。審查主體 `packet/native_transaction.py` SHA256 `a04a7064247401926e11ba1f295196af98530aaf04839c2b1ea64cf48ac361ac`。不以隔離 patch 尚未刷新 manifest 為退件理由；合版 closure／釘選由 root 負責，原 SOURCE／28 不動。

## I1 — touched 檔案／新 parent／index 的完整 mode 仍可採納外來變更

位置：`native_transaction.py::_ff_catalog_proof()`：

```python
bool(row["mode"]&0o111)==(target["mode"]=="100755")
```

regular file 只驗 executable 類別，不驗完整 permission／特殊位元；新 parent 只驗 directory 與 uid/gid，`git:index` 只驗 file 與 uid/gid。`_ff()` 隨後將這些現讀 metadata 作為 after，`predict()` 重用同一弱檢查，沒有獨立限制完整 mode。

最小反例（靜態推導，待主責實跑）：沿現有 `foreign_after_child` hook，在真 merge 成功後、回傳前執行 `os.chmod(repo/'nested/add', 0o666)`。其 approved row 是 `100644`，bytes/hash/owner 不變且 execute bits 仍為零，故可通過 `_ff_catalog_proof`；catalogAfter、effect、recomputed receipt 皆會採用 0666。Git status/source 的 executable 檢查也不會揭露這個權限變更，完整 fresh Capture 可與已污染的 prediction 相等。對新 `nested` chmod 0777 或新 index chmod 0666 亦屬同類漏洞。這不是只缺少 full-host 測試，而是 FF producer/consumer 現有規則不足以拒絕外來 metadata。

修法：在 intent 封存每個 touched artifact、新 parent 與 index 的**完整**允許 mode，明確固定 child umask／creation policy；若 Git 會沿用原 mode，從原 catalog 及固定操作規則推導。producer 與 pure predictor 都 exact 比對，拒絕特殊位元／未宣告權限改變；無法證明的形狀先拒絕，不以 after stat 當權限授權。加入真 post-child chmod 與同步 forged effect/proof 的負測試。

## I2 — raw index 的非 stage-0 狀態仍可被外來寫入採納

位置：`_ff()` 讀 `index_raw`／`ls-files --stage`；`predict()` FF 分支只要求：

```python
proof['rawIndex']['afterSha256'] == proof['rawIndex']['after']['sha256']
```

以及 catalog/effect 的自洽。`_ff_metadata()` 已正確從 approved rows 重建 **trackedIndexSha**，這項修正予以確認；但 stage-0 mode/blob/path 並不能約束 raw index 的 assume-unchanged／skip-worktree flags 等額外狀態。raw SHA 的自洽不構成這些變化由 merge 所有的證據。

最小反例（待實跑）：在 merge child 成功後的同一 hook，以相同 nonzero owner 執行 `git update-index --assume-unchanged nested/add`，不改任何檔案。HEAD/tree、`ls-files -z --stage`、clean touched bytes 全不變；raw index 被改寫，`_ff()` 卻讀取新 hash/inode 並納入 owned outcome。對這個 clean 新增檔案設 flag 不會改變既有 foreign dirty 的 patch；fresh Capture 可再次與採納結果相等。pure predictor 同樣沒有 flag／extension 或 attributable raw-index 狀態驗證。

修法：讓受控 child 在其受證操作內產生並綁定原始 index outcome，關閉／拒絕未支援的 flags/extensions，驗證所有非 stage-0 資料的固定轉移規則；不能只增加一個互相相等的 hash。raw binary checksum 含 stat cache，不能假裝單靠 approved stage-0 entries 就能重建。無法證明時 HELD／預先拒絕。加入 post-child update-index 與 rawIndex/catalog/effect 同步偽造負測試，確保不是僅比對 stage-0 output。

## 已確認的窄域改善

- 完整 descriptor 使用 manifestRef；manifest bytes、row binding、summary 都在 mutation 前導出，未見原本先 merge 再 `source['manifest']` 的 KeyError 路徑。
- 目標 rows／summary 深拷貝封存；原 index 完整 row/path witness 在每個 readonly Git query 後重驗；`step()` 第二輪 preflight 在 fresh Permit/full-Capture barrier **之前**，merge 前沒有新增 readonly queries。
- dynamic scope 包含 touched paths、parents、index、dirty/runtime/aliases；target bytes/link target、owner、deletion 與 existing parent identity 有校驗。dirty/runtime/aliases 由原 Capture 加 closed catalog 純推導，不再任意採納外來 untracked。
- protected、co-located named config/pins/units、original parent removal 的預先拒絕是合法保守界線，不要求擴大支援。

## 證據與驗收界線

封包 canonical test 確實載入 production contracts/Guard，使用真 private Git、實際 FD/flock/marker/proc/kernel lock、recursive inventory、`_RealReader._current_source()`，並獨立重建完整 private Capture 比較 semantic subject；不能把它貶為全 fake。但它未走 root Gate、完整 host `_RealReader.read()`／NativeSession 正向；metadata/shared/systemd approvals 仍 synthetic，不能證 D1。

`ff-canonical-private-r2.log` 為歷史 2 tests OK；目前 canonical source 已有第 3 個 dirty-forgery 測試，而 `ff-canonical-alias-dirty-red.log` 保留先前 2 failures。封包未提供這次 pure metadata 修正後的三測試 GREEN，不據此宣稱目前失敗或通過。`ff-root-counterexamples-green.log` 為另組 4 tests OK。Cloud 原兩實 Git案例不能代替 canonical 全比較。WAL/CAS/childgroup／restore 舊問題不重列成這次新增缺陷，但仍阻止 full-engine 簽字。

建議主責在整合工作樹（不是本只讀 worker）執行：

```sh
python3 -I -B scripts/friday-operator/test_native_git_ff.py
python3 -I -B scripts/friday-operator/test_native_ff_canonical.py
python3 -I -B scripts/friday-operator/test_native_transaction.py
```

補上上述 mode／raw-index RED→GREEN，保留 canonical fresh complete comparison，分別跑 root→nonzero 與 already-nonzero、零 skip。合版後再跑 native suites、原 run-checks、同 tree 完整 CI；D1／D2 與跨 family release review 另驗。本 worker 缺後修正完整綠燈、full-host 正向與 live metadata，未臆測補證。
