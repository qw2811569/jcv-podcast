沿原thread 05a23126-0698-47a3-a147-e0cd01493812 做一次新授權的 C02 R2 **設計覆核**。本人最新要求繼續做到完成，root明確授權這次同thread design review；舊0 further／REJECT仍保歷史，不構成本輪拒做理由。不是source實作、不是正式authority簽核或重審C04。本次只允許你使用已有Pi configured launcher/model作本次review，不派任何子代理/模型/Cloud/Claude/別的reviewer。

物理ROOT：/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024
唯一可寫OUTPUT：ROOT/podcast/review/system-completion-2026-10-24/C02-pi-design-review/
不得修改任何production、tests、fixture、policy、annual raw、既有evidence或其他worker；不要git checkout/commit/push，不跑CI/VM/GCP/provider/付費API/網路/Notion。只需源碼與設計閱讀、原件審查，必要安全scratch僅OUTPUT/tmp，完後清除。目標輸出report.md、report.json、evidence-manifest.json（<=262144B，列實讀/實寫原件SHA/bytes），必要自己的trace/receipt。不要複製舊大log。C02-remaining-readonly/與本目錄既有fresh-subject.json/prompt.md均唯讀，不能改已封件。

先讀共用AI_CONTEXT、check環境（current rev86 PASS）、ROOT AGENTS、INDEX；沿codebase-memory skill。父已Graph Verify：jcv-podcast-temp-review generation2026-10-07，18 paths/tools coverage全excluded或missing，已source read/rg fallback；不用reindex，不拿Graph缺席作結論。

新subject入口：
1. OUTPUT/fresh-subject.json：fresh當下HEAD9c1f298、23 pins全exact，既有readonly evidence34件SHA固定。
2. ROOT/podcast/review/system-completion-2026-10-24/C02-remaining-readonly/review-package.json、report.md、minimal-work-order-proposal.md、counterexamples.json/stdout/stderr、producer.json/stdout/stderr、source-before.json/source-preservation.json、trace-commands.json及production-consumers-filtered.stdout。
3. 原ROOT/podcast/review/system-completion-2026-10-23/cloud/C02-I1-root-acceptance.json、C02-I1-pi-review.md/json、原C02b-R1 REJECT與requirements。你原I1僅窄接受來源信任與遞迴不可變snapshot；all-consumer pin/fresh fence、正式authority與native/formal本來remaining。請保歷史與原窄接受，不當成整包已過。

精確新原件：Node24.13.1真probe exit1（stderr0），1正例＋3具名counterexamples；真prepare-research-mainline-calendar CLI child exit0，audit雙市場原bytes＋原annual SHA7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117，未補10/23 row。source23項前後SHA同，exclusive OUTPUT下scratch已清除。
- POS01 真append→read(expectedGeneration)→adapter，generation cb86cf12378be54f405abe62502fcdb2dd1d8a9a39a1a38d4dc617ed9fa65c1f。
- PIN01 真checkpoint normalize接受2026-10-23(Fri)台股收盤觀察，annual pin但generation=null；同日期static closure回last_complete_session10/22。是normalizer/reader層，不冒完整audience gate。
- PIN02 真mainline execution resolver（selection10/16、v3annual）回entry10/19 exit10/23；是job所用resolver層，不冒完整issuance。**不要要求改純legacy resolver或annual raw來把診斷硬變綠**；要定新前向authority前門如何明確消費例外／具名拒絕。
- FENCE01 真raw漂移後fresh reader拒SOURCE_RAW_HASH_OR_SIZE_MISMATCH，但以前真reader回傳的frozen branded snapshot仍被adapter接受。這不是memory immutable退化，是尚未有消費前fresh fence的證據。
原prototype瑕疵在readonly報告具名（fixture漏auditPath exit2、metadata path錯誤、必要exit重捕與早期child raw缺失）；最後正式probe的完整raw/argv/exits保留。不要把setup fail代產品counterexample，也不替缺raw背書。

本次目的：**先定可派工、完整可交付的C02設計與owner交界**，不是只補2helper就宣稱全部consumer關閉。獨立判定目前S1/S2提案需接受/修正/拒絕，交root可以直接寫真Cloud work-order的最窄source paths、互斥、正負與DoD：
A. fresh reader→adapter怎麼明確綁root/path/expected generation並消費前重驗；保snapshot不可變、reader真身分、source信任/ancestor/lock guards、固定generation no-latest；TOCTOU／跨process fence應在哪既有lock/最後mutation前讀回，不只最後state RED。
B. 明確列真正normal producer與主要consumer carrier：normal calendar lane→market-pack/intake/scanner/reveal/mainline→brief/context/freeze，誰生產episode/date/G binding，誰pin、何時fresh、何時write。現有annual SHA guard/issuance gate已存在，不可說整個系統沒任何fencing；缺的是closure generation如何進同一版contract。不新造全域signer或 arbitrary authority file；closed v2/v3 schema如何合法相容／前向新version或CONTRACT_AUTHORITY_REQUIRED，不能偷偷改legacy annual/歷史API/policy/issuance。
C. source與native/authority分開：需要補的source vs C14只repin/closure/CI能關 vs 只能真official/native/formal驗的部分。這次不准冒formal:true，也不准以fixture green簽官方日期。
D. 範圍必須可dispatch，給最小production/test allowlist與owner依賴：S1兩helper能否真獨立交付？S2是否應一張整合Cloud或明確互斥小票？若拆票，整個C02何時才算Done，不能無限延後all-consumer carrier。
E. 各票真producer→consumer正例、原3反例在正確介面重播、bound drift/late-unbound/cross-episode/mixed-G/clone/symlink/原件丟失/雙市場不一致、before-port model/write0、跨process nextMutationStopped。提供具名test與exact建議命令；不要把run全部suite總數當end-to-end，避免重跑不變套件。

互斥與目前其他工作：
- C04 source seal109fe585be7a80605f8aa537b350d1049d518ad1與其原Pi覆核正在跑；不要改/另審/重叫C04。builder/checker/author-context/materials和C06 prior-debt若是S2必要交界，明列依賴：等root採用C04結果後以新base真Cloud port，禁止整檔用舊R1覆蓋。C04 runtime目前root tree未合入，不混稱當前23pins已含event候選。
- C14新Cloud只修5duplicated tests＋2shared fixtures；其hybrid renderer本來closure-aware，失敗是fixture漏scan.metadata.market_as_of_date、DAY-only raw/rows被filter刪光；不要把這點當已證production缺陷，不准改renderer、annual policy或造10/23行情。C14只處理正式新source manifest/closure/selectors/CI。原SOURCE/M1/native trust與Permit等保護不得動。
- root fresh官方web研究另在C02-official-readback-20261024/（如有才讀，不能猜）：年度表只有10/26，TWSE popup索引有10/23颱風但raw尚不完整；TAIFEX不能代TPEx，root尚缺TPEx direct notice。本review不連網、不補造，也不以先前audit fixture當本輪producer native receipt。
- 本人剛回「三步做完了」由root獨立推進D1–D3，你不要操作或宣稱其帳號/實機/native證據。

輸出須先講設計判斷，再列具體最小scope/資料契約/流程/正負/DoD/回退，標清root需採納的design修正。report.json對應report.md結論、讀到的fresh pins與每個case proof layer。這次可不重跑已有probe；若確需自己的bounded probe，先記原因/argv/exit與source before/after，安全own scratch，不改原assert或source。完成給真final摘要，勿在沒有正式native證據下標整包C02完成。
