# X 原唯一 R1：完整 Pi 複驗 supplied-text 封件

狀態：PREPARED_NOT_SENT_COMPLETE_OVERSIZE_AUTHORIZED。觀察UTC：2026-10-24T19:56:13.602845+00:00。本 agent 0Pi／Cloud／產品測試／修碼／second full／apply。X原R1已用，不自補或重設；Root另以原Pi唯一複驗審碼。

`supplied-text-full-r1-recheck.txt`：529444 UTF8 bytes／476996 Unicode codepoints／476996 UTF16 units；SHA256 `7d1ff5d2d82a7abec61f63cf43b2b6265b9a305e395e0feaa284a77c69fc5bc2`。長包保完整原件，不受122KB製備目標；Root選既有same-session/stdin/Read transport，本agent未派送。

## 全段閱讀地圖

行號指sealed packet；byte offset是zero-based。原權威、changedcode及raw都沒有unique行裁切。

| 段 | 內容 | 行 | byte offset／bytes |
|---|---|---|---|
| S1 | REVIEW ROLE AND TRUE EVIDENCE BOUNDARY | 3–10 | 61／2839 |
| S2 | CURRENT X ORIGINAL R1 WORK ORDER FULL | 15–61 | 3019／8927 |
| S3 | ORIGINAL X SCOPE/DONE WORK ORDER FULL | 66–145 | 12064／7299 |
| S4 | ORIGINAL X INITIAL PI REPORT FULL | 150–216 | 19477／4614 |
| S5 | ROOT X ORIGINAL R1 BOUNDARY RULING FULL | 220–250 | 24207／4374 |
| S6 | ROOT COMMON ORIGINAL R1 EXECUTION RULING FULL | 255–281 | 28709／5127 |
| S7 | ACTUAL ORIGINAL R1 EXECUTION PREAMBLE FULL | 286–288 | 33967／975 |
| S8 | ROOT ACTUAL ORIGINAL R1 SUBMIT RELEASE FULL | 293–336 | 35071／1884 |
| S9 | ROOT SOURCE TRANSPORT RECEIPT FULL | 341–378 | 37076／2643 |
| S10 | ORIGINAL COMMON CLOSED4/7/LEAF CONTRACT FULL | 383–417 | 39842／6625 |
| S11 | ADOPTED COMPANION WIRE CONTRACT FULL | 422–486 | 46593／3869 |
| S12 | ALL THREE PRODUCT/TEST U3 HUNKS FULL | 491–801 | 50580／19899 |
| S13 | FOUR FILE VERSION AND HUNK RECONSTRUCTION PINS FULL | 806–895 | 70612／4238 |
| S14 | OWNED PRODUCT FULL CODE AND NECESSARY FROZEN/TEST CONTEXT FULL | 900–4350 | 75009／265143 |
| S15 | SOURCE CONTEXT PINS FULL | 4355–4563 | 340284／8205 |
| S16 | TRUE EXECUTION FACT BOUNDARY AND FOUR RUN SUMMARY FULL | 4568–4785 | 348613／10857 |
| S17 | EXTERNAL EXACT RUN VERSION READBACK FULL | 4790–5153 | 359610／18645 |
| S18 | ALL28 AUTHOR EVIDENCE FULL UNIQUE PAYLOADS AND EXACT ALIASES | 5157–7144 | 378401／150523 |
| S19 | REVIEW END BOUNDARY | 7149–7149 | 529049／354 |

## Root新增複讀入口

S1：本次純review角色、真PARTIAL/版本/原件缺件與歷史指令界線。S2–S11：current8927／原7299／初Pi4614／boundary4374／common5127／actual preamble975／Root實際release1884／source receipt2643／closed4-7 contract6625／companion wire3869各全文一次。S12–S15：全部2prod+1testU3與重建pins、兩owned production全文及具名frozen/test上下文；S16–S18：真四版執行facts、external run-version原文、28份author evidence原文。

兩owned product全文避免以U3缺字推全檔absence；source-context-pins.json含原file/ranges/fullblob/bytes/SHA。delivery：adoptDelivery180–209、actual subject/source/guardNotion255–295、runStep/startGuard/onSpawn約526–560、recordable catch780–782、所有final adoption/Notion/save/receipt875–987、outer988–1024、CLI1027–1068。web：webCalendarFence75–87、schema91–119、exactKeys345–346、packet516–574、immutable context/receipt/reservation/caps636起、completeRevision910–933、stage935–1084、readLineage/cutover1089–1136。K2/K3/Notion的靜態read-only code pins不是逐run executed import-closure證明。

保Notion同步initiation/外await成立方向；每個per-effect／typed／immutable ownB／required residue／range-purpose／partial／same-pair readback是否閉合交Pi獨立判，不把Root問題或作者census當裁定。

## 四版真執行與版本界線

| 輪 | metadata UTC | PID | exit | footer／tests-pass-fail-skip | filter |
|---|---|---|---|---|---|
| dev-1 | 2026-10-24T19:21:31.438748320Z | 5911 | 0 | 126/126/0/0 | 原兩paths／無filter |
| dev-2 | 2026-10-24T19:24:43.337328542Z | 8981 | 1 | 127/126/1/0 | 原兩paths／無filter |
| dev-3 | 2026-10-24T19:27:19.812594056Z | 11998 | 0 | 2/2/0/0 | test-name-pattern，僅2case |
| final | 2026-10-24T19:27:26.517727408Z | 12036 | 1 | MISSING／PARTIAL | 原兩paths／無filter |

final stdout26636B/292c54ab…含兩個真race FAIL，無TAP footer；termination parent12077與metadata PID12036原樣保。README說orphan busywait／owning cases PASS，只屬作者自述；不以此調和真FAIL或推獨立根因。dev1/2/3不可相加為完整final。

四版都有完整metadata shell-escaped argv字串／cwd／絕對Node22.22.2／version／PID／namespace與單一UTC，但沒有argv.NUL/JSON、endUTC；before/after各4sha等值，沒有executed snapshot或import closure，其裸sha檔也無建立UTC。dev1與dev2不是final test版；dev3與final四hash同native3/base1。不能把這些靜態hash或自行解讀argv當缺件真raw。25groups之bound normal／雙獨立OS／per-effect counter/checkedpair/cleanup專件未交，census與legacy全綠不替代。

## 原件全byte去重索引

28份evidence只有17個全byte相同payload，各payload全文一次，其餘alias有path/bytes/SHA/nativeblob。四份stdout/stderr全部原文、3個FAIL、三個dev完整footer、final partial尾端均保；沒有distinct-line去重或unique裁切。

| RAW ID | packet行 | bytes | aliases（native-author-originals下） |
|---|---|---|---|
| RAW-001 | 5157 | 933 | README.md |
| RAW-002 | 5169 | 2 | dev-1/exit-code.txt, dev-3/exit-code.txt |
| RAW-003 | 5175 | 339 | dev-1/metadata.txt |
| RAW-004 | 5187 | 444 | dev-1/source-after.sha256, dev-1/source-before.sha256 |
| RAW-005 | 5196 | 0 | dev-1/stderr.raw, dev-2/stderr.raw, dev-3/stderr.raw, final/diff-check-before.raw, final/stderr.raw |
| RAW-006 | 5201 | 50658 | dev-1/stdout.raw |
| RAW-007 | 5989 | 2 | dev-2/exit-code.txt, final/exit-code.txt |
| RAW-008 | 5995 | 339 | dev-2/metadata.txt |
| RAW-009 | 6007 | 444 | dev-2/source-after.sha256, dev-2/source-before.sha256 |
| RAW-010 | 6016 | 51619 | dev-2/stdout.raw |
| RAW-011 | 6828 | 348 | dev-3/metadata.txt |
| RAW-012 | 6840 | 444 | dev-3/source-after.sha256, dev-3/source-before.sha256, final/source-after.sha256, final/source-before.sha256 |
| RAW-013 | 6849 | 634 | dev-3/stdout.raw |
| RAW-014 | 6876 | 340 | final/metadata.txt |
| RAW-015 | 6888 | 26636 | final/stdout.raw |
| RAW-016 | 7119 | 103 | final/termination.txt |
| RAW-017 | 7126 | 1709 | group-census.md |

## 真FAIL入口

| 輪 | test | packet行 | 名稱 |
|---|---|---|---|
| dev-2 | 45 | 6302 | reviewer 孫程序尚存活時不重叫模型；整個 group 消失後才重試同版 |
| final | 10 | 6949 | 競收：同一 reservation 只有一個贏家（in-process 插隊與兩個真 process 同時送） |
| final | 18 | 7016 | R1-B1 跨 root 兩個真 process 同時送不同內容：同一 authority 只有一個 r0 reservation |

external `actual-failure-blocks.txt`2662B/8bcda8a5…只作既有精確抽取入口；三完整failure body已在上述raw中，長包不重複貼同body。external `run-version-readback.json`18645B/0d39bfa0…完整保在S17。

## 保全與後續

inventory24380B/6ba2eb82…、唯一full234266B/3418887d…、31個native新blob/bytes/SHA全部exact，0scope negatives；沒有重跑decoder/git apply或再抓full。3HEAD/2index保護值exact，R2新AGENTS/CLAUDE只讀且pins列於validation。非owned refs不要求全集freeze。原92/43/90/fullK2/C14/同樹CI/native/formal/source接受不由此包變PASS；Root選一次原Pi複驗接線。
