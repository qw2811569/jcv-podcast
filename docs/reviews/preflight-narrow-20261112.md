# 錄前檢查窄版部署包（2026-11-12）

窄版程式與 timer 欄位修正已備齊，10 項隔離檢查通過；是否放行以本票最新獨立覆核收據為準，正式機尚未連線或部署。本人只需在任務卡審閱交付。

runtime 是排程載入的程式集合；manifest 是逐檔雜湊清單；pin 是消費端預期的固定雜湊。controller 是備份、排空、換檔與回退工具。以下 SHA 是版本或檔案的指紋。

## 固定版本與交付位置

**部署來源是本分支 commit** `2ce3ba0c81b2e0f8c8b96dfe2ff1f1c096392ee8`，不是後續文件提交、PR merge SHA 或浮動分支。PR base 為 `base/p3-prod-2f7dde62`；不合併到完整 release 或 default。

| 項目 | 固定值 |
| --- | --- |
| before release | `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7` |
| before manifest | `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4` |
| before config | `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5` |
| 新 manifest | `8b5a5aecef60d9380677c38065ef0dd2ce138e2b6c5779739c270301a19eeb76` |
| 預檢檔 | `35645c6eb58c6d879b07b2392448575c9fc109e40840906a3e4ac434593fd2da`，與 a7a5467f 原件相同 |
| attempt | `preflight-narrow-20261112-2ce3ba0c-v2` |
| controller seal | `45fe2f1241f44bb1b528cc1195f7126180bf902b47335b6776924afb1b4ecd24` |
| RUNBOOK SHA | `df93dd719aff3f6c96b62749e97db29e32e188606b1add70a349bb78d5ef7c71` |
| PACKAGE-SHA256SUMS SHA | `d14f93fc143e93d56482d7892cb5db4e8ef9daf267b823f3a2b2381929de751f` |

本機交付根目錄：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-preflight-narrow-20261112/`。

- 操作卡：`RUNBOOK.md`；新封版工具與 466 檔包：`controller/`，均不進 commit。
- 四條必要路徑：`receipts/review-fix-v2b/{normal,drain,unknown,rollback}.json`。
- 額外負件：同目錄的 `rollback-verify-failure.json`、`external-drift.json`、`dead-lock.json`、`drain-timeout.json`、`next-drift.json`、`native-snapshot-shape.json`。
- 指令輸出：本任務工作樹 `.tmp/jp8-proof/`；`delivery-digests-v2.json`、`narrow-contract.json`、`controller-tests-review-fix-v2b.log`、`negative-comparison.json` 與各案例 log。失敗的工具開發輪次也保留，不算通過證據。
- 前置報告原件：`/home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-7-task/docs/reviews/deploy-prep-20261112.md`（PR #128）。

## 窄版範圍與依賴

從正式現裝基準移植 a7a5467f 的預檢程式、三支測試與 recording-preflight fixtures。manifest 仍 465 筆，只有預檢那一筆 SHA 不同，其餘 464 筆逐項相同；manifest 其他欄位不變。package 只含這 465 筆與 manifest，共 466 個普通檔。

四個直接依賴 market-fetch、previous-friday、workspace-roots、production-notify 相對 a7a5467f 皆無差異。新增邏輯只使用 Node 內建 API 與本檔函式；沒有引用 #118／#121 新增函式。既有相依鏈由窄版底下的 closure、模組載入與預檢測試補驗；沒有帶進 #118 其餘六筆 runtime 變更。

codebase-memory 的 tools／deploy scope 為 excluded，generation 為 10/30，沒有把空結果當不存在的證明；依賴結論改由本工作樹原碼、Git 差異與實跑取得。

## 本輪檢查與邊界

| 檢查 | 結果 |
| --- | --- |
| shared-context | PASS，revision 129；在開發 host jcv-code-dev 的本任務 worktree |
| 同組預檢測試在舊程式 | 52 項中 39 通過、13 失敗，exit 1；保留 before log |
| 同組預檢測試在窄版 | 52／52 通過、0 失敗，exit 0 |
| `python3 deploy/check-runtime-closure.py` | PASS；formal 465，feed 25 個入口；missing／unshipped／unresolved_code／hash_mismatches 均空 |
| `python3 podcast/tools/runtime-manifest.test.py` | 3／3 通過，含 manifest-only tree 的五 lane、模組載入與 feed verify-only |
| 全域 negative fixture 原命令 | 兩版均 exit 1，在相同舊 alignment fixture 路徑被 canonical episode 規則拒絕而中止；沒有宣稱全套綠燈 |
| 逐案例補跑相同 runner 的 46 個 `--only` | 基準與窄版均 7 綠／39 紅，新增紅燈 0；已知缺原料／歷史 fixture 不相容等負件原樣保留 |
| controller 隔離流程 | 10／10 通過；實際原子檔案寫入、backup archive 核 SHA、flock 互斥與 durable state reload |

負例套件是在工作樹 `.tmp/jp8-proof/negative-sandbox` 內從 Git 取必需工具與歷史案例，複製現存小型 fixture，另給假的 HOME／workspace 與既有 node_modules 唯讀引用；所有注入與還原只發生在 sandbox。未在真 `podcast/data`、`podcast/ep*` 或 registry 注入測試。

controller 演練用假的 HOME／systemd user 目錄，systemd、hostname、metadata 與 config 契約是明示合成輸入。五個 lane 執行真正 `verifyLaneGate`（注入正式 hostname），receiver 執行真正 `verify_release`（只替換根路徑與 metadata）。這能驗順序和檔案／pin 邊界，**不能代替 native systemd／metadata、真實 receiver CLI 或正式資料閉包**。fixture 另供合成的外部 generated browser data；正式機缺件不會由此代證。

## controller 行為與回退

- before contract 每次現算並核 release／465 檔／manifest／config／雙 pin／effective pins。正式 Git HEAD 採當下 before 保存，不拿它判斷 runtime 版本；部署與回退均不改 HEAD。
- 新備份包含 runtime、manifest、release 標記、config、雙 pin、所有已裝 Podcast unit／enable link 原 bytes/mode/uid/gid、absence、timer enabled/active/NEXT。inventory、blob、archive 都驗 SHA，恢復工具與 seal 也存旁邊。
- 只 stop 原本 active timer，沒有 stop／kill service。排空核 service state、MainPID／ControlPID、相關程序與 production lock 的真 liveness；dead／unknown 就停，沒有 unlink。寫入及驗回期間持有原 producer／receiver advisory locks，退出釋放且保留 inode。
- install 只寫相對 before 有變的 source、manifest、雙 pin 與 release 標記。config 及已裝 units 不寫；包含刻意保留的舊 postclose.timer 與 jcv-podcast@.service，disabled timer 不啟用。
- timer 停止時做五 lane＋receiver verify-only、真 root closure、effective pins、檔案／mode／absence 與受保護業務 SHA 檢查。`VERIFIED` 才能 resume，resume 後再核 enabled／active／NEXT；固定 NEXT 漂移會再停本次恢復的 timers。
- unit 的 calendar／monotonic 原設定由原始檔案與 drop-in bytes 保護；不把停止後會變的 NEXT 顯示字串放進 immutable unit contract。固定 calendar NEXT 於恢復時另外核對。
- rollback 可能直接完成並回 `ROLLED_BACK`；忙時先 `ROLLBACK_DRAINING`，再 `ROLLBACK_READY` → restore。所有還原檔先核本次 before／planned-after，外來 drift 一律保留停止；還原後仍停止，五 lane＋receiver／closure 通過才恢復原 active timers。驗回失敗不啟 timer；未知狀態／毀損備份不盲重試。
- checker 來自基準的 check-runtime-closure，僅增加明示 `policy_path` 參數；policy 另把 `.podcast-local.json` 分為 host 外部輸入，因為它另受 before SHA／pin／bytes/mode CAS 保護。CAS 是「寫前再確認仍是剛才所見的原件」。沒有豁免正式 `industry-map/latest.json` 的既有 unshipped 負件；遇到即保留 closure_observation 停下。

## 唯一一輪覆核退回與修正

第一輪受審 commit 是 9475b8cac0cac1f5f5118caa398e73cc5603ae7a，已登錄 1／1 輪，結論為 1 項 blocker，未放行；沒有被拒絕採納的 finding。原 controller v1、原 seal 與 9／9 收據保留在 controller-v1-rejected/ 及 receipts/sealed-v4/，原 seal 為 be0ba0a9ac3bb3f4b877a2f44d87c04f8901f47aee763e9327b791f94ed62d5e，不可部署。

問題是 Native.snapshot 對 timer 也強制驗 MainPID／ControlPID，但 Timer 本來沒有這兩欄；fixture 卻人工填了 PID 並替換整個 snapshot，掩蓋正常 preflight 的 PID_UNKNOWN。修正只對 service 驗 PID；fixture 拿掉 timer PID 並把整套流程接回真正的 Native.snapshot，新增 service 缺 PID 仍拒絕的案例。用同一份欄位輸入重播封存 v1 會 PID_UNKNOWN，v2 可讀完，原件在 native-snapshot-before-after.log。

覆核 final 原文在本工作樹 .tmp/jp8-proof/review-round-1-final.md。Reviewer 的 shell 因 bwrap 無法啟動，改以唯讀來源工具核原件；無法重跑的項目與二進位 archive 的獨立校驗限制，原文完整保留。主控的實跑收據不改成 Reviewer 親跑。

目前工具另封新 attempt v2；runtime 的來源 commit 與 manifest 沒變。Assistant 已追加一輪，覆核上限由 1 增至 2。v2 與本次最終文件提交的放行結果，以 Herdr 最新 reviewed 收據及本工作樹 .tmp/jp8-proof/review-round-2-final.md 為準；只有該輪沒有 major／blocker，才能交付 ready。

## 後續操作與尚未證明

下一位依 RUNBOOK 的完整 gcloud 帳號／project 命令及狀態分支執行；先獲准正式操作，再現場讀 before 與兩端 shared-context。建議週四 14:00–16:00、留到 17:30 回退；錯過則週五 08:00–09:00，避開後續 preflight／receive／postclose。實際活躍工作與本人錄音時間需現場核對。

RUNBOOK 含 EP72 真日期／集號、自動找最新完整輪、忽略 EP71 舊 config、同集舊輪 STALE_CANDIDATE、本人收據缺件／有效確認、CANDIDATE_ONLY 與 canonical_gate=NOT_RUN 的逐項驗收。該預檢會寫 latest.json，留待後續正式部署驗收，沒有在本票冒做。

**未證明：**正式機即時身分與 before、正式含資料閉包、native systemd／receiver CLI、自然 timer／journal、本輪遠端 CI、正式部署／回退、EP72 真候選／本人依賴／可錄 gate、Drive／Notion／通知／手機、本人採用與錄音／發布。這張只交窄版與受審操作包，不開啟開發 feed、不連正式機、不替正式完成簽字。
