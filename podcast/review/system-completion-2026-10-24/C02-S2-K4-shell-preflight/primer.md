K4：shell-only 剩餘窄票草案；READONLY／NOT DISPATCHED

base=84ee22d780edcc1f1f0a15dc93d5d7c6d4645458。owner：後續真 Cloud 的 shell worker；本次0執行、source/refs不變。K2 binding API、K3 runChild 均 PENDING_ENGINEERING_ACCEPTANCE；V 的 forward job CLI 亦需實際接受契約，不能只靠 K3 即稱可派。

現況（以下 source 均 podcast/tools/）：
• podcast-mainline-preflight-trigger.sh:6–10 以 script 位置定 root，僅 $1 是 Node，沒有解析或轉交其他 source 參數。:11 只 prepare-calendar --write；:13 calendar 非零僅記 stderr。:14 用 MAINLINE_WRITER_MODULE 加 --input-type=module -e import-only；成功才 :21 job --scheduled。沒有 B/G/profile/episode/date 傳遞。
• :16–23 import 失敗只通知 startup，不跑 scheduled；:24 writer 非零仍 :25 執行預檢。exit 優先序是 preflight 非零→calendar非零映3→writer非零→0；startup notify rc 沒另存。不可把 import-only 改成誤觸 writer CLI。
• prepare-research-mainline-calendar.mjs CLI 的 --closure-manifest RELATIVE --expected-sha256 SHA [--bundle-root RELATIVE] 是獨立 opt-in 分支，ROOT 固定，呼叫 appendClosureBundle；正常 --write/--check 沒接它，也沒產 B/PIN。legacy API 仍管 TWSE annual fetch/CAS/consumed guard。
• run-research-mainline-job.mjs:36–42 尚拒未知 flags；--scheduled 不能加 --episode，writer不能 --now。:22–26 launcherModelRunner→runChild 才是真模型 spawn seam。shell precheck 後放鎖再 launch，不能抵 child actual-start fresh guard。
• run-research-mainline-preflight.mjs:15→lib/research-mainline-deadline.mjs:7–15 在 MISSED_RECORDING_REQUIRED 時真呼叫 recordMissedIssuance(write:true)。shell註解「read-only warning」不能作無寫入證據。

原義務見 C02-S2-work-order/{fence-matrix-v2.json:F01–F03,forward-contract-design-v2.md:27,47–55}、C02-S2-root-dispatch/controller/continuation-boundary.md:64。F01=append G，F02=create B，F03=create episode PIN；同 physical ${bundleRoot}.lock；outer先/leaf最後，append完再取leaf驗B，BUSY不搶不刪。closure-witness.mjs:115–152 readonly；不鎖整段等待、不造第二鎖。

待派 scope：production 僅該 shell；直接測試 podcast-card-trigger.test.mjs 必要新分支。platform-runtime.test.mjs 原 bytes/assert 保持。K2 producer/closure、K3 run-child、V job及T deadline各歸原owner，不順修。
hunks :9–11 明示root/episode/date/profile/source manifest+SHA/B triple/G；:11–24 驗producer/PIN並轉交同context；:25–29 critical非零、無legacy/default/latest/retry fallback。實際flag/error/API等K2/V接受後核，不發明；排程/時鐘/金融門檻保。
新profile critical失敗須零 model/issuance/index/budget新增；不可仍呼叫可能寫MISSED的legacy preflight。新profile deadline寫入須等T port；legacy順序/通知/退出保。

必要證據（後續執行）：
1 隔離root真producer→G/B/PIN→shell→actual spawn；argv/context/ref triples一致、PIN no-op。fake-node只證transport。
2 缺/錯SHA或bytes、cross-root/episode/date/profile、bound target缺context，各非零、無模型及額外canonical delta；不退legacy。
3 F01–03原兩OS-process barrier+bound-ref漂移、同實體lock BUSY，下一mutation為0；shell scope只負責送到真producer，不能以stub計數代producer proof。
4 producer→job間漂移、job actual-start前漂移：K3/V真spawn=0，既耗budget不回購。import壞仍不誤啟writer；warning/notification錯誤不能覆critical失敗。
5 podcast-card-trigger.test.mjs:143–206 原順序/import-only/notify/exit assertions與platform-runtime.test.mjs:108 missingNode127全保。
最小既有測令（本次0執行）：Node24 --test podcast/tools/podcast-card-trigger.test.mjs podcast/tools/lib/platform-runtime.test.mjs；K2/K3/V真測令待接受。Done=真正負例＋原assert全過；rollback只撤own hunks。

Graph generation2026-10-07T03:37:38Z，9paths及tools scope excluded；精確source補證，0 reindex。pins.json七檔等accepted HEAD。
