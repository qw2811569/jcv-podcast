本輪 **0工具／執行／寫入／派工**。僅依本包14檔全文靜態判斷，未重算pins或驗容量。

## 裁定：REJECT——一項具體root綁定P1

### P1-B3-1：selection重播的seat-policy audit讀錯root

**具名來源／行段：**

`podcast/tools/selection-validation.mjs`：
```js
function validateScan(scan, n) {
  const audit = auditPublicSeatPolicy(scan)
```

`podcast/tools/lib/biaotai-seat-policy.mjs`：
```js
const ROOT = path.resolve(import.meta.dirname, '../..')
export function auditPublicSeatPolicy(scan, {podcastDir = ROOT} = {})
```

因此 `buildSelectionValidationReport({podcastDir})`／`verifySelectionValidationReport({podcastDir})` 雖然從指定runtime root讀scan、calls及contracts，**EP64+的canonical policy與Q2 policy audit卻回到工具所在CODE_ROOT**。EP62例外分支的resolver也有相同root來源問題。

**現實觸發：**

- native使用與CODE_ROOT分離的runtime podcast root。
- CODE_ROOT保有合法r7／Q2政策；runtime對應政策缺失或漂移。
- 重播runtime的EP64+ scan時，這項audit仍可能因讀到CODE_ROOT合法政策而通過。

這不冒稱整個builder必然接受錯包；但該audit確實沒有驗它所重播runtime的canonical來源。兩root都在context允許範圍，**facade安全讀取不能自動修正業務root選錯**。

**最小修正：**

沿既有內部呼叫鏈，把受控`podcastDir`傳入`validateScan()`／`callsProjection()`，再明傳：
```js
auditPublicSeatPolicy(scan, { podcastDir })
```
涵蓋freeze、歷史／forward report與R066 old/fresh projection；不新增caller reader callback、不改政策／歷史判準，也不改oracle。

## 可窄採的Source部分

- 本包所見產品資料FS呼叫均經module-local facade；未見直接`node:fs`旁路或本包內child／外部CLI啟動。
- 所見相關catch均先重拋品牌critical，未將其轉成普通`null`、errors、BLOCKED或exit1。
- `readCompletePreview()`的hash後再次讀JSON，在native context內仍走同一held snapshot；不能沿用舊pathname重開指控。
- mainline讀取仍驗policy lineage／authority／effective version、issuance／settlement／四週review；Wed不是被硬改成Friday必發。
- reveal鏈仍保pinned sessions、raw SHA、單一市場及OHLC exact比較；沒有以summary替代raw。
- EP62 R064／R066／R067／R068的歷史例外與sealed archives驗證仍在，沒有外推到其他集。
- selection仍保UNKNOWN、缺漏、原profile／denominator、歷史探索與forward分帳，以及禁止自動promotion。

上述是**所供讀取分支的窄判斷**，不是一般writer／cleanup機制接受。

## 尚不能簽的閉包

- `friday-copy-amendment.mjs`的lazy `parse5`，以及`research-card-lane.mjs`的weekly／promotion等lazy callees，仍須按實際native可達性封完整closure；本次不猜其FS安全性。
- 本包含mutation exports，但沒有證據顯示固定native builder會調用；不能僅因同檔存在writer函式就指控已寫入，也不因此授權那些exports。
- 本包未供IMAP完整正常鏈；不證EP≥63 Wed IMAP成功，亦不以EP58／關閉IMAP替代。
- 本包不mint／leave／release context；交易生命週期仍由A負責，A原兩P1與B2問題不被消除。

**固定selection5仍HELD／UNADOPTED／UNTESTED／noGO。**修版另pin覆核；獨立T100凍結，產品4dev＋unique final1仍全0，所有舊負件保留。