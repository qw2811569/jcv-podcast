# K3-CHILD 窄工單草稿

狀態：DRAFT_PENDING_ROOT_RELEASE。此輪只讀準備；未建工作樹、未 submit、未跑產品 tests、未呼 Pi/CI/VM。須 root 明確 RELEASE 才可沿既有 native dispatch 流程建立 sparse WT、seed/push、fresh ENV/ref/list 及真 Cloud 一票。root/controller 不寫產品 source。其他 worker 並行，禁止 revert 他人。

## 所有權與依賴

accepted baseline `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。精確兩 source allowlist：

- `podcast/tools/lib/run-child.mjs`
- `podcast/tools/lib/run-child.test.mjs`（accepted base 不存在，new direct test）

其餘全部唯讀，包括 K2 的私有 source-fresh helper、typed companion／5refs、calendar API、所有 caller、shell、CI、package manifests、正式資料、EP64/EP66、old H/E。K3 不依賴未接受 K helper，不猜 K2 新 API。只提供 generic `startGuard` opt-in 介面；K2 接線另票。本票與 K2 source 無交集。

前 K native candidate 的 `run-child.mjs` 3274B、SHA325109f361b96969889942c9eaceac8e0e4545feeb4ac97d8fb752b7b1f3ad34，只作 UNACCEPTED reference，不能當已接受 starting point 整檔覆蓋。該版把 guard/open 錯誤 resolve127 且 thunk 未過期，均不合本票 contract；新票從 accepted source 做窄 delta。完整 pins 見 pins.json。

## 不變的舊 API

`runChild(file,args,{cwd,log,env,timeoutMs,groupGraceMs,onSpawn,inheritedFd})` 仍回 Promise；未傳 guard 的既有 caller/result 不改。保 `code/pid/pgid/group_gone`、非零 exit、timeout124、child error127、兩串流同 append log、detached group、inheritedFd、timeoutMs:null、onSpawn 同步單次與舊 onSpawn throw 的 kill／result127 行為。`processGroupAlive` export/invalid pgid 語意不變。

特別保 `fs.openSync`／同步 `spawn` throw 原本由 Promise executor 形成 **rejection**，不得改普通 resolve127。要用 sentinel error 做 identity 斷言，不能只比字串。異步 child `error` 是另一條既有 resolve127 路徑；真模型 wrapper exit7 是 code7；三者不可混為 guard 拒絕。不改舊 caller 來配新結果。

## 新 opt-in startGuard contract

1. `startGuard(start)` 為同步 cooperative guard。`start` 在 Promise executor 內、guard 的動態同步呼叫範圍內才有效，最多啟動一次。該臨界段須實際包住 log fd open、OS spawn syscall、取得 pid/pgid 及同步 `onSpawn({pid,pgid})` bookkeeping、fd close；不能 guard 完後另排 start。`start` 的回傳可供 guard 同步傳遞，不以未接受舊版 `returned === child` 當新 contract 必要條件。
2. 正常來源檢查在 `start` 前 throw／AbortError：原 error object rejection，spawn0／onSpawn0／log0（未建立、既存 log bytes/mtime 不變），不開 fd、不改其它 initiating state。nonfunction／已知 AsyncFunction 可於起步前拒絕；任意 function 回 thenable 必須識別，不可 await。
3. guard 回傳但沒同步 start 即拒絕並使 saved thunk 永久失效；microtask／timer 延後呼叫不得開 log/spawn/onSpawn。第二次 invocation 不得第二個 spawn；就算 guard 捕捉二次呼叫錯誤也不能將違約洗成成功。不得用單純 callback counter 代真 child/sideeffect 斷言。
4. 事後才可知的違約（已 start 後 throw、回 thenable、重複 start、guarded onSpawn throw／非同步 bookkeeping）可能已產生第一 child。**不能宣稱這類 0firstchild**。保原 throw error identity 作 rejection；終止僅自己產生的 detached group，真 wait groupgone 後才 reject，並保觀測原件。若清理無法證 groupgone，該驗收 RED，不冒完成。合成 invalid/async/reused/missing-start error 要具名；不吞成模型 exit127。
5. 生命周期監聽要及時註冊，避免 onSpawn/guard throw 或 child 快退引發未處理 error、漏 close／timer。fd 成功開啟後必恰好關閉；open/spawn 同步失敗須 0child、保 rejection。guard 的 leaf 釋放後才 await exit／timeout／groupgone，不把整個 runChild Promise 等待鎖進 source leaf。
6. `abort` 本票只測同步 guard 的 AbortError/已取消來源拒絕；不憑空增加 AbortSignal/cancel API。無 guard 既有 onSpawn 行為保；有 guard 的 source-critical throw 按上列 rejection 傳遞。
7. 此介面只承諾 cooperative guard 的實際 start 邊界。任意惡意 callback 自行作副作用、第一次 start 後才回 Promise/throw，不能保證第一副作用為0。也不宣稱本 helper 已覆所有 source refs/fences 或 direct-spawn caller。

## 必要驗收矩陣（新 direct test、真 OS child）

使用 `process.execPath` 真 Node child、隔離 mkdtemp、每例 finally/t.after 精確清自己的 pid/group/temp。無模型、網路或正式資料；不可 skip、放寬 assertion、mock 掉 actual spawn。可用 mock 僅量測 syscall 次數／注入同步 throw，須與真 OS 結果分層。

| 組 | 必須保留的觀測／斷言 |
|---|---|
| L1 舊正常 | stdout/stderr 各唯一 nonce 同 log；exit0、整數 pid=pgid、onSpawn單次且 Promise 回傳前已登記，groupgone=true；exact legacy shape |
| L2 舊非零/timeout | 真 exit7→code7；真 long-running→124/groupgone；timeoutMs:null正常退出；wrapper錯誤不變guard錯誤 |
| L3 舊故障 | 真不存在 executable 的 asyncerror→127；open及spawn同步throw→同identity rejection；舊 onSpawnthrow→127並清child；fd無洩漏 |
| L4 舊資源 | inheritedFd 可由真child讀寫驗證，parent fd仍有效；wrapper先退出而同group孫child存活→group_gone:false，test清理；processGroupAlive舊保護 |
| G1 正常guard | entry→logopen→spawn→sync onSpawn→guardexit→後續childexit 的可驗事件；guard内pid已登記，await/groupwait在guard外 |
| G2 起步前拒/abort | 原sentinel/AbortError identity；spawn0/onSpawn0/log0；existing log bytes/mtime exact；拒絕後savedthunk失效 |
| G3 未呼叫/延後 | 無同步start拒絕；保存thunk在microtask及timer真觸發仍0child/0log；不留unhandledRejection/uncaughtException |
| G4 二次/async | 二次同步invocation即使被guard吞錯也最多1spawn；AsyncFunction起步拒；普通function回thenable涵蓋start前及start後；後者清group才reject |
| G5 throw/bookkeeping | guard實際start前throw→0child；start後throw及guarded onSpawnthrow保identity並真kill/groupgone後reject；async onSpawn不可冒同步bookkeeping完成 |
| B1 漂移beforeguard | 獨立真OS writer以兩向barrier寫改本地generic source file；guard讀到drift後拒，child marker/log/onSpawn均0 |
| B2 漂移beforestart | controller固定原bytes→writer收request改檔→ack落盤→同步guard重新讀hash→下一actualstart被拒；保存ordered transcript/bytes/hash，0child/log/onSpawn；非只測模擬boolean |

B1/B2只證「generic檔案漂移發生於childstart前、後續啟動遭擋」。barrier等待在guard外；guard內只同步fresh檢查＋start。禁止利用阻塞整段 await／更改 shell，或宣稱已證 K2 5refs/typed/fences。

## 既有 caller 及最小 closure

已精讀 accepted helper 全文；`run-podcast-card-job.mjs:42/46` import/reexport，原 direct tests `run-podcast-card-job.test.mjs:1321–1340` 非零/timeout/孫child；後一例 `:1342` 原 PROCESS_WAITING fake runner只證caller receipt，不能當新OS guard證據。`ep64-card-rescue.test.mjs:155–175` 真 python supervisor/inherited flock fd/late-write否定原件要保。

其餘現有 shared caller readonly：`run-research-mainline-job.mjs:23–26` bash launcher/no guard；`ep64-card-rescue.mjs:235–247` 與 `ep64-reviewed-repair.mjs:258–273` python supervisor + inherited producerFd。不執行這些正式 entry、不重開EP64。author另有direct spawn，不宣稱K3已接author防護。

新 direct test只有 Node builtins＋helper（最小兩檔）。caller targeted regression import較廣，sparse可收 `podcast/tools/` 加既有 package metadata，需先 read-only列closure/allocated size；不複製歷史ep資產。原 episode-types.json/ep64-producer-child.py/production-lock/cowork-session-guard 等保留不改。Ajv沿既有main node_modules，使用現有 loader，不install、不造新dependency alias。

## RELEASE 後精確命令與封件

於未來 isolated candidate repo root（非現在root）執行；Node24既有實檔：

```sh
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test podcast/tools/lib/run-child.test.mjs
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-name-pattern='真 OS 子程序|直接子程序退出、孫程序仍在同一 group|圖卡前輪子程序尚存活時' podcast/tools/run-podcast-card-job.test.mjs
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-name-pattern='supervisor deadline drains its own detached descendants' podcast/tools/ep64-card-rescue.test.mjs
```

後兩命令為明示focused regex，未選case不算全suite綠；新direct完整suite需0skip。每次stdout/stderr/exit/Nodeversion/command獨立原件。RED先保原件，不本機補source、不重record洗綠；wrapper故障/guard拒/清理未完分層。若closure缺件或環境失敗，具名HOLD，不安裝。

Cloud沿既有P3 `cloud/dispatch.py` native入口；fresh核ENV/ref/list後只派本兩source。保存真taskID、CLIexit/streams、READY完整full.diff、作者raw逐byte pins。controller回收逐path exact，sourceonly diff不得多source。root唯一處理原Pi覆核與採用；本工單不授權controller本機寫產品或合併，不調其他caller。

## Done／拒絕／回復

Done僅 `SOURCE_CHILD_START_GUARD_ACCEPTED`：兩path原生作者來源/完整diff exact、新direct全終局、上列具名group與兩barrier逐證、必要既有caller回歸保、root原Pi接受後root窄採。不是K2/sourcefresh接受、43row/90effect全包、CI、native/staging、正式製作或full S2 Done。

零child假證、guard拒被吞127、no-guard rejection/API改變、延後/重複spawn、清理group未終局、缺onSpawn真同步、跳過負例／tests或越allowlist均REJECT。原K負件保。Rollback由root不採兩delta；已採則另受控回退本兩檔，不回退K2/別人。draft固定後只回root review，未 RELEASE 不建WT/派送。
