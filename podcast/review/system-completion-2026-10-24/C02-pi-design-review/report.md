# C02 R2 設計覆核：S1/S2 均須修正後採納；不可只派兩個 helper 關 C02

## 1. 設計判斷（供 root 寫工單，不是實作或 authority 簽核）

**MODIFY_S1_AND_S2_DESIGN。** 接受「S1 小型 fresh-consumption primitive → S2 一張完整 carrier／writer 整合票 → N1 authority/native」方向；拒絕把 S1 的 fresh read 當跨程序 fence，或把 S2 的主要 consumers 留成沒有截止的 owner 待辦。推薦 **S1 可獨立交 source primitive，S2 等 C04/C06 採用後一張互斥整合 Cloud 票**，按下述分階段驗收，但不可在 brief/context/freeze/mainline 還未接時把 S2 標完成。此 review 沒有派任何 worker/模型、跑產品 probe、CI、網路或正式操作。

Root 應先採納的設計修正：

1. **D1：brand≠fresh。** 私有 reader provenance 要保 physical root、bundle path、expected G；每次 opt-in adapter 消費要重讀全 refs。不要只加 `isVerified`、時間戳或相同 G 字串。
2. **D2：fresh≠lease。** S1 不持有 production lock，不可承諾跨 mutation 的 freshness；S2 在原 writer lock 內、下一個受保護 mutation／模型呼叫之前做最後 revalidation，且參與 writer 共用 source critical section。
3. **D3：binding≠authority。** episode binding 是被驗 source 的 durable pin，不是自宣 `approved:true` 的授權檔。root 採用受審工程版本與原任務／部署入口；金融政策只認既有 lineage 真正容許的版本，不相容須拒絕。
4. **D4：episode/date/G 要有日期範圍。** PIN02 的 selection=10/16、execution exit=10/23，不是 air_date=10/23 的同一個使用情境；binding 必須列適用 observation/execution 範圍，不能只在 `date===air_date` 查例外。共用同一 G 可以合法，但每個 episode 必須各有自己的合法 binding，不能借別集 pin。
5. **D5：不改 legacy 來掩診斷。** 原 v2/v3 parser、annual raw、已發行 policy／issuance 的 bytes與重播語意保持。新前門在使用 legacy resolver 結果前辨識來源衝突，套已被合法支持的前向 profile，否則 `CONTRACT_AUTHORITY_REQUIRED`；不是改原 resolver 的 exit_date、手造 annual row 或改歷史 cohort。
6. **D6：carrier 必須閉環。** 正常排程 producer、market/checker、intake、scanner/reveal、checkpoint/mainline、brief/checker/context、實際 source-freeze／prespawn 都進同版 binding。只傳 CLI 或只補 state 最後 RED 不算。
7. **D7：先等互斥 base。** C04 seal `109fe585be7a80605f8aa537b350d1049d518ad1` 與其 review 由原 owner/root 決定，不重審；C06 freeze/prior-debt 接口同樣先採用再 fresh repin。S2 不拿舊 R1 整檔覆蓋。C14 fixture 問題不列 production 缺陷。
8. **D8：Done 分級且有實際終點。** S1 primitive、S2 source integration、C14 同樹封包與 N1 真來源／adoption/native 是不同 gate。未完成 N1、或金融 forward contract 仍無合法支持，C02 繼續 partial；不得把安全拒絕包裝成功發行。

## 2. Subject、實讀原件與 proof layer

物理 ROOT：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`。共享環境 check **rev86 PASS**，state SHA `f862d58d249724f874a3a7b4113150b1b8c08c6b22819b34a330372a266592aa`；host 為 jcv-code-dev，沒有環境操作。

封件 `fresh-subject.json` 的 HEAD 為 `9c1f29800005529832313c7e56298110eedaba7b`；23 pins 與 readonly evidence 34 件逐一核 bytes/SHA。閱讀期間其他 worker 已把 HEAD 推進至 `622f12fde5efd17ece9382f143ab07502617f9fb`，**23 pins 仍 23/23 exact**（`subject-observation.json`）。因此本判斷針對封件，不替新 HEAD／C04/C06 簽 source acceptance；額外的 author/freeze 接口讀取另留 SHA。看到 `run-podcast-author-job.mjs` 從 inline freeze 改接 `lib/podcast-source-freeze.mjs`；此處只辨認 owner seam，不評 C06 改動是否正確。派工前 root 必須再固定其採用後的新 base。

沿 codebase-memory skill 重查 project/coverage：generation `2026-10-07T03:37:38Z`，本輪 23 個 tools path 都 excluded/missing/not_tracked；不 reindex，不用 absence 作結論。以下結論來自真當版 source 節錄、封存 rg 及 raw receipts；非圖譜推論。實讀範圍見 `read-receipts.jsonl`，SHA/bytes 見 `evidence-manifest.json`。

| 原件 | 真結果與可證層 | 不可外推 |
|---|---|---|
| POS01、`producer.json/stdout/stderr` | 真 CLI child exit0，append→read(expected G)→adapter，G=`cb86cf12378be54f405abe62502fcdb2dd1d8a9a39a1a38d4dc617ed9fa65c1f`；舊 audit 雙市場原 bytes＋annual `7644c1a8…1ee32117` | 不證 normal scheduler 已傳 binding、pack 完整、正式採用或本輪 native 官方來源 |
| PIN01、`counterexamples.stdout` | 真 checkpoint normalizer／calendar reader 接受 10/23 台股收盤觀察；僅 annual pin，G=null；static map 同時回10/22 | 不是完整 audience schema/promotion/model gate 通過 |
| PIN02，同 stdout | 真 job 所用 execution resolver，selection10/16、v3 annual→entry10/19、exit10/23 | 不是完整 issuance；legacy 函式按其輸入行為一致，不能為診斷改它 |
| FENCE01，同 stdout | raw drift 後 fresh reader 拒 `SOURCE_RAW_HASH_OR_SIZE_MISMATCH`，先前 frozen branded snapshot 被 adapter 重用 | 不是 I1 immutable 退化，未證全部 production writers 的 race |
| `counterexamples.json` | Node24.13.1 exit1，stdout2846B／stderr0，1 positive＋3 counterexamples | exit1 本身不是失敗成因，必須看上列實值 |
| `source-preservation.json` | 原查證23項前後SHA一致、scratch清除 | 不是全 repo／正式檔案保全證明 |

prototype 瑕疵照留：setup-1 漏 auditPath 的 exit2 是 harness setup failure；run-2 metadata relative_to 錯誤導致那次 Node exact exit 不可推定，早期 child raw 被覆寫不能補背書。最後 `counterexamples.*`＋`producer.*` 的必要 raw/argv/exits完整，hash 相符，本次不用重跑或修改診斷 assertions。

原 `C02b-R1-pi-original-probes/REVIEW.md` REJECT、I1 root acceptance 與 Pi md/json 均讀取並保留。I1 只接受 source trust、祖先路徑與遞迴 immutable snapshot／static 日期；從未接受全 consumer pin 或 fresh fencing。

## 3. A：S1 fresh-consumption 介面（可單獨交 primitive，不能單獨交 C02）

### API 設計契約

- `readClosureBundle({root,bundlePath,expectedGeneration})` 保現有 physical-root／每層 ancestor、bounded regular-file、canonical digest、annual 真 bytes、兩市場 exact raw/text/descriptor 驗證及深凍結。用私有 **WeakMap**（或等價私有表）存 `{physicalRoot,bundlePath,expectedGeneration}`；公開物件不得自帶可改的 trusted metadata。
- 提供明確 fresh consumption API，例如 `consumeVerifiedClosure(airDate, snapshot, expectedRef)`；`expectedRef={root,bundlePath,expectedGeneration}` 三者都要與私有 provenance 一致。先證真 reader 身分，再重新呼叫 reader 驗全 refs，最後只回由新 snapshot 導出的閉市事實與 G。root/path 必須一致，不能僅同 SHA 就接受另一 fixture root 或另一 bundle path。
- 現有 `confirmedDualMarketClosure(date)` 靜態預設／歷史 API 不變；**已有 bundle 的 opt-in 分支不能再提供 stale-brand 快路**：保相容時從私有 metadata 每次 fresh 重讀，呼叫者顯式傳 expectedRef 時另比對；或改成必需 expectedRef 並同步所有 opt-in tests。production S2 一律從 durable binding 顯式給 expectedRef。不可只新增安全 API、卻讓原 opt-in adapter 繼續接受 FENCE01。
- clone/spread/thin/self-hash 不產生 brand；Object.freeze 保留，不能為補 freshness 改成可變 handle、cache TTL 或「digest相同便可信」。缺檔、drift、root/path/G mismatch、symlink、不同日／市場均具名拒絕。
- S1 回傳 immutable **snapshot，不是持鎖 lease**；呼叫後對 raw 任意修改不會回溯使記憶體變動，也不承諾磁碟永不漂移。原 opt-in 回傳 `last_complete_session:null` 可保留；最後完整市場日須由 pack/checker 證明，不得順手在 helper 填10/22。

### S1 最小 allowlist／DoD

production 僅 `podcast/tools/lib/closure-witness.mjs`、`podcast/tools/lib/market-closure.mjs`；tests 僅 `podcast/tools/lib/closure-witness.test.mjs`、必要新建 `podcast/tools/lib/market-closure.test.mjs`。不動正常 producer、策略／policy/parser、C04/C06、C14 renderer/fixtures。

真正 S1 DoD：合法 expectedRef 接受；FENCE01 在**原 opt-in adapter／新 consumption API**拒絕；五個 annual/raw/text refs drift/缺失各拒絕；wrong root/path/G、clone/spread、nested mutation、ancestor path負例通過；原 create-only/no-op與雙程序append競爭若相關碼改動才重跑。交逐案 return/error及檔案保全，不以 suite 總數代證明。到此僅 `SOURCE_FRESH_PRIMITIVE_ACCEPTED`，沒有 production consumer lease。

## 4. B：S2 durable binding、carrier 與正式契約相容

### 最小 durable資料（設計名稱，尚未建立）

在既有 calendar source contract 新增明列的 **episode binding profile**，不改舊 closure bundle v2 格式：

```
schema_version / source_contract_profile
episode / registry_air_date / selection_date（適用時）
registry_ref {path,sha256,bytes} / required_date_range {start,end,purpose}
annual_ref {path,sha256,bytes,year}
exceptions [{affected_date, bundle_path, expected_generation}]
previous_binding_ref（首代null；後續只明確受控新修訂）
```

binding 本身 canonical hash=B。使用 create-only、content-addressed 檔，並在明確 episode 的 canonical pin位置只建一次同 bytes hardlink；不是全域 mutable latest。建議 source path `data/calendar-source-bindings/<B>.json`，episode pin `${episode}/calendar-source-binding.json`，這兩個**是 source pin不是新 authority file**，不讀自填 signer／approved／formal 欄位授權。root 採用 code/profile 的既有任務／部署入口決定能啟用哪個工程 profile；financial policy仍由真正 lineage決定。manifest expected SHA 只能證 input identity，不能授權新策略來源。

normal caller顯式傳 manifest path/expected SHA及目標 episode/date，先驗 registry target與採用 profile，再進建立/pin；不能以「目錄有一個 bundle」或 static map去猜 adoption。來源錯／profile缺／未知 state不能證明未消費。`required_date_range` 涵蓋 air-date、execution week和checkpoint實際用日；不允許範圍外借用。不同episode可各自合法 pin相同G，但不接受拿別集B或receipt冒當本集。歷史已consumed/issued不能新綁例外；晚到 binding 不可回填既有 brief/freeze/state。

artifact 對 binding 的 carrier 使用可驗 companion receipt：`{artifact_ref:{path,sha256,bytes}, binding_ref:{path,sha256,bytes}, episode, registry_air_date, purpose, generations:[...], effective_market_date（有checked pack才有）}`。每個reader先驗artifact receipt，再fresh讀B與G；pair promotion在同protected邊界，receipt不齊/前後不一致不可消費。舊closed schema不得隨便塞G：

- `market-pack/v1` root additionalProperties=false，extensions有registry限制；**不靠未登錄extensions藏新gate**。用受審 companion receipt做新前門，不改數字／驗證核心與舊raw重播。
- brief v1 `required_inputs` 允許typed role string，已有path/SHA/bytes/producer_lane：加入精確 `calendar_source_binding` receipt（必要另列artifact companion），在source_policy記明profile。builder重建與checker精確比對、author context保留語意G/purpose；不把branch上JSON手填進去就算採用。這條路無須放寬schema或重生portable validator。
- source-freeze既有brief SHA已保護required_inputs；另明列B/G能方便readback，但若要新freeze欄位必走明確forward schema/profile與reader，不偷改closed contract。不可因此刪舊freeze或覆寫已消費brief。

### 金融 v2/v3 與前向 version 的硬界線

現有 `research-mainline-strategy.mjs:551–556` exact calendar_contract、`:237–340` branded annual parser/resolver，`research-mainline-lineage.mjs:116–124` exact CALENDAR reader，`research-mainline-job.mjs:510–523` 再核annual bytes，皆是有效保護，**不是系統沒有 fencing**。新G尚未進同一版contract才是缺口。

新增前門先取得同B/G的**來源視圖**，不把它偽裝成 TRADING_CALENDARS annual brand。checkpoint新profile使用視圖判斷交易觀察；純公告日期仍照Gregorian，保原有限詞法／不自動順延。對mainline：

1. 已發行v2/v3全部走原exact重播，不重計、不重新簽名。
2. 未發行但仍只有舊v2/v3 authority，遇已驗exception與其source契約不相容：在job/spawn/commit前具名 `CONTRACT_AUTHORITY_REQUIRED`，**不產新window/issuance、CASH或missed事實**。PIN02的舊pure resolver繼續回10/23是允許的baseline。
3. 若root要讓新發行真正以exception來源算10/22，須先定**前向source/calendar-contract版本＋相應policy/issuance lineage兼容方案**，由原合法authority路徑採用，再由專用新adapter/新version分支處理。不能在本source票自造policy v4 JSON、amendment、owner簽名，或把old v3 profile悄悄換來源。選股/評分/進出原則不改，但「來源契約可否改」仍需明確採用。

Root寫S2工單前必勾定此gate：目前可交「全carrier＋不相容金融前門安全拒絕」的source階段；**S2完整功能Done及C02總Done還必須含合法前向version的真可用正例**。若authority尚未具備，交BLOCKED_AUTHORITY與缺哪一契約／owner，不把這階段標全完成；既有日期的歷史PIN02不能被拿來強迫改歷史發行。

## 5. 真normal producer→consumer／writer矩陣

| 邊界與現有source seam | 誰生產/固定 | pin／fresh／write位置（S2必做） |
|---|---|---|
| `podcast-mainline-preflight-trigger.sh:11`→`prepare-research-mainline-calendar.mjs:158–198,281–294` | normal producer取明確episode/date與expected manifest SHA，驗annual＋append G，再create-only B | 正常`--write`分支不能仍annual READY後就繞過B；保先calendar source不需model。不相容profile先拒。scheduler來源失敗不得繼續有副作用的job；只讀preflight/通知照舊可留 |
| `post-close-trigger.sh`→`collect-market-pack.mjs:60–74,690–714`／`check-market-pack.mjs:245–268` | root/normal producer固定B；collector產pack草稿和伴隨receipt；checker才確認最後完整日 | 在postclose既有producer.lock內，取B/G後才取行情/落草稿；checker驗同窗TWSE+TPEx、sessions/as_of/raw receipts、原數值gate；canonical升格前再次fresh；不把PENDING/FAIL當PASS |
| `collect-editorial-intake.mjs`→`lib/editorial-intake.mjs:445–451`／`check-editorial-intake.mjs:440,523` | preclose/postclose兩artifact各攜同B/G及其pack receipt | 純build helper可接已驗context，不獨自放寬gate；實際collector/commitPreparedSnapshot前fresh並pin；同pack最後完整日、同episode；既有new-only／已凍結原件不覆寫 |
| `run-slot.mjs:664–678`→`scan_biaotai.py:2192–2274` | run-slot從B及已checker驗pack推導cutoff，既有scanner驗雙市場實抓sessions | 保既有`--verified-closure-last-session`日期檢查；新profile採wrapper隔離staging，Python參數/metadata的B/G只是transport、不可授權。wrapper在啟動前fresh，child僅寫本次暫存，完成後在原writer鎖＋source leaf內重驗binding、metadata、實抓sessions並一次升格artifact/receipt；不跨child持source鎖，不讓child直接寫canonical。不可改ranking/scoring或C14 renderer |
| `prepare-reveal-inputs.mjs:37–51`／`check-research-mainline-strategy.mjs:426` | 當集B固定reveal end；已發行source照其原pin | 在write/reveal consumer讀取前fresh，檢mixed G/foreign episode；歷史issuance走其原contract，不借當集新B重寫 |
| `lib/trading-checkpoint.mjs:59–93,199–259` | brief的CALENDAR+binding receipts生產checkpoint context | normalizer/inspect/promote前門讀明確B/G，驗觀察日含於range，閉市交易觀察BLOCK；不改原公告日期分類，不自動移checkpoint。PIN01須在新前門拒絕或有合法結果，不能只檢字串出現G |
| `lib/research-mainline-job.mjs`→resolver/buildIssuance/commit | job讀同episode B，window_key/state另綁B/G/profile，不只annual SHA | 取得per-episode lock後重讀registry/B/annual/state；每個stage第一筆受保護write及每次model前fresh；`commitIssuance`在settlement lock內、journal/issuance/index寫前再驗。已有annual SHA/index/expiry gate不移除 |
| `run-cowork-handoff.mjs`→`prepare-cowork-materials.mjs`→builder/checker | 同B/G穿過material的原件receipt、research/writing brief | handoff不得只看到operation witness READY就認authority。builder的required_inputs／source_policy與checker reconstruction同版；writeBriefAtomic前fresh；已consumed差異拒，不自動重建 |
| `lib/podcast-author-context.mjs:259–286`→`run-podcast-author-job.mjs`→實際source-freeze | context machine identity保B/G；源brief receipts是唯一authority；freeze固定它 | source drift不得被當optional index projection失敗吞掉。在context output、method/source freeze、budget/attempt mutation與每次launch前fresh，不等模型回來才RED。現在新freeze helper為`lib/podcast-source-freeze.mjs`；採用後新base只port必要hunks |
| postclose operational witness／release、preview/baseline、Wednesday projection等date-only caller | 沿binding-aware normal wrapper，不重演不同profile | 這些不是source authority；保舊靜態API／歷史重播。對新profile，所有可達writer只能收到同B context；未port路徑須before-port拒絕。不得把date-only renderer/純歷史helper無故改成讀磁碟 |

本矩陣是bounded主要路徑，不宣稱rg涵蓋所有動態載入。S2新integration test須逐邊界列「支持／在mutate前拒絕／純legacy read-only」；不允許一個未port production入口仍走無pin舊fallback且標閉環。特別是`run-podcast-release-job.mjs:51–55` baseline、preview、Wednesday投影的normal入口要做覆蓋／拒絕證明，不能只測三個helper。

## 6. fresh fence／TOCTOU與原鎖協定

現有鎖：postclose OS producer.lock（留inode）、production-tick.lock、author writer guard、mainline per-episode job lock、settlement lock、bundle directory lock。**不把它們說成同一把，也不盲套原doc中的calendar→job順序形成反向取鎖。**

S2採「既有writer所有權先、短source critical section最後」協定：

- producer/brief/author各保原outer lock與guard；mainline依既有job→settlement順序。各path不新增取得另一lane的outer鎖。
- binding create/pin、verified原件移交／受控換代、writer最後revalidation+下一mutation，共用當前bundleRoot的既有source lock，或同一helper明確定義的**同一實體鎖**。S2可把重複lock碼抽到binding helper；S1不改production鎖順序。
- **持source lock期間不得再取任一outer lock，不跨await/model/另一CLI持source鎖。** 依序：拿原outer → 拿source → fresh registry/B/G/allrefs/consumer pins → 執行當前下一筆受保護atomic/pin（或已授權model dispatch）→ 放source；較晚下一邊界重新拿source再驗。mainline commit為job→settlement→source→journal/issuance/index原transaction。
- normal producer不可拿source後回頭呼叫需要job/settlement的inspect；先讀必要context，入鎖後僅做明列pure read-back。shell child不得等待父持有的同source lock；寫點在同進程受保護函式完成，不能read一份fresh receipt後跨child解鎖再當lease。
- 異常只釋放自己拿的鎖；busy不搶、crash留durable intent／未知狀態拒絕，不刪原lock檔、不重設budget。source/binding history及已pin／已issued都不覆寫。
- 這是**參與協定writers**的fencing。單純多一次digest無法抵禦不遵守任何lock的任意OS writer在最後讀後再改檔；不能宣稱修成惡意任意程序的原子FS transaction。原件採append-only/content-addressed且所有合法mutator遵守協定，跨process barrier驗「foreign drift發生在fresh之前→下一mutation停止」。若部署目標允許不受控writer，N1要另驗權限／實際持有者／受控recoverability，不能以snapshot green代簽。

## 7. 可dispatch最小source/test allowlist與互斥

### S1（獨立小票）

依§3兩個production檔＋兩個direct tests。只簽fresh primitive。不要求重跑不變calendar suite，不同時改S2 carriers。

### S2（一張整合Cloud票，owner C02，root在C04/C06採用後排他保留）

**新增共用小件（不是新平台）**：

- `podcast/tools/lib/calendar-source-binding.mjs`：exact profile／B、同episode/range、companion receipt、leaf source lock＋fresh readback；
- `podcast/tools/lib/calendar-source-binding.test.mjs`；
- `podcast/tools/calendar-source-binding.integration.test.mjs`：真normal入口／多consumer／兩process barriers的唯一閉環收據入口；
- `docs/contracts/trading-calendar-sources-v2.md`：明列新增binding／fresh與舊版本兼容，工程doc非authority。

**必需 production hunk allowlist（只來源/日期/pin/fence，不動評分或既有金融語意）**：

1. `podcast/tools/prepare-research-mainline-calendar.mjs`、`podcast/tools/podcast-mainline-preflight-trigger.sh`；
2. `podcast/tools/collect-market-pack.mjs`、`podcast/tools/check-market-pack.mjs`、`podcast/tools/lib/recording-market-pack.mjs`（draft→canonical的實際寫邊界）；
3. `podcast/tools/collect-editorial-intake.mjs`、`podcast/tools/lib/editorial-intake.mjs`、`podcast/tools/check-editorial-intake.mjs`；
4. `podcast/tools/run-slot.mjs`、`podcast/tools/scan_biaotai.py`（僅binding輸入/輸出及fresh carrier，非scanner資料/策略計算）、`podcast/tools/prepare-reveal-inputs.mjs`；
5. `podcast/tools/lib/trading-checkpoint.mjs`、`podcast/tools/lib/research-mainline-job.mjs`、`podcast/tools/check-research-mainline-strategy.mjs`（相容前門／來源checks）；
6. `podcast/tools/post-close-trigger.sh`、`podcast/tools/check-post-close-witness.mjs`、`podcast/tools/run-cowork-handoff.mjs`；
7. **採用C04後才port**：`podcast/tools/prepare-cowork-materials.mjs`、`podcast/tools/build-cowork-brief.mjs`、`podcast/tools/check-cowork-brief.mjs`、`podcast/tools/lib/podcast-author-context.mjs`；
8. **採用實際freeze seam後才port**：`podcast/tools/lib/podcast-source-freeze.mjs`、`podcast/tools/run-podcast-author-job.mjs`；
9. `podcast/tools/run-podcast-release-job.mjs`（normal release binding前門，baseline/selection語意不動）。

production allowlist是上限而非必改整檔。binding-aware wrapper已保住的純下游不再改；需新增別的可達writer必先回root擴allowlist，不能默改。`resolve-market-baseline.mjs`、`podcast-biaotai-preview.mjs`、`lib/wednesday-market-projection.mjs`、`selection-validation.mjs`、`lib/hybrid-quadrant-selection.mjs` 先唯讀相容性：新profile到它們前有同B gate或明確拒絕；不能以此授權改renderer／策略。`lib/research-mainline-strategy.mjs`／`lib/research-mainline-lineage.mjs` 的legacy parser/resolver只讀；若root採用合法新financial版本，另外明列**只新增version branch**的owned hunk及新schema tests，不能藉此放寬舊exact validator。

直接test allowlist：上述可改 `.mjs` 之既有同名 `.test.mjs`（實存者）、`podcast/tools/run-research-mainline-job.test.mjs`、`podcast/tools/lib/trading-checkpoint.test.mjs`、`podcast/tools/lib/podcast-source-freeze.test.mjs`、`podcast/tools/post-close-producer-lock.test.mjs`、`podcast/tools/recording-market-pack.test.mjs`，以及本票新binding tests。`podcast/tools/lib/podcast-author-context.test.mjs` 目前不存在，是本票**建議新建**的direct test，不冒稱已跑或既有回歸。Python僅同檔binding解析/metadata直接測試，或由新Node integration真spawn Python並stub真正I/O；不得新增遍歷行情大suite。**不修改C14的5個duplicated tests／2 shared fixtures**；本票自有fixture放 `podcast/tools/testlib/calendar-source-binding-fixture.mjs`（新建），只decode既有audit/annual、不造官方行情。若必要consumer資料fixture，用已封packet原件并逐hash，不能拿合成行情作native。

選擇一張S2而非多票同改builder的理由：B/profile、companion receipt與最後write lock必同版，拆給各owner會產生mixed-G窗口。原owner先交已採用結果，C02在**新base**對必要hunks獨佔移植；owner依賴不是讓每個worker各拿舊整檔合回。若root資源要求分票，僅允許順序S2-producer/core→S2-consumer/freeze，後者接前者確定base、完全不並行寫同檔，且**單一S2總DoD仍依§8，第一半不可關帳**。

## 8. E：具名正負例、命令與DoD

以下是**建議新增測試名與命令，不是本review已跑／已存在的tests**。執行只在真Cloud隔離fixture、零live/model IO，保原RED/原件SHA與true argv/exit/streams。產品CLI error paths若允許寫diagnostic log，另列；`write0`專指source/binding／canonical pack/intake/brief/context/freeze／budget/issuance/index等受保護mutations，lock bookkeeping分列，不用notification失敗偷當下一mutation已停。

### S1 direct tests

- `C02-S1-fresh-consume-same-root-path-generation`：真append→read→adapter同G合法；明確expectedRef。
- `C02-S1-stale-brand-each-ref-drift-or-missing`：重播FENCE01，annual/TWSE raw/text/TPEx raw/text分別失效，原opt-in及freshAPI拒絕、mutation0。
- `C02-S1-foreign-root-path-G-clone-symlink`：不同root/path同G、錯G、clone/spread/thin、ancestor／dangling path拒；memory仍deep frozen。

```sh
NODE=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
"$NODE" --test --test-concurrency=1 --test-name-pattern='^C02-S1-' \
  podcast/tools/lib/closure-witness.test.mjs podcast/tools/lib/market-closure.test.mjs
```

只對本票修改涉及的既有raw-text/annual/ancestor/no-op regression具名跑一次，不再連續跑整calendar/fullCI來湊數。

### S2 integration tests（同一新檔，逐邊界列實值）

| test suffix，皆前綴 `C02-S2-` | 介面／Expected |
|---|---|
| `normal-producer-to-all-carriers-one-B-G` | 真normal calendar CLI/scheduler傳參→append/pin B→真pack collector/checker→intake→run-slot/scanner→reveal→checkpoint/mainline frontdoor→materials/brief/checker/context→freeze；每次readback相同B/G及episode/purpose，雙市場checked pack才認10/22。不能直接手建終點物件代中間producer |
| `PIN01-checkpoint-forward-profile-closure` | 新normalizer+真caller promotion前門拒10/23交易觀察，保純公告日期，不自動改文字；before-port unknown profile model/write0 |
| `PIN02-forward-window-source-or-authority-required` | selection10/16／exit週10/23的**新前門**正確消費範圍內例外或具名authority-required；舊resolver原assert仍10/23、舊annual SHA不變；未合法version時真job不得spawn/issue |
| `FENCE01-bound-drift-before-next-mutation` | 真reader已讀後另一OS process改own scratch raw，fresh gate拒，**下一個pack/intake/brief/context/freeze/jobstage/issuance mutation計數0**；不是只回state RED |
| `late-unbound-cross-episode-mixed-G` | freeze/issued後晚到新B、缺pin、借別集B、G1 pack＋G2 intake/brief皆拒，原path/inode/SHA／budget不變；另一episode合法單獨pin同G則正例 |
| `source-invalid-before-port` | raw/text／annual缺失、clone/selfhash、symlink各層、單市場／半日／不同日期／撤銷矛盾／raw-source冒充一律zero protected write/model；不把selfdeclared64hex當年度原件 |
| `pack-last-complete-dual-market` | pack10/22同窗TWSE+TPEx及raw receipts真checker正例；single market／漏日／as_of不一／PENDING/FAIL／假10/23 row拒。不同class原gate保留 |
| `two-process-fence-at-append-pin-freeze-issue` | 兩OS processes＋barriers至少在初驗後、pin前、freeze/prespawn前、commit journal前換generation/消費權；victim nextMutationStopped=true；busy不可偷鎖，crash留intent且不重花budget，重跑同G inode/no-op |
| `legacy-static-ordinary-readback` | old v2/v3 raw/issuance重播不變、普通Friday、10/26年度假、static10/23→10/22、Wednesday/release/preview/default helper在normal入口有同B或before-port拒絕；C14 renderer不改 |

```sh
"$NODE" --test --test-concurrency=1 --test-name-pattern='^C02-S2-' \
  podcast/tools/lib/calendar-source-binding.test.mjs \
  podcast/tools/calendar-source-binding.integration.test.mjs
```

direct consumer回歸只跑實改函式相關的新增 `C02-S2-` tests，以 `--test-name-pattern='^C02-S2-'` 指定實改direct test檔；新integration為跨票共同receipt，不把各owner套件總數相加當E2E。root必查manifest source閉包與每個case該跑的interface，而非只看exit0。

**S2 source DoD**：所有矩陣邊界read同B/G或before-port具名拒絕；真正常producer至少一次走到合法既有consumer/freeze；金融缺authority時全job/model/issuance在前門停，不宣稱合法發行正例。最後all-carrier閉環收據與跨process nextMutationStopped、舊source SHA保全不可缺。若只到helper或source-stage安全拒絕，交精確stage partial，不把S2整包Done。

## 9. C：C14／N1／總Done與回退

- **C14能關**：root固定S1/S2採用後同樹source/runtime dependency closure、manifest重新pin、selectors及required CI/readback。原查證4/4 manifest SHA exact不等於新code已部署。C14現行5duplicated tests＋2shared fixtures問題是缺scan.metadata.market_as_of_date、DAY-only資料被filter清空；renderer本來closure-aware，**不是本review第4個production缺陷**。不用改renderer、annual或補10/23行情。
- **N1真來源/adoption**：本地確有 `C02-official-readback-20261024/{limits.md,web-results.json}`。它們明示年度10/26、TWSE popup索引資料不完整、TPEx direct notice尚缺；TAIFEX不能代TPEx。root需在另外授權下取得真雙市場raw/文字與metadata、annual raw、expected SHA、固定root/path供normal producer實讀。先前audit bytes是本機source fixture，不冒成本輪producer native receipt。
- **N1金融contract**：root/原合法authority owner明確採用前向source版本與financial lineage相容方案。工程doc／B／fixture不能自簽。source前門能安全拒絕不等於這項完成。
- **N1 native流程**：同部署版本、同manifest、正常scheduled producer固定B/G，真正market completeness及所有consumer/寫前fresh fence讀回；保consumed/issued原件。來源受控寫者／鎖／失敗恢復、模型計費及原budget保護按原授權驗。不是本輪去VM操作、也不替D1–D3帳號/實機證據背書。

**整個C02 Done = S1 source acceptance + S2 all-carrier source closure（含合法forward mainline profile正例）+ C14同樹requiredCI/pins + N1真官方來源/adoption/native全鏈讀回。** 同一張C02總收據列四gate的subject/SHA與結果，任何一項缺席仍partial／formal:false。這是有限交付清單，不是S1綠後再無限開「remaining glue」。

**回退**：只撤未採用的新source delta／新入口啟用；保持舊I1窄接受與所有原REJECT/evidence。新G/B/history、已pin source、consumed brief/freeze、issuance/ledger不刪不換；已採用／已消費的binding失效只具名拒絕或沿原受控revision/recovery，不改回裸annual fallback、不刪鎖／重設nonce/budget。C04/C06已採用hunks及C14原件不整檔覆蓋。

本輪最終狀態：**設計需root採納以上修正後才可dispatch；source未實作、C02未完成、formal:false、native:false。**
