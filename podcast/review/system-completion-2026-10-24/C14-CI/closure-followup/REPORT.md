# C14 closure followup R3 — source candidate / full Friday RED

結論：12 unique source 的兩份原生 Cloud 候選已封存可供 root 真 Pi 覆核；本輪唯一完整 Node24.13.1 / Chrome Friday 是 **806 tests、805 pass、1 fail、0 skip、native exit1**。不得宣告整票或 exact-H CI 完成。原30失敗逐名映射為29通過、1同名但改走更深的 async guard 失敗；不能稱30全綠，不能把隔離結果拼成完整套件綠。

- 第一票 source `b7b32f9fc72bdb0a3cd9bdd6caec879521761bda`，seed `9c1f29800005529832313c7e56298110eedaba7b`，task `task_e_6adbfedb80188323b25d39a15d5f4b54`。
- 第二票 source `d573be80b0df267aaf170db74f1075dbd0e7daed`，seed `2acae2b73edb8b55108bb75f4cecbfdcf17f102f`，task `task_e_6adc059b92708323aa805c2d402e060d`。
- 第二票 seed 真 push / remote 等值後，只 submit 一次；原生 ENV `6ad1968ccfd48191988f35f28ba7b8a8` list / exec / READY status / full diff 的 stdout、stderr、exit 均保留；無直接 API、無重投、無其他模型。
- 第一 native diff 304992 bytes / SHA256 `ffd5611312b4c4ae6a6c03fbcf92cf7033daea0468e3f45ff5d70a8f021c5bc9`；第二 native diff 293095 bytes / SHA256 `464bc3c903d92e74107e5222a1ea7e48db943ee7cafb09512155545676a39644`。兩原件路徑見 `review-package/native-tasks.json`。

第二票依 `work-order.md` 只改五 duplicated fixture test 與兩 shared fixture。前者重建合法10/23 synthetic休市 intake，lastcomplete10/22、零postclose新sessions/rows與精確recheck；後者明示synthetic，完整重建 scan metadata.market_as_of_date10/22、TWSE/TPEx ordinary_share breadth/raw兩列10/22、snapshot/calendar-observation/seals，而非只補metadata隱藏空rows。正式helper、annualcalendar與policy未改。原assertion沒有移除／更改，普通交易日語義不放寬。12source逐path pin見 `review-package/source-pins12.json`，二票7source與14protected seals見 `controller-source-seal.json` / `controller-baseline.json`；全套後12+14核對不變。

負件分層：

1. 第一票本機原完整 Friday 793/763pass/30fail/0skip/exit1，其原始stdout、30cases與兩根因native probe均留在seed evidence。第二票 `controller-readback.json` 精確對應29pass和1同名新分支fail；原十個COWORK_BRIEF_BLOCKED的cases全已沿真產消費者執行並通過。
2. Cloud作者原件：第一票缺browser負件照存。第二票實際Node24.15.0，指定Node24.13.1未供應；browser install HTTP403 Domain forbidden；five-files12/4pass8fail，focused128/123pass5fail，full793/757pass36fail，0skip。這些均非指定runtime綠。作者只pin五tests缺shared兩檔；原件不補造。controller另有七source完整pins，驗作者五pins及每個command輸出hash一致。
3. 本機指定Node24.13.1與既有Chrome151.0.7922.34，零依賴install；完整Friday只跑一次。`controller-verify/friday.stdout` 99436 bytes / SHA256 `ccd51fb4add0fa33fe380e7063f203fb8481d698441a39ec0cbb172743ea4008`，stderr0 bytes，native exit1。806/805pass/1fail/0skip。以本輪唯一outer footer為準；不把inner footer和outer相加，也不以兩輪總數差當獨立coverage。
4. 唯一新失敗：`friday-generation-integration.test.mjs:155`，`SYNTHETIC carousel original visible financial text REJECT repairs new capture and five gates`，原REJECT成立後修復走到freeze-published-calls rendered text，`card async state 未在 2000ms 內收斂`。這是新暴露的真阻擋，不先命名flake、產品bug或harness bug。
5. Controller外層原設1800s短於CI45min，是本票controller錯設。01:51:46Z僅SIGSTOP own Python PID3378161；原Node3378163/startTicks102295143及Chrome未signal。02:01:31Z先封原Node zombie rawstat/kernel rawexit256/decodedexit1與完整footer，再SIGCONT wrapper；wrapper原樣正常回收exit1，沒有TimeoutExpired或硬寫exit0。Node rawduration1934729ms，wrapper收件wall時間包含暫停，不能當精確Node死亡時刻。全程於45min上界前完成。見controller-watchdog-adjustment與native-node-completion-before-wrapper-resume原件。
6. 唯一一次隔離同case：02:01:36Z開始、02:06:25Z自然回收；原Node24.13.1 / Chrome151.0.7922.34，1test / 1pass / 0fail / 0skip / exit0，duration287778ms，stdout96403 bytes / SHA256 `b2b66ddb1e03e84c42faf705c30396aa90172cb0280d467611059fa8ba1bb72a`，stderr0 bytes。原600000ms test / 2000ms guard / 120ms idle保持；12pins跑後相符。隔離PASS不證本輪full RED原因，也不能稱flake。`isolated-async-result.json`保完整argv/runtime/Chrome，`isolated-async-resources.jsonl`每秒留負載、記憶體、Node/Chrome descendants、原兩ASR PID/startTicks/CPU/RSS；摘要見review-package/isolated-resource-summary.json。

唯讀trace見 `review-package/async-red-readonly-trace.json`。`freeze-published-calls.mjs:377` 真file goto domcontentloaded後直接 `waitForForecastRoleReady`；guard `forecast-role-rendered-text.mjs:379–436` 同時要求fontsLoaded、六類pending零、mutation idle>=120ms、frame identity兩次穩定及無workers/popups，budget用原生performance.now。錯誤只輸出lastStates，省略fontsLoaded/frame key/stablePolls/逐步耗時；pending0與msSinceMutation1329ms不足判定應該放行。test synthetic-clock只改Date，不改performance，未證是clock導致。失敗當刻無每秒resource，後補快照與隔離資源均不得倒推原因；沒有停止外部ASR或其他工作。

第一票同bytes既有證據128/128 focused、56 trust、21 writer-skill與F2真helper fault24cases（12seedRED/12candidateGREEN）保持獨立，不重跑、不相加成unique coverage、不替代本輪full RED。M1 fast normalized SHA全套後仍 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`；skill exact命令在既有required friday-cards正常步驟。真同H四required job execution/blocking由root後續CI驗，worker未dispatch CI。

覆核入口 `review-package/pi-review-prompt.md`、`source-pins12.json`、`native-tasks.json`。worker唯讀檢索未找到原C14工程Pi thread，明記NOT_IDENTIFIED；只核到全案plan thread `f689ba75-f693-47c3-b2ff-f1aa9e46657c`，不能冒稱工程thread。root沿其原thread做12source整審。尚未root採source、未merge、未CI、未formal。

資源摘要：隔離共288個逐秒樣本，load1範圍6.65–8.11，MemAvailable最小16580316kB。兩ASR scripts為run-offline-asr.py / transcribe.py，PID與startTicks連續；這是共存證據，不是async失敗因果。full失敗當刻缺這些逐秒原件，不能用隔離或後補快照倒推。

Done限制：作者因runtime/browser阻礙未交指定runtime作者GREEN；controller保真RED→後續pass/新RED之逐case證據，未補造作者GREEN或缺的兩pins。完整Friday仍RED，requiredCI未跑，當前狀態為SOURCE_REVIEWABLE / FULL_SUITE_RED，不標完成。未派工後續提案在review-package/async-red-next-work-order.md。controller-closeout.py是先前未執行的GREEN-only草稿，實際readback使用final-readback.py與controller-readback.json，不執行草稿湊驗收。

Evidence提交前git diff --cached --check原樣exit2：只列原生diff/stdout/apply stderr中的既有空白（見evidence-whitespace-check.json與原stdout）；不清洗作者或native原件來湊check。source未本機改動。
