本輪 **0工具／執行／寫入／派工**。已依供示common五份及A五檔全文靜態覆核；未重算pins或核raw。

## 裁定：REJECT——A仍有兩項必要P1

### P1-A1．完整recovery的packet inventory未保持至最後返回

**路徑：** `podcast/tools/lib/podcast-native-writer.mjs`  
**行段：** `beginNativeResearchPreparation()` recovered分支、`freshPreparation()`、`finishPhase()`至`freezeNativeResearchPacket()`收尾。

recovered分支只把 `recovered.snapshots` 放入 `entry.outputs`，沒有把 `recovered.verifyInventories`納入持續guard。`freshPreparation()`只檢查這些files，不檢查packet目錄inventory。

`finishPhase()`的inventory檢查則只在局部 `unchanged()`／unlink前回呼使用，沒有安裝為後續guard。

**真實觸發：**

1. 完整SOURCE_FROZEN＋pending prepare intent恢復。
2. 最後一次unlink前inventory核驗通過。
3. 原intent退休後，在guard release／fsync收尾期間，並行加入packet額外regular member。
4. 後續guard只核原files與目錄identity；recovery未像正常producer那樣追蹤全部packet namespaces，仍可能返回成功。

**最小修正：**把原packet的 `checkPacketSnapshot()` 持續接入entry freshness／ctx checks，跨intent退休、guard收尾及最後返回；不能事後重新枚舉採入新增member。正常與recovery使用同一持續接受契約。

### P1-A2．public P成功路徑的close失敗仍直接漏出raw Error

**路徑：** `podcast/tools/lib/podcast-native-phases.mjs`  
**行段：** `ReadScope.close()`及 `readNativePhasePacket()` 的finally。

```js
if (!primary && secondary) throw secondary
```

若完整packet讀取成功，但任一 `closeSync()`失敗，該raw error由finally直接拋出，**不經上面的catch**。因此public `readNativePhasePacket()`可返回非真正Phase／Writer class、無family code／critical的錯誤；共享constructor修正尚未覆蓋這條出口。

**最小修正：**無primary時，將首次close error作為真正 `NativePhaseError`的cause，以既定Phase family code拋出；繼續嘗試其餘FD關閉。有primary時保原物件，不以cleanup取代，也不宣稱所有FD已確定關閉。

## 原兩P1的修正判斷

- **constructor／first poison：Source修正成立。** context直接使用共享純module的constructors；raw OS先包真Writer error、保原cause，再brand／存first poison。已有真正Writer／Phase instance保原物件；品牌不再替代class判斷。Buffer無損roundtrip也在目標IO前。
- **ownrename自身generation：Source修正成立。** W依序before→rename→minimal after proof→兩parent及自身收據安裝→fullguard；owner bytes／完整ns不重採。context只移交實際持有觀察，沒有全面忽略ctime或提前release。

## 分件邊界

| 元件 | 本次結論 |
|---|---|
| `podcast-native-errors.mjs` | **ACCEPT_NARROW_COMPONENT**：共享constructor定義與import/re-export接線 |
| `podcast-native-read-context.mjs` | ownrename／typed修正窄採；不代合法容量域或B/C實際callee接通 |
| `podcast-native-read-fs.mjs` | 動態ambient dispatch方向成立，未修改全域fs；實際使用closure待B/C |
| W | **REJECT：P1-A1** |
| P | **REJECT：P1-A2**；public packet reader新增inventory保持方向成立 |

EP≥63 Wed的IMAP仍保原capture／handoff及W持源接線；本包未提供新的IMAP全文及B/C，不能據此簽正常鏈成功或斷言它只會拒絕。

固定selection5仍 **HELD／UNTESTED／UNADOPTED**。其餘39檔待審，不授projection／seal／GO；產品4dev＋final1仍全0，凍結T與舊負件不變。