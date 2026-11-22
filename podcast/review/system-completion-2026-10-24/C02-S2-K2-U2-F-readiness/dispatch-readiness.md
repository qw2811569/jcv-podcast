# U2／F 最小派送契約

僅供 Root 全文 review，未 SEED／SUBMIT release；本輪產品、測試、proof view、seed push、新 Cloud 都是0。sameWT HEAD `74749ef3`、native index tree `a4b6c72d`（非commit）；Root HEAD `84ee22d7`。U1-R1 的16真TAP PASS／總52pass保留，五項缺口仍 INCOMPLETE，原修輪不重置。

Root選定：可把未接受候選 fixture 凍結為 **test-only readonly input**。實際只有8 exports；`record/save/persist`是unit私有，不能假造第9個共用receipt API。兩票各在自己的 test 內用 local recorder，遵同一 `shared-receipt-schema.json`；只採證，不攔截public API、不把setup錯當guard、不新增共享source/framework。

| owner | 唯一產品檔 | 原case義務 | 不可碰 |
|---|---|---|---|
| U2 | `podcast/tools/lib/calendar-source-binding.test.mjs` | 原37：API7／PQ12／REG6／PATH4／AUX8 | 原unit/U1區塊、私有save/record；只append自己cases與必要imports |
| F | `podcast/tools/calendar-source-binding-fence.integration.test.mjs` | 原39：新增36＋既有R5三directcases補採證 | unit/U1、fixture/helper；R5原assert/cause本義保 |

37／39的每一mutation、entry、exact guard及92 unique分母直接沿原 partition／89 census／append3／code-map；SHA與引用在 `selected-closure-pins.json`，不另抄一套case定義。多entry觀測不多算ID，兩作者footer不相加。舊草案「等U1完成／共用receipt exports」前置由本契約取代，不能因此把U1標accepted。

fixture `6268B / 797f1cec…` 的八出口、實際回值及reseal state欄位已逐行列於 `fixture-actual-state.json`。`f.ref`始終三元組；inode只在bank pins。`reseal`使用 `binding/view`，不是舊harness的`b/g`；它只重簽request/adoption/view/B/intent/PIN，不補import／receipt／audit。

- API7、PQ missing/drift、REG與F的REF/PART/PIN/BUSY/EFFECT/TYPED多數案，可直接用factory／JSON／bank工具，各自真producer baseline；drift保原pin，PIN-only不可用reseal自修。
- PQ authority需request/B同步且`requestDirty:true`。PATH-view不可直接reseal（會蓋回固定view_ref）；PATH-adoption若使用reseal必省略adoption state，保真正alternate ref。AUX receipt/audit/import／TIME import／annual parser要先以基本put/ref明確補原DAG，再接reseal；不寫新通用seal引擎。
- 所有before在注入及合法前置完成後、API前實取；after在API後、cleanup前實取。先存actual error/cause、callback、UTC/ns/runtime、source/raw精確位置再清bank；缺件照實，不拿兩次post-call pins冒before。

原U1缺assert的既有獨立驗法如下；本輪未跑它們，不能填已驗PASS，也不回補U1歷史receipt：

| U1缺口 | 原U2／F ID已要求的獨立驗證 |
|---|---|
| null range→完整B、annual／P3→P2→BASE/Q full refs、effective_ref | `API-triples`（含原raw逐triple與完整payload） |
| 全遞迴freeze、nested writes | `API-deepfreeze` |
| read/refresh/leaf新handle、callback1 | `API-refresh-leaf-data` |
| 同步cutoff chronology | F `TIME-cutoff-minus1us`／`TIME-offset-equal`；與原U1早於retrieval的literal點不同，不能抵原assert |
| 每API零canonical delta、actual採證 | 兩票全部原ID的共同receipt；不修U1 C/P0/RANGE舊記錄或normal P2/BASE漏列 |

固定save的本次隔離採 Root／05a已允許的 **bytes-exact proof view**：只regular copy精確source/input，相對布局完整，無hardlink/symlink／新WT／patch／stub／新增redirect preload或env wrapper。每owner19個必要檔、所有transitive inputs與前後SHA已列pins；未建立view。先完成own source，再按最終byte建view；直接在view跑唯一selected command，交付版＝view before＝view after。原checkout的U1歷史47件前後SHA/inode另保。兩票local recorder只寫自己的新prefix；原U1固定save沒修，U1／full5本次不跑，不能用skip或wrapper宣稱source已修。

命令提案：每owner一次，direct Node `--test --test-concurrency=1`，沿原owner selector／檔名；完整argv在pins。selected真import closure只需node:*與已列本repo相對模組，無Ajv，提案移除原`--import dependencies.mjs`，待Root裁定。Pi並未禁止原有dependency import；禁止的是新增redirect/preload/wrapper。filter本來就只界定37／39，非固定save的修復，其他filter skips如實列。

後續full5另列舊loader絕對main Ajv共同依賴（本機readonly核到Ajv8.20.0與四個package manifests），與selected closure分開；本輪沒copy／執行full5，也未宣稱full closure已驗。Root的額外unit-only窄票仍待本人答覆，將於U2/F後另處理；不阻本次獨立準備，不擅動U1 source。

已知靜態風險：`AUX-raw-text`原expected仍是SOURCE_ADMISSION_INVALID；目前helper fresh:203先descriptor，sourceDescriptor:153先raw→text，fresh:206才到admission:127，可能先出EXTRACTION／RECEIPT。只列source次序推斷，非動態RED；保原case/guard，唯一selected若失敗保raw停，不換expected或改helper。

有限下一步：Root核這4件、選定命令／test-only候選與兩票local recorder契約 → SEED_RELEASE → 同WT實際frozen seed／全required gitshow與remote → Root SUBMIT_RELEASE → 兩真Cloud同seed平行，各owner唯一selected一次。此處沒有執行授權；不先跑U1/full5、不補第二fixture、不縮92 Done。
