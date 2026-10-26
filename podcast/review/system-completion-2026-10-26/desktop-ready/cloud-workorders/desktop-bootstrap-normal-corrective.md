# Bootstrap-normal corrective：先完整新集正例，再修同owner兩階段

Root/Pi/原Claude裁定後派單一Codex Cloud作者；本文不派模型。你不是唯一作業者，不覆他人，不啟模型/Cloud/子作者。CI/transport可獨立平行，此票writer/phases/producer/web不可再拆互欠API。

## 起點／scope／預算

Root封未接受tree`7e947a832a53cc216e2508ff8ff9f24e6361c658`為starting input；ancestor accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。核真seed commit/tree後，全文讀bootstrap-root-audit.md、原Pi／Root對A與Bootstrap裁定。**全部84→最終delta重審**；A/Bootstrap皆未採，211/211只保focused，舊final210/208/2、所有UNKNOWN、已用額度不歸零。

本票owner files（`podcast/tools/`前綴）：native-phases/writer/web-session/source-freeze/author-policy的lib source及原test；run-cowork-handoff、run-podcast-author-job的source/test；podcast-friday-author-trigger.sh。為復用原採用引擎，另具名run-podcast-inbox-job.mjs/.test.mjs的**research transaction共用hunk**，不開舊queue、不改normal inbox選路。新增`lib/podcast-native-bootstrap-normal.test.mjs`及必要純fixture child在`testlib/native-bootstrap-provider.mjs`；不抽複製一套production checker/consumer。

證據僅`podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/`。其他owner、external checkout、registry/已錄/已發/持倉、authority provision/reset、workflow/manifest/lockfile唯讀；不裝套件、真provider網路/模型/正式write/排程/Notion/通知，不建新平台或整棵工作樹。

Root新預算4個dev驗證命令＋freeze後1個focused完整＋原Pi1次；作者不補舊票、不自重送。**第一dev必先跑下列新public正常案，在starting code上先記真RED，當時不得先改production碼**。之後在剩3dev內修同根因，final首RED停、封後0改版重跑。每top-level invocation及子程序argv/版鏈全留，不用driver藏額外suite輪。

## 第一dev：精確fixture與provider讀權

新normal test重用原`lib/podcast-web-session.test.mjs`已export的`genuineEpisode`／`researchStagedMarkdown`／`authorRaw3`；其IS_ENTRY已防import時註冊整套tests。**不用author-job小fixture**（它的brief、inspect、runner是mock）。

初始：`genuineEpisode(t,'wed',{stopAt:'research-brief',episodeNumber:58,freeze:false})`，保真buildCoworkBrief/writeCoworkBrief/checkCoworkBrief及原合成上游post-close/material/intake/方法資料。明assert研究brief有效，但research-pack、writing brief、raw3、reservation均不存在。若採更早stopAt:'raw'，同一原public producer步驟必真產brief，不能手組empty required_inputs。

fixture內P=f.root為直接R/podcast；R=dirname(P)以git init＋原origin `https://github.com/qw2811569/jcv-podcast.git`本地設定，無網路。沿原provisionWebNormalAuthority只在本fixture建A，expected A獨立推算，位於原fixture獨立workspace內；不能把tmp共用`.jcv-podcast-state`當可清物。registry全部由fixture原factory產生，不改真registry或混episode number/epN。

normal工程case在**獨立測試程序**以node:test Date mock使新增public API看到f.now所指的原synthetic Wed；不是傳now/actor/checker override、不改宿主時鐘。proof外側記真UTC與synthetic program time分列，不能稱當日native。另測真now的future admission／只候選界線，不能把future inspector偷換air_date中午。

第一dev命令（只這一個新正常檔，不filter）：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs
```

provider child是真process、固定same provider run_id；只讀輸出packet與自身driver，只寫指定return dir，**無P3 root讀權**。用當版Node既有permission模式的實際fs限制或既有OS隔離：child嘗試讀P3 original source必實際ERR_ACCESS_DENIED/等值拒絕並留原件；不傳root/env不等於不可讀。不可用能讀P3的fake runner或預先塞study讓案例過；permission能力不足具名失敗，不降級稱隔離成功。

child逐件讀phase0 ordered members、驗bytes/SHA，從packet中的研究brief.required_sections及實讀source定位產LOCAL_SYNTHETIC研究回包；不得抄預先存在research-pack／caller宣稱已讀。父程式原checker/guard/transaction接受後，child讀完整phase1並交原raw3/self-review。provider是明標fixture，不是真Claude/Drive，不觸模型。

正常案順序與實際assert：request唯一PREPARING→phase0準備/完整讀回→grant/start一次→child真讀研究包→原研究採用/receipt→同owner/provider原writing prepare/phase1→child真讀寫稿包→原stageWebNormalRaw3→readNormalLineage→complete。全程零local paid runner／第二start，r0只在writing產生；同研究/packet重送NOOP，r1 exact-parent一次，r2拒。**先看到這條案的真RED，再修碼；不能只交exports/invalid-root綠**。

## 最小兼容：phase1就是原web writing packet identity

現candidate自造native-phase-manifest digest，原stageWebNormalRaw3/readNormalLineage卻消費WEB_NORMAL_PACKET_SCHEMA/原webNormalPacketId，completion的packet_id會無法閉合。**不得讓B放寬assert、手造lineage或另起counter解這個producer→consumer不相認。**

1. phase0用明示`podcast-native-research-packet/v2`自足包。manifest closed `{schema,packet_id,core,files}`；core含exact writer_ref／E/date/slot/mode／一次凍結observed_at、research brief、source freeze、method manifest與其inputs、研究brief完整required_inputs。files為按source_path穩定排序、path去重的closed members `{role,source_path,packet_path,bytes,sha256}`，packet_path固定files/下安全相對路徑；packet_id由不含自身ID的schema/core/files確定性digest。全部原bytes從同已驗snapshot寫copy→逐件readback；缺檔不出READY。
2. phase1原writing producer成功後，沿**原exportWebNormalPacket/packetFiles/readWebNormalPacket**交真自足WEB_NORMAL_PACKET_SCHEMA包；完整來源取**writing brief.required_inputs**，加research brief/freeze/method snapshots/研究接受原件並按path去重，不沿研究brief集合猜寫稿集合。原export的每件copy/readback保原。
3. 另存`podcast-native-phase-binding/v2`，closed `{schema,writer_ref,provider_ref,phase,grant_packet_ref,research_receipt_ref,writing_packet_ref,observed_at}`；研究phase的後兩ref恰null。phase1 packet wrapper/parent只作same owner binding，不再產第二種寫稿packet ID。保A grant_packet_ref=phase0；A current packet_ref及原completion.packet_ref都是真writing_packet_ref。phase_ref以明示v2綁binding_ref／same refs，legacy v1辨識保原，未接受舊candidate不私自重寫。
4. 原web normal core/packet bytes、歷史v2 context與原r0/r1讀回不改。新增future候選export可抽共用**來源驗證/物化**內核：顯式future分支核真now/future active/原checker/freeze/已錄及全部來源，仍用原web packet schema/ID；不讓原normal日期gate放寬、不用virtual Date、不以claim bool升SOURCE_READY。phase1 future raw3只候選，禁止當日consumer/final。
5. 第一正常案明assert `phase1.current_packet_ref.packet_id === readWebNormalPacket.packet_id === readNormalLineage.reservations[0].packet_id === completion.packet_ref.packet_id`，而grant_packet_ref仍為phase0且不變。同一subject/authority，mode/session/phase不是額度鍵。B只接此已閉合ref，不另轉譯猜ID。

## 一個私有mutex能力，完整prepare/adopt/bind效果

原persistent `data/author-jobs/worker.lock` inode沿真fd-only flock，parent持fd、只close不unlink。保原Linux fd-mode實修；原trigger若持fd9，集中到public入口或用核實inode/持有者的真fd交接，不能自己第二次拿鎖BUSY、也不能信env boolean。Darwin支援依原platform入口明列，不拿Linux代證。

每public API先取mutex，再在其下重讀same owner/request/record/events／真registry/date/mode/已錄/transaction/phase。為prepare→freeze→bind共用，helper內部產WeakMap私有、不可forge且不可變的mutex permit，內部nested helper只接受這個permit，不再次flock；外部object/boolean/fd數字不能自證permit。sync effect不得靠async mutex回Promise前空窗，需明確同步持鎖內核；所有驗證→effect共用同一held permit。

grant/start/phase-change/每個真effect都經**同一phase reader**：phase0讀v2全部copy及原來源fresh refs，phase1讀原web reader＋own研究parent/binding。原來源或registry漂移，下一實際效果0，不能只在prepare檢一次；讀檔開fd NOFOLLOW/fstat、同已驗bytes解析，ancestor/identity要綁實際open物件，不lstat後重開別份。合法key重排語義等價；所有disk JSON逐object duplicate/unknown/wrongtype拒，record/event/pointer sequence/hash/來源鏈完整核，不只信state字串。

## 原producer停點與原research採用共用引擎

原上游raw/material producer→原build/write/check research brief→合法freeze/method snapshots是phase0停點；不啟本機research paid runner。原料缺就保精確WAITING及owner，不手寫研究。已有合法brief可以直接用；需prepare時跑原機械API，不能在fixture root找不到tools後改假runner成功。允在handoff抽真機械步驟共用函式，checker/builder不注入、不複製成另一套。

研究回包隔離raw先O_EXCL保全，檢same STARTED research owner/provider/phase ref、exact集合與非空fatal UTF8（不得BOM/unknown、array/string冒object），逐件原checkStagedContent＋Friday原事件checker preflight。**先驗後寫**。從原run-podcast-inbox-job的adopt/transaction核心抽具名共享hunk：native研究wrapper帶已核private permit→取原per-E guard→原marker記before/after→每target atomic stage→原checkCoworkStaged postcheck（僅exact自己marker/guard bypass）→完整checker receipt file_ref/readback→才清自己marker／釋自己guard。global writer owner持續STARTED，不進原inbox queue或canonical delivery。

原runInboxJob default日期/時窗／選路不變，這個future內部研究staging是明示準備效果，不是當日採用。沒有原engine public seam就抽上述原函式，不另寫shadow transaction、不要先直接write再包ok:true。partial/crash保marker/guard/targets，只有核same before/after才能恢復，盲restore/rm會傷他人。primary/cause保原，cleanup另記。

原writing prepare必讀same已接受研究files/receipt，checker重核研究後建writing brief；parent研究receipt內容、provider、source refs全綁，不只path/hash存在。phase進度寫append-only event＋record/active的封定snapshot，fsync並讀回；不得saveState在mutex外覆蓋舊snapshot、重取packet刷新clock、半phase重送重新買稿。研究NOOP要驗回真staged／receipt全件；phase0不可complete/cancel STARTED或consume寫稿r0/r1。

## 其餘A未閉P1一併完成

- writer handle存深度不可變own refs，writer效果只STARTED且正確phase/operation；GRANTED僅可start，不能一般write。consumer-purpose可讀own COMPLETED歷史，但核exact completion→同原lineage receipt/packet/context/raw3全集，不能state字串放行。
- terminal先write/fsync/readback終局及其event，再釋active pointer；任何partial保UNKNOWN。歷史exact request/cancel/complete可讀自己record重送NOOP，不依ambient active重買；foreign/new run不能偷owner，無PID/age回收。
- request.episode原正整數／web epN轉換明列。grant/start/phase change反覆驗原active/date/slot/mode與recording/transaction，不用舊record假當現authority。
- fixture全部獨立parent，A只在該parent內；修writer.test廣刪tmp共同`.jcv-podcast-state`。真holder程序尚持原inode時另一caller BUSY/零effect，不能等spawnSync holder退出才測success。child spawn/error/timeout及所有cleanup有限kill/reap，不先await永不退出的holder才關fd。
- 原launcher-snapshot單案修法／原assert保留，所有source critical identity/cause與financial/calendar原門不弱化；native permit不冒K calendar authority，無K接受則相關全工程held。

## 必需正反原件與final

正常案之外：同owner phase重取stable／研究NOOP／same writing ref cap、兩OS程序mutex/registry/source/parent漂移barrier下一effect0、check前後研究transaction/crash/foreign target、偽permit/thenable/mutable refs、nested JSON duplicate/keyorder/wrongtype/UTF8、terminal各持久邊界SIGKILL/歷史重送、STARTED-phase限制、真future不final、已錄保護、私有fixture清理。合法來源完整成功與每個拒收的零effect分帳；不只增加負例。

每case安全proof保在本票prefix的獨立run目錄，不讓tearDown刪唯一原件：真PID/PPID/argv、UTC start/end/exit、synthetic time明標、executed source/import pins、provider讀權拒絕/全檔讀回、grant/binding/transaction/checker/target refs、counters/barrier/cleanup。原dev RED與舊負件不覆，token/秘密stderr不落盤。

final freeze後一次原6suite＋新normal及受改原inbox/policy全套，無filter/skip：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-author-job.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs podcast/tools/run-podcast-inbox-job.test.mjs podcast/tools/lib/podcast-author-policy.test.mjs
```

交完整84→最終diff、schema/API/consumer mapping、全部dev/final完整streams/footer/exit、before/executed/after SHA/closure/cleanup與public positive receipts。final首RED停，不自動新Cloud/Pi；Root原Pi1次後裁定。Done只簽完整new-episode工程fixture／source窄接受，真provider/Desktop/手機/週三normal/正式另驗。拒收：無無研究正常案、provider偷讀P3、phase1新ID不接原lineage、假study/checker/clock、漏guard/transaction/源綁定、偷cap或partial清鎖、跨owner、缺原件。rollback只不採本候選，原runtime/authority/locks/lineage/cap/已錄與負件保原。

## Root封定補充：原Pi三項修改（2026-10-27續作）

原Pi本次source/NORMAL REJECT，normal-first方案ADOPT_WITH_MODIFICATIONS，原件`triad/bootstrap-source-review/report.md`；Root採其三項修改。舊Bootstrap工單末尾的「A accepted foundation」是錯誤用語，明確作廢；A／Bootstrap都未接受、全84 delta重審，此附註不改已封舊seed／原件。

- 第一dev前先以原Git exports／test fixture/工具實碼封實可執行fixture與Node22.22.2 permission argv。provider用own standalone driver＋packet/return白名單，真拒讀P3原source；只聲稱該fixture fs讀權。第一RED須到新鏈缺口，不是missing export/driver/permission flag或錯root。不能用額外秘密測試輪迴避4dev；metadata/讀碼不是產品驗證。
- phase1原web packet/core/files/ID契約保原；研究receipt/provider/grant資訊放獨立v2 binding，不未經原closed schema支持便加到原members／core或改既有ID。writing required_inputs仍全核。正常案順序封為r0→exact NOOP→合法exact-parent r1→r2拒→選定r1最終revision complete；不在complete釋owner後再造r1。grant原phase0 ref保不變，current writing ref與原web reader/lineage/completion ID相等。
- 鎖序固定worker mutex→per-E guard→已驗snapshot下的同步效果/真有界spawn→durable readback→釋自己guard→釋mutex。permit只在該held原fd內核有效，外出等待provider前全部短鎖釋放但global owner持續STARTED；跨await/resume重核owner/source/phase，不拿舊snapshot追認新效果。partial保存exact自己marker/targets，完成或取消先終局fsync/readback再釋active。真正常與中斷fixture同時核成功/零重買/foreign不改。
