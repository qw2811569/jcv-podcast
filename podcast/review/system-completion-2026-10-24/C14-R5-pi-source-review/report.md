# C14 R5 獨立工程覆核：ACCEPT_NARROW

**接受以下完整累積十二個 source paths 的 source-only delta。** 原R4 session_dates缺陷在同點閉合；未發現阻擋本窄 source 接受的剩餘缺項。不沿用全案 ACCEPT_PLAN，不抹掉前R4 REJECT，不採 candidate整棵tree，也不是已替root採碼或完成CI／native／staging／formal／fullC14。

## Subject／環境／base

- 原thread：`f689ba75-f693-47c3-b2ff-f1aa9e46657c`；本次為新R5獨立工程接受審。
- Physical candidate／repo：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-session-alignment-r5-20261024`。
- Host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。已讀共用AI_CONTEXT並實跑check：revision88 PASS、state SHA `4c1e82db387b477de6bab450bf3f1ae0c966bea1ca4a34395653aae75e2489f4`。未沿舊CI HOLD或操作環境。
- Accepted base：`f709ca7c283e6e49c60012bdeb39e01574895d62`；07104272累積十二路是 **UNACCEPTED startingpoint**；seed `dd27db2062c605620809aa609d404c9e8611a423`。
- 唯一新Cloud task：`task_e_6adc1b1a7ff08323b28f6505d58187e4`；source seal：`5a1407cca9a171902388af3fca1ae756554ff220`；交付時evidence-only HEAD：`9654fd631965667b906b03a342b27307d034ca16`。
- Root的C04版本：`e4989b023263120d6d7c4f9f15d6d3a5c683f1a3`。**本表十二preimages在e498與f709逐byte相同**；C04九個source paths與本十二paths交集為空。這只證source-only採用的preimage相容，並非兩棵tree或其整合runtime等價。

## 可接受的完整 source-only diff

候選下 `podcast/review/system-completion-2026-10-24/C14-CI/session-alignment-r5/review-package/candidate12.diff`：

- **41886 bytes；SHA256 `f91bb2ac0adf60a0fc35f9482775f46bfbe5b86c77d046b22ac527df15a33869`**。
- 已逐hunk在記憶體套用到f709的十二preimages，結果與seal／disk bytes exact；只有下表十二paths，沒有review檔。
- 下表base SHA也就是e498 preimage SHA；完整length／Git blob對照另封首末pins及summary。接受subject包括另六個舊source，不是只接受本輪新六檔。

| 完整相對path | base SHA256（f709＝e498） | candidate SHA256 |
|---|---|---|
| `.github/workflows/podcast-ci.yml` | `1658970eccf62b110f1e2bedbc5cecca3805c3a397769e93bae93635f9348ea5` | `fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5` |
| `podcast/tools/friday-card-scope.test.mjs` | `a0fd0e1e7fca79e8f0d95a617149093cabc9073a99db6fab2e7195a42e5312c5` | `f945669e5e492477841ead342ca83d3ed6ea72ecb74e0b2818a34e6278abf689` |
| `podcast/tools/friday-legacy-usage-accounting.test.mjs` | `bea80ef53ef66368fa5ac2154bdca416b263e6e1256e2b879062080348f85ab9` | `ede9f501417899024ca1ea65365fb68f5bb70bf1383de2839af40628f4ec1b95` |
| `podcast/tools/friday-recovery-busy.test.mjs` | `4006dcb8da878136c99d5f0c99d7375e7912dc28dadf38cdde86612c719ecd41` | `0a5f97010d87bcd44a0d4a5a6cc4095cc2e59cfc53c9583f6033c8aa93cea7a8` |
| `podcast/tools/friday-recovery-launcher.test.mjs` | `7e6cf8dcd4c3c90c3c775b66a8ee23ed08a6a721ae139980408e767b088f2897` | `fd2905e6cf50a61fb1bb860ace0ea3c12d0a7c5f04cbb0bdd8d0239d87cc9aef` |
| `podcast/tools/friday-recovery-render.test.mjs` | `c78222bec0f094a85ed40bb84f115c50388e895d9d43fef06df351994c55987f` | `2ce8a0cad5ecd1d984783b31e22355990725d8a672c7f2bc87f3094777b9d0da` |
| `podcast/tools/lib/friday-cards-retry.test.mjs` | `5e5e21af8ff1a01ea16a7f6ca1d1f3344670984dbdf0d84383d243ab71f7b6e0` | `11fea7c663771d670100d46fc3ad3426daa764f750aa8cc8989e8e6e9b56af60` |
| `podcast/tools/lib/friday-runtime-resources.test.mjs` | `4da270e44940612c248c0fe57773d68fef8c525cfed621fc6ab72980ee0b7743` | `ee51aac9727628d59466fe22ed1343767658d30430be570cbfd2b11cdbb04751` |
| `podcast/tools/post-close-trigger.sh` | `76250ad01fdd8df55758b7182a4984a20e8ed8ba97b194ff69c2a217502d5d4b` | `262437465a6f75beafd54e124c62b86bac6d32a3c5df670c3d32723e6b37c9cc` |
| `podcast/tools/post-close-trigger.test.mjs` | `f68bf2ffd7ec00597bfbbec0feeb29d515fd89041fc9f722b4adc6833562075e` | `151c7554c99f4911136adf3a8208f7bccf91991fb05bec5b3daa7baf7e4cfdea` |
| `podcast/tools/testlib/friday-future-authority-fixture.mjs` | `6ff9d5621a1c8d0c720a03669dc90458210849fd06e15fff5e2d999046476455` | `35ed0b5aad112c2dbfe652e77bdfdf186023e0b3ce4b8fdbe5d3866a16554b11` |
| `podcast/tools/testlib/friday-generation-authority-fixture.mjs` | `173bad0073c1eb2ab479667cc761626bac0504f6514274a9af484bf569642b69` | `3dc15bab5d7d73897715ddf7faee60db97af6502ee09995cfe2d7b9f26322914` |

## R4-R1 同點閉合，不用綠抵銷舊反例

六個 `sealedFutureResearch` helper 現在從同一 `preclose.data_cutoff.completed_sessions` derive `lastCompleteSessions`，指定給current與canonical／存在時recording，**不再filter舊09/29–10/01 sessions**。

| source | derive／current／canonical+optional recording行 |
|---|---|
| `friday-card-scope.test.mjs` | 82／83／89 |
| `friday-legacy-usage-accounting.test.mjs` | 52／53／59 |
| `friday-recovery-busy.test.mjs` | 48／49／55 |
| `friday-recovery-launcher.test.mjs` | 48／49／55 |
| `friday-recovery-render.test.mjs` | 48／49／55 |
| `lib/friday-runtime-resources.test.mjs` | 48／49／55 |

已讀並對照 `integrated-six.test.mjs`、loader、六路seed／candidate的current/canonical raw、preclose/postclose／receipt、`data-contract-readback.json`及原consumer `hybrid-quadrant-selection.mjs:61–97`：

- 原seed六路canonical sessions仍09/29、09/30、10/01，原consumer六RED；這個真反例原樣留存。
- Candidate六路sessions均10/19–10/22，as_of及TWSE／TPEX兩列均10/22、ordinary_share400/800；原consumer每路回50，原intake每路PASS。
- Current pack原bytes完全不變，canonical除session_dates外所有JSON欄位相同；既有as_of／synthetic／其他可用欄位未補造或削弱。父refs的SHA／有列bytes及preclose raw SHA獨立吻合。
- airday／registry10/23、空delta.rows／new_sessions、exact closure recheck保留。source內後續brief／source-freeze／completion seal接線不變；不把未另存的完整臨時runtime樹冒稱全量raw freeze重驗。
- 每路四負例仍拒：stale-tail、duplicate-session、重封parent SHA的假10/23行情、receipt byte/SHA drift；原temp bytes restore=true。**24次負檢在六個cases內，不加總成30個新coverage或另套suite。**
- 六次原fixture都沒有recording pack。可選recording在同一loop無條件賦合法sessions的source分支已核；**未驗一個實際存在recording檔的額外runtime case**，不冒稱已驗錄音檔場景。
- helper外的imports／原test bodies／正負assertions逐byte相同，獨立outside-helper SHA與原helper-boundaries六列吻合；原timeout／2000ms guard沒有改弱。

本判定以source修復、原consumer契約及實際資料一致性為據，不是只看nonempty probe或source regex。

## 累積另六檔：F1／F2／M1 接受範圍

- **F1 literal closure：**實讀 `market-closure.mjs`→`closure-witness.mjs`→`research-mainline-strategy.mjs`；最後一層僅node:crypto／node:util。trigger test18–19定義、44–45實copy兩child，retry test103的literal list也補齊。沒有用imports綠代替F2。
- **F2 retry保全：**原real-helper harness確實對真baseline helper注入throw並直接probe exit1；Wed／Fri × brief／staged × existing／missing／blocked，12 seed RED→12 candidate GREEN。重新讀24列原stdout／stderr／log／helper-probe及witness-before/after bytes或absence，與原pins吻合，candidate shell SHA也等於本候選。
- candidate每列helper未被叫、witness bytes或缺檔保全、forbidden producer/model/upstream calls0；原seed helper確實被叫且witness改動。這是既有原件的唯讀核對，不是本輪重跑。
- baseline位置對airday Wednesday／Friday在consumed-source分類與retry exits之後；T−1仍在自己的early exit前解析。`block_retry` no-write與weekly／consumed分支保留，不靠移動baseline略過真正producer的解析。
- **M1／Skill：**同一 `python3 podcast/tools/build-desktop-writer-skill.test.py` 在既有required friday-cards、browser install後、Friday contracts前，無optional job或吞錯。原parser含首newline正規化fast SHA仍 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。
- SOURCE28、native36、四required jobs／commands、原API／job45min／loaded50min cleanup餘裕／native trust契約與原bytes保留。本輪沒有重新執行focused／trust／Skill或證明新的loaded runner狀態。

### 舊H fast原log只作同F1映射

已實讀old-H log 462980 bytes，SHA `99aa0967053990db5c7a7d281b19ada92d73cb4cd50740947d385747488cc5a0`，核對原4639行 `ERR_MODULE_NOT_FOUND ... closure-witness.mjs imported from ... market-closure.mjs`。run39970356054／job120471084575在舊f121 source failure；舊fixture copy lists確實缺兩child，而candidate已有。

這只支持既有F1 source修正與舊失敗的對應，**不是新source票、不是新nativeCI綠，也不補造舊H checkout witness或拿F1取代F2**。

## Native provenance／diff分層

四張原Cloud完整CLI diff皆全量讀取、逐hunk於記憶體套到各自source_head；原作者payload exact，累積十二source與本seal exact。新R5 CLI full.diff是510356 bytes／SHA `147c75dc591c573fb7d6c5e1fab8d00f0989081bb922b567328771606b927ab7`，含六source與41作者原件。

**不得混用三種diff：**

1. 上述CLI完整diff：source加author payload，不可整份當十二source-only採用。
2. 作者 `native-author/full.diff`：271467 bytes／SHA `6f6bef5439c03eba67ba0c428a4802c671c268d72c05a50f342802cb0f613a25`。獨立核出包含 **12 source＋47 review/evidence paths**，並非只有12 paths；全部重建bytes吻合。作者／controller稱其累積candidate diff可成立，但不得把它稱「純十二檔source-only」或整份採入root。
3. 作者 `native-author/source-only.diff`：18175 bytes／SHA `24975fc0e687d5b4583ef50c820534d59561e6cdd14509e432cc1e1c1817dc3f`，僅R5新六helper；不能只採這六檔而漏掉另六舊delta。完整接受subject是本報告首節41886-byte candidate12.diff。

作者40件manifest及兩command的完整六source pins／原streams逐byte吻合。原作者source commit短名d227a0d是其metadata回退界線，不冒稱root可直接reset的已接受commit。

## Targeted結果與尚未取得的驗收

| 原件 | 真結果／界線 |
|---|---|
| Controller seed-red | 6tests／0pass／6fail／exit1；六canonical舊反例保留。 |
| 作者integrated | 實際Node22.22.2，6/6；未提供Node24，不改寫版本。 |
| 作者direct | Node22.22.2，30tests／17pass／13fail／0skip／exit1；缺browser與下游review缺件原RED保留，未installer／重跑。 |
| Controller integrated | Node24.13.1，02:48:15Z→02:48:21Z，6/6／0skip／exit0；stdout6309B／SHA `44099f01b4b5ba35bb5437b3c45c0f5c59c07fe1dc18814fe0571ddd65141655`／stderr0。 |
| Controller原六檔direct | Node24.13.1，02:48:26Z→02:56:16Z，30/30／0fail／0skip／exit0；stdout21945B／SHA `d7d671371e53c34f9459d18c17b5cdd6da7da04f4af1fea5b4ec4a822ed453f2`／stderr0；原2700s guard，未controller timeout。 |
| 舊完整Friday | 原唯一806tests／805pass／1fail／0skip／exit1照保；沒有重跑或被R5綠覆蓋。 |
| 舊單次isolation | 原1/1／exit0照保；不把原2000ms rendered-text RED稱flake或歸因ASR。 |

已核controller exact sourceHead／argv／原exit／streams hash與最終footer，package是在原串流終局後封定。6／30／作者6與24負例有重疊，**不相加成unique native coverage**。本機targeted通過不代表完整同版CI、native部署或正式製作接受。

## 採用、rollback與未驗界線

- 本reviewer只出source接受，未apply／commit／push／merge。Root採用須精確十二source delta，保C04九變；**不得checkout/reset candidate整棵tree或只拿新六檔**。
- 目前已驗preimage相容點是e498；若root後續C02 S2／C11或shared post-close owner已有新改動，須fresh pins與具名整合，不能拿此報告授權覆蓋他人。
- rollback同樣只回退本十二path自有delta，按採用當時保存preimages／reverse patch並保留後續共用檔改動；不能reset f709而倒退C04／其他工作。此review沒有執行rollback或部署。
- Root仍須完成C02 S2、C11、closure／pins／selectors、archive與最後**同H2四required一次完整**。同版CI API／checkout tree／job／loaded budget／cleanup各證據仍分層；不由本地targeted替代。
- native／staging／formal／fullC14 accepted皆false；節目內容、Desktop／實機、Notion與正式製作亦未由本審簽認。

## 舊負件、wrapper與固定原件

前R4 REJECT／canonical6RED＋direct30/30、marker自有harness falseRED、舊進行中文書read-version之後更新均保留，不由R5覆寫。Wrapper root更正仍有效：原「可能TimeoutExpired」是條件提醒，實際正常wrapper exit1／空stderr，**沒有可補造的exception**。

R5固定manifest SHA `19432673c159a9226f57d65d3098d453f767a4cc8e311b4de29bc69eaace6669`：191件／1931908 bytes。首末fresh核對十二source、17protected、191原件全不變；evidence-only HEAD／其他ref如有移動另封，不能冒成source subject改版。

交付：`summary.json`、`source-before-pins.json`、`source-after-pins.json`、`audit-results.json`、`contract-audit.json`與本目錄 `evidence-manifest.json`。全量inventory表示bytes讀取及hash，**不冒稱每份長log每行皆語意審完**；本報告已列source／consumer／data／原fault／import／workflow與footer的語意範圍。

本輪只用標準庫靜態讀取／Git唯讀查核，未import或執行candidate、未跑suite／browser／CI、未派模型／agent／Claude、未graph／reindex／安裝／signal／VM／正式操作。唯一寫本批准目錄新交付，prompt、candidate、原raw與其他人的edits均未改。
