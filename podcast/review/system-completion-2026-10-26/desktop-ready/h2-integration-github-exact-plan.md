# H2：一次封 source、同 checkout tree 的 GitHub 接續

2026-10-26 20:21–20:27Z 唯讀 facts。shared94 PASS；只讀既有計畫、Git物件、GitHub與官方文件，僅新增本檔。**H1＋H2＝2 是 Root 先前設計額度，不是本人 hardcap。**需要第3／4次時，Root將具名版本、觸發與驗收送原 Pi 新裁；不問本人、不刪 required、不關 workflow，也不換票洗作者 caps／RED。

**建議：H2前先融合已接受 default，再用一個最終 R2→default PR 承載全部受審 source；舊PR及未完承諾保留對照。**若維持原 stack，一樣可做，但完整走到default預計 native總4，不是2。以下均待Root/Pi採計畫及source gates，沒有觸發／合併授權已執行的意思。

## 已核來源與真正差異

| 角色 | SHA／關係 |
|---|---|
| default `migration/podcast-standalone-20261007` | `61be6aef29358dc57aba4f2d418f32c22cb59350`；本次branch API真tip |
| PR29 Draft | head `ee1f967dab3a0c369d6616fac52178a30d437eaf`；base default |
| PR32 Draft | head `f121923dbff2d12d067d3d3b47c8538159008307`；base `p3/b3-r2-completion-20261022` |
| R2 | local及20:27Z remote branch API `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`／protected=false；無open R2 PR；PR32→R2是祖先，差7commits |
| H1 | `d9ae13abf0f626c6f0cd2ef06d909d077d922e11`，單parent84、exact4；run40388198750/job121801950854一次SUCCESS及清場，見 `ci-native-h1/report.md` |

**default不是84的祖先。**merge-base=`0fc991e5bb5d517f790adc12b54345b51a86b205`；兩邊獨有4／299commits。default的4個是PR30 guard `ca94d73c`／merge`c80d280f`、PR33 gate `226f5ff9`／merge`61be6aef`；差26paths、1321+/38−。對84，**10檔缺席、16檔不同、0檔完全同blob**，不能宣稱已保default：

- 缺：`podcast/tools/finmind-research-{gate.md,gate.mjs,gate.test.mjs,guard.test.mjs}`、`lib/finmind-research-{calendar.mjs,gate.mjs,guard.mjs}`、`lib/finmind_research_guard.py`、`test-finmind-research-gate-mutations.mjs`、`test-support/research-gate-fixture.mjs`（皆tools前綴）。
- 16不同涵蓋EP37/39/58取料、pre-spike資料／分析、ABF、EP62、weekly-scorecard與產業地圖研究caller。以 `git diff --name-status 0fc991e5 61be6aef` 取完整26清單；不是只補10個新檔。衝突交具名source owner，不由Root手修產品。

不論選哪條路，**在第一次H2 CI之前**就把D的accepted差分與新writer/phases／consumer／transport／K／selectors／runtime closure／docs/Skill全部合到受審H2。否則後來合default會成另一tree，早跑的H2不是最後整合證據。

## 全20個open舊PR：只核Git包含，不冒產品完成

本次REST完整首頁20筆；每head本機物件存在，逐一 `merge-base --is-ancestor head 84`。未移任何head。

| PR | head前綴 | 是84祖先 |
|---:|---|:---:|
|32|f121923d|是|
|31|5b0d8c23|否|
|29|ee1f967d|是|
|28|4a382a41|否|
|27|b82328dc|是|
|26|5e5f82dc|是|
|25|19e30636|是|
|23|31eb7c95|是|
|22|a28a299e|否|
|20|f468696e|否|
|19|34975bbb|是|
|18|3c86ba80|否|
|17|e20acb7d|是|
|16|05e80e06|是|
|15|8609a9b9|否|
|14|7a306177|是|
|13|5f547e61|是|
|12|4b143cef|是|
|10|36824d14|是|
|7|570e3603|否|

13個「是」只證commit可達；後續修補可能改了其bytes，不能直接說原行為／scope全Done。單一final PR只取代**合併載體**：Root依看板保各PR原body／審查／負件／未完owner及下一門，逐項註明H2承接或仍獨立。特別PR32舊CI RED、PR29 native/staging/formal、Friday通知與圖卡、EP64已錄保護均不倒填。

7個「否」不可按祖先一併收掉：PR31正式FinMind部署線、PR28 EP65 CI、PR22 portable decoder、PR20 ledger integration、PR18 units、PR15 card scope、PR7 editorial docs，維持原件與原owner；若已有cherry-pick，只能由該owner交patch/blob對證，不能以本表代證或重複採兩次。H2尚未存在，最終仍要再核13個祖先未被rebase／squash洗掉及accepted scope未漏。

## 觸發真相與版本帳

原required兩workflow push僅main/default；native push僅`p3/desktop-*`／`review/desktop-*`。三者pull_request有paths、**無branches/types限制**。預設opened／synchronize／reopened，Draft也會跑；ready/closed不在這些types。PR checkout預設是`refs/pull/N/merge`，不能把head SHA當實際checkout。[GitHub事件與checkout定義](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)

| 動作／版本 | required4 | 新native |
|---|---:|---:|
|R2無PR時push最終H2（非desktop命名）|0|0|
|只開一張H2 Draft PR（任一base）|4|1＝總第2次|
|舊stack：merge H2進PR32 head → PR32 synchronize，版本S|4|1＝總第3次|
|舊stack：merge PR32進PR29 head → PR29 synchronize，版本E|4|1＝總第4次|
|merge/promotion進default，版本F|4，自然push|0|

舊stack的S/E可與H2同**tree T**，但SHA及source-head／witness不同，每波均保真原件。需要Pi新准的是具名S、E自動native排程，不是作者重跑／加模型。只說「R2 push不match」漏算了上層PR同步。concurrency取消不節省已觸發額度；不以skip-ci、暫停Actions、關PR再重開或工作流刪改規避。

repo允merge/squash/rebase，auto_merge=false、delete_branch_on_merge=false；本案用保歷史策略。branch protection/rulesets此前403，現在不可宣稱平台已替Root守required。未改policy。

## 推薦最小序列：一個final PR到default

1. **Root先採本route與原Pi新plan。**source owner先把新鮮default D納入H2祖先，再整合各accepted exact delta；保84、13個祖先及七CI pins，採H1 exact4，不整棵拿Cloud proof。封唯一H2/tree T、source-owner採用表／test→required step coverage／closure與全部manifest pins。Root／Pi接受，作者停寫後才推。
2. 只讀fresh D／R2 remote、open PR清單與原CI前門。R2仍無PR；禁止在desktop命名ref推此tree、不得改任何舊PR head。D或scope有變則在觸發前重整source gate。保main/R2/K2 dirty與index；不為合併reset工作樹。
3. 持久O_EXCL H2 trigger intent，**一次推H2到R2，確認尚無run**；只開一張 `head=p3/system-completion-r2-20261024`、`base=migration/podcast-standalone-20261007` 的Draft PR，body-file列D/H2/T、13祖先／7非祖先、所有未完承諾與既有負件。不先對PR32開一張再改base，不讓兩張opened各耗一次native。

```bash
# 以下是Root後續命令範本，本輪未執行；H2/T/D須來自真封版。
git merge-base --is-ancestor "$D" "$H2"
git merge-base --is-ancestor 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458 "$H2"
git rev-parse "$H2^{tree}"
git push --porcelain origin "$H2:refs/heads/p3/system-completion-r2-20261024"
gh pr create --repo qw2811569/jcv-podcast --draft \
  --head p3/system-completion-r2-20261024 \
  --base migration/podcast-standalone-20261007 \
  --title 'Podcast Desktop 完整來源整合' --body-file "$H2_BODY_FILE"
```

4. 只讀取得PR號／merge SHA M／GitHub tree T；預期**三個workflow runs、五jobs**：fast／friday-cards／bug45／friday-operator／native-supplemental，全部event=pull_request、attempt1、head=H2。因D是H2祖先，M應同T，仍要讀回，不能只數學推定。每job保完整logs、checkout SHA/tree、原G1 source witness／consumer、所有原commands/footer、外guest清場；native沿H1方法核profile／19／七frames／六流／OS重疊／exits／pins與cleanup。H2十二舊Node檔不代新產品tests；新tests必進原required4。
5. 全五job同T、review／原consumer與cleanup齊才ready。**不再push source、不reopen、不dispatch/rerun。**required4在一個原P3 runner順排，不因queued就補開；缺run先讀回排錯，不重做opened。原CI兩workflow的四jobs保全，H1不能代。
6. Root正式source promotion前重讀default與政策。最嚴格同tree方法是：在完整PR gates已過且正常FF允許時，把**exact H2** normal fast-forward到default；不使用force。D必為H2祖先，若別人推了H2未含的新D，server會拒非FF，不把未知base混入T。這是Root具名合併步驟，不是繞過未完成PR gate：

```bash
git push --porcelain origin "$H2:refs/heads/migration/podcast-standalone-20261007"
# 之後GET default tip/tree、PR merged/state/merge_commit_sha，真回讀才記merged。
```

GitHub支援head commits從base可達後的indirect merge；舊PR是否自動merged仍依各自base／真API，不假填。若正常FF被政策拒絕，停交Root採標準 `gh pr merge --merge --match-head-commit "$H2"`；先freeze／重核D，API只有head guard，不冒原子base guard，結果F/tree必實讀等T，不能默認。[GitHub merge／indirect merge](https://docs.github.com/en/pull-requests/reference/pull-request-merges)

7. default自然push會再跑**原required4、native0**。保這波新run及實際checkout T／consumer／cleanup；不關workflow省它。舊PR head維持不動，按實際GitHub merged/closed/open狀態加H2承接原件；未完domain/native/formal承諾續原owner，不把GitHub merged當整集完成。H1、H2與原branch/負件均留可還原。

若選舊stack：第1–2步一樣先納D／封T；第3步base保PR32。依序收H2五jobs→merge到PR32，收S五jobs→merge到PR29，收E五jobs→merge到default，收F四jobs。Root先送Pi新准**總native4**及S/E版本綁定；不為維持先前設計2而略掉自動波次。這條路保stack外觀，但多兩波完整required4＋native。

## 時間、缺件與復原

歷史CI6真API：39805166224 Friday17.25／bug45 5.98／fast19.08分鐘，39805166319 operator28.28分鐘；合70.60分鐘單P3 active時間。H1 native6分7秒。僅當排程參考：單final PR＋default push約**147分鐘active**；原stack三波＋default約**301分鐘active**，另加admission／等待／H2新增tests，不能承諾同耗時。按原timeout保守合計分別400／840分鐘，尚未含queue。原一runner不是五slot，Pi可依這個成本選route。

大PR paths也要核。H1對D有8160個diff paths，三必要YAML本機序號1/2/3可匹配各workflow；不是H2證據，最終H2重算並看真PR files/runs。現GitHub.com官方文件是**3000檔filter窗口**（舊GHES仍可見300，勿混）；不以大包或path漏觸發當成已跑。[官方diff/filter限制](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#git-diff-comparisons)

- push/create API UNKNOWN：只讀remote／按head+base搜既有PR與runs，不重push／重建／reopen。controller下載/parser錯先恢復既有raw，不重跑產品；H1的GitHub BOM只屬metadata decoder處理。
- H2任一RED／缺frame／非同T：停在Draft，保全五jobs與raw；不promote、不改source再偷偷synchronize。Root具名source修復與新Pi排程裁定可續，原設計額度不是本人hardcap，原source caps／負件仍不洗。
- promotion前D漂移：若非H2祖先，正常FF拒絕；停重整，不force、不reset／擅rebase。更改H2＝新版本與新CI計畫，不拿舊T收據覆蓋。
- promotion後若須復原：保H2/ref／PR／logs，Root另封以舊D **exact tree** 為內容的新forward restore commit（parent為當前default），正常push；不force回D、不刪原件。此為新tree，原required4照自然觸發，不能借H2綠；不自行開rollback PR造成未列native，交Root/Pi具名。VM／部署／timer不隨Git復原自動操作。

Done是所選route的GitHub source／完整同tree CI與清場收件；Skill ZIP／Desktop登入／原生排程／Drive→formal／手機、Notion及錄音／發布仍各驗各原件，不能被這張計畫或merged標記吃掉。
