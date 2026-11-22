# C02 S2 forward source／financial 契約設計，供原 Pi 追加設計審

狀態 `PROPOSED_FOR_ROOT_PI_NOT_DISPATCHED`。這是 controller 的可審工程設計，沒有 source 修改、Cloud/Pi submit 或 source/formal 接受。參照 accepted `e4989b023263120d6d7c4f9f15d6d3a5c683f1a3`；真正實作 base 必等 root 採 C14 共享兩檔後 fresh pin。原 `work-order.md/preparation.json` 保留歷史，本 v2 更正其「只有24檔／禁止新增版本分支／authority-required可交部分階段」的舊範圍；不得拿舊稿縮減本輪 full Done。

## 需原05a裁定的四個具體點

1. 接受新增獨立 forward bundle-v3/reader，使真 TPEx date-only 發布資訊與10/24 retrieved 可合法表達；舊 bundle-v2/S1 APIs 一字不放寬。
2. 接受明示 `research-mainline-calendar-source/v1`＋issuance-v4 對既有已驗 v3 policy 的來源相容規則；不是 policy-v4，不造 amendment/owner 簽名，不更改原 `calendar_contract` bytes、進出／計分規則或歷史 issuance。
3. 接受 `source-scope-v2.json` 原24＋17必要既有檔的窄 hunk，與新 binding 小件；不能只做二 helper 後聲稱 all-consumer fencing。每項 caller/anchor/pin 都已列，不授權整檔重寫。
4. 接受 `fence-matrix-v2.json` 43 個具名實際邊界的正例＋雙 process drift 驗收；每輪 model/stage、pre/post/late 均須實際覆蓋，不能一個代表 fixture 自填 true。

## 真 metadata 雙反例與新增版本邊界

`truthful-metadata-boundary.execution.json` 是現 accepted closure source 的本機 Node24 真 API 診斷：exit1、兩案 `SOURCE_CONTRACT_NOT_REPRESENTABLE/SOURCE_DATE_OR_SCOPE_INVALID`，stdout原件2564B，無 source/canonical/network mutation，scratch已清。

- 舊真 retrieved10/23＋TPEx `published_at:null`：v2無法表示已知日期但未知時分。
- 真 fresh retrieved10/24＋TPEx同 date-only：v2先拒10/24取得日；source literal同時證明另一限制。這不是已證S1 reader缺陷，也不是要撤掉 strict。

真雙issuer原件已可用，詳 `../C02-official-readback-20261024/root-direct-official-source-readback.json`。TWSE PDF113085B與TPEx JSON703B逐byte等舊native原件。TPEx `.data.date`只有`115年10月22日`，沒有可引用時分；不得填00:00、拿HTTP Date當published、把今天retrieved改回10/23。TWSE text是舊 PDF.js extraction精確復用，不能冒今天新extract。

建議新 schema `trading-calendar-closure-source-bundle/v3`，新增API `appendForwardClosureBundle`、`readForwardClosureBundle`、`refreshVerifiedForwardClosureBundle`。新 descriptor 用 closed `published:{date,at,precision}`：TPEx `{date:'2026-10-22',at:null,precision:'date'}`；TWSE有真證據可用 `{date:'2026-10-22',at:'2026-10-22T20:10:00+08:00',precision:'instant'}`。`retrieved_at`是真 ISO instant，允許真10/24，仍驗時間順序與 observation cutoff；未知 published 時分不能推論當天任何較早時刻已可用。日曆來源當時可知的保守界線採真取得時刻，不能事後回填早期決策。

v3仍 exact核現已批准2026 annual、2026-10-23雙市場 FULL_DAY notice、原exact issuer/type/URL/id/raw SHA/text與raw→text關係，不泛開未知issuer/日期/半日或撤銷矛盾。每種 reader各自 private WeakMap 綁 physical root/path/G/fullrefs，deepfreeze，拒 clone/spread／thin/selfhash；不得coerce v3成v2 brand。v2 append/read/fresh、old opt-in adapter及legacy static結果原封。

## B、generation 與 consumer transport

新增 binding module 提供 closed profile `episode-calendar-source-binding/v1` 的 create-only content-addressed B：episode、registry_air_date、selection_date、registry_ref、required range/purpose、annual_ref、exceptions(date/bundle path/expectedG)、previous_binding_ref。CLI必收明確 manifest path＋expected SHA＋episode/date/profile；不掃latest、不自認approved、不用operation witness冒source authority。source G是驗過原件的內容身分，B是episode採用pin，兩者均不是簽名authority。

每個 artifact附 checked companion `{artifact_ref,binding_ref,episode,date,purpose,generations}`；effective_market_date只可由真dual-market checker證出。market-pack closed schema不塞任意欄位；scan metadata及brief typed required_inputs明確帶receipt，checker重建與context projection都保留。sameepisode同B/G，不接受G1 pack/G2 intake。跨集reveal合法有source B與target B，必雙ref且各對正集；不能錯把兩集B必相等。不同episode可合法各pin同G。

G的annual原件ref與episode CALENDAR raw copy路徑可能不同；需同bytes/SHA，不能改annual JSON或借別集路徑。已consumed/issued/frozen仍以自己immutable B/G與inputs驗；晚到未綁G/documents既不令valid舊B失效，也不得自動收編。已綁ref真的漂移才拒，不以ambient canonical discovery破凍結。

## 合法 forward financial profile，真 STOCK 正例不可省

既有policy-v3明文已是first trading open→last TWSE trading close；仍先沿原 lineage驗 effective_from、BASE、四週review、AMENDMENT authority與exact v3 calendar_contract。新版本只更換**來源與發行表示契約**：建議 `research-mainline-shadow-issuance-v4` closed新增 `calendar_source:{profile:'research-mainline-calendar-source/v1',binding_ref:{path,sha256,bytes}}`。原source_refs/CALENDAR角色與raw SHA保留；B不偷塞legacy SOURCE_ROLES、不能讓v1/v2/v3 silently讀新bundle。

`validateResearchMainlineIssuance`必在legacy exactKeys前明確v4分流，驗私有forward view與上列profile，再沿v3同一經濟尺／sequence／deadline／call gates驗；不能刪欄位偽裝v3物件、偽造legacy annual WeakSet brand或接受任何自稱compatible policy。新forward view也有private provenance，resolver只疊加已驗range內臨時閉市，annual parser及舊resolver結果不變。central lineage reader新增v4讀自己B的分支，使checker、settlement、verdict、hybrid正常讀者同版；其餘舊分支原封。settlement若發行來源為v4，保v3最後交易日政策與舊exact報酬／價格證據，不新造政策版本。

ESM注意 `closure-witness`既有import strategy；strategy/lineage/binding依賴不得靠top-level I/O或未初始化export在cycle內偷讀，也不以取消privatebrand避循環。原Pi先定最窄module邊界，實作需真Node22/24 import/API proof。

完整功能正例必經**真normal job→memo/proposal/reviews→build/validate→commit journal/issuance/index→checker/lineage→consumer/context/freeze**，且calls有STOCK。用採用後尚未發行的隔離fixture，例如selection2026-10-30，以既有clock注入；真source10/24已取得，不能用10/23公告回填selection10/16當時已知。原PIN02舊pure resolver仍可輸出10/23；今天的new view只讀回算10/16窗可得10/22，但這個helper結果不能抵STOCK正例，也不可發歷史單。

隔離fixture使用真既有policy/authority raw，registry、歷史合法sequence、review/memo輸出、未來price rows是具名synthetic local fixture，不能冒本人交易、真正模型review或官方未來行情。必走產品原四週/sequence/signature/deadline gate，不stub validator、刪review要求、改policy或用CASH替代。新profile拒unknown/invalid/retrospective是必備負例，但`AUTHORITY_REQUIRED`／非金融profile只能算拒絕，不能算fullDone。

## 鎖、actual spawn 與各次 next mutation

沿既有outer writer/job，再沿該邊界既有settlement，再拿**同一實體`${bundleRoot}.lock`** source leaf。append原協定亦用此leaf；append先完成，再另拿leaf重讀pin B，不能持leaf呼叫會再拿同鎖的append。busy不搶、不按age刪鎖，crash留intent；僅finally清自己拿的鎖。

leaf內只做full fresh read＋下一同步protected local mutation或actual spawn syscall handoff。`lib/run-child.mjs`可新增optional同步`startGuard(spawnNow)`，callback必真正包到`spawn()`，拿回ChildProcess即放leaf；原無hook行為、detached group、timeout/group cleanup保。`onSpawn`在既有實作是spawn後才執行，不能當pre-spawn guard。author的獨立runAuthorChild也必同語意。

runChild模型/CLI/browser/HTTP完成、任何`spawnSync`整段等待均不可包leaf。release現runRelease是sync API：legacy保留，新profile用明示async guard branch，CLI await新branch，不悄悄破舊sync回傳。postclose不能Node check解鎖後再由shell canonical write；將固定witness的驗明payload與實際publish移至同一受控Nodecallee critical section，不新增任意路徑generic writer。每個較晚budget/state/promotion再次取leaf fresh。

web保C08固定authority/CAS/nonce/context/r0+r1。不能創新outer authority namespace；目前無web外鎖的段落保原O_EXCL CAS，source leaf只在最後同步write附近，不以新全域鎖改budget競賽。已有reservation resume仍用原immutable context/B，不重綁current。

各矩陣row均用兩個OS process，A初讀後在leaf外停住，B改**bound own fixture**，A下一protectedwrite/spawn0。先記barrier baseline，晚phase已有合法budget consumption則保留，只要求額外delta0，不刪state/rebuy；早phase才要求whole budget不變。actual PID/streams、canonical inode/SHA、reservation及transport counters作證，不能只看HELD/RED或產品回傳boolean。單純staged/diagnostic log與ownlock cleanup單列；不得把canonical state改叫diagnostic。

這是合作mutator同實體鎖＋pre-use drift fencing，不聲稱可與任意不合作OS writer作原子交易。N1正式權限/持有者/native另驗，不被fixture代Done。

## scope 與依賴

精確41 existing production paths及17追加hunks/anchors/e498 pins見`source-scope-v2.json`；43 writer obligations見`fence-matrix-v2.json`。允許新增binding小件，不新增平台/部署架構。doc更正舊錯誤source→job鎖順序，不能把工程doc當金融authority。

C14累積12與S2 exact交集只有`post-close-trigger.sh`及`.test.mjs`；R5 active六helpers與S2交集0。先等root真採共享兩檔、新base，RAW_FIRST baseline/no-write seam完整保留，不轉交未採hunk。C04已e498採用，S2只portbinding/fence相關hunk，保R4 59/59、原Pi38表、Node24 union444及C06/C08已採行為；本票不再改event domain/日期floor/IMAP/method/SOURCE/native/M1/Permit或C14六helpers/renderers/scoring。

補充 F26：delivery 以本檔 local guarded client adapter 包**每一次**`client.call`同步 initiation（create、每批append、resume），不能只包`syncRecordingNotion`入口。`save`回呼亦逐次fresh。原`lib/notion-stdio-client.mjs:30–35,44–47`的call在第一await前經Promise executor同步stdin.write，為此adapter的只讀source證據；不改Notion helper/stdio模組、不跨await持leaf。測試分別在create與後續append前兩process drift，真外部送出仍禁止；這不等於native Notion驗收。
