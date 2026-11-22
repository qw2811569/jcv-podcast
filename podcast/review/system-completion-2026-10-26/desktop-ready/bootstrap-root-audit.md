# Desktop-Bootstrap：Root唯讀source審查

結論：**SOURCE／新集NORMAL均REJECT；211/211僅保當版focused原raw。** 本輪0產品改碼／0測試／0模型／0Cloud/provider。task_e_6adf6dccabf8832388d2160d9d02ee6b；未接受tree `7e947a832a53cc216e2508ff8ff9f24e6361c658`，seed269e17b26f331e4ab1ee0d3506b4cd17855ffc12。11件native原件bytes/SHA已全核candidate.json exact；沒有採回main。

完整讀phases222行、writer401行與兩個phase新test；web/author test差分、原fixture/build/check/freeze/packet API以此Git tree讀具名區間。以下最高3個阻斷合併同一根因，不另開無盡零碎票。

## 阻斷1：沒有新集public正例；packet不是可獨立交給provider的完整原件

`lib/podcast-native-phases.test.mjs`只有兩案：exports typeof及invalid root拒絕，0 request→phase0→研究回收→phase1正常執行，0 provider child／正常跨程序原件。final211包含既有web genuine packet/raw3案例，不能借它們當新phase成功；新測試也不是兩個完整負例，其中一個僅API存在。

實碼具體接縫：

- phases`:90–111`的core.sources只取research brief.required_inputs；writing分支只檢writing brief與加researchStage，沒有從writing brief.required_inputs建立／重驗完整phase1 source集合。原builder`:1700,2253`明確在writing加staged_research_pack等phase-specific inputs，並另有當版動態receipts。研究sources加一份研究檔不能代逐件對writing brief集合核回。
- **不報methods未列的誤判。** 此tree的inspectSourceFreeze確實回method_manifest.inputs，源頭是readActiveBoundMethodSnapshots的snapshot_path，實體是`epN/cowork/method-snapshots/<SHA>.bin`；phases`:100`確有取到。問題是這些和其他source都沒有被物化到輸出packet。
- emitPacket`:114–125`只寫manifest.json，沒有原件副本／ordered member packet_path。readNativePhasePacket`:166–169`再讀P3原root，沒有從隔離packet/files讀回。provider只收到輸出packet、沒有P3掛載時，這份manifest不是自足來源包。
- writer.validatePacket`:175–184`遇phase schema只核owner/E/date/slot/manifest digest即return，完全不呼叫phase reader、不重驗source/method bytes／phase parent。grant/start都用此validator；prepare後原source已漂移仍可能grant/start。readNativePhasePacket本身也沒要求phaseRef exact等於own已bound phase，不能用一次caller事先read代最後admission。

可窄認phase0→grant的manifest ID算法在兩檔都用stable JSON SHA，owner／數字episode到epN的基本關係相容；**不是簡單ID拼錯**。但「manifest自證」與「provider可讀完整packet、最後grant核同source」仍差一整段。

## 阻斷2：研究採用與phase進度不是原guard/transaction下的原子流程

phases`:128–150`先writerSnapshot，prepareResearch與原writing prepare及saveState都在worker mutex外；freeze/bind到後段才各自短取mutex，前面原料/brief/freeze效果已發生。saveState`:65–68`是rename覆寫，無持久fsync、沒有事件前件核對，並發snapshot可蓋掉另一進度；emit clock重生也會使同phase重取ID不穩。

stageNativeResearchReturn`:174–214`有worker mutex，但沒有per-E guard、沒有原inbox transaction marker／preflight。它`:190–198`直接mkdir/write/rename到staged，之後才checkCoworkStaged；receipt.checker_ref只是`{schema,ok:true}`，沒有原checker結果file_ref。crash可留下半採用而其他consumer不知，catch`:211`也會按舊before快照盲還原／刪檔，沒有核target是否已被別人改過，cleanup可蓋primary。

同owner/run只用JSON.stringify比state.phase_ref/provider_ref（`:179–180`），未強制STARTED研究phase、未重讀整套輸入／已錄／mode gate。NOOP只比回包hash與receipt宣稱，沒有核目前staged同版；writing phase只看到receipt ref存在就跑prepare，parent receipt內容與已接受研究集合未被同一writer state machine完整核定。

## 阻斷3：A原P1多數未修，不能把兩個focused失敗修綠當整合接受

| 原問題 | 這版實際狀態／具名位置 |
|---|---|
| Linux fd-only flock | **局部修正**，writer`:231–239`改回正確fd-only子程序＋parent持fd；不是新native跨程序競爭已證。writer test所謂busy仍spawnSync等holder結束、close fd後才測success。 |
| launcher portable fixture | **局部修正**，author-job.test單案採sealed launcher-snapshot，原兩次wrapper/assert保留。 |
| future冒播出日now | web差分已移除該Date替換，保真normal inspector；future新phase正常尚無證。 |
| per-E guard／producer停點 | phase有調原build/execute/freeze的方向，但不在前置mutex/guard與完整transaction內，見阻斷2。 |
| record/raw closed與same snapshot | writer`:66–82`仍lstat→realpath→再readFile，普通JSON.parse，無逐object duplicate／closed record/event驗證；loadActive不核完整sequence/event鏈。 |
| refs key重排 | writer`:157–158`、provider／packet／phase refs仍JSON.stringify次序比較，合法重排錯拒。 |
| grant/start fresh registry/date/recording | `:316–340`沒再loadEpisodeContract/validateRequest或重核已錄/transaction；只信舊record與較弱phase manifest。 |
| 私有handle不可變、effect同mutex | `:352–372`仍允writer handle在GRANTED；WeakMap存caller原可變refs，fresh check後effect不持同OS mutex，也無phase/operation限制。 |
| consumer own completion | `:352–359`只驗COMPLETED state與packet，未核completion exact original lineage receipt全件關係。 |
| terminal先持久後清active | `:387,398`仍appendEvent→clearActive→saveRecord，與原要求順序相反；crash窗口及歷史重送仍不閉。recordFor無active就拒，取消／完成exact重送不能讀自己歷史。 |
| fixture cleanup不得刪共用A | 本tree writer.test仍t.after刪`path.dirname(repo)/.jcv-podcast-state`（mkdtemp repo直接在tmp），會清共同tmp authority。不是本票私有parent退休。 |

Linux fd修法／launcher單案／移除假now可保具名局部改進；其餘不因211綠改狀態。Darwin mutex分支亦未由Linux fix代證。

## 可直接封成下一票的最小正常方案

1. 單一Bootstrap-normal owner接writer/phases/handoff/web與必要原inbox transaction共用hunk，CI/transport另外平行；不再把互欠API拆成兩個同寫檔作者。
2. 先加一個必先RED的public新集案：原web genuineEpisode('wed',{stopAt:'research-brief',freeze:false})可真準備研究brief、無research-pack/寫稿brief；其原module已有IS_ENTRY，import fixture不會註冊整套tests。它沿真builder/checker與合成上游raw，不能用author-job的小mock fixture。若要從raw測原prepare停點，使用stopAt:'raw'並讓同一真public producer函式產brief，不inject checker/runner。
3. provider child只可讀phase輸出packet與自己return目錄，不能讀P3 root。物化phase0/phase1每一原source/method/brief/research member，hash/bytes/ordered paths全readback；phase1以writing brief.required_inputs為authority。child輸入只packet root，實際限制讀權，拒讀P3的原件也要保存，不能僅不傳root參數就叫隔離。
4. 同一private不可forge mutex/effect handle下重核registry／phase／來源，再使用同已驗snapshot執行每個機械effect。研究回包走原checkStagedContent preflight＋原guard/transaction原子引擎＋真postcheck/file_ref；這個原引擎需具名抽共用hunk，不另寫shadow採用。
5. 同owner/provider原writing prepare→完整phase1→同phase reader核source/parent後binding。packet重取沿原觀察時間與write-once原件stable，不刷新clock另生ID。r0/r1仍只寫稿、phase不重買。修原A gate/terminal/history/refs/JSON/raw與fixture所有權，再跑原6suite＋新正常集完整focused。

新票詳稿由Root要求另寫`cloud-workorders/desktop-bootstrap-normal-corrective.md`，本審不授執行/測試/額外輪。候選／原211/211/exit0、舊A final210/208/2、UNKNOWN及cap全部保留。

範圍：完整native phases/writer、新test、web與author-test差分、原Git tree的brief builder/checker/staged/freeze/method/packet/test fixture具名段；沒有執行其產品／tests、沒有猜已登入provider或修改正式資料。
