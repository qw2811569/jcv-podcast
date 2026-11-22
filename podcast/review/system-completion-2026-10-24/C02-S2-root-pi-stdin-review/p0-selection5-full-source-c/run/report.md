本輪 **0工具／執行／寫入／派工**。僅審所供全文，不冒稱hash重算、正常鏈實跑或容量實測。

## 裁定：REJECT——IMAP native讀取有一項資源邊界P1

### P1-C-1：IMAP首次capture未受已封native read容量帳約束

**來源：**`podcast/tools/lib/industry-map-binding.mjs`

**精確行段：**
- `BindingReadScope.whole(fd, size)`：
  ```js
  if (size < 0n || size > BigInt(Number.MAX_SAFE_INTEGER)) fail(...)
  const bytes = Buffer.alloc(Number(size))
  ```
- `read()`直接以`file.stat.size`呼叫`whole()`。
- `captureNativeIndustryMapBinding()` → `resolveBinding(..., scope)`。
- `verify()`再次呼叫`whole()`讀回。

此檔刻意使用原生`node:fs`及自己的held scope，所以**不經module-local facade的32MiB/file、256MiB總量及files/directories上限**。本檔亦未提供對應native預算約束。

**實際可達觸發：**

EP≥63 Wed首次capture，`resolveBinding()`會在業務JSON驗證前讀取consumed marker、既有brief、freeze receipt或packet。若其中一個regular／nlink1檔意外變成巨大檔案，便先按其完整size配置Buffer；可能拋raw配置錯誤或造成記憶體壓力，而不是在配置前受控拒絕。大量候選freeze receipts也可累積held files／FD。

這是明確程式邊界缺口，**不是宣稱現有合法IMAP資料已超量或容量實測失敗**。

**最小修正：**

只在native capture分支接入W私有的固定資源帳／安全上限，於open保留資源、`Buffer.alloc()`及read之前檢查；重複同inode不得重計，verify重讀不得重新購額。scope持有期間帳與資源一起保留，最後release。不得新增caller reader callback、改全域fs，亦不得靠關閉IMAP避開。legacy業務語意不必因此改動。

## 可窄採的部分

- **checker wrapper：**`checkNativeCoworkBrief()`同步enter → 原checker → assert → finally leave，拒thenable；leave不代release，primary保留方向成立。
- **市場／族群same-body extraction：**兩個core與CLI共用本檔原body；core收集ordered stdout／stderr，不呼`process.exit`。`wednesday-market-projection.mjs::check()`在native context內直接呼core，未進legacy spawn分支。
- **critical passthrough：**上述checker、projection及bound-method reader所見相關catch先重拋品牌critical，不洗成普通BLOCKED／false。
- **Q：**仍是純bytes驗證；核actual brief sources、完整method角色聯集、freeze IMAP refs、member exact closure、canonical packet ID與manifest bytes identity。維持原component窄採。
- **兩M native分支：**`freezeBoundMethods()`／`freezeResearchSources()`使用W固定held-byte view與mechanics，未見native分支重新pathname讀來源。這不授其legacy pathname分支一般安全接受。
- **IMAP：**active resolver確實重用原scope；ready／deferred業務判準、原marker／brief／source-freeze一致性及三role FDhandoff均保留。先前這些窄採不撤回；新增阻點是資源邊界。

## 未擴大接受

`prepare-industry-map.mjs` helpers、Ajv及其他未供callee／依賴仍須封實際closure。本包的`inspectSourceFreeze()`另有原生pathname讀與一般錯誤轉status，**不因native producer分支窄採而獲native readonly入口授權**；若固定正常鏈實際調用它，須另核接線。

A原兩P1、B2及B3拒項仍保。固定selection5繼續 **HELD／UNADOPTED／UNTESTED／noGO**；獨立T100不改，產品4dev＋unique final1全0。