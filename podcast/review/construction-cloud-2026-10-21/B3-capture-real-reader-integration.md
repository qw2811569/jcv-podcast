# B3 capture：REAL reader integration（2026-10-21）

## 範圍與結論

本次只整合 `native_capture.py` 的 `_RealReader.read` 與其合成測試；沒有執行
VM、GCP、正式 app、憑證、部署、push、模型或 D1。測試中的 metadata、systemd、
peer receipt、root/proc/fd/cgroup/kernel audit 都是明確的 low-level synthetic spy；
私有暫存目錄中的檔案、Git object、Git index、HEAD 與 manifest 則由真實 filesystem
及 `/usr/bin/git` 讀取。這不是正式環境 evidence。

## 修正的整合邊界

- CURRENT source 固定讀 repo 相對路徑 `deploy/vm-runtime-manifest.json`，不把 target
  descriptor 的私有 absolute `manifestRef.path` 當 repo 路徑。
- 嚴格解析 manifest rows，逐一比對 live regular file 的 SHA-256/mode、index stage-0
  mode/blob 與 CURRENT HEAD 完整 tree blob；`sourceDigest` 是 manifest
  `path -> sha256` map 的 guard digest，`pins` 是實際 manifest files 數，`exports`
  是 CURRENT HEAD 的完整 blob/link row 數。
- phase source summary 是 CURRENT source 的核准摘要；target 的 list-shaped
  `rows/nativeRows` 不再被 dict merge，也不拿 PRE-ff live source 去比 target artifact。
- 每個完整 sample 在所有讀取前後各做一次 proc/fd、kernel lock、cgroup audit；兩個
  sample 共四組，另有四次 UID root bracket。audit permission/race gap 會保留真實
  static reason，並令相應 coverage 為 false。
- Git ancestor 以 `merge-base --is-ancestor` 的 return code 判定；Git process 使用乾淨
  env、非 root owner、清空 supplementary groups，停用 system/global config，且在第一個
  Git process 前檢查 repo/ambient config、includes、hooks 與 alternates。
- writer lock 只列 kernel lock table 實際持有的 runtime inode，不把 persistent、未持有
  的 `.lock` 檔案當 writer。
- dirty entries 納入 dirty path 的父層 metadata；aliases 同時涵蓋 repo inventory、明示
  aliases 與 repo parent 指向 repo 的 symlink。

## 測試紀錄

指令：

```text
python3 -I -B scripts/friday-operator/test_native_capture.py
```

精確結果：

```text
Ran 17 tests in 4.139s

OK
SYNTHETIC_ONLY tests=17 failures=0 errors=0 skipped=0
```

測試涵蓋完整 `_RealReader.read` positive algorithm，未以預組 baseline 取代 reader；
同一測試建立真實 private Git repo/index/files，跑 pre/post 不同 HEAD、manifest pin count
及 export count，並驗證 list source rows、private absolute manifestRef、六個 protected
files、ancestor false、四組 audits、四次 root bracket，以及 persistent unheld lock 不進
writers。既有測試另驗證 sample hook 可接受及 active filter/hook 在 Git 執行前拒絕。

本次檔案 SHA-256：

```text
64fd0914eb52809f8fa887edafec9e1874e1a84d4f1506a7a28e3d211fd7e38a  scripts/friday-operator/native_capture.py
829d77cbeb4daee143866f62327c0e7b6f87e0c25e9d977d6d5e808c13105dcb  scripts/friday-operator/test_native_capture.py
```

文件本身在寫入後另由最終 repository check 計算，不自我宣稱循環 hash。
