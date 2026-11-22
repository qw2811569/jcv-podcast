# C02 最小 source／authority 設計審查提案（NOT_DISPATCHED）

依賴：原Pi thread05a23126-0698-47a3-a147-e0cd01493812；先讀report及3反例exact原件。本人R2續作允許向前修，但這份唯讀票不派工、不改正式authority。先由root／原Pi審下面兩個source交付交界，再走真Cloud。

## S1：fresh reader→adapter 契約（最窄可派source票）

Owner：C02 Cloud；production僅 `podcast/tools/lib/closure-witness.mjs`、`podcast/tools/lib/market-closure.mjs`；既有對應tests（closure-witness.test.mjs，必要新增market-closure.test.mjs）。不動C04固定候選、C14 renderer／fixtures、v2/v3 policy/parser/annual bytes。

設計要求：不可把舊WeakSet brand當fresh許可。保immutable snapshot；提供明確expected generation／source path上下文的fresh消費介面（或等價私有read metadata再fresh驗證）。讀後raw/annual/text/descriptor或generation失效，**下一次消費／mutation前**拒絕。不得默掃latest、薄物件／clone／spread／自算hash代真reader；先前source-trust與path/lock guards保全。只有S1通過仍不等於all-consumer已接。

RED：本票C02-FENCE-01。GREEN：同raw drift後fresh消費確拒絕，合法同generation接受；兩真process append競爭不覆寫、generation no-op inode、原clone/path/raw-text/immutable負例保留。

Done命令：Node24執行新增具名fresh-fence case，再一次 `node --test podcast/tools/lib/closure-witness.test.mjs podcast/tools/prepare-research-mainline-calendar.test.mjs`，保存exact source pins／argv/streams/exit。不以純source grep／helper總測試數代下一票consumer Done。

## S2：前向authority binding＋主要consumer generation pin（必需source，非C14 repin）

先定authority介面：顯式episode/date→bundle path＋expected generation＋annual ref的durable同版binding；新authority只向前，既有annual v2/v3 raw與歷史issuance不變。沒有已採用且相容的authority或pin遺失，一律前門具名`CONTRACT_AUTHORITY_REQUIRED`，**不讓純annual resolver自行吸收臨時公告、不補annual row、不造休市報價**。確定authoritative last-complete需要真正雙市場price/pack completeness，bundle full_day本身不能提供它。

所有權矩陣（root依原owner整合；不要一張Cloud跨票整檔覆蓋）：

- C02：`prepare-research-mainline-calendar.mjs`正常lane、`lib/research-mainline-job.mjs`、`lib/research-mainline-strategy.mjs`的**前向介面**（舊resolver/parser不可偷改語意）、`lib/trading-checkpoint.mjs`；producer先固定同G，再交consumer。
- 市場/intake/reveal原owner：`collect-market-pack.mjs`、`lib/editorial-intake.mjs`／`check-editorial-intake.mjs`、`run-slot.mjs` scanner參數、`prepare-reveal-inputs.mjs`／`check-research-mainline-strategy.mjs`；把同G carrier帶進讀／寫前fresh fence。以當前source read trace界定必需hunks，勿改scanner ranking、scoring或policy。
- C03/C04 author owner：當C04 Pi固定結果採用後，才在當前 `build-cowork-brief.mjs`／`check-cowork-brief.mjs`／`lib/podcast-author-context.mjs`及實際freeze邊界保同G receipt與fresh消費；不得用R1整檔覆蓋C06/C04或另加全域signer。
- C14：只做上述新exact source的manifest/runtime closure/pin與同樹CI；不接authority、不改fixture捏正式政策。renderer當前已closure-aware，本票無已證production修正需要。

新front-door tests的具名Done（每個必有真producer→consumer或具名before-port refusal）：

1. `C02-generation-same-through-mainline-intake-brief-freeze`：正常producer真append/read固定G；市場/日期確認到最後完整日；主要consumer所記G完全相同。不能用只helper／layered expression冒全鏈。
2. `C02-generation-closure-conflict-before-model-or-write`：本票PIN-01/PIN-02情境在**新前門**要麼正確套已採用closure例外、要麼CONTRACT_AUTHORITY_REQUIRED；model/write count0。舊純annual resolver可以保持原值，不能以改其舊規則掩接線缺口。
3. `C02-generation-boundary-foreign-drift-stops-next-mutation`：合法讀後、另一process改own scratch raw／annual／generation；下一mainline/brief/freeze/market write前停止；保存zero-next-mutation的實證，不只最後state紅。
4. `C02-generation-late-unbound-does-not-rebind`：已凍結brief／issuance的G不被晚到新bundle或另一episode替換；bound失效需拒絕，不能默讀latest。
5. 原v2/v3、年度holiday10/26、ordinary日、單市場公告缺件／來源無法取得／雙市場不一致、未知authority均保負例；10/23不補假行情或合成annual row。

Done命令由新test落點定案後使用 Node24 `--test --test-name-pattern='C02-generation-' <owner既有direct test files>`＋一次去重consumer regression；交exact argv和逐案正/負例，而非預先承諾不存在的test路徑。已存在可沿用入口：`podcast/tools/run-research-mainline-job.test.mjs`、`lib/trading-checkpoint.test.mjs`、`lib/editorial-intake.test.mjs`、`check-editorial-intake.test.mjs`、`prepare-reveal-inputs.test.mjs`、`build-cowork-brief.test.mjs`、`check-cowork-brief.test.mjs`。不要在唯讀查證階段跑全CI。

## N1：正式來源／authority／native acceptance（source票不可代簽）

root先取得兩市場真官方raw+可讀正文/metadata、annual raw與expected SHA，核新authority正式採用及前向邊界；沿正常scheduled manifest／producer，真readback同G並證market-pack最後完整日。部署與native writer/跨process fence驗收依原環境授權執行，保歷史raw/policy/recording facts。C14只能在新固定同版H2完成requiredCI/pins/readback，不能把fixtures綠、timer active或static日期map變成N1。

Rollback：未採source就保原窄接受與所有負證；S1/S2各是獨立delta，可撤新介面接線，保generation history、鎖、原annual、已消費brief／發行及C06/C04 accepted來源，不重設任何budget。
