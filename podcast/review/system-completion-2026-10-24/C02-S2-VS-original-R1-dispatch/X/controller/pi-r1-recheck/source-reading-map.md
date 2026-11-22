# X 原唯一 R1：先交全部 hunks／真 source context

0 Pi／Cloud／測試／修碼／second full／apply；僅新 metadata。已讀 R2 AGENTS／CLAUDE 的2026-10-25持續裁示；X原R1已用，不自補／重送。

`product-hunks-U3.diff` 17380B／SHA8c2d23094b375c39de2cd8b876d59808d6e19a259135b932f2fbc6bdd6f077af；`test-hunks-U3.diff`2519B／SHAe6e77b36b71174c2ec85e9dccfbd216ca9ef9cc327dc109801c3d704b8fe5970。三delta ordered +/- raw bytes與完整newblob RAM重建exact。
`source-contexts.txt`：265143B／SHA `7fa2447bf30b7358def6d81bf277c81d4c33728c66d3562d9a70ac677cc4cc80`；原兩owned production完整，不只靠U3未見字就斷missing；其他具名frozen原碼context如下。完整blob/bytes/SHA及各range pins在source-context-pins.json。

| 來源 | 版本 | 原始行段 |
|---|---|---|
| podcast/tools/run-podcast-delivery-job.mjs | NATIVE_R1_CANDIDATE | 1–1068 |
| podcast/tools/lib/podcast-web-session.mjs | NATIVE_R1_CANDIDATE | 1–1153 |
| podcast/tools/lib/calendar-source-binding.mjs | UNCHANGED_D340_READONLY | 1–260 |
| podcast/tools/lib/run-child.mjs | UNCHANGED_D340_READONLY | 1–177 |
| podcast/tools/run-podcast-card-job.mjs | UNCHANGED_D340_READONLY | 45–49 |
| podcast/tools/lib/notion-stdio-client.mjs | UNCHANGED_D340_READONLY | 1–53 |
| podcast/tools/lib/notion-recording-delivery.mjs | UNCHANGED_D340_READONLY | 1–132 |
| podcast/tools/run-podcast-delivery-job.test.mjs | NATIVE_R1_CANDIDATE | 1–102, 402–435, 965–998, 1428–1436 |
| podcast/tools/lib/podcast-web-session.test.mjs | UNCHANGED_D340_READONLY | 1–52, 622–804, 1068–1124, 1308–1347, 2153–2180 |

讀法：delivery完整source中的 `guardNotionClient`／`runStep`／`adoptDelivery`／recordable catch／outer catch/finally與所有canonical receipt均供獨立Pi判；web全檔含schema/strictctx/own source/reservation/completeRevision/readLineage/cutover/NOOP/race/cap。保同步RPC initiation成立部分；新的fence/typed/keyorder/ownB與actual purpose/range是否閉合須按真碼獨立判，不由Root問題預裁。

真 raw 先行事實：dev1 126/126/0；dev2 127/126/1；dev3有test-name-pattern僅2/2/0；final26636B partial、exit1、沒有TAP footer，不能相加成final。final metadata PID12036，termination parent12077，不自行調和；orphan busywait原因僅作者自述。28evi/31nativefiles已external收件，normal25groups/兩OS/逐call-save-start-write/counters/checkedpair等原件缺件不補造，run-version-readback已有明列。長包會保全部原件及完整authority，0額外review/修輪。
