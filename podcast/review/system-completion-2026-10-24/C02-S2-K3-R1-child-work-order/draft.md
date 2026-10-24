# K3-R1 兩檔續修草稿

狀態 `DRAFT_PENDING_ROOT_REVIEW`。本輪只寫本目錄工單/pins；不改產品、候選、refs、index、原證，不開WT/Cloud/Pi/CI。與K2並行，不revert其他worker。未來只沿用既有 `p3/calendar-child-k3-20261024`／`/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024`。

## 來源與兩階段派送門

accepted基礎仍 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。原native task `task_e_6adc46b2720083238d7a2a7814a46a1f` 的兩source作明示 **UNACCEPTED starting point**，不是重新從84ee重寫、也不是已接受依賴：

- `podcast/tools/lib/run-child.mjs` 4887B SHAe1f86403985edf111becfebd256e75289ad83c718cf01e0fde8c37c19dda01a2。
- `podcast/tools/lib/run-child.test.mjs` 9813B SHAc83f954563ad6e762759a53507db4a12551c716d894ce8f2915bad895c6a3a01。

上述兩path仍是唯一source allowlist。caller、Python、K2 sourcefresh/typed/fences、shell、manifests、package/deps、EP64/EP66、canonical/正式資料、oldH/E都唯讀。作者新小原件預定僅 `podcast/review/system-completion-2026-10-24/C02-S2-K3-R1-child-source/`。不重用或重寫原K3作者evidence。

本草稿不授權Git mutation或submit。root review後：

1. **SEED_RELEASE**：root明確release後，才沿既有小WT封兩source UNACCEPTED starting state與其來源證明、正確「本R1」release、prompt引用的全部工單/contract/pins/reference。先核14原native pins、candidate tree與root source保護，再seed/commit/push；controller不本機編修產品。種子不得引用未進seed的本機絕對文件當作者必讀項；每個promptref以gitshow逐byte可讀。保留原K3作者原件、原seed與native全diff，不覆寫歷史。
2. **SUBMIT_RELEASE**：把seed SHA、remote exact、兩source與全部promptrefs的blob/bytes/SHA交root；root獨立gitshow核通並明確 `SUBMIT_RELEASE` 後，才fresh ENV/ref/list/shared check並真native一票/attempts1。沒有第二門便停止於seedready，不以第一release推定可submit。

若root後續accepted另commit，preimage先精確核；不得整樹覆回84ee或自行rebase。原candidateindex tree `ae38202b219eef0aa9bd5eb0a6f12bd994f7ae4f`、HEAD `f06898bf7cf794b088ac269fea9aa62de4b51d72`只讀pin。Cloud作者做兩source續修，controller只回收原patch與驗證，root唯一審採。

## 已定工程契約：cleanup 的正常 identity 與失敗例外

保 accepted 舊 no-guard Promise API/result、open/spawn同步throw rejection、async child error127、舊onSpawnthrow kill/result127、timeout124、inheritedFd與pgid保護，不以新例外改無guard分支。guard開啟的正常drain成功仍 **reject原source/guard error object identity**；不可吞成resolve127或換包裝error。

root明定 **bounded drain無法證groupgone** 的事後失敗例外：必須reject具名 `ChildStartCleanupError`，`code === 'CHILD_START_CLEANUP_INCOMPLETE'`，`cause === originalError`（identity exact），error公開 `pid`／`pgid`（對應自己child）及 `group_gone === false`。絕不resolve127、未清冒乾淨terminal、僅kill syscall成功便宣稱drained。此例外只用於已起child且bounded cleanup未完成，不能讓正常drain的identity斷言改成只看cause。

API-CONTRACT須明記：後續V/M source-critical辨識還要識別此穩定code＋原cause，仍為critical failure，不能當普通模型exit；K3本票不改V/M caller。cleanup error的bounded上限沿現有groupGraceMs，不加整段await/exit/groupgone的sourceleaf鎖。

fork/deferredguard/malicious callback仍是cooperative界線：同步guard必在有效動態extent呼叫start至多一次。延後thunk失效、二次不第二spawn；啟動前拒才保spawn0/onSpawn0/log0。事後才可知的throw/thenable/bookkeeping失敗可能已有firstchild，須清理，不宣稱0firstchild；任意callback自行fork/惡意副作用不在helper能保證的0effect範圍。不新增K2 API或AbortSignal/shell方案。

## S1/S2 產品續修（只在native作者端）

**S1** 原 `run-child.mjs:44–51`：rejectAfterCleanup丟棄waitGroupGone布林。改為真判斷；drained→reject原identity，boundedfalse→上述明確cleanup error。保只終止自己的group、timer清理與單次terminal；不重複resolve/reject、不留unhandled事件。cleanupfalse原sourceerror cause不可丟失，group_gone:false不能借後來teardown的gone改寫原failure狀態。

**S2** 原 `:68–77/113`：spawn已產child，finally closeSync仍可能throw，但pgid/listeners尚未設。spawn返回後立刻建立PID／PGID與error/close生命週期監聽，再做可throw的close／onSpawn。guarded失敗判斷依實際child所有權，不能只靠晚設pgid；close失敗原throw在drain成功時保identity，有限drain失敗則cause exact。fd成功開啟恰好關閉一次、不關parent inheritedFd。guard就算捕捉start內critical錯誤，也不能洗成成功或留下無listener待定Promise。保原guarded onSpawn同步完成位於actualstart臨界段，所有await在guard外。

原同期direct的有意義正負assert保留；不刪test、不skip、不把全環境ffmpeg/Python/訊號禁用套綠。不要藉S2重構其它caller或改原supervisorfixture。

## 精準補證與10cases差額

以原 `C02-S2-K3-child-diagnostic/matrix.json` 的逐case表為基礎，不把10case數量當所有子要求已完。所有真child為隔離Node程序，fixtureowned、無網路／模型／canonical；故障注入只能針對自己持有的fd/pgid，還原在finally。測試超時必有界，失敗也確實回收自己的child。

| 必補組 | 具體最低斷言 |
|---|---|
| S1成功 | 真child已起後guard/onSpawnthrow，保存pid；reject===原sentinel；在reject被觀察時真groupgone，kill/syncbookkeeping/terminal單次 |
| S1失敗 | 針對自己group的kill失效或等價有界注入＋真OSchild仍活，短groupGraceMs導出ChildStartCleanupError；name/code/cause===sentinel/pid/pgid/group_gone:false逐項exact；不得僅mock整個wait函式或公開常數；最後恢復原kill、真清自己group並assertgone |
| S2 fdclose | 真spawn返回後，只對本次logfd close注入原sentinel；真pid/listeners已接；正常drain時reject===sentinel且gone。closefault若合併drainfalse依S1例外，不留下child或無listenererror。測fd恰好關閉/無洩漏，parent inheritedFd保持可用 |
| L1–L4補齊 | 舊exact shape/append既有log、stdout/stderr、code/PID/onSpawn；exit7/nulltimeout也核gone；原孫child存活false後test清理必assertgone，不能只poll完放過；舊onSpawnthrow127保、不改既有同步throw identity |
| G1正常 | 真guard entry→logopen/spawn→同步PID/onSpawn→guardexit→exit/groupwait完成的透明事件；真code0、pid=pgid、group_gone:true；不能只有event名而不核結果 |
| G2/G3與type | nonfunction guard拒絕0spawn/0onSpawn/log0；throw/abort在先保存start後拒，後續microtask及timer真呼叫savedstart仍永久失效；missing原例保；existinglog bytes/mtime exact；不得unhandled事件或uncaught延後throw |
| G4 thenables/reuse | 保二次invocation即使guard吞錯仍拒、最多1spawn；AsyncFunction/prethenable明核log0/onSpawn0。普通thenable在start後須保存PID、reject時核gone；其then getterthrow保原identity；有rejectingPromise時不留unhandledrejection（不以全域吞handler掩蓋），保cooperative界線 |
| G5 bookkeeping | guarded同步onSpawnthrow原identity/gone；thenable/asyncbookkeeping拒絕時保存PID核gone；guard吞startthrow不洗綠；非同步拒絕不可留下未處理事件。不改no-guard舊API |
| B1/B2 | 每case真OSwriter、原bytes/hash→request→writer改檔→ack→freshguardhash→拒下個actualstart的ordered transcript及單調clock，落小原件；有界ack/退出等待，testfinally回收writer。B1 entry前drift／B2 guard內同步fresh-read緊接potentialstart兩標記準確，不虛構不同sourcefence窗；真log0/onSpawn0/childmarker0，不冒5refs/typed/fence已驗 |

作者原L3使用open＋spawn兩種同步throw mock，不只有open。新REPORT要更正instrumentation範圍，保原報告/raw不改；mock限故障觀測，不替代真OS normal/timeout/cleanup。

## 原RED、Node24兩版PASS各保分界

原K3作者REPORT=INCOMPLETE，Node22 direct10/10、card focused3/3、rescue focused真code1/expected124不改。後來controller只對rescue原test在accepted84ee與候選各一次Node24，兩版PASS且真DRAINED124；因沒有原作者當次childlog/Pythonidentity/receipt，不可推說Node22造成RED或把舊RED洗綠。新作者須保不同run/環境原件，與本R1新suite/結果分層，不把正常本機case拿來補缺失matrix。沒有重開原native task。

## 釋出後驗收命令／原件

在既有候選WT，完整新direct suite只跑一次必要controller驗證；兩named focused各一次，保每次stdout/stderr/exit/Nodeidentity/argv/clock，無install。現有Node24及Ajv入口如下（controller路徑，不要求Cloud猜它存在）：

```sh
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test podcast/tools/lib/run-child.test.mjs
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-name-pattern='真 OS 子程序|直接子程序退出、孫程序仍在同一 group|圖卡前輪子程序尚存活時' podcast/tools/run-podcast-card-job.test.mjs
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-name-pattern='supervisor deadline drains its own detached descendants' podcast/tools/ep64-card-rescue.test.mjs
```

後兩只宣稱named focused，不宣稱全caller suites。Cloud若沒絕對Node24/loader，誠實列capability缺項，用已裝Node做可行作者check；不安裝、不改readonly test以通過。任何真RED先保原件，INCOMPLETE依root門封負件/0採，不拿大suite補綠、不私補source、不自動第二submit。

必留真native taskID/ENV/ref/list/argv/CLIexit/streams、READY一次完整full.diff、source兩blob與全部authorraw逐bytepins；REPORT＋API-CONTRACT（含cleanupfailure例外）＋逐子case machine結果/小barriertranscript＋manifest。root接手原Pi接受覆核，本worker不callPi或自行整合；沒有作者自簽accepted。

## Done、拒絕與回復

Done僅root原Pi接受＋必要原件/完整兩pathdelta exact後的 `SOURCE_CHILD_START_GUARD_ACCEPTED`；不提前關fullK/S2/CI/native/formal/V/M。S1/S2與缺測未證、cleanupfalse冒clean、原identity/no-guard API變更、漏child/listener/FD、改caller/Python、skip／刪assert／source越界、少任一seed/submit門均REJECT。

Rollback是不採本R1兩pathdelta，保原K3/diagnostic/acceptedsource及K2，不回退別人。若有後續已採需root另受控回退此兩path；本票不授權大樹reset/force或新worktree。
