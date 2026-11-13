部署工具 v4 已補上暫停排程前的完整讀取預檢，以及安裝尚未換檔就失敗時的受控恢復入口；目前交付範圍只有開發機封包。本人目前不用動手；正式機操作仍須另批。

preflight 是部署前檢查；quiesce 是暫停排程、等待現有工作結束；timer 是定時啟動工作的排程器；雜湊是檔案內容指紋；before 是換檔前的原狀快照；閉包是程式會讀到的依賴檔案集合。

## 查證結果與影響

已直接核對舊封包 `controller/controller.py`、`execution-receipts-r2/install.json`、`failure-state-timers.json` 與 `deploy-result-r2.md`。原 `preflight()` 只呼叫 `package()` 與 `baseline()`；`baseline()` 驗 465 個程式檔、config、release、pins、effective units，沒有走 `protected()` 或真 root 依賴閉包。`install()` 在 advisory lock、idle、cas、baseline 通過後，才執行 `self.s['protected']=self.protected()`，而且這在 `install_started=True` 之前。

`protected()` 的範圍是 `podcast/episode-registry.json`、整個 `podcast/data/**` 以及 `podcast/ep[0-9]*/**`。因此 EP70 的 `notion-append-prefix.json` 屬於「業務資料不能被部署改動」的保護清單，不是待安裝來源。`record()` 會讀完整檔案計算 SHA256，讓 verify 與 rollback 能判斷業務內容是否被改動；不是只看路徑存在，也不是部署需要重寫該檔。

舊收據記錄該檔 root:root、mode 600，install 回 `[Errno 13] Permission denied`，持久狀態 `install_started=false`。這些正式機 facts 都來自本次讀取的舊收據，本票沒有連線重查現場。真正缺口是完整讀取清單沒有提前到 preflight，所以錯誤拖到 quiesce 之後才發生。單獨更正備份目錄的擁有者不能解決這個業務檔讀取問題。

本次用同樣三個驗收案例執行舊 controller，重現一個失敗與兩個缺功能錯誤：不可讀檔竟回 `PREFLIGHT_READY`，status 沒有 `resume_unchanged`。測試只讀舊工具，隔離檔案與收據均留在新目錄。完整結果見 `evidence/repro-before.txt`。

## v4 修改

- `read_inventory()` 統一列出程式 before/target、業務保護清單、快照/備份來源、config/release/雙 pin、effective unit 檔、互斥鎖、封包、政策，以及 before/target 兩種依賴閉包的實體讀取。每筆逐一跑 `os.access(R_OK)`，並真正開檔讀最多一個 byte，不輸出內容；失敗列出完整路徑、uid/gid/mode 與兩項檢查結果，回 `PREFLIGHT_BLOCKED`／exit 2。
- backup 必須再次完整 preflight 且與原收據相同，才建立備份；quiesce 仍須 `BACKED_UP`。不能把 BLOCKED 收據拿去暫停。
- `generated_read_paths` 明列尚未建立的 state/inventory/archive/blob/恢復工具。它們不能假報已開檔；backup 建立後，原逐 blob/archive 校驗與 quiesce 前 cas（逐檔與原狀比較）仍會驗回。
- 閉包檢查新增只供預檢使用的來源覆蓋與讀取回呼，所以能在未安裝前檢查封包版本會碰到的檔案；verify/rollback 原本對真 root 的閉包門完整保留，沒有把預檢可讀當成依賴語意已通過。
- 業務清單改用有錯即報的 `os.walk`，不默默略過無權限列舉的目錄。內容 SHA 保護未降成 stat。
- 新增 `resume-unchanged` 指令與 `RESUMING_UNCHANGED`／`RESUMED_UNCHANGED` 狀態，完整契約見下一節。
- 新 attempt：`preflight-narrow-20261113-2ce3ba0c-v4`。runtime 來源與兩份 manifest 均未改；新增受封的 baseline-runtime.tar.gz 只是讓既有 fixture 測試不再依賴外部舊工作目錄，不能拿去安裝。恢復工具也一併保存所有受封檔案。

## 安全契約：舊規則、新規則、為什麼仍安全

舊規則：只要 state 帶 error，除了 status/rollback 與合法 rollback continuation，其他命令都拒絕。因此 install 尚未寫任何檔案的 DRAINED 失敗也沒有恢復入口。

新規則：只有已記錄 install 失敗、`install_started` 嚴格為 false、`planned` 為空、狀態是 DRAINED/STOPPED，才能考慮 `resume-unchanged`。status 取得既有作業鎖後核實 before 相符，才提供完整絕對指令；執行命令時重新核同一套條件，不能靠舊 status 通過繞過檢查。

檢查包含：所有 timer 已停止；服務/PID/工作程序/production lock 均 idle；備份 inventory/archive/blob 未變；程式/config/release/雙 pin、Git HEAD、unit 集合/bytes/mode/links/absence 與 before 相符；effective pins 正確；全部業務保護指紋與 before 相符；active_timers 和 before 原本 active 清單一致。釋放作業鎖後才恢復原本 active 的 timers，原本 inactive 的維持不動。enabled/active/NEXT 讀回不符就再停本次啟動的 timers，不 kill service。

因此它只恢復已核實的舊版本，不繞過新版部署驗證。`install_started=true`、任何 drift、未知狀態或檢查失敗一律拒絕。開始恢復即記錄單次使用，讀回失敗不能重送。原 error/error_history 全留著，install/verify/resume 重跑仍被原門拒絕，成功狀態也不同於 DEPLOYED_VERIFIED。預檢與實際操作間仍可能發生權限變更或外部寫入，所以執行期的原有核對與失敗停止均保留；不宣稱消除所有競態。

如果業務資料在等待原工作完成時合法變動，before 業務快照也會不符，這條恢復路徑會保守拒絕，不能替使用者認定資料可覆蓋。v4 不遷移 v3 state、seal 或原 attempt；本票沒有替既有停止的六個正式 timer 提供可直接執行的越版指令。

## EP70 權限的兩種修法供選

(a) 改保護資訊，選 stat 的 size/mtime/uid/mode，或由 sudo 唯讀計算內容 SHA。stat 不需讀內容，但是相同大小、刻意保留 mtime 的內容更改可能完全漏掉；不建議降級。sudo 唯讀 SHA 保留內容保護，但每次 verify/rollback 都需要可信而且與當下檔案綁定的特權讀回；只算一次再永久沿用，不能證明後續未變。這要另外設計最小權限入口、當次指紋交接和防過期校驗，不應直接把 controller 整支提權。本票沒有執行 sudo，也沒有實作此方案。

(b) 正式機對這一個檔案做一次性 `sudo chown chenkuichen`，需本人另批。只改指定檔案的 owner、不遞迴、不改內容與 mode；正式執行前仍須核實該檔確實應由部署/服務帳號持有，保留原 uid/gid/mode/SHA 與可回復紀錄。這是正式持久資料 metadata 的改變，不能算在本票授權內，也不能直接套用原 v3 before。

推薦 (b)，前提是原 owner 確認它是服務帳號應讀的既有業務產物。因為它讓普通使用者的完整內容 SHA 檢查繼續工作，又不新增 controller 的常態特權介面；比 stat 降級更可靠，比每次透過 sudo 讀 hash 更簡單。真正的共通修正仍是 v4 先擋住所有不可讀路徑，不能只修這一個 EP70 檔後就宣稱不會再遇到其他權限問題。本票沒有在任何機器執行 chown。

## 驗收與證據

最終封條固定後，在隔離 pytest 環境執行指定命令，exit 0：

```text
python3 -m pytest .tmp/deploy-preflight-narrow-20261113-v4/controller/test_controller.py -q
.......................                                                  [100%]
23 passed in 406.77s (0:06:46)
```

系統 python3 原先缺 pytest，因此命令前只把本票 `.tools/bin` 放到 PATH；沒有改系統 Python 或外部 repo。原有十四項、新增九項，涵蓋不可讀檔與目錄、R_OK 成功但真開檔失敗、額外閉包輸入、尚未建立的還原讀取清單、未換檔恢復原 active timers、已開始換檔拒絕、業務 drift 拒絕、恢復讀回失敗停止且不能重送。測試使用原 fixture backend，檔案與 Node/receiver 檢查是真實隔離執行，systemd/metadata/host config 是模擬，不當正式證明。

新目錄 `sha256sum -c PACKAGE-SHA256SUMS` exit 0：

```text
RUNBOOK.md: OK
controller/baseline-runtime.tar.gz: OK
controller/closure.py: OK
controller/controller.py: OK
controller/runtime-external-inputs.json: OK
controller/runtime.tar.gz: OK
controller/seal.json: OK
controller/test_controller.py: OK
SEALED_PACKAGE_OK
```

原封包開工前後的 PACKAGE-SHA256SUMS 與 controller/seal.json 指紋完全相同：

```text
b85af9919a3a70734488279d190bf875e4e30b3f0b97c35f40cbda923d6ef6fa  .tmp/deploy-preflight-narrow-20261112/PACKAGE-SHA256SUMS
069ec9ebf40f3e1e7370d053026e658ecbb81880337ba2388efd21485e8ef596  .tmp/deploy-preflight-narrow-20261112/controller/seal.json

```

另外全量核對原目錄 78,720 個檔案/連結，`changed_paths=[]`；原始完整比對在 `evidence/original-before.json`，精簡可稽核結果在 `evidence/original-baseline-summary.json` 與 `original-unchanged.json`。沒有把不存在的外層 seal.json 當作已驗，實際封條在 controller/seal.json。

最終新 seal SHA：`374782c066b57a4f00f073032057da564f66d6eca16e21cbb0662c8ced2ceafc`；最終 PACKAGE-SHA256SUMS SHA：`bd050d9d2e4ef90f63fbf417c9eee6cdbdbf44f12a62050ff6e3be15e281c596`。runtime.tar.gz 與 runtime-external-inputs.json bytes 和原包相同。

第一輪測試執行期間主控修改受封檔案，後續 Controller 正確回 PACKAGE_DRIFT；失敗保留於 `evidence/pytest-v4-first.txt`。補收緊邊界前的完整二十一項測試也已通過；最終以本節二十三項的封條固定結果為準。系統缺 pytest 的失敗另在 `evidence/pytest-first.txt`，均未刪除或冒稱成功。

最終秘密掃描：gitleaks 8.30.1，原廠預設規則，`--redact --max-archive-depth 1`，掃描整個新目錄，exit 0、0 筆。沒有自訂 allowlist 或略過發現值：

```text
9:28AM INF scanned ~2130158678 bytes (2.13 GB) in 2m2s
9:28AM INF no leaks found

```

可查原件：`evidence/pytest-final.txt`、`acceptance.json`、`package-check.txt`、`gitleaks-final.json`、`gitleaks-final.txt`、`original-unchanged.json`。本輪本人額外介入 0 次；最終測試耗時 406.77 秒，整票執行時間可核區間從 `2026-11-13T01:06:01.894600+00:00` 的原件快照起，收尾時間以最終掃描收據與 Herdr 紀錄為準，不將此縮短區間冒充完整計費時長。token/費用來源未提供，仍為 unknown。


## 未證明與界線

- 未連正式機，沒有 SSH/gcloud/sudo/chown、部署 timer 或部署時間安排；沒有改 podcast/data、podcast/ep*、config、registry。
- 模擬 systemd/metadata/host config 的測試，不是正式 systemd 排程、正式權限或 EP72 可錄證明。
- 未恢復既有正式排程，未遷移 v3 state，未部署 v4；正式原件的目前狀態仍須後續授權才可讀回或處置。
- 未證明 Drive/Notion/手機/通知/本人採用/錄音/發布。
- 模型 input/cached/output tokens、費用及計費來源未由執行介面提供，記 unknown；本票執行期間本人額外介入次數以結案時紀錄為準。
