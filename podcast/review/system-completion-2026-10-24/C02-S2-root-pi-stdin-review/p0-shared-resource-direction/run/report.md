本輪 **0工具／執行／寫入／派工**。兩項裁定分開如下，均非立即launch。

## 一、共享資源帳方向：ADOPT_MODS

方向成立；必須從**最早W FileScope、任何authority／journal讀取之前**起算，不能只補IMAP或A。

### 必要owner：W／A／IMAP／P四者

| Owner | 必要範圍 |
|---|---|
| W | 最早mint、permit私有綁定、FileScope有限同FD讀、交易最後退休 |
| A | 純opaque ledger、全部content讀取集中charge、metadata／content分離、promotion與ownrename |
| IMAP | native capture沿同帳；open／allocation前限制、原scope／handoff連續保留 |
| **P** | **必須列入**。public ReadScope不能留下同類無界首次讀；獨立呼叫自行mint，真同operation並存則共享W帳 |

ledger可放既有A module，不需新檔或filesystem manager。

### 必要修正界線

1. **生命週期與歸屬**
   - ledger須綁operation／PID及不可混用的generation。
   - permit公開前由W一次私有綁定；caller不能注入、改綁或換帳重買。
   - 子scope close不退款、不退休共享帳；最後owner在A／IMAP／P資源收尾後退休。
   - standalone scope只能退休自己mint的帳。

2. **open前預留，identity後核**
   - 未有可信held identity時，不能宣稱已完成dev:ino去重而先open。
   - 可保守預留slot，再以真named／held事實核對；不得短暫開過bound才拒。
   - speculative reservation核對與既有counter退款須分清；不能藉失敗、close或換generation恢復可用額度。

3. **content與metadata分帳**
   - metadata觀察不全文讀無關WAV。
   - 每次allocation／whole-read之前檢查file上限及共享剩額；verify重讀不重購額，但仍核原generation／bytes。
   - 同dev:ino只供計帳去重，**不授權接受內容變動**。
   - 合法own write／rename的receipt更新仍按原before/effect/after協定；若需讀新內容，須先charge。檔案增長採保守high-water／增量預留，不得因「已計過inode」漏算。

4. **typed與first poison**
   - 純capacity／resource契約違約沿已封`NATIVE_WRITER_PREPARATION_INVALID`語意；ownership／unsafe drift仍依原UNKNOWN分類，不能全混成quota錯。
   - 先建立真正共享Writer／Phase constructor物件，再brand及存first poison；既有真typed錯保同instance／cause。
   - 同帳任何後續guard／callee均不得繞過first poison。cleanup secondary不遮primary。

5. **quota不是authority**
   - ledger不含reader callback、pathname授權、approved flag或可設定limits。
   - 有剩額不代表檔案合法、資料完整、來源有效或可寫；仍需原intent、permit、held identity、namespace及業務驗證。
   - 自有寫入不得被誤判foreign drift；但「own」也不能豁免資源限制或重新採樣舊baseline。

原depth／容量常數只是拒收邊界，**不證合法EP≥63 Wed IMAP域可成功**。修後仍須完整Source與同凍結T核驗；B selection root窄修及W/P既有P1另保，不被帳本修正取代。

## 二、先行DIAGNOSTIC_ONLY dev1：本次REJECT該順序例外

維持原約定：**joint Source修完、完整覆核及closure凍結後，才使用產品dev1。**

不是說已知缺陷產品永遠不能診斷，而是本票已封Source前置門；`DIAGNOSTIC_ONLY`、`SourceReady:false`或synthetic fixture不自動解除它。此次缺口又跨最早W讀取、A、IMAP及P，尚非單一已封小窗口。

因此目前不授診斷執行；dev4＋unique final1仍全0、T100／11selectors／6goldens不變。後續診斷即使PASS，也不得洗掉舊REJECT、補Source接受或外推CI／formal。