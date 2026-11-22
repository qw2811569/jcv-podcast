本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定：ACCEPT_NARROW—獨立inode測試框架限定

接受供示凍結兩檔作此P1的baseline／after驗收補充：

- `podcast/tools/lib/podcast-native-writer-inode.acceptance.test.mjs`
- `podcast/tools/testlib/native-writer-inode-worker.mjs`

**不接受W產品，不把107測試稱全綠。** Root核定的dev1＋final1各為102PASS／5FAIL；74 IDs＝69PASS／5EXPECTED_RED、四goldens PASS，與before用途一致。792pins及archive完整還原屬Root實核，本人未重算／解包。

### 前輪阻點已實質修復

1. **namespace假綠已修：**原inode移至journal外同filesystem retention；目標目錄名稱與其他entries前後相同，backup不再觸發closed inventory拒收。
2. **P1重現門已修：**成功分支須同時有真`WRITER_RESERVED`與exact foreign inode產品讀回，才判adoption RED；其他成功／錯誤不冒P1結論。
3. **deadline聲明已修：**blocking控制pipe明列由parent watchdog監督；介入記HARNESS／INCOMPLETE／UNKNOWN，不再冒產品timeout RED。
4. **same-fd witness已加強：**原O_EXCL open identity、產品實際回傳bytes、generation穩定、file／dir fsync、最後fd／named identity及close順序均有具體斷言；cold observer讀與產品讀明確分離。

未見足以推翻此次窄框架接受的新確定always-RED或namespace falsePASS。

## 接受限制

- 兩個SAMEFD案的before RED證明目前W缺原fd讀回，**不是已證after正例成功**；after仍須真跑同版。
- swap拒收要求觀察到identity drift，但**觀察到stat不證產品比較了stat**；最終W source必須另核。
- 六案未窮盡EVENT／ACTIVE、所有IO形式與全process-tree清場。unsupported IO維持HARNESS，不要求產品改用不安全pathname。
- swap案未獨立逐項斷言「拒收前所有後續mutation delta0」；故不能單靠六PASS簽完整fresh-effect契約，仍由原完整回歸、逐效果原件及W source共同驗。
- 本packet的ACTUAL_CASE主要是evidence refs，不是所指檔案全文；逐檔內容／失敗原因的離線核定仍歸Root實核帳。

final後兩tests保持凍結；任何修版須Root另裁，退休額度不返。

## 下一單檔產品方案：ADOPT_WITH_MODIFICATIONS

採供示`desktop-k-inode-product-root-scope.md`，owner僅：

`podcast/tools/lib/podcast-native-writer.mjs`

必要邊界保持：

- O_RDWR原O_EXCL fd保留；explicit position 0完整讀回並核EOF。
- file＋parent-dir fsync後，原fd bytes／generation、named leaf及anchored ancestors一致，才構造snapshot並關fd。
- samebytes換inode仍UNKNOWN，foreign原件保留，下一效果停止。
- primary／cause保原；cleanup secondary另帳，不擴成repair／rollback／namespace變更。
- 每輪同完整107／74 IDs／四goldens；全PASS後仍須唯一final與單檔source覆核。

**W `5c7f…`仍SOURCE REJECT；本答覆僅接受獨立T並採窄修設計，不授launch、不交棒P0，也不返還原unused3。**