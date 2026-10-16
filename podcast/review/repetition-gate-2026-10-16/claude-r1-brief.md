你是本輪獨立 Claude 敵對複審，第1輪／最多3輪。唯一任務：審核新「同集論點重複 gate」能否擋 EP64、正常跨段引用是否會誤報，以及實際接到 brief/prompt/staged/recording checker。
工作樹 /home/chenkuichen/app/jcv-podcast.worktrees/repetition-gate-20261016，base origin/fix/ep64-biaotai-cache-20261016 e4c9d2c；這不是主checkout，不部署、不連正式機、不改EP64、不得再叫任何模型或subagent。
只讀code，唯一可寫 podcast/review/repetition-gate-2026-10-16/claude-r1-review.md。可用自己tmp fixture跑本地測試，不得修改實作或測試，也不重寫其他receipt。
先讀 AGENTS.md、shared-context check，然後讀 repetition-gate-report.md、source-r1.json 與 source-r1.json 裡的實際檔案及測試。可核 fixtures/script-repetition/provenance.json 來源，EP58與EP61舊review在主checkout僅可讀，不能修改。graph codebase-memory已由主責check：podcast/tools excluded，請用精確source fallback，不得假稱graph完整。
使用者重點：同公司在不同段落各講一次不一定錯；要擋同論點、同公司組合被反覆講。EP64完整fixture需抓出39與97；EP61–63只能當歷史正常引用校準，不證明舊內容本身完美。現有focus gate是opt-in且新role不保證新論點，本次掃描不能靠新增role免檢。canonical規則只在editorial-method一處，brief/prompt只引用。
請實際敵對測：換公司名／公司組合重排、否定／對比句、同公司不同用途、一段完整說明加一次短回扣、句子拆段是否誤報、不同論點卻長字串相似。若有必修P1/P2請給最小可重現反例及具體修法。以實際需求判斷，不要求不用模型的regex證明所有中文語意；但也不能把僅低價詞形與近似段落的coverage吹成所有論點皆可理解。
可跑 node --test podcast/tools/lib/script-repetition.test.mjs podcast/tools/check-script-repetition.test.mjs，以及node --test --test-name-pattern 'EP64 組裝便宜|writing staged 對 EP64' podcast/tools/check-recording-ready.test.mjs podcast/tools/check-cowork-staged.test.mjs；npm test已由主責另跑，不需要再跑全套。
報告繁體中文，第一行必為 ACCEPT 或 REJECT，列檔行號、實跑結果、來源SHA、未覆蓋限制。確認新stock-names.json runtime依賴已在report列給batch重建manifest，這輪不部署、不冒稱正式生效。source-r1若漂移必須指出，不可代簽新版本。把完整結論也印stdout。
