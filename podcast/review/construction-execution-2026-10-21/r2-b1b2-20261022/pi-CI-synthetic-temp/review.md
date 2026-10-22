# ACCEPT_NARROW_CI_SYNTHETIC_TEMP

**Blocking 缺陷：無。僅接受 `scripts/friday-operator/run-checks.py` 的 child TMPDIR 窄差分；不是 same-tree CI、native、staging、正式部署或 whole B3 接受。**

## 審查標的與證據

已完整閱讀 packet 全部 22 檔；本 worker 僅做 source／證據審查，沒有執行測試、shell、網路、VM 或 dispatch，也沒有改 source。

- frozen base：`a20f9a95e7e1d66dcd24375c3ca2fbd2078208b5`。
- 作者交付 commit：`e45d84dc83f0a679c9ab62ff4d7ff0f89f1f61e2`；接受的是其 raw after 檔，**不是作者 production 工作樹**。
- before SHA256：`e31fd755542ac12a0bbbbbc25a154143293e39bdacd37ebd7245eeaa30a0f3ca`。
- after SHA256：`4b41572ed27104b9956a5c9d3d607126b1de9a4bf8e803a02450685260f2e7b6`（5026 bytes）。
- exact.patch SHA256：`78c9c2d4cbb76f1b28f726d5985c8a195ee08a90e001a396c2f8f8b2b3eb4e31`。
- SOURCE.json SHA256：`6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`；28 files、`nativeAllowed:false`、`formal:false`。

Root retrieval 記載已核對作者 48 個 SHA、before exact、CHILD exact，主工作樹與 frozen worktree source 未改。本次讀到的 before／after 與 patch 相符：只增加兩行註解與一行 `env.update(TMPDIR='/tmp',TMP='/tmp',TEMP='/tmp')`。

## 因果與安全性判斷

1. **因果成立，不是放寬 guard。** runner.service 原本把三個 temp 變數指向 `/srv/jcv-p3-ci/job/tmp`；原 env filter 會保留它們。`World` 的 `TemporaryDirectory` 因而建立外部 parent，撞上既有物理 `/tmp`／`/var/tmp` 限制。Cloud before 與 Root UID1001/GID1002 外部 TMPDIR 反例均為 evidence 71 OK、binding 5 中同三個 `SYNTHETIC_OWNER_SCOPE` errors，transaction 未跑。拿掉 override 的 mutant 回到相同三錯，支持修正位置正確。真第二 CI run `39762701380`／job `119770520984` 的失敗仍保留，不轉寫成成功。
2. **scope 僅為子程序環境及其後代。** `env` 是 `os.environ` 的新 dict；沒有改父程序環境、runner 全域設定、繼承目錄、sentinel 或 systemd。所有三套 SYNTHETIC child 統一使用 `/tmp`，artifacts 仍明確輸出到原位置。沒有新增參數、skip、測試替換或 fixture source 修改。
3. **PrivateTmp 可寫性在 unit 語意上成立。** 所附 unit 同時有 `ProtectSystem=strict`、`PrivateTmp=yes`：後者提供 service namespace 內可寫的 `/tmp`、`/var/tmp`，不需要把 host `/tmp` 加入 `ReadWritePaths`。child 繼承該 namespace；namespace 內物理路徑仍為 `/tmp/...`，不因 host 的 backing directory 改變而違反 guard。隨機私有 0700 parent 仍由 tempfile 建立，不把共享 `/tmp` 本身當私有 parent。此為 source 推論，不是候選在該 unit 下已成功實跑的聲明。
4. **原 guard 全保持。** CHILD 內容與邏輯未動：physical repo、SYNTHETIC parent 前綴、實體允許根、own EUID、0700，以及非 symlink regular marker／精確 `SYNTHETIC\n` 均仍檢查。probe 的外部路徑、0755、錯前綴、錯 marker、symlink marker 五例均拒絕；合法例通過 guard 後因 probe 缺 constructor 參數而 TypeError，不能誤稱完整 constructor 成功。owner-mismatch 沒有額外 probe，但原比較未變。
5. **沒有偽造 OS identity 或降低隔離。** 宣告的 `chenkuichen/1001` 只是既有 Owner 請求；沒有 setuid/setgid 或改 identity API。UID/EUID/GID/EGID/groups 前後比較、`-I -B`、清除 `GIT_*`／`PYTHON*`、原 external-checkout import 檢查及每套成功後的 source 驗證均不變。import 檢查仍是原有 checkout 範圍檢查，不將它誇大成全面封鎖所有外部模組。Cloud 真 UID/GID1001:1002 不冒充 CI UID995/GID986。
6. **原 79 cases 仍有效。** after 原始 log 逐列為 71+5+3 OK，沒有 skip；三個 binding case 已越過 fixture setup，實際到達原本的拒絕斷言，transaction 三個完整 case 也執行。一般 TMPDIR=/tmp 的同數量成功由作者報告及 retrieval 支持。不是減少測試或繞過原斷言換來綠燈。
7. **cleanup 與 sentinel 沒有新破壞路徑。** `TemporaryDirectory`／binding `addCleanup` 路徑未改；after 觀測有 0700、UID1001、realpath=/tmp 與原 marker。作者報告正常結束後 fixture 清完；retrieval 中 case-after 的 inherited-before/after SHA 相同，tmp-synthetic-before/after SHA 亦相同。沒有遍歷／刪除繼承 TMPDIR 的新增程式碼；原 artifacts 留存不是 fixture 洩漏。不將正常完成證據延伸成強制終止時必定清完。

## 非阻擋限制與接續

- Cloud 沒有 systemd PrivateTmp；候選在真 CI UID995／PrivateTmp namespace 的成功、same-tree checkout／cleanup 與完整第三 CI **仍缺**。budget 收據只證舊失敗 job 的 loaded 50min 與 unit bytes，不證候選成功。
- 本 packet 未含全部 SOURCE28 內容、native6、20 suites、36/507 與 workflows 全文，也未含 normal-TMP 原始 log、sentinel 清單原文；這些不作獨立重跑／逐檔驗證聲明。窄 patch 未觸及它們，SOURCE28 drift=[] 與 Root retrieval 是所附證據。run-checks 不在 SOURCE.json pin 列，無須因本差分改 SOURCE28；其他 pin 列未在本包重新遍歷。
- 不要求新框架或反覆跑 20 suites。Root 等原 frozen 四 jobs 全部終局後，再整合 **exact after bytes**、重新 freeze 新 HEAD，沿原 workflow 做一次完整第三 CI；保留負例與全部四 jobs 終局、同樹與 cleanup 收據，另行判定接受。

建議 Root 在受控整合樹核對 `sha256sum scripts/friday-operator/run-checks.py`，並由原 CI 執行既有 `/usr/bin/python3 -I -B scripts/friday-operator/run-checks.py`，要求 28 pins、71+5+3、0 skip、exit 0；完整 workflow 其餘命令沿原設定，不在此猜造新驗收入口。回滾只需恢復上述 before bytes。
