## 裁定：ADOPT_WITH_MODIFICATIONS

採在**0launch階段**，由Root將同一LOCAL產品owner有限擴至：

`podcast/tools/lib/podcast-web-session.mjs`

僅三個既有函式及必要private safe-read primitive；不新增public API或authority覆寫入口。這是方案採納，非source接受。

**不採「trusted producer所以wholeK可略過read-hang」**：mutex不能約束所有置換者，post核也不能解除已阻塞的open。現有程式確有靜態窗口，但未有實跑exploit，不稱已證實。

### 必要修訂

1. **binding同一次raw驗到底**  
   單次安全fd讀取，parse與既有exact-byte比較共用該Buffer；保原canonical bytes要求，不順帶放寬JSON／schema／identity。anchor沿同樣安全讀界線。

2. **祖先與leaf都須受核**  
   只對leaf加`O_NOFOLLOW`不足。封具體descriptor-relative走訪方法，保祖先／named path／fd身份；`O_NONBLOCK`後先fstat確認regular，再讀取，前後核identity與metadata。失敗零修復、原件保留、所有fd必close。unsupported平台明列fail-closed，不冒已跨平台。

3. **`spawnSync timeout`不天然保證硬上界**  
   預設timeout送SIGTERM，child若不退出仍可能等待。須具名封timeout、kill策略與輸出界限；若採SIGKILL，亦不能宣稱解決所有kernel不可中斷等待。超時仍沿`gitRead`失敗回null及原上層status，不洩露stderr或新增fallback。

4. **共用reader的全部caller納回歸**  
   `readRegularIn`不是K專用；須列其caller／closure，保持合法路徑與正常outputs，不因安全補丁意外改其他consumer契約。cleanup次錯不能遮原primary／cause。

### 驗證與帳務

採所提同版完整門：
- 原59 frozen診斷；
- 獨立acceptance supplement；
- 原web-session／source-freeze完整suite；
- 真helper FIFO置換、regular drift、祖先置換及Git timeout／拒TERM故障原件。

每項須真抵達指定helper邊界；未達不背書。Root先封**新scope、完整closure、固定dev/final入口及ledger**才GO；仍同一產品票最多4dev＋final1，所有load／probe／compile照計。

可先write、0launch；不需向本人重問Root工程scope。舊accepted84原件及七pins保留，新helper版本另審，不倒稱舊版已有此保證。