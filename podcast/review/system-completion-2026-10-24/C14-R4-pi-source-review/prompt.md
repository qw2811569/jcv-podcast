# C14 R4 六 fixture 原 thread 實作覆核
續 thread f689ba75-f693-47c3-b2ff-f1aa9e46657c。你上一輪 source 審在 02:08:06.010Z REJECT，R1 是六 helper 把 last-complete 22 雙市場 rows 全刪；舊全案 plan 接受從未當工程接受。現在唯一新真 Cloud task task_e_6adc15725bd88323bdd2b7b44ac026ff 已 READY。請做這一輪獨立 source 覆核，不本機修碼、不另派模型、不開 Claude、不跑全 Friday suite、不部署或改正式/canonical/交易。你不是單獨在 codebase，保其他人的 edits。

先讀 /home/chenkuichen/.config/jcv-development/AI_CONTEXT.md 並跑 shared-context.py check，最新 root rev87 PASS，SHA9c027d8d04f7b01f4acc9df13573b73b7831e655f4b5446b0b11c44bc70da737；確認 physical cwd/repo/host。CI admission 已由原外方 owner 合法恢復，不要再沿舊HOLD。graph tools excluded，可精確 source/rg，不reindex。

Accepted root /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024，HEAD f709ca7c283e6e49c60012bdeb39e01574895d62。
候選 /home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-row-retention-r4-20261024。
source frozen seal07104272fb477ad5b6a42d36c97865f6fef529a6。
seed43b8a981257f1b0492f691e497b477cfd75a7c55、ref p3/c14-row-retention-r4-20261024。以f709為base，先帶前兩task合計12paths的明示 UNACCEPTED startingpoint09f6d41b，再僅六duplicated fixture helpers修正。新 native full189734B SHA f420af1c85d8d6de8866143448da2722763158ecb026f72aabc58a11a6c6be35，作者原件保留。

審查入口候選下 podcast/review/system-completion-2026-10-24/C14-CI/row-retention-r4/review-package/pi-review-prompt.md，及同dir source-pins12.json/review-state.json/native-task.json。請先讀此實件了解完整12pins和既有斷言，完整合計unique12，本票exact6；其餘六paths保持前輪sealed startingpoint，不把未接受候選稱accepted。
本票六testfiles：
podcast/tools/friday-card-scope.test.mjs
podcast/tools/friday-legacy-usage-accounting.test.mjs
podcast/tools/friday-recovery-busy.test.mjs
podcast/tools/friday-recovery-launcher.test.mjs
podcast/tools/friday-recovery-render.test.mjs
podcast/tools/lib/friday-runtime-resources.test.mjs

已知原驗收與 fresh 新負證：
- worker以六實際sealedFutureResearch helper各一次執行，原seed每路current/canonical rows0；新候選六路兩pack各2rows、TWSE/TPEX普通股/raw及parentrefs閉合，六case PASS。不是regex換日期證明。17protected及M1 normalized SHAa4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99保。
- 作者實際Node22.22.2，helper6GREEN；直接30test 17PASS/13FAIL（缺browser），原件保，不能說Node24成功。作者兩command metadata實列六sourcepins，不憑先前報告猜漏pins。
- controller Node24.13.1 直接六檔一次正在跑 session67713，原2700s guard不改、不重跑。報告若在讀取時已落footer請核exactsource/argv/exit；若未完明示pending，不以它否認下個已成反例。
- 新真正canonical consumer反例：六canonical pack rows/as_of是2026-10-22，session_dates仍[2026-09-29,2026-09-30,2026-10-01]；既有真bothMarketsAdvancingSharePct拒『session_dates必須唯一且尾日為22』。current日期22正常。每路原件：
  .../row-retention-r4/actual-canonical-consumer-six.json
  .../row-retention-r4/controller-helper-green-data/{0..5}/actual-canonical-consumer.json
  以及同dir canonical rawbytes/pin。0PASS/6FAIL，讀前一次六helper產物，沒有regen/修改data。這是source合法資料日期問題，不是harness問題；請獨立核counterexample與既有完整Friday closure契約，不能僅以rows非空簽Done。
- 另一初controller marker harness只允許字串，synthetic:true實際合法，已分層保存原r0並窄修自己的harness。別與上述真consumerRED混為一談。

前輪負證原樣保留：
舊完整Friday唯一一輪806tests/805PASS/1FAIL/0skip/exit1；唯一rendered-text idleguard2000ms案單次isolated1/1/exit0/287778ms，不能覆蓋全套RED，這次不再跑全Friday（留最終H2四required一次完整）。
root原外wrapper1800s設定誤，精確SIGSTOP ownwrapper後先封Node Z/kernel256、再SIGCONT自然exit1，原生根本沒有TimeoutExpired。你前份報告把root預防式提醒讀成使用者說曾有exception，root已在C14-CI-pi-review/root-wrapper-history-clarification.json更正；不編造raw或改你舊報告。這個metadata更正不是新的source R1，別讓它掩掉真正fixture缺陷。
前F2完整closure seed12RED→candidate12GREEN、原bytes/missing/blocked保持、model/producer0，及M1 fast normalized恆等、Skill同命令移既有requiredFriday均有封件，請在累積12source判定保原結論。SOURCE28/native36/45job50loaded、原claims保。

只在 accepted root /podcast/review/system-completion-2026-10-24/C14-R4-pi-source-review/ 新增 report.md、summary.json、必要獨立diagnostic/stdout/stderr、source-before-after-pins/evidence-manifest。prompt.md已存在不覆寫。不得改candidate六fixture或其餘production/tests、不得寫原raw/舊報告；要跑最小反例只用本目錄isolatedcopy，復用六既有輸出足夠時不重跑昂貴browser。
verdict SOURCE_CI_CLOSURE_ACCEPTED_NARROW 或 REJECT。請列每個真反例→原契約→可修exactpaths，six驗一次整合（不要六次小票／只改斷言），明示本機tests與最終同版CI的界線。若六date反例成立，source不能因6rows綠或部分suite綠被接受。結尾核12frozen pins未變，native/staging/formal/fullC14仍false。
