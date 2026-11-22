# Core三檔：USER_APPROVED後的exact seed與作者包計畫

Root轉述本人已核准「三檔日曆收尾單」（call_0c1c67…）；實際記錄Asia/Taipei日期為2026-10-25，UTC記錄與未取得的完整call ID／回答時間均如user-approval.json，不捏原生回執。原7163B work-order.md／32476B input-pins.json及歷史PROPOSED_NOT_AUTHORIZED原byte保留；只由新的current approval/Root seed/submit grant覆蓋時序。

Root最終parent＝`8f2a63807e4db6923177219adc2076829678c5a0`，tree `cfb2cde34f5723a4d5f82d6c2b06693206bbcbe3`；actual新Core OID未給，這包不猜seed。先前5af兩個readonly差值只保留未採用觀察，不引入Core／不改原pins。原20-file catalog全exact；Root獨立Core候選仍只換三product，與M/T/R/X a1939及B5af分帳，後續整合仍須同版full5/Node24/43CI/nativeformal。

## 三snapshot映射

| product | old8f2 → review input bytes | native blob | source SHA256 |
|---|---:|---|---|
| `podcast/tools/lib/calendar-source-binding.mjs` | 34204 → 34358 | `c2f2b046787899f1421d4c1ae321811c99559ef7` | `c8365f519fc7c89872a38436e8ce531b2f9d263ea644b395829570aa082f82cc` |
| `podcast/tools/lib/calendar-source-binding.test.mjs` | 28041 → 33632 | `bb927caf7ff7bfca9499e04acd95434b2d29ed7e` | `41363b3ae10e77f1a10276876a6c3e1f29021fd0e34aedba49e86aa47af78f5e` |
| `podcast/tools/calendar-source-binding-fence.integration.test.mjs` | 19979 → 22072 | `be62ffc9aa5d314d3c040495e374a9e200f0a5c5` | `bad3ff875f0a5a8ce037b8d0ae56944ae8bd06cbc89e096a6a796eccabcea99d` |

完整preserved路徑／真taskID／native路徑／Git object當下存在性／diff hunks見input-mapping。三份SHA與blob ID均直接由bytes重算；只有Root可hash-object建立缺物件、核native OID並替換三paths，本controller沒有寫Git objects/產品/index/refs。helper原票只交captured evidence而缺product path的負件保留，這張新映射不倒稱原票已交或接受。

unit舊prefix12820→review prefix18411；尾端15221B/U2 SHA `a178e2ce214bc0ec9466760aadf1e6dd5be25f59070e9d6ac6a821f700014d2a`逐byte相同且必留到EOF。新prefix可修，U2 suffix及其所用局部binding／參回形狀不可改。helper早期assertAdmittedInputs只做五raw readRef、無json:true，fresh位置仍aux links後/descriptor前；validateSources較晚JSON載入與annual parser位置、loaded.annual.raw/TPEx value回形狀保。不能只刪早期json旗標便讓後段拿Buffer當parsed holder，不減後段full-ref。unit/F其餘六缺口／原assert、所有variants、R5 actual cause、normal raw及closed receipts均照原7163工單，不只修firstRED。

## 最小作者權威與新native字數門

完整actual prompt同時須：**UTF8≤125000B、Unicode codepoints≤99000、UTF16 units≤99000**；native backend hard100000 characters、OS單arg hard131071B。不能只看UTF8；不能剪source/Done。每份30refs／20closure逐檔三種量已列JSON，binary input不當prompt文字。尚未compose，沒有actual合格宣稱。

原30refs：作者最小全文規範20件＝8f2已有#18–25八件＋缺#1/2/3/6/7/8/9/15/16/17/28/30十二件。建議Root將這12件原文及Core原工單/input-pins共**14件readonly metadata**按原path封進新seed：72240 UTF8B／59499 codepoints／59499 UTF16units。如此作者可從actual current seed全文核SHA直讀；原7163工單、current grant/full shared context與必要同scope指引可保持完整inline而不撞native100000-char限制。Root不seed某件必讀，就須全文inline一次並重新量整包，不給外checkout/controller pointer。

#4/5/10/11/12/13/14/26/27/29十件只保controller provenance/diagnostic pins與原件。#13/#14是過去F receipt/schema驗證器輸出（含440 errors、variant readback），非shared schema；規範本體#25、contract#17/census#23及closeout#15均仍必讀。99963B舊review packet／215857B全seed census／舊全TAP不塞成新作者必讀；沒有重簽舊FAIL或宣稱全bank已審。30項理由／availability／exact sizes全見reference-delivery-map。

## 純node regular-copy view與兩final argv

原20件＝六mjs＋package.json metadata＋13個factory data inputs；目前literal import graph只有node:*與已pin本地檔，無bare package/nonliteral import。Root三映射後effective20仍只換三個已准native來源，17readonly原byte保。future proof.mjs尚未寫，不假稱final closure已封；計畫最少21件含該review-only proof。作者freeze時必補實際proof SHA、核所有真transitive inputs；若proof新讀readonly資料也須具名封pin，不能ambient漏件。

完整相對布局、regular files、nlink1、source/view不同inode、0symlink/hardlink/新WT/whole repo/Git/authority/credential copy；source/view前後SHA/stat完整。copy來源只actual final候選，不借controller/5af。原fixture8exports/reseal完全唯讀，沒有record/save export，local recorder只在owned test內，無新framework。

以下兩argv逐byte取原input-pins；cwd皆actual physical proof-view root，只填真Node execPath與第二命令實際view root，pattern／paths不能改：

```json
[
  [
    "$ACTUAL_NODE_BIN",
    "--test",
    "--test-concurrency=1",
    "--test-reporter=tap",
    "--test-name-pattern=^(?:C02-S2-K2-normal |C02-S2-K2 caller |C02-S2-K2-U1 |C02-S2-K2-F finite executable cases$|C02-S2-K2-R5 finite lock and owned-artifact boundaries retain exact causes$)",
    "podcast/tools/lib/calendar-source-binding.test.mjs",
    "podcast/tools/calendar-source-binding-fence.integration.test.mjs"
  ],
  [
    "$ACTUAL_NODE_BIN",
    "podcast/review/system-completion-2026-10-24/C02-S2-K2-core-proof-final-source/proof.mjs",
    "$ACTUAL_PHYSICAL_PROOF_VIEW_ROOT"
  ]
]
```

本人額度是同一真Cloud最多4個作者開發驗證命令，syntax/probe各算1、成功失敗各版raw皆保；原內建workers/既定OS children不另算作者命令但逐PID採證。freeze後兩direct命令依序各一次，第一RED停且不跑第二，兩命令間0source/proof改，封版後0重跑/第二Cloud，一次原Pi看同版。**不套其他R1的3dev或browser安裝例外**。source-final-before=view-before=view-after=source-after=executed=native交付；未跑/缺件不填PASS。

原55unique＝U1 16＋F39；兩smokes與SYNC_TIME另列3legacy、U2 suffix不選為本票proof，helper合法DAG proof不加ID/不抵92。8814原SYNC_TIME精確`2026-10-24T01:55:00.844666+00:00`、data六keys、N6 B-only、P0/API三call/RANGE真零delta、P/Q raw與seven-inode等全保。helper先IMPORT_REQUIRED零寫→write/read正常，再做原TPEx JSON.data.content合法全DAG重簽；正常/異常五input raw、request、七artifacts、receipt/audit/全refs cleanup前實存，API前合法bank→read SOURCE_ADMISSION_INVALID/critical與after零delta據真值，不捏needle/setup。

這包只有metadata，尚無Root actual seed或SUBMIT；0產品/測試/模型/下載/seed/refs/index/newWT。Root下一步核三映射／14份權威封法與新字數門，再建立actual新OID交回封prompt。原helper/U1/F所有FAIL/INCOMPLETE/已用修輪、92/full5/Node24/43CI/K2/S2/nativeformal仍held。
