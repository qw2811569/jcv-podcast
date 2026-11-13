# 部署工具 v4 操作卡

新版會在備份與暫停排程之前，檢查完整讀取清單；安裝尚未換檔就失敗時，也有核實原狀後恢復原排程的獨立入口。本人目前不用動手；本票只交開發機封包，正式操作另批，錄完後才討論安排，本卡不指定部署時間、不建立部署排程。

preflight 是部署前檢查；timer 是定時啟動工作的排程器；manifest 是逐檔內容指紋清單；pin 是入口預期的固定指紋；closure 是程式會讀到的依賴檔案集合。controller 是依狀態控制備份、暫停、換檔與回退的工具。

## 封包與固定界線

- 新目錄：`.tmp/deploy-preflight-narrow-20261113-v4/`。
- 新 attempt（單次部署的識別名稱）：`preflight-narrow-20261113-2ce3ba0c-v4`。
- 來源仍為 `2ce3ba0c81b2e0f8c8b96dfe2ff1f1c096392ee8`，目標 manifest `8b5a5aecef60d9380677c38065ef0dd2ce138e2b6c5779739c270301a19eeb76`。
- before release `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`；before manifest `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`；before config `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`。
- runtime.tar.gz 仍只有 465 筆程式與 manifest，共 466 個普通檔。baseline-runtime.tar.gz 僅供既有隔離測試使用，不能安裝；它也受封條保護並隨恢復工具保存。
- 不安裝 config、已裝 units、registry、集數稿件或業務資料，不改 Git HEAD、不搬憑證、不刪鎖。不以新包改名重跑舊票。
- v4 不讀取或遷移 v3 的 state；不能拿 v4 的恢復指令直接恢復既有 v3 失敗現場。既有正式排程的處置仍須另批。
- 正式 controller 仍限原使用者與 native metadata 身分。不得在開發機以 Native 模式試跑；本票只用 fixture backend，也就是以隔離檔案和模擬 systemd 取代正式主機的測試介面。

## 開發機驗包與測試

在 repo 根目錄執行：

```bash
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
# 系統 python3 缺 pytest 時，先啟用本票隔離環境：
source .tmp/deploy-preflight-narrow-20261113-v4/.tools/bin/activate
python3 -m pytest .tmp/deploy-preflight-narrow-20261113-v4/controller/test_controller.py -q
```

在新封包目錄執行：

```bash
sha256sum -c PACKAGE-SHA256SUMS
python3 -c 'import json,hashlib,pathlib; p=pathlib.Path("controller"); s=json.loads((p/"seal.json").read_text()); assert all(hashlib.sha256((p/n).read_bytes()).hexdigest()==h for n,h in s["artifacts"].items()); print("SEALED_PACKAGE_OK")'
```

新封條在 `controller/seal.json`，外層清單固定操作卡與全部 controller 封包檔案。報告與本票測試收據另存，不冒稱正式驗收。

## 正式操作另批後的順序

以下只說明工具契約，不代表本票有正式操作授權。先重新核兩端 shared-context、正式 native 身分、磁碟空間與人工工作，確認原授權額度與原件；正式封包須放全新目錄，先驗外層清單與 seal。禁止使用 sudo/root 跑 controller。

每條指令先核實回傳，再執行下一條。下列指令中的 controller 路徑應使用已核 seal 的絕對路徑。

1. `controller.py preflight`：保存輸出；只有 `PREFLIGHT_READY` 才能繼續。
2. `controller.py backup --arg <preflight收據>`：再次跑完整 preflight，收據必須完全一致；只有 `BACKED_UP` 才能暫停。
3. `controller.py quiesce` → `controller.py observe`：只停 state 原本 active 的 timers，讓服務自然完成，不停或 kill service。只有 `DRAINED` 才能安裝；LIVE lock 等待，dead/reused/unknown lock 保留交 owner。
4. `controller.py install`：只允許原票的一次呼叫，錯誤後不重跑。
5. `controller.py verify`：要求 `VERIFIED`；檢查真 root 的依賴閉包、五 lane（五個工作入口）與 receiver 的 verify-only（只核對、不收稿）結果、全部程式、業務保護指紋、effective pins 與已裝 unit bytes/mode/absence。
6. `controller.py resume`：只有 `VERIFIED` 才能執行，成功回 `DEPLOYED_VERIFIED`。恢復前釋放作業鎖，只啟動 state 原本 active 的 timers，檢查 enabled/active/NEXT；讀回不符立即再停這批 timers，不停服務。

`PREFLIGHT_BLOCKED` 的輸出會列出 `read_paths` 及 `blocked_paths`，每筆有完整路徑、uid/gid/mode、`access_r_ok`、`read_1_byte` 與錯誤。每個可讀性判定都包含 `os.access(R_OK)` 與實際開檔讀最多一個 byte；不輸出內容。兩個作業鎖還會經與 install/status/resume-unchanged 相同的 open_advisory()，以 r+ 真開檔讀一個 byte；不寫內容、不取鎖，先擋住可讀但不能用實際模式開檔的路徑。失敗時沒有 backup state，也不執行 quiesce。

讀取清單包含 before/target manifest 的全部來源、業務保護清單、config/release/雙 pin、已裝 units/enable links、互斥鎖、封包、政策及 before/target 兩種依賴閉包的實體檔案。尚未建立的 state/inventory/restore archive/blob/恢復工具列於 `generated_read_paths`，明確區分「預檢尚不存在」與「已開檔可讀」；backup 生成後由既有逐 blob/archive 校驗及 quiesce 前的完整核對保護。

讀得到只證明檢查當下的權限。preflight 後仍可能有外部變動，所以 backup 會重驗，install/verify/rollback 原有逐檔核對與失敗停止都保留。動態業務輸入不能憑靜態閉包推論一定可執行。

## install 尚未換檔就失敗：resume-unchanged

舊規則是「除了 rollback 的合法接續階段，任何帶 error 的狀態都保持停止」。新規則增加一條有界例外：已記錄 install 失敗、`install_started` 明確為 false、`planned` 為空，且完整 before 再驗相符，才可恢復原排程。這不允許再次 install/verify/resume，也不表示部署成功。

先執行 `controller.py status`。它只讀回檢查結果；符合條件時輸出：

```json
{"resume_unchanged":{"allowed":true,"command":"/usr/bin/python3 <此封包的絕對路徑>/controller.py resume-unchanged"}}
```

照 status 提供的那一條指令執行；命令本身會重新取得原作業互斥鎖、核 timers 停止、服務/PID/工作程序與 production lock 全部 idle，驗備份 inventory/archive/blob、Git HEAD、unit 集合與設定、before 程式/config/release/雙 pin、effective pins，以及完整業務保護快照。state 的 active_timers 也必須和 before 原本 active 的集合一致。

全部相符才走 `RESUMING_UNCHANGED` → `RESUMED_UNCHANGED`。一旦開始恢復即記錄單次使用，讀回失敗不能重送。成功只恢復原本 active timers，原本 inactive 的維持不動，原 error/error_history 全部保留。恢復後仍核 enabled/active/NEXT，任何讀回不符就再停止本次啟動的 timers，保留 STOPPED。狀態或輸入未知、任何 drift、`install_started=true`、已排好任何換檔項目，都拒絕此入口。

沒有自動恢復、沒有清錯誤重試，沒有把新版本成功安裝的語意套到原版恢復上。status 出現 allowed=false 就保留現場，依實際阻點交原 owner；不要直接 systemctl start。

## 已開始換檔的失敗與回退

保存命令輸出及 state。install/verify/resume 非零就停止這三者的重跑。`install_started=true` 時不得走 resume-unchanged，依原回退入口處理：

- `controller.py rollback`：先停 state 中的原 timers；忙碌回 `ROLLBACK_DRAINING`，只允許 `observe` 接續。
- 觀測回 `ROLLBACK_READY` 才 `restore`；逐檔只接受 before/planned-after 兩種已知版本，外來 drift 不覆蓋。
- 原子還原程式/manifest/雙 pin/release 後，全部 before、閉包、effective pins、五 lane 與 receiver verify-only 都通過，才恢復原 timers，回 `ROLLED_BACK`。
- `ROLLBACK_FAILED`、未知狀態或命令非零，保留現場，不清 state/lock、不換 attempt、不重裝。

原工具仍保留排空逾時且 source 未改時的受控恢復規則。任何恢復都不代證稿件可錄、Notion、通知、手機、本人採用、錄音或發布。本票不安排後續部署或業務驗收時間。
