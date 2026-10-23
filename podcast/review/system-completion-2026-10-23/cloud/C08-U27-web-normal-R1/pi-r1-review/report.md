# C08 唯一同點 R1：REJECT

原 thread：`1c9c0a84-2952-4d86-b36f-7f26fe2c2200`（root提供的native權威，不自行推測）。僅複驗原B1–B4；沒有第二R1／I3／修碼／派工。

## 實際證據

G1沿原driver完整一次：Node24.13.1，author123/123 withWorkspace、helpers25/25 withoutWorkspace，合計148/148、exit0，skip/cancel/todo均0。原planned workspace失敗未重跑或改判。Owner Cloud Node22的direct22/22及isolated148/148另列，不與本次加總。

G2一次：5組，3 pass、2 fail，exit1。只復用owner的LOCAL SYNTHETIC fixture builders；操作與斷言獨立設計，無checker／runner注入。全streams與argv見decision.json；child原stdout/stderr/exit/signal與Friday兩CLI完整streams嵌於G2.stdout，未裁切。原料／child輸入保留`/tmp/c08-r1-pi-waIzoR`及各anchor指向的fixture。

## 四點判定

**B1 未關閉，高。** `podcast/tools/lib/podcast-web-session.mjs:307–345`只檢查binding與anchor自述互算SHA；approved_by僅非空，沒有受核身份／固定binding的外部錨點。固定檔名不是不可重買的subject→authority綁定。

`G2.stdout B1_READBACK`：有效同一binding下，A完成r0/r1後B被cap拒絕；真正重建writing brief的新source/packet亦不能重買；plan漏roots仍見額滿，這些已修好。但在**同一physical podcast root、episode/date/subject**只換自述binding＋anchor指向另一隔離authority，真stage又成功r0，plan餘額由0變1；舊authority兩份reservation與hash完整保留。此測只寫自己的/tmp，不碰實際binding。這不是要求native帳號或OS權限隔離；是工單明禁「caller另選authority JSON/root」的殘餘邊界。owner已揭露reprovision限制，不等於契約已滿足。

**B2 關閉，限本地source。** 同bytes新ID：r0/null、r1/exact-parent均NOOP。r0非null、r1 null/全0/舊CAS分別拒絕，錯parent前後authority hash相同；一次r1與cap保留。見B2_READBACK及G1。

**B3 未關閉，高。** `podcast/tools/lib/podcast-web-session.mjs:614–621`只把envelope的script/title對raw3，再由**當前derived bytes**重算expected receipt；沒有把merged review、envelope.self_review／review_append綁回immutable candidate-review原件。`704–707,714–722`完成後直接NOOP。

G2十種tamper中，原envelope script、receipt reservation SHA、subject cap/schema、receipt parent/packet、missing derived、單改merged均在retry/r1/readback/plan拒絕且保現場，這部分改善有效。但兩個同點反例仍穿透：
- merged加`FOREIGN REVIEW NOT FROM RAW3`並更新receipt.merged_review_sha256；
- envelope四問answer改為`FOREIGN AUTHOR ANSWER NEVER IN RAW3`並更新receipt.envelope_sha256。

兩者raw3完全未改，卻都回NOOP、LINEAGE_READ、canonical WAITING，還允許新r1成功。不是只保存壞bytes而回阻擋；是承認重新hash的foreign內容有效。見B3_READBACK、witnesses.json（d22/d24）。不能以receipt自洽代替主筆原件真實性。

**B4 關閉，限合成真producer鏈。** 已重用原`promoteFridayEvents(write:false)`的語意/pair驗證，不是另補JSON形狀。G2真selection CLI→真research brief/checker/freeze→真writing prepare CLI（promote=promoted）→真checker→packet/r0成功。缺兩件任一、錯schema/date/roster/register、合法staged另一版、canonical/staged與writing不同版，全部在packet/reservation前拒絕，output空、authority不變。advisory transcript GAP與reconcile skipped原樣留存，不冒稱native/full prepare research取料或內容可錄。

## 保全與界線

兩檔R1精確新pins、四檔readonly與初票/R1舊原件共92檔前後changed=[]；六檔完整SHA/bytes在integrity-before/after.json。native diff191417B SHA`7991d0a7a6ae7cef46ea425d627fe50330db0f9e8527e180a40be1cb31af69a6`及owner8原件吻合。C05／pure extraction沿四檔原byte與G1保全；其餘已宣告WIP／EP66異步工作不列Pi修改。

真跨output-root兩process競收只有一reservation；SIGKILL-after-reservation後換root精確續接、不重買，再retry NOOP。這不是斷電全durability證明。G1亦保留off-default、immutable packet/raw3、自審、已錄/guard/transaction/EP65分流，未啟比較v2、native或canonical。

D1 `WAITING_PRIVATE_DRIVE_IDENTITY`、D2 `WAITING_WEB_SOURCE_READ`、D3 `WAITING_RAW3_TRANSPORT`、canonical `WAITING_CANONICAL_LINEAGE_BINDING`仍分列；不拿這些外部缺口解釋B1/B3。root HEAD3805dfd；shared context PASS/rev84；未操作Git、外部帳號、網路、模型、ASR、VM或正式環境。

**停止於REJECT。** 唯一R1已用完。後續只交root殘餘邊界：受核且不可任意換命名空間的authority信任綁定，以及derived自審對immutable raw3的驗真；本thread不再fix／派工／開I3或平台。
