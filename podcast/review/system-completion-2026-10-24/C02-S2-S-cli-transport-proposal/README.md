# 跨CLI transport：單一提案／未選定未實作

descriptor欄位已定；共同flags未定。以下相對review根：
- C02-S2-K-work-order/api-contract.md:10 已要求 calendar_source:{profile,binding_ref:{path,bytes,sha256},view_generation}；:3要交最後API/argv，非已接受source。
- C02-S2-work-order/forward-contract-design-v2.md:27 要explicit manifest/SHA/E/date/profile，沒有共同flag名。
- C02-S2-root-dispatch/controller/continuation-boundary.md:64/:88及C02-S2-pi-design-v2/report.md:125/:139–140只定傳遞義務/legacy相容，未定flags。
- C02-S2-S-preflight/primer.md:61/:119 明記新profile argv待封；V-preflight/primer.md（C02-S2-前綴）:34 禁ambient新B。故不能稱已有全consumer共同CLI。

建議root只選本組（PROPOSED，非現有flags）：
`--podcast-root ABS --episode epN --selection-date YYYY-MM-DD --calendar-source-json JSON`
root=physical repo/podcast；date=B.selection_date，與B/registry核，非scan/end/asof。JSON為單一argv，closed {profile,binding_ref:{path,bytes,sha256},view_generation}，直接取真producer descriptor/profile。operation原flags保。

parent以argv array/quoted shell變數傳原descriptor，不eval/環境替代/PIN重選。child用K accepted API驗caller triple/profile/G及own PIN比對，不能ambient讀新B；JSON非brand，各process真取得private handle，effect再fullrefs fresh。缺項/重複/unknown key/錯type/root/E/date/G或bound缺descriptor皆critical，四argv不齊不補齊，不降legacy/catch成功。僅真無owned bound evidence且未選新分支保legacy；舊API/sync值不變。codes沿K final，不加authority/helper。

consumer map（共同前綴podcast/tools/）：
| owner／consumer | transport義務 |
|---|---|
| K4→V run-research-mainline-job | producer真descriptor→job→model/各stage，scheduled日期門原保；本提案不改K2-R5 helper |
| A collect-market-pack/check-market-pack/promote-draft | 同四argv；fetch前核、真checker同B、promote最後重核checked bytes/B |
| A collect-editorial-intake/check-editorial-intake | 三phase每child同原descriptor；lib/editorial-intake非CLI，只收已驗data，不新增品牌 |
| B release→run-slot→scanner/其他mutating child | 每真child保parent原B；Python保同JSON到真pinned Node seam，無Python權威、只ownedstage；Node逐canonical群fresh。未接線child具名阻擋，不省參數繞回舊branch |
| B prepare-reveal-inputs | 四argv是target；另加--source-episode與--source-calendar-source-json（同closed形狀）；source日期核其B/registry，同bank/range，不能借target B |
| C post-close→A/B與check-post-close-witness | shell逐child原樣forward；fixed Node writer同四argv；consumed retry先分類、不提前prepare/寫witness |

root選定封契約後各owner在原scope接線，source互斥施工、金融data後整合；不加sharedhelper/平台/策略。本次0執行/source/ref變動；TEST89/K2-R5不動。
