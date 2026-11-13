# default／R2 test header：Root候選覆核

**範圍、AST及完整原件核對已閉，可送原Pi唯一source覆核；目前仍未accepted。**唯一實際環境偏差：Cloud使用`/root/.nvm/versions/node/v22.22.2/bin/node`，不是工單要求的Node24.13.1。不能把64 PASS寫成Node24／H2結果。本輪未補跑，也不挪用原票額度。auto25語意／runtime closure缺口仍沿已接管`default-r2-auto25-semantic-review.md`交最後整合owner，不因本張header綠而消失。

## 候選與唯一回收

task=`task_e_6adfbeda6c548323a3e6cade80c97825`；seed=`7f5c6568508aebe3e32d616a0835111ee9ec6dec`；candidate tree=`5ef7e4cf3c31600c68be48694da2b1dac85944fa`。

Root授權既有`read-cloud.py diff --unit default-r2-test-conflict`唯一full diff，**728391B**原件與SHA在`cloud/default-r2-test-conflict/{native.diff,native-diff-receipt.json,candidate.json}`。只用專屬Git index收件並產tree，未套主樹／其他worktree、未commit或push。11 changed files＝唯一產品＋10具名proof；沒有raw整目錄入Git。

唯一產品`podcast/tools/ep62-reselection.test.mjs`：**67192B／100644／SHA256 94eaba189dbffc03f0ffd5f69e5719262059359e2de44088feabab7b2134263c**。實碼在`cloud/default-r2-test-conflict/native/podcast/tools/ep62-reselection.test.mjs`。

header只剩三行：default `test`與named `after,beforeEach`同源import、原setupResearchGate/fakeGateHttp import、D原beforeEach callback。從`import assert`到EOF **66912B／SHA a9569bc7874377f87f0586e827817dd8d63e1e6308e045b7ac53768f5c6d8780**，與含markers的M第9行起逐byte相同。R2的history fixture／after binding及D兩個fakeGateHttp接線都保留，沒有搬動或修理domain。

`root-audit/root-source-readback.json`逐項證：25 auto blobs／modes等M；37 before／after／executed snapshot／final seal及candidate bytes相合；除owner外36個captured paths等seed；七CI pins保原；M1 fast **4131B／a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99**。native4仍全部缺席。seed後設metadata commits不改M產品；原merge-input `86f5b44…`的兩parents仍84ee22…與61be6a…、tree e90fc6…。

## AST與runtime分帳

Root僅以本機Node24.13.1內建Acorn8.15.0**純parse文字**，沒有exec／import候選，也不是作者的一輪測試。`root-audit/root-ast-census.json`保五版base／R2／D／merge suffix／candidate：

- 全部**59 registration sites、269 assertion callsites**，case title/options集合相同；candidate完整case callback AST等merge suffix。
- candidate assertion AST multiset等R2及merge suffix；D原beforeEach AST、after named binding保留；0skip／only／todo。
- 59是靜態callsite，不是runtime數；兩個原literal loop展開後，以本次完整reporter的**64**為實跑數，不加總不同層或兩輪冒128 unique tests。

## 兩輪完整raw及actualcounts

兩個base64 archive皆嚴格解碼、canonical換行回編相等；gzip bytes/SHA、tar成員順序／count／安全相對路徑／regular-only／無link／mode及每件bytes/SHA全部吻合inventory，**各41件、合82件**實際還原到`cloud/default-r2-test-conflict/unpacked/raw/{dev-1,final}/`。不是只有inventory／tail。每輪37件source snapshot、sealed manifest、receipt、完整stdout/stderr都在；receipt正文與外層outcome只差後加的archive欄位，亦已對齊。

|stage|PID／PGID|UTC開始→結束|完整stdout|實際footer／exit|
|---|---|---|---|---|
|dev-1|5968／5968|20:59:11.562527→21:10:58.272743|15452B／SHA7f241b4e…|64 PASS；0fail/cancel/skip/todo；exit0|
|final|6666／6666|21:11:05.261546→21:20:49.454634|15449B／SHA8ec8b0fb…|同上；exit0|

日期均2026-10-26 UTC；總時間分別706.710／584.193秒。兩份stderr皆**0B**；兩份stdout首行真的是`TAP version 13`，有連續`ok 1`至`ok 64`、`1..64`及完整footer，沒有把spec轉寫成TAP。兩份64個runtime title順序相同。

真argv均是`["/root/.nvm/versions/node/v22.22.2/bin/node","--test","--test-concurrency=1","/workspace/jcv-podcast/podcast/tools/ep62-reselection.test.mjs"]`，binary SHA **81925c0995b5c1427b5d538e6a90ca2fdc4daffb786b09af749beaf7369d4e90**；controller Python3.11.15。argv無reporter旗標，公開命令未新增NODE_OPTIONS wrapper；原capture未列全env，不虛構其值。37pins前後一致、direct_reaped=true、incomplete=false，正常自然exit；cleanup界線按原v1保持`OWN_PGID_ONLY;ESCAPED_UNKNOWN`，不抬成所有escaped descendant已清場。

完整archive與stream SHA／UTC／argv／PID／footer在`root-audit/root-archive-readback.json`；原archive仍在`native/<unit>/archive/`，沒有刪raw縮包。dev gzip **240452B／692b1e7c…**、base64 **324823B／c70a3c8d…**；final gzip **240441B／e857746d…**、base64 **324807B／7e14011f…**。以各完整manifest的全SHA為權威。

## 真native公開命令帳

Root另授`native-task-detail-once.py --unit default-r2-test-conflict`唯一GET，**HTTP200、get1／redirect0／refresh0／retry0／model0**；原回應3811447B，safe original **3253614B**先落`native-event-recovery/task-detail-01-safe-native.json`。沒有再GET或新Cloud／source launch。

兩個turn欄位內容完全相同；分析器138 command records是alias重複，去重後**69個公開commandExecution**，全部completed／exit0。`root-audit/root-native-command-ledger.json`保每個native ID／event pointer／time、完整原command／commandActions／aggregatedOutput，不用rendered command冒原argv或分離stdout/stderr：

- **dev1**：第38筆，`exec-5d25bb98-ada5-4efd-9255-9d046ab8f2cb`，event251；原Root capture `--stage dev`完整執行，native outcome與archive相合。
- **final1**：第59筆，`exec-4f815b05-4f07-4984-a93f-e2725476ddb3`，event357；原capture `--stage final`完整執行。
- 58筆僅sleep／ps／tail／find等進度讀取，已按完整shell文字靜態tokenize命令位置；quoted `rg 'node --test…'`不算執行。另9筆為讀原件／JSON metadata、原bootstrap／stage-check及Git封件。沒有額外公開node --check／compile／filter／第二suite；**actual dev=1≤4，final=1≤1**。
- 唯一真fileChange是event36、`exec-85c5129f-f72e-47a5-8090-56312d9b4fe3`，**20:59:02.171Z**只解header，早於dev。final之後0產品patch，沒有source rollback；output_diff是最終快照，不新算施工patch。
- 另有一次內部`make_pr`，回傳僅title/body metadata，無remote GitHub PR ID／URL，不能叫GitHub已建PR。完整公開final也已保；作者short commit原文00b9f11不冒Root採用commit。

safe native的private／unknown文字只有bytes/SHA，未回復或拿來猜原runtime JavaScript／工具argv；上述命令核定限真公開typed command chain，真suite argv以Root recorder原件為準。0額外可見source validation不代表取得了private文字。

## 交原Pi的剩餘界線

本票未見少suffix／assert／source pin／完整stream／archive／公開命令帳的缺件。**Node24.13.1實跑原件仍缺**：本次只能叫Cloud Node22環境的完整dev/final結果；是否窄收header source並由既定同樹H2 Node24原required驗證，交Root／原Pi裁，不在本輪補跑、改cap或自稱accepted。原auto25／runtime closure／完整H2／GitHub／native4採用／正式製稿仍各自待辦。

本輪shared95 PASS；graph該tools path excluded，故exact Git／source／archive fallback。Root只新增本audit與本unit metadata/readback，0候選suite／provider／模型執行、0主樹產品修改、0commit／push／CI。
