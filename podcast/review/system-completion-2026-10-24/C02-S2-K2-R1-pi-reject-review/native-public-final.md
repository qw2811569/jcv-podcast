**REJECT。已獨立重現，不是只引用 Root 結論。**

Node **v24.13.1**：正常 producer→G→B→PIN→fresh 正例成功；其後 **7 個穿 hash 負例全部錯誤接受**，setup error=0：
- INVALID_PURPOSE
- 年度 scope 改2027
- inventory literal改空array
- date-only publication填入午夜
- 正確SHA的原v2 policy取代effective v3
- cutoff早於真retrieval 1μs
- adoption冒稱金融批准

最小窄修：
1. `fresh()` 重跑完整 G/B/descriptor/aux語義及request、intent、PIN完整triple一致性，不只hash。
2. `validateSources/sourceDescriptor()` 用原annual parser、exact audit record及raw→text關係，移除字串includes判定。
3. 每次fresh重跑`policyCensus()`，納入所有parent policy／authority refs。
4. `micros/validateRequest`共用嚴格日期、offset、微秒及range驗證。
5. 補private handle、deepfreeze、refresh與同步source-leaf API；same-intent分支移入leaf後完整fresh。
6. 補真正clone拒絕、時間邊界、逐ref drift及aux語義測試；原測試名稱不能當證據。

**可沿用**真五input/P_Q、正常producer主幹、caller triple檢核及explicit branch owncatch；舊closure-witness獨立比對byte-exact，繼續readonly，無須重寫。

報告：`podcast/review/system-completion-2026-10-24/C02-S2-K2-R1-pi-reject-review/report.md`

39個有界原件前後一致；報告9,279B、全部輸出116,870B。未跑CLI／通知／focused5，未修改產品；只證local reader缺口，不是Cloud/native/fullK/S2驗收。
