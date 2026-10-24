你是真 Codex Cloud 唯一 source 作者，本票為 root 依原 Pi 設計覆核採用的 C02 S1 fresh-consumption primitive。本人持續至完成授權下root明准一次真native Cloud實作；不套舊0 further。你不是唯一工作者，不回退／覆寫他人，不開子代理、Pi、Claude、其他模型/reviewer，不push/merge/deploy，不跑CI、VM/GCP/native、外網、provider/付費API、Notion，不install/stub依賴。

## 固定base／scope

base `622f12fde5efd17ece9382f143ab07502617f9fb`，source與accepted C08/current C06同版；controller沒有先改產品source。看allowlist.json、seed-provenance.json。mutable僅4paths：
- podcast/tools/lib/closure-witness.mjs
- podcast/tools/lib/market-closure.mjs
- podcast/tools/lib/closure-witness.test.mjs
- podcast/tools/lib/market-closure.test.mjs（允許新增）
新evidence/own fixtures與drivers僅 `podcast/review/system-completion-2026-10-24/C02-S1/`。reference/、原工單/allowlist/provenance/dispatch均唯讀；不改任何舊evidence、canonical episode/policy/annual raw、contract schema、package/lock、workflow/manifest/pins。全部本票盡量<=1MiB；完整raw可lossless gzip，留原SHA/bytes與解壓方式。每run獨立名字，不覆寫RED/失敗stdout，不遞迴產native-full.diff。temporary own fixture優先evidence/tmp，原直接tests若自帶OS/tmp則沿原guard並清理/揭露。

C04 R3另有真Cloud正在改event10paths，互斥只讀，不碰event/helper/materials/builder/checker/author-context。C14只改fixtures，不碰。S2 carrier/金融authority暫不派。closure/checkpoint/legacyAPI/financial SOURCE/native/M1/Permit/正式writer不動；protected pins在seed-provenance。

## 先讀真原件與採納設計

reference/design/report.md/json、native-session-final.json/native-final.txt是原Pi thread05a23126-0698-47a3-a147-e0cd01493812本次設計final（2026-10-24T01:30:01.439Z），verdict MODIFY_S1_AND_S2_DESIGN；root只採S1 ADOPT_WITH_MODIFICATIONS。
reference/readonly/counterexamples.*、producer.*、report.md為真Node24 safe-scratch證據：CLI child exit0正常append→read(expectedG)→adapter，1正例＋3counterexamples；只本票要修 **C02-FENCE-01-stale-brand-after-raw-drift**：raw已變時fresh reader拒SOURCE_RAW_HASH_OR_SIZE_MISMATCH，原branded frozen snapshot重用到原confirmedDualMarketClosure卻仍接受。
另PIN01 checkpoint annual-only及PIN02 mainline legacy annual resolver缺carrier是S2剩餘，**本票不改那兩個consumer、不要求整份診斷driver變全綠**，不可改annual raw或legacy resolver讓診斷假綠。prototype setup與raw缺件瑕疵已具名，別補造歷史原件。
原I1窄接受C02來源信任、每層ancestor、deep-frozen snapshot及static10/23→10/22都保留；freshness是本票新增，不重新否認舊immutable成果。

## S1 精確契約

1. `readClosureBundle({root,bundlePath,expectedGeneration})` 保現有physical-root/ancestor/regular bounded read/canonical digest/annual真bytes/雙市場exactraw→text/descriptor驗證與deep freeze。以私有WeakMap或等價表把真reader原物件綁 `{physicalRoot,bundlePath,expectedGeneration}`。公開snapshot不可自述/修改trusted metadata，clone/spread/thin/self-hash不獲brand。
2. 新fresh consumption介面（Pi例 `consumeVerifiedClosure(airDate,snapshot,expectedRef)`，名稱可隨code慣例）：expectedRef={root,bundlePath,expectedGeneration}全欄需與私有reader provenance一致，先驗真reader身分，**每次消費都fresh重新reader/full-ref驗證**，只用重新驗過的snapshot導出回傳。root/path需exact合法，不准因同bytes/SHA接受另一root或bundlepath。S2未來必從durable binding顯式供expectedRef；本票不實作binding/authority。
3. 原 `confirmedDualMarketClosure(date)` 無bundle靜態/歷史API逐值保持；原已有bundle的opt-in adapter**必須也fresh full-ref reread，不能留下舊brand bypass**。兼容路徑可從私有provenance重讀，caller顯式傳expectedRef再核對；保舊兩參數opt-in合法用法，不只新增安全API卻讓原API繼續吞stale snapshot。原isVerified身分語意不被薄物件穿透；任何新安全API不得宣稱public自填root/G為authority。
4. 原snapshot與sources/annual deep frozen；不把snapshot變mutable handle/cacheTTL／只比generation字串。缺檔/bytes或SHA drift、canonical/descriptor不符、不同日、市場不齊、root/path/G mismatch、ancestor/symlink均具名拒絕；錯誤可沿既有Error慣例，不吞錯回可用closure。
5. **fresh不等於lease**。S1不持production writer鎖，不保證返回後磁碟永不漂移、不可包裝成nextMutationStopped證明。S2需要既有writer locks內最後fresh fence與同G carrier。opt-in回傳 `last_complete_session:null` 保留；最後完整市場日另由pack/checker證，不能順手填10/22。無bundlestatic表已核日期不改。
6. 不改create-only append／no-op inode／busy locks/previous generation/source raw trust。若必要改動觸及append流程只准同helper必要hunk，需重驗原雙process競爭；不掃latest、不刪鎖、不重置budget。

## RED→GREEN與驗證

先用當版原opt-in API重播FENCE01真產品RED，先正常CLI producer生成合法G、真read取得branded snapshot，再只變own scratch原件；原adapter仍接受就是RED。不能用缺export/新函式不存在/fixture載入錯誤代RED。每run完整actualargv/cwd/node/env/exit/streams/sourcepins；修後同原API與新consumption API都拒絕。合法完整producer/read→原adapter/新API正例仍接受同G且snapshot frozen、來源原件不改。不要只helper direct fakeobject或摘要當正常證據。

新增具名 `C02-S1-` 直接tests至少涵蓋：
- normal true CLI append/read→adapter與新API expectedRef正例；same generation no-op原件/inode不變。
- stale source after-read：annual、TWSE raw/text、TPEx raw/text各自drift與缺失後，原opt-in及新API拒絕；原物件記憶體仍不變。
- snapshot來自root A，即使root B同bytes/G有效也不能用expectedRef B消費A；wrong path（相同G內容的另一合法path）／wrong G／缺explicit refs／extra或shape invalid refs按所定closed contract拒絕。
- generation JSON本身漂移/錯digest、descriptor/raw/text斷開；來源root/ancestor symlink、原讀來源被換symlink／wrong affected date、少市場各拒絕。
- clone/spread/thin/self-hash拒絕；nested/annual/source array mutate仍失敗；新API不讓unbranded bytes獲身分；保legacy無bundle全部已核static dates與ordinary date null。

原seed closure-witness tests與prepare-research-mainline-calendar tests保原斷言與負件；產品source改了或新測試新增後須實際跑最後測試。可用Pi建議的focused命令：
`node --test --test-concurrency=1 --test-name-pattern='^C02-S1-' podcast/tools/lib/closure-witness.test.mjs podcast/tools/lib/market-closure.test.mjs`
再一次必要去重regression：`node --test --test-concurrency=1 podcast/tools/lib/closure-witness.test.mjs podcast/tools/lib/market-closure.test.mjs podcast/tools/prepare-research-mainline-calendar.test.mjs`。不跑全CI／廣泛suite，原來源完全未動的其它consumer不用重跑。本機Node24驗證由controller回收後完成；Cloud有Node24用真版本，只有Node22就如實標版本，禁安裝/stub。

## 交付／DoD／回退

report.md/json分列S1 spec/quality、原FENCE01 RED→GREEN、所有named positive/negative實值及proof layer、每run完整原件/argv/node/env/exit/counts、4source/test before/after SHA/bytes（新test原先不存在須明記）、實際changedpaths與protected pins前後不變。保last新增測試確實跑、所有失敗raw保全。不要複製舊大logs；新大stdout可gzip留原hash。

本票最高僅 **SOURCE_FRESH_PRIMITIVE_READY_FOR_REVIEW**。root取nativeREADY/full.diff＋真Node24focused後，原Pi覆核才可窄採S1。不能自簽root accepted/all-consumer generation pin/fresh fencing/C02_done/formal/native。S2完整producer/carrier/寫前fence、合法前向金融profile正例、C14同版CI/pins與官方雙市場/adoption/native仍剩餘；安全AUTHORITY_REQUIRED拒絕不能當整個S2 Done。若任何S1 RED未關，保真負證與確切原因，不放寬gate。

rollback：不採本S1只保原narrow snapshot/static/來源信任baseline與所有原件；可單獨撤兩helperdelta，不刪bundle history/locks/annual/canonical已消費brief/發行，不動C04/C06/C08或C14。
