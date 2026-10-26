## 分票裁定

| 測試票 | SOURCE／FRAMEWORK |
|---|---|
| **K test-v2** | **ACCEPT_NARROW：獨立診斷框架；不接受為完整K驗收唯一門** |
| **Raw test-v2** | **ACCEPT_NARROW：273B LOCAL IO checkpoint框架；不代完整transport驗收** |

僅依所供source靜讀；Root的archive還原／SHA核驗另帳，不冒本人重做。0工具／執行／寫入／派工。兩產品仍UNACCEPTED。

### 已成立的改善

- **K**確有原fixture／provision、跨process A→B→C正常鏈、真public API與writer IO上的kill barrier，不再是regex預填結果。
- **Raw**確有localhost HTTP PUT→另一SDK process GET→remote store→fetch；每輪相同control＋SUT邏輯，constructor採證先於supervisor清場。
- 原v1缺陷不能沿用指控。K的31／22／6、Raw的2／8／4及各exit1依Root回報保留；**NOT_REACHED不背書**。

## freeze的必要窄界

### K：59 PASS也不能直接等於契約全閉

1. **IO observer仍有限制。**  
   `native-writer-contract-worker.mjs`未完整觀察`writeSync`、FileHandle寫入及其他合法IO途徑；role又依pathname辨認。產品若改用合法dirfd／其他寫法，可能缺trace，而非產品未持久化。不得逼作者為測試改回特定IO實作；遇到這類缺觀察須停交Root，不能自動判產品RED。

2. **部分拒絕測項只能證外層拒絕。**  
   如subject／authority被改後仍拿舊writerRef呼叫，可能先被ref不符擋住，不能據此證明subject重算或完整鏈閉合。`requireError()`無指定code的案例也不能代精確typed義務。

3. **manifest承諾多於實際斷言。**  
   exact輸出keys、完整deep-freeze／caller輸入隔離、正常「今日」成功、slot drift等未全部由現59項覆蓋。`K-REQUEST-CLOSED`也未完成所列全部owned-input/output義務。

因此可凍為**不降級的診斷基線**，但完整K接受仍須source逐項對證，欠缺的必要行為另有具名證據，不能只看59綠。

### Raw：只限第一段IO

- 現14項不證大frame／memory、blocking send期限、完整RPC故障、durable winner／UNKNOWN／reconcile／NOOP／receive／CLI。
- `reject_status`只實測pending／processing／missing，未覆所列error／其他unknown。
- fixture未全面強制initialize／thread的所有golden欄位；不能把golden檔列值視為全部已斷言。
- cleanup尾流是有界診斷讀取，不是lossless完整stdio；`stop_process`的argv比對是`proc.args`，不是冷讀OS cmdline。不得稱完整process-tree隔離／清場。

以上不抹273B真local正例，但**14綠最多IO checkpoint**。

## 施工分工：ADOPT_WITH_MODIFICATIONS

可以採：
- K：另一個非Claude **LOCAL產品owner**，只W／JSON兩產品。
- Raw：真Cloud產品owner，只原SDK／README範圍。
- tests／goldens／controller保持作者不可改；LOCAL不冒Cloud。
- 可先write、**0launch**；Root封新產品票scope／closure／ledger後才GO，每票最多4dev＋final1，非舊票重設。

**但不要把目前框架宣布為完整、排他的最終oracle。** Root先把上述覆蓋缺口與observer限制寫入接受邊界；若修產品時發現框架錯，停該票交Root具名裁，不自行改fixture救綠或續額。

K v2真3dev＋final、Raw真2dev＋final及舊負件全保。16MB屬Root封件上限調整，不是本人hardcap變更；不需再問本人。P0／grant／STARTED及H2仍待各自原門。