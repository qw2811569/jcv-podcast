# S-A 原唯一 targeted-fix R1：實作工單

你是本票實際 source/test 作者；收到 Root 具名派送與開頭 current execution grant 後，現在立即完成以下原唯一R1，交真native source/test delta和原件，不再只回工單、pins或READY。下方原初票／初審文件中的DRAFT、等待Root或只metadata文字是歷史製備階段；當前grant只覆蓋這項執行時序，不改scope、Done、金融/日期門、原件、停止點、0自派與原額度。你不是唯一作業者，不回滾他人，不改外部checkout。

原唯一Pi正式初審REJECT、Done INCOMPLETE，thread05a23126-0698-47a3-a147-e0cd01493812。原Node22 focused＝67tests/66PASS/1FAIL/0skip，失敗是copied promote fixture漏新增readonly K2 import closure，**不是source guard動態RED**。四個owned tests原來均未改；66PASS與census聲稱nextMutation0不能抵bound正常鏈或barrier後真counter。原source-before是seed baseline，不能回填成最後執行版pre-run pin。Root採全部六修點，不是只修copied fixture。

## 唯一seed、owner與原輪次

seed4ddf9c7805eff2dcf8dee68907658f6b2044ef46，tree d586fca55c054db61c0e23c8b819dc100d4788e4，branch p3/calendar-vs-r1-20261024；parent8f2a63807e4db6923177219adc2076829678c5a0。87native＝16source/test＋71原證，仍未接受候選。Root84不是已含新API的seed；只用同一native checkout，不新WT/全copy/換owner。

只改原六source與四existing tests；其餘只本票原evidence前綴內R1小原件。原5最低groups F04-E01、F05-E01、F06-E01/E02/E03必展所有actual effects，不把group當case，不重新設計41/43或90。

| path | seed bytes | SHA256 |
|---|---:|---|
| podcast/tools/collect-market-pack.mjs | 40716 | c04a6d64ef55f629f65b167c932029bc811b84f0736012bf8d6e181e34c38cb5 |
| podcast/tools/check-market-pack.mjs | 41721 | 8e0e89e5543230aaa4da976e372540699e84d607d8b36167c6ec3f3fb1241c6c |
| podcast/tools/collect-editorial-intake.mjs | 31427 | aa1ddc9987a28e63c3b7cd8b89a0df6c814468f5736f80866047d34385c2531c |
| podcast/tools/lib/editorial-intake.mjs | 34162 | fde7ef102d248015102be34afe14fcef1d9ce43f2fb3c972c4c0638657cff1ad |
| podcast/tools/check-editorial-intake.mjs | 48501 | 3c63b1cf73cf28d7d76b74b00b82a4e9a80ce03e2db6ce06e9757751f978d180 |
| podcast/tools/promote-draft.mjs | 6095 | c4fee39f0ecb1ac6ac2df67bee2a09df9f756c836794d95d6c18111c8c9117b9 |
| podcast/tools/recording-market-pack.test.mjs | 22878 | 34eb6830c1c513d01405583aa932aba059eb1d8672dd8f45ab4c2669a5a4189d |
| podcast/tools/collect-editorial-intake.test.mjs | 7250 | c01f865217870ee5291ef96324544e9555545b7279a0213cade4b66032de4164 |
| podcast/tools/lib/editorial-intake.test.mjs | 19166 | b24aaa34ad4615100da88aa2340b1231123de13dc03a3f4e12a6c74b6ff72bbf |
| podcast/tools/check-editorial-intake.test.mjs | 27073 | 4acee0f3ace22d1c95d4beddbdff6fee22bf730c98889f703cbc5db2641d7ca2 |

新小證據只 `podcast/review/system-completion-2026-10-24/C02-S2-VS-S-A-source/R1/`。原S-A focused/raw/executed/README/census與其他票全唯讀。不加新source module、test path、suite、standalone harness、shared recorder/framework或替代checker；原assertions/fixture事實不刪、不弱化、不skip。只在原四tests補本scope proof cases及真readonly依賴closure。

K2old helper34204B/4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f為UNACCEPTED_FROZEN_READONLY；prepare-calendar、fixture、既准兩testoverlay、官方/policy完整closure唯讀。K3 child7368B/a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000及test24006B/d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a是ACCEPT_NARROW待exact整合，不是全K接受。不含U1 failedprefix/c836，不改API/fixture/helper/schema替consumer過關。V四個legacy wholedeclaration/body全bytefrozen，不在共用validator/module初始化加K gate以免fresh遞迴。

原一次實作/一次獨立初審已用，原唯一targeted-fix R1尚未用，最多一輪；原整合額度不reset。六修點與所有normal/雙OS採證先靜態全齊，才原focused至多一次。first新RED（包括syntax/setup）保raw停，跑後不改source/test/expected/fixture或再跑。metadata空交付/READY無diff不授重試，也不能自判未用後重派；真run或額度疑義交Root按receipt裁定。0自行模型/agent/Cloud/Pi/VM/CI/正式writer/外送。

## 六組必同輪補齊的source修正

### 1. F04 required context、operation與真range

`collect-market-pack.mjs:45–95、129–131、715–757`及同檔CLI/await/output closure。原operation依原episode/registry/selectors先選E，再辨bound required；context不能選episode集。四source flags、newprofile或own B/sidecar residue出現，漏完整context必依既有typed critical拒絕；不是僅有flags時才驗、其他走legacy。

共用四flags不變：--podcast-root、--calendar-source-episode、--selection-date、--calendar-source-json。完整拒unknown/repeat/missing/type，physical ABS root與實際podcastDir exact，E/date/purpose/range/G及完整B triple逐項核；descriptor closed3(profile,binding_ref,view_generation)，ref closed3(path,bytes,sha256)，不靠indexOf/Boolean/頂層keys/JSON.stringify順序。raw JSON先拒top/nested重複keys再closed語義；不讓JSON另成authority。legacy positional syntax/asserts保。

原--sessions/--week展開、baseline、recording institutional fallback與actual session需求形成真required range union，以own B/G驗session可用與purpose，不只是舊confirmedDualMarketClosure；不換日期尺、ordinary share/rawprovenance、recording/full分層或官方雙市場權威。第一個official fetch之前context/operation/range已驗，所有await後到draft實際寫入前lastfresh。網路/child/checker/barrier等待在leaf外，不持leaf等await。

--out及artifact_ref須合法physical root內，拒escape/symlink等原containment不合法路徑，不生成../companion。最後draft與own sidecar每實際publication按原effect map接同步fresh；payload成功而sidecar失敗是可辨partial，不能讓reader消費、不能用下一次wx撞錯假裝transaction已閉合。較早合法effects分列，不能抹成全零。

### 2. F05 checker前後exact samepair與owned rollback

`promote-draft.mjs:16–89`，尤其checker:52–67、promotion/restore:68–89。checker前固定draft payload及sidecar**各自raw bytes/SHA/fullref**，真checker驗這同pair；checker等待仍leaf外、保process.execPath。返回後finalleaf重讀兩份exact checked raw，驗own immutable B/G及全部source、operation、fixedtarget再promotion。checker後換成另一組互相吻合pair仍必拒；當下自洽不等於checked同pair。

companion完整closed7＝contract/artifact_ref/binding_ref/episode/date/purpose/generations；refsclosed3、generationsclosed1(view_generation)，核payload/B fulltriples與contract/E/date/purpose/range/G；不得以key順序比較ref語義。final companion只從已驗內容改artifact_ref.path，payload raw與其他來源欄不變，不重新生一份companion洗掉漂移。final payload及sidecar都真readback核raw/triple/pair。

現line86無條件rename(final,draft)是blind restore。ordinary IO失敗也須驗本transaction ownership、exactbytes/refs及不覆他人變更才可原合法rollback；typed source拒絕先直接上拋，不能進business rollback、重寫canonical或補造companion。每rename/pair/partial/catch/resume各採證，不稱兩rename原子。market/recording/sector-board原syntax/checker契約保；sector-board真readonlychecker port若缺，交exact原owner/API，不自造替代checker或用stub拿normal。

### 3. F06 lexical每operation context，消除ambient錯綁

`collect-editorial-intake.mjs:30、371–389、676–699`與所有phase/transaction參數closure。移除ACTIVE_CALENDAR_HANDLE/ROOT這種跨main/async共享ambient authority；不是只在無flags時清null。每operation自己的lexical context沿原phase/transaction參數傳遞，E/root/B/G/range歸本次，兩次不同root/E並行不能互換handle。每process真read私有K handle，不跨process傳品牌、不把JSON回傳當private authority，不新增framework。

prepared/resume依本transaction immutable B/fullrefs，不靠當前ambient PIN收編；已有artifact/consumed/ownedresidue缺flags必required拒，不能降legacy或用新PIN重寫來源。真無boundevidence的合法legacy原行為與asserts保。

### 4. F06 prepared/recovery/partial與每actual effect最後fresh

`prepareSnapshotCommit:289`、`publishPreparedCommit:301`、`recoverPreparedCommit:311–369`、`commitPreparedSnapshot:379–389`、`moveStage:253`、`writeAtomicJson:267`及各caller。現payload先publish/刪prepared、sidecar最後才寫，而recover完全不驗companion；output存在直接complete或move/link/unlink後成功，都不能把payload已出/companion缺失冒完整pair。

沿既有transaction補prepared pair、ownsource、checkedraw pins與每partial狀態，不另開交易平台。準備、stage creation、snapshot寫入、move、hardlink、prepared cleanup、output-existing cleanup、orphan/conflict/no-clobber、catch/resume逐列actual syscall/target/sidecar與最後fresh；mkdir:396/578等也按原effect map分類接線，不用一層outerleaf抵全部。private stage/ownlock cleanup和canonical mutation分列，不把canonical改叫diagnostic。

prepared-only、move後resume、hardlink後cleanup、output-existing各真走原路；缺companion不得直接complete或無條件補造。已出pair或foreignwinner先驗ownership與exactrefs；sourcecritical拒絕不能透過recover偷偷move/link/unlink/restore。較早合法writes保留並單列，注入後下一actual mutation獨立counter0；canonical payload/companion bytes/SHA/inode或missing態保原。

### 5. 三phase真caller、childrencontext、parentpair、purebuilders/checker

`collectPreclose:392–476`、`collectPostclose:478–556`、`collectLateStart:558–669`、`runNode:94`與全部子call；`lib/editorial-intake.mjs` purebuilders buildPrecloseIntake:241、buildPostcloseDelta:422、buildLateStartIntake:741及既有session/window函式；`check-editorial-intake.mjs` checkEditorialIntake:968/main:1043及pre/post/late readers。

每真market collector/checker/promote等child傳已封四flags/root/E/date/closeddescriptor/B/G/actualrange，不漏context去legacy求成功，不改其他owner source/業務selectors。pack draft改名、stage移到finalSources、receipt paths重寫都須保持各自pair；不能只替最終intake補sidecar。每process自己取得真handle。

postclose重驗preclose **parent own pair/immutable B/G/fullrefs** 及原parent關係，不只JSON；consumed/已有artifact不能ambient換PIN或partial fallback。late互斥、15:01、合法sessions與原source/錄音金融/日期尺保。purebuilders承接已驗calendar fact/range，只建payload，不接JSONauthority或新brand，不偷偷讀PIN/來源/寫canonical；caller/checker負責真brand與own B/G。checker唯讀核companion、actualsessions/range/purpose/fullrefs，成功失敗均0write，不補檔/修B/PIN。

preclose/postclose/late-start各真publiccaller→實際commit→真checker都有normal，不拿transaction helper單測抵整個caller。需要V真issuance部分列同版資料整合依賴，source施工不製造互等循環，不省可做frozen source-only normal。

### 6. check-market-pack closedfull/required與typed完整傳遞

`check-market-pack.mjs:27–76`及原validation/CLI尾端、`check-editorial-intake` parsing/readers/CLI、promote子checker error與intake runNode catches。boundchecker不能無flags略過ownsidecar/B；contract、nestedclosedshape/duplicates、完整triple、operation/E/date/purpose/actualrange/session與ownG全部核，仍零寫。父/子pair與fullrefs即使applied_exceptions=[]也不能省。

新增context/companion/source錯誤沿既有typed契約保真name/code/critical/cause及child exit/fullstderr；不能普通Error洗掉critical、不只印message、不把checker stderr裁末6行/統一exit1，也不降OPTIONAL/MISSING_INPUT/legacy/CASH/MISSED或再publication。sameprocess typed原物件先上拋，跨process只走既封機械transport；不clone品牌、不假造cause、不添加wrapper/stub代readonly port。原legacystdout/stderr/asserts保。

## 真normal、兩OS及原四tests的同次採證

正常必有：真collector→真dualmarket checker→原promote CLI→canonical pair與兩readback；preclose/postclose/late-start各真publiccaller→實際commit→真checker；prepared-only、move後resume、output-existing cleanup等原effect真到達。原recording-market-pack.test:538的checker stub只證舊transport，保原assert，但新增bound正常例不能拿stub/fake-node/fakeK代真callee。

既有source-only入口：readonly lib/market-fetch.mjs:173–207 `PODCAST_OFFICIAL_OFFLINE=1`，不打官方站，缺可用cache即失敗；原recording-market-pack.test:248 `installCollectorFixture(root)`真copy collector和readonly libs，使用原已封cache/source bytes。沿該既有入口和合法frozen來源、真K producer/fixture API、真collector/checker/promote建立本票bound plumbing證明；不是live金融/行情接受。不手造金融單、行情、B/G/companion或新source authority，不改原原件/日期/金融門，不借controller依賴、不造新loader。三intake需要的readonly真資料/child port若缺，交exactproducer→consumer/path/欠契約，不越owner補API；跨票pending不免既有frozen fixture可做的真normal。

5groups展全部actual phase/resume/catch/loop/target/effect。每負例：A獨立OS process持ownB/G，在leaf外barrier；B另一OS process改A所綁ownref；A下一實際write/rename/link/callback counter=0。保A/B PID/argv/start、barrier ready/release順序、ref原/漂移raw SHA、typederror/cause、callback與canonical payload+sidecar bytes/SHA/inode/missing。較早合法effects與注入後零新增分帳；private stage/ownlock cleanup另列。checker後互相吻合的pair替換必拒、partial不能消費、BUSY不搶不刪。不是呼叫前先drift、只assert throws、單processmock或census nextMutation:0。

所有source、原cases、正常與雙OS採證在原四tests內靜態齊，再封執行版；沒有新testpath/suite/harness/sharedrecorder、沒有額外probe或先syntax測一次。保全部原assert/no-clobber/legacy/refusedfixtures；只補真readonly importclosure，不以改stub/assert清空原FAIL。每案未跑明列NOT_RUN/partial，不能填PASS。

## 原唯一focused、原件與交付

Root command-amendment只移controller-only --import dependencies.mjs，其餘原4testpath/concurrency不變。實際Node絕對路徑替第一項，記真版本，不把原Node22冒Node24、不安裝/升級。只允先讀本checkout package/lock、repo-local installed dependency manifests/path/version、runtime path/version；不productimport/probe、新shim/loader、借其他checkout或credential transfer。缺依賴交exactmissing/source候選/0focused，不mock冒綠。

```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 podcast/tools/recording-market-pack.test.mjs podcast/tools/collect-editorial-intake.test.mjs podcast/tools/lib/editorial-intake.test.mjs podcast/tools/check-editorial-intake.test.mjs
```

原R1 focused至多一次；first新RED完整raw/partial/missing即停，跑後不再改source/test/expected/fixture，不再跑、不擴suite。原fixture setupRED不是guard證明；新run若紅如實分類，不能用原setup錯誤抹其他失敗。成功也不擴測。作者/controller各真runtime、argv/cwd、PID/UTC/ns開始結束、exit/timeout/cleanup、完整stdout/stderr/footer分帳，不相加author footers冒全S2。

R1新小證據：README.md（真完/未完/依賴）、execution.json＋focused.stdout/stderr（原空stderr也留）、source-baseline.json（新seed與finalbefore分帳）、真執行前source-before.json、executed/（原10owned完整執行版）、source-after.json、effects-census.json＋receipts/（每actualport）、normal/（cleanup前真payload/pair/B/G/fullrefs/transaction/index等實件）、delivery-manifest.json（排除自身逐實檔path/bytes/SHA）。finalbefore/executed/after/native交付同bytes；不能post-call假before、metadata補時間或只hash替跑後改版背書。K2/K3/四legacy/PQ/protected inputs pins保。

原sixsource/fourtest完整native delta與R1小證據走既有launcher交付；只精確git add自有paths，ignore小證據才exact add-f，不add-A/整review/secret/模型思考/大媒體。不得自行Cloud/Pi/agent/VM/CI/新WT/全copy/改refs/seed；失敗保原停交Root，0自行重派。controller只收原件不apply，作者不替Root宣告source接受。

Done是六修點齊、五groups所有actualeffects與真normal/兩OS完整、同版finalpins、legacy/no-clobber/BUSY/金融日期尺不退，不是只fixture修好或safe rejection。缺readonly資料/port仍INCOMPLETE，精確交Root；不降低原Done、不捏金融正例。

Reject：越10檔或readonly、context選E/漏range/residue降legacy、checkedpair被重組不拒、blindrestore/partial冒complete、ambient跨roothandle、漏prepare/move/link/cleanup/catchfresh、purebuilder造authority/child漏context、typed洗普通錯、fakeNode/K/checker或偽造雙OS/正常/時間/counter、改弱assert、跑後改碼/重跑/多probe或resetbudget。Rollback只不採own hunks，不回退別人/刪原件/改live。

S-A/K2/原92/43rows90minimumgroups/same-version fullK2/C14/CI/fullS2/native/formal全held；candidate開發grant不是接受。
