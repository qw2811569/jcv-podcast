# T R1：先交全部hunks與source context，完整超長Pi包續封
0新Cloud/diff/Pi/產品測試/修碼/apply。原R1已用，final後不補修。53原件只讀自execution；inventory40979B/fcdd1b93…，full340035B/02f1c9a7…，沒有重跑decoder或git apply。

- `product-hunks-U3.diff`20355B／76926d4f…：3產品全部added/deleted raw行exact。
- `test-hunks-U3.diff`1711B／aa3a3898…：2changed tests；settle test未改21,510B/de348…按d340分帳，仍在原3test/fullraw scope。
- `source-contexts.txt`：112259B／SHA `ac43fc2db92ecfc93de72c135993cbd10ba8bd74fc8c61dbfb0badd783241e5b`，原碼片段全供；`source-context-pins.json`逐file/range/blob/bytes/SHA。

| 來源 | variant | 完整原碼行段 |
|---|---|---|
| podcast/tools/record-research-mainline-missed.mjs | NATIVE_R1_CANDIDATE | 1–153 |
| podcast/tools/settle-research-mainline.mjs | NATIVE_R1_CANDIDATE | 57–160, 333–555 |
| podcast/tools/compute-verdicts.mjs | NATIVE_R1_CANDIDATE | 1–145, 570–650, 1241–1319 |
| podcast/tools/record-research-mainline-missed.test.mjs | NATIVE_R1_CANDIDATE | 1–155 |
| podcast/tools/compute-verdicts.test.mjs | NATIVE_R1_CANDIDATE | 1–145 |
| podcast/tools/settle-research-mainline.test.mjs | UNCHANGED_D340_READONLY | 1–585 |
| podcast/tools/lib/calendar-source-binding.mjs | UNCHANGED_D340_READONLY | 1–28, 103–116, 174–228, 248–256 |
| podcast/tools/lib/research-mainline-lineage.mjs | UNCHANGED_D340_READONLY | 1–126 |

包含各新required/error段、真末端terminal/index/verdict/population write/原子helper/catch/finally、完整F34 test與未改settle test、compute真static import closure。K2 B_KEYS:12及validateRequest/binding constructor/handle/range/leaf/PIN真碼：purpose欄位確實存在；只供判每operation選值/actual range，不能把欄位存在當bug。既有loadResearchMainlineCalendarForIssuance callee整檔亦供，不假定間接驗證不存在。

真raw：dev1 53/17/36、dev2 53/52/1、dev3與final均53/53/0/0skip。4argv.nul Node22.22.2/三原paths/concurrency1；每輪48筆before/executed/after等pins，但snapshots裸array無UTC，不單靠其證pre-run建立時序。作者report明列四bound normal及每effect兩OS仍PENDING。

Root已准完整超長supplied-text包，不為122KB剪authority或獨有raw。下一包含完整current13780＋原T6073＋初Pi2407＋common5127、所有5U3、上述contexts、36 dev1與1 dev2完整FAIL、全部footer/版本chain/normal-PENDING原文；exact重複原件只alias，無獨有行刪除，0Pi。
