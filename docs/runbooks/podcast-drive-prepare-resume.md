# 同日缺 research brief 的 prepare STOP 續跑

JP-2 是 source 候選；未部署、未啟動 EP71 feed、未寫 Drive。這份入口不新增 source 執行額度。原 source owner／intake 仍須核對原工單、claim、命令上限、累計用量、同 head review／CI 與正式部署授權。

## 已核原件與界線

- 基底 `release/p3-drive-flow-v3`；原安裝版 `6f468eac1f3a4c5a3b211354252c95de7e700b7f` 在這條線上。既有 producer→consumer 是 `wait-drive-session.py` → `read-drive-formal-inputs.mjs` → `prepare-drive-session.mjs` → `drive-cycle.py` 的 method preflight／既有 P1 launcher／receipt verifier。沒有增加 writer。
- 原 [#57](https://github.com/qw2811569/jcv-podcast/pull/57) 已合入；原 [#119](https://github.com/qw2811569/jcv-podcast/pull/119) 的 merge SHA 為上述安裝版。GitHub 原生讀回未找到含 EP71 的 issue；JP-2 的 scope 是程式與離線測試，不能用它重開原 source 額度。
- 本票唯讀核到開發機原 state SHA `e0bb9aad0588648d51246884d92c2b8f3f260e6c38f85f3a4b7fcb40133209be`，`STOPPED/stage=prepare/READINESS_ERROR_STOP_SEE_LOG`，pointer 的 models／external_mutations 均為 0。原 closed plan witness 為 exit 1，原 log 結尾是 `ValueError: SOURCE_REQUIRED_MISSING: ep71/cowork/brief.research.json`。沒有連正式機。
- 工單所載 service 啟動共 2 次，與模型／上傳嘗試分帳。本票沒有完整原 source accounting／剩餘額度，也沒有正式 checker 成功原件；這兩項仍為 owner live admission 的缺項，不填成 0。工單提及的 `prod-fix-result.md` 不在本機原 run 路徑，本票未猜它的位置或內容。
- Graph 的 tools 索引為 2026-10-30，相關路徑已變或被排除；本票依目前 worktree 原碼查核。

## 入口行為

一般排程維持既有 `ALREADY_STOPPED`／`ALREADY_DONE`。只有明確傳入以下三個參數才評估續跑：

```text
--resume-prepare-key <原 YYYY-MM-DD-wed 或 YYYY-MM-DD-fri-1>
--resume-prepare-request <絕對路徑 JSON>
--resume-prepare-request-sha256 <該 JSON 的完整 SHA256>
```

仍須原 `--state-root`、`--run-root` 與開發機 metadata 身分驗證。不得和 verify-only、readback、replay、method plan 或日期／來源 override 混用。新入口只消費 owner 已收回的同日正式快照，不再連正式機、不呼叫 wait、不改原 STOP marker。快照交給既有 packet producer 重建至原 key 的 `prepare-resume-1/packet`，不使用 `--deadline-reached` 放寬缺件；必須 `core_ready=true`、`research_ready=true`、`core_gaps=[]`。

可恢復範圍限於同一 Taipei 開市播出日、自然 slot 已開始、原缺 brief 的 closed plan 錯誤、原 pointer 明確證明零模型／零外部 mutation。日期、集號、runtime／state／brief／snapshot／checker／accounting pin、required source bytes 任一不符均停止。method／upload／unknown intent、既有續跑 claim、週五第二時段或 legacy intent 均不得藉此重送。週五第一時段若已續跑但未 DONE，原第二時段 fallback 也停止，先交 owner 核原件。

同一個 global writer lock 與 per-key lock 持有至整輪結束。先以同檔案系統的 exclusive link 原子發布已 fsync、含完整 accounting／charged 的 `*.prepare-resume-claim.json`，再保留原 STOP／request 並落盤 `PREPARE_RESUME_INTENT_UNKNOWN`；upload 前沿既有 `UPLOAD_INTENT_UNKNOWN`。週五 fallback 同時核對 claim、原 STOP 副本與 request sidecar；即使尚未更新原 state 或 state 缺席，也不會當成未嘗試而重送。已驗證 DONE 仍沿原收據門交第二批。每個原 intent 最多一個新 claim；中斷／失敗也不退還預留額度、不清 marker，不靠另一個 request 或 run root 再開。

驗證拒絕寫入獨立 `*.prepare-resume-rejected-N.json`，原 intent bytes 不變。接受後的 state 含 `resume.original_state`、`original_run`、新 run、來源 pins、原因、開始／結束時間、accounting、保守 charged counters 與可觀察的 model／mutation 用量。程序非正常退出時結束時間為 null，結果維持未知，不補造完成時間。

## Owner 交接封包

以下是欄位契約，不是可執行核准範本。所有 `{path, sha256}` 都必須指向 regular file 的絕對路徑，含父目錄不得為 symlink。原件需保留；source order／checker/accounting 不得含 credential。

`drive-prepare-resume/v1` request：

| 欄位 | 來源 |
|---|---|
| `schema`, `key`, `episode`, `reason` | schema 固定上述值；原 intent、原錯誤集號與具體補件原因 |
| `original_state_sha256` | 原 STOP 檔案完整 SHA，不手動改 state |
| `runtime_sha256` | 此次核准安裝版 `drive-cycle.py` 的 bytes SHA |
| `stop_witness`, `stop_log` | 原 pointer.run 內的 closed plan-error JSON 及其 isolated_output traceback，各含 path／SHA |
| `snapshot` | 既有 formal reader 收回的完整同日 snapshot path／SHA |
| `brief_sha256` | 該 snapshot 中同集 research brief 的 bytes SHA |
| `checker` | 下述原 checker 執行收據 path／SHA |
| `accounting` | 下述原 source accounting path／SHA |

`drive-prepare-check/v1` checker 收據含 `episode`、`air_date`、`brief_sha256`、`snapshot_sha256`、有 timezone 的 `checked_at`、整數 `exit_code=0` 與原 `stdout`。stdout 必須是既有 checker 的唯一成功行：

```text
COWORK_BRIEF_PASS ep<N> phase=research inputs=<原 required_inputs 數> path=ep<N>/cowork/brief.research.json
```

先收同日 snapshot，再由 owner 沿原正式入口執行 `check-cowork-brief.mjs --check --episode ep<N> --phase research`，前後核原 brief 與 required inputs SHA 相同，將原結果與這個 snapshot 綁定。checked_at 必須介於 captured_at 與本次開始之間。此 envelope 與既有 readback recovery 相同，是 operator 提供且釘 SHA 的原件交接；本機驗證不能認證遠端執行或人的授權，不能把自行填的 PASS 當正式 checker 原件。獨立覆核應直接讀原 transcript／收據及來源 SHA。

`drive-prepare-accounting/v1` accounting 收據含：

- `source_id`、`owner`：原 source 工單及既有 feed/controller owner，不換票；`key`、`original_state_sha256` 綁原 intent。
- `authority: {path, sha256}`：原工單及已核准的額度／重試決定原件，不以 JP-2 或此 request 自授新額度。
- `used`、`limits`、`reserve`：三個同 key 集合的整數 counter map。必含 `service_starts`、`prepare_resumes`、`models`、`external_mutations`；原 source 另有 command／retry 等上限也全部帶入，不省略。每欄必須非負，且 `used + reserve <= limits`；任何 unknown／缺欄即拒絕。map 中額外 counter 的命令歸屬與 reservation 仍由 intake 對原工單核實。
- 此入口是明確 CLI 續跑，不增加 service 啟動：`reserve.service_starts=0`。已知 service 次數照原帳承接，EP71 為 2；不可寫成模型次數。`reserve.prepare_resumes=1`；既有累計 prepare_resumes 不歸零。`reserve.models` 為可驗剩餘額度內的 1～3，直接限制原三模型 capacity fallback 的次數。
- mutation reservation 在模型前必須足以覆蓋整份 packet、所選方法檔、卡料與可能建立的 folders。verifier 仍沿既有逐檔及 packet-last 規則；不因額度足夠跳過驗收。外部 writer 沿既有受審 launcher／工具契約，這不是新的 server-side tool quota。

原子 claim 一落盤，所有 counter 的 `used + reserve` 即記作保守 charged 上界，不因 prepare／模型失敗改回 used。觀察用量另記，缺收據填 unknown；若收據顯示超過預留，保留實際較大數字並 STOP，不能把超額 DONE 入帳。這避免未知結果被當零，但不取代 source ledger 的跨任務對帳；owner 下一輪須先把 charged 帳併回同一原 source；claim 與 state 是同一 reservation，按同一 claim 去重，取包含已觀察超額的較大值，不重複相加。

## 待 owner 執行的 live 驗收

下列步驟本任務均未執行；只能在原授權、合格獨立 review、exact-head CI 與人工合併／部署門通過後執行。若播出日已過，不改日期補送舊集，另交 owner 裁定。

1. 核 shared context、metadata、原 source issue／PR／claim／完整累計用量與剩餘額度；不把未知記零。核同 key／其他 writer 已結束、原 state／STOP marker／lock inode／既有 receipts。EP71 當日原兩次 service 啟動照留，不新增 service 試跑。
2. 用既有 producer 補齊正式同集同日 brief；沿既有 reader 收回正式 snapshot，跑並保留原 checker 成功 transcript，前後核相同 brief 及 required source SHA。不得用本票 fixture。
3. 由 intake 對原 source 逐欄核 accounting，製作上述非秘密封包並獨立覆核完整 request SHA；核新的 immutable release source pin，不原地改 `6f468eac`。
4. 在開發端以核准新 release 的 `drive-cycle.py` 加上述三個參數及原 state／run root，**一次**執行。這一步會沿原 uploader 寫 Drive，必須已有原正式寫入授權；本文件不授權它。
5. 原 STOP bytes／SHA、原 run、新 run、claim、完整 accounting／保留額度、開始／結束時間逐項讀回；對照真正 launcher／Apps transcript，驗所有 raw SHA、唯一 packet ID、packet 最後更新、逐檔 readback。對同 key 重送一次只能 `ALREADY_DONE`，新增模型／mutation 為 0。負例只在隔離 copy 驗，不能修改正式原件來製造錯誤。
6. 若外部結果未知，停止，不重傳；先讀原 receipt／Apps raw readback，符合原 `--recover-key` 契約才可唯驗證恢復。upload DONE 不代表 app 收到、本人採用或可錄；後三項各保留原 gate／證據。

## 回退與續作紀錄

回退 source 可 revert JP-2 commits，經既有 review／CI／部署門切回原 immutable pin；保留新舊 release 與 unit 原 bytes。state、claim、STOP marker、lock inode、原失敗／未知 receipts 全部保留，不複製舊 STOP 覆蓋新 intent、不以移除 request 或改 key 回退額度。若已進入 upload intent，先依原 readback 契約處理，不能因回退重送。

2026-11-11(Wed) JP-2：只改 source／tests／本頁；正式 feed 啟動 0、Drive writes 0、Notion writes 0、正式機操作 0。正常測試呼叫真正 packet producer；formal snapshot、checker envelope、source accounting、方法檔 transport 與 uploader 均為明示 fixture／fake，不能代 live 正常路徑。初次測試漏隔離 method preflight，已停止其唯讀 app-server 並加 fake transport；未到 uploader，中止觀察留在 proof 的續作記錄；該次完整 transport log 未保留，不宣稱成功讀回。

驗證命令：`python3 podcast/tools/drive-cycle.test.py`（含 CLI、保留額度、拒絕與真程序鎖），`python3 podcast/tools/wait-drive-session.test.py`、`node --test podcast/tools/drive-session.test.mjs`、`python3 podcast/tools/drive-agent-route.test.py`；installer／runtime closure 另列本次 proof 實跑結果。測試 log、失敗原件與秘密掃描結果留 `.tmp/jp2-proof/`，不進 commit。新案例沿既有 CI 的 drive-cycle suite 執行。

作者 tokens／費用：unknown；無完整原生收據，不填 0。Reviewer 原生 `token_count` 累計 input=2,228,747（cached input=2,089,984）、output=19,673、total=2,248,420；reasoning_output=14,042 為原欄位另列，不再加總。來源為本票 reviewer session `01a1ca90-2b8f-74a0-b68b-4e5e800655c3` 的最後 token receipt（2026-11-11 12:37:20 UTC），原欄位保存在 proof 的 `reviewer-usage.json`。費用仍 unknown，未套用外部定價估算。人工介入：本人額外操作 0；owner live admission／部署／外部驗收尚未執行。測試耗時取 proof 的本次原始輸出；整體施工起點未另有計時收據，完整耗時 unknown，不拿測試時間代整體耗時。Herdr 的進度百分比與剩餘時間是估計。


### 第一輪覆核與修正（同票續作）

第一輪指定 Codex／max 覆核 `00484c43`，提出 1 項 major：只檢查 state.resume，會漏掉 claim 原件已保存、state 尚未更新的中斷窗口，週五第二時段可再走 fallback_first，繞過例如只剩一次模型嘗試的 reservation。作者已採納，先用相同中斷點重現（2 tests／7 failures，包含 orphan／legacy sidecars），再修為上述原子 claim 與跨 consumer 檢查；新增真正持久 claim 後、尚未存任何 archive 就中斷，以及 verified DONE 保留原補料路徑的正例。

第一輪結束時，修正後的新 commit 尚未獨立覆核，原最多一輪額度已用完，因此未送 Ready，也未 push／開 PR、合併或部署；沒有以本地測試代第二輪。原退件、修正前後測試與原 reviewer 報告均留在同一 proof。Reviewer sandbox 的 shell 因 `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted` 無法啟動，覆核採 exact diff／原碼與 coverage；135 項舊 head 測試為作者實跑，非 reviewer 獨立重跑。

2026-11-11 同票續令：Assistant 已追加一輪（總計兩輪），第二輪核對 claim 修正與最終 exact head；最終 verdict 以 Herdr 覆核紀錄及同一份 Proof 為準。此追加不把第一輪退件改成通過，也不增加正式 feed／模型／Drive 額度。追加授權事件為一次 Assistant 操作；是否包含本人手動操作未提供，後續人工介入記 unknown。
