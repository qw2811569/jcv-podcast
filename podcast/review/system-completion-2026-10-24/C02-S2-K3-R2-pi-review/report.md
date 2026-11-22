# K3-R2 有限 source 覆核

## 裁定

**INCOMPLETE／0採用；不簽 `SOURCE_CHILD_START_GUARD_ACCEPTED`。**

本版 helper 有真修正；本輪沒有找到合作 guard／自有 FD 界線內、需要再新增產品功能的確定 helper 契約 bug。必修收斂為下列 **三個既有 test-proof hunks**：原 L4 的同一 owned PGID strict-gone、B2 writer 第二次 close wait 的 deadline、G6 各模式自己的350ms bounded race。外部新 probe 成功不把候選原 test 的缺項變成已修。

不重開 S2、不審 K2、不改 source/tests/fixtures/舊原件；沒有重跑 direct/card/rescue suites 或真正 caller CLI。

## 固定 subject／原件層次

- Accepted HEAD：`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- Candidate HEAD：`1fb0ca838bc084370de5f5130f000ef8a50c3f59`，metadata seed；native index tree `b85a2cb4f65c9198c05ef1fdec719671210c0ea0` **不是 commit**。
- Task：`task_e_6adc5459af40832388645b5c68bfa6c4`。
- helper 7368B／SHA `a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000`；test18942B／SHA `6126ff131ee9497b354a1ddebf134770738d05bfda9eaea841d5b93d19532f79`，本輪核 exact。
- 完整讀兩 candidate source/test、accepted 原 helper、指定工單/收件/closure。Root 的169固定檔、25native blobs、readonly9是既有獨立證據，本輪不冒稱重做全部。自己 before/after 保17個必要原件 identity及兩 HEAD exact；另列6個 local suite原 stdout/stderr的後續首次讀取 pins，再於封存核 exact。
- 原 Cloud 三版 rescue RED、本機各版 Node24 PASS 分層保留，不推 Node22因果。R2 local direct14/card3/rescue1各唯一exit0，不加總成 unique/native；作者 SOURCE_COMPLETE不是接受gate。

## 一次小 harness，四個具名案

命令：`python3 -B <OUTPUT>/coordinate.py`，其唯一 Node worker：

`/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node <OUTPUT>/probe.mjs`

只 import 真 public API；Python只做 test-only Linux `PR_SET_CHILD_SUBREAPER`，不改產品/caller/Python wrapper、不 install。coordinator只reap記錄的自有 descendant／同一owned PGID的直接adopted children，不掃全OS、不殺foreign。每個 child/await有deadline，coordinator14秒，worker11秒；正常 finally只回收本次owned processes/fixture。

實際 Node **v24.13.1**，worker PID4099916；2026-10-24T07:03:40.060188Z開始／07:03:40.787801Z結束，Node exit0、stderr0B、無timeout。完整 argv/runtime/start/end/exit/raw hash在 `execution.json`；逐case原流 `probe.stdout`，結果 `results.json`。

| 案 | 實際觀察 | 界線 |
|---|---|---|
| C1 原L4 wrapper＋surviving descendant | 完全沿原wrapper程式：owned PGID **4099924**、descendant **4099931**；wrapper正常exit0但 `group_gone:false`，SIG0初始true；kill同一group後，Python reap該descendant（wait_status9），最後真 `processGroupAlive(4099924)===false`、descendant absent | 317.94ms；不是新增另一個terminal child替代；沒有從單一PID absent倒推groupgone |
| C2 accepted vs candidate 真 no-guard正常child | 兩版都同步onSpawn一次、同result keys/code0/pid=pgid/group_gone:true、原existing newline保留並append OUT/ERR exact | 89.76ms；只證此真legacy路徑，不稱窮盡所有環境故障 |
| C3 G6真missing-parent open錯 | guard吞掉start拋錯後，**0.45ms**內reject===原ENOENT、onSpawn0/log不存在 | 使用自己的**350ms race**，不是等controller60秒；只補實測open分支，不冒本輪也跑過同步spawnthrow |
| C4 S2真close-before-close | 僅自有logfd第一次closeSync注入原sentinel；產品一次async fallback後reject===sentinel；拒絕觀察時 **fstat EBADF**、真groupgone、inheritedFD仍可寫 | 254.44ms；testfinally沒有代產品關logfd。不是stub全部OS |

owned fixture已刪。C1最後strictgone是本次新PGID的獨立實證，**不能倒寫原Cloud/local L4未emit的PGID或替原弱assert補歷史證據**。

## 讀碼核實：有進度，不抹掉缺項

### helper真修正

- `start`先記真child/PGID並安裝error/close listeners，再處理log close及onSpawn；guarded catch對所有start錯都sticky，包括無child open/spawn同步錯。guard吞錯不會洗成成功／127。
- logclose失敗後，fstat辨別仍指原owned log；只對仍owned fd排一次async close，且有groupGrace期限。已關EBADF與foreign reuse分開處理。
- `rejectAfterCleanup`等FD與group兩結果；兩者真完成才reject原error identity。否則 `ChildStartCleanupError`／`CHILD_START_CLEANUP_INCOMPLETE`、cause===原error，FD不能安全關時 `log_fd_closed:false`。`group_gone`取實測值，不能因FD失敗固定寫false；這與S3 true/foreign可寫的原件及source相符。本輪沒另重跑S3。
- nochild sticky與latch已存在，C3確實快速reject；這不等於原G6 test自帶deadline已補。
- L1 append、G4 AsyncFunction/prethenable的onSpawn0/log0、B2 guard內真fresh bytes/hash transcript，source/test都有實際斷言，不以單一helper precheck冒五refs或全caller fence。

### no-guard／新增 fstat、closefallback 的判斷

新資源動作確實不限 startGuard，不能假裝沒差額。但正常legacy仍由同步start啟動，open/spawn/close同步拋錯由Promise executor reject；no-guard onSpawn錯仍舊127流程，guarded cleanup錯則走reject，不混成127。C2真API比對正常shape/append/同步onSpawn/gone保持。

新增fstat意味多一個可失敗的OS操作，但本輪沒有具體合作輸入證明因此破壞既有Promise/error contract；單憑可對任意新syscall注入throw，或不可識別的同inode/惡意FD置換，不增加一個無限平台需求。**不列「改成只有guard才fstat/fallback」為必修source hunk**。本結論限定既定合作guard及FD ownership範圍，不聲稱任意惡意hook安全。

## 唯一有限修正清單：三個 test hunks

### T1．修原 L4，不加別的group蓋過

`run-child.test.mjs:84-107` 目前原wrapper kill後仍 `assertProcessStopped(descendantPID)`；該helper把Zombie當完成。新增terminal的strictgone屬另一PGID，不能替代。

最小hunk：保原 inheritedFD、wrapper返回false／初始groupalive斷言；保存並emit **原wrapper ownedPGID**；對同group kill／有界reap後，最終直接assert `processGroupAlive(originalPGID)===false`。必要subreaper只在test協調（可嵌入原direct test的stdlib Python coordinator），採本輪C1同形狀；所有wait/finally有deadline、只own descendants，無法reap就真FAIL/INCOMPLETE、不skip或放寬。可保留另一terminal案，但它不是這項證據。

### T2．B1/B2 writer兩段close都要deadline

`driftBarrier:311-315` 的正常1000ms race存在；超時 `writer.kill`後第二 `await close`仍無deadline，t.after只kill亦不足保證回收。

最小hunk：spawn時先登記同一close/error promise及closed狀態，normal wait與kill後drain分別race有限deadline；finally kill只own writer並有界觀察close。超時保持FAIL/INCOMPLETE，不從exitCode推close、不留下第二個無界await。原ack、freshhash transcript、log/marker/onSpawn0與原failure斷言保留。

### T3．G6兩模式各自bounded，不靠外層60秒

`G6:263-286` 的open/spawn兩模式目前都直接await runChild，舊pending bug仍可掛至controller timeout。

最小hunk：每個模式加自身 **350ms bounded observation**（timer finally清），在時限內必reject原identity、onSpawn0；原open ENOENT與同步spawn sentinel/assert及spy恢復不變。pending是具名FAIL，不能改到60秒或說timeoutMs20/30會替它settle。原addendum350ms pending RED保持原樣。

以上三hunk僅測試證明／bounded cleanup修正；**本輪沒有必要新增helper API、caller/Python產品修改、新功能或改K2**。也不因本次4 PASS先簽SOURCE_ACCEPTED。修後仍以具名原件判定，不拿綠數抵銷Cloud救援原RED或把外部harness當候選test已改。

## 交付／保存

`before.json`、`after.json`、`reference-stream-pins.json`、`execution.json`、`results.json`、`L4-descendant.json`、`owned-groups.json`及原stdout/stderr保留；manifest列自身以外hash。source/test/accepted/必要raw首末identity exact，兩HEAD不變。只有本OUTPUT新harness/report/raw；沒有產品或舊fixture修改、模型/Cloud/網路/通知/CI/VM/fullsuite操作。

一個只讀locator命令曾以candidate cwd查ROOT輸出而得No such file；已改ROOT位置讀取，沒有額外產品probe，也不算產品setup失敗。四案本身沒有setup error或retry。
