## 裁定：ADOPT_WITH_MODIFICATIONS

採 **單一final PR直default**，取代原stack合併載體；不省required4、不移舊PR heads。這是方案採納，**不是新整合source接受或本輪觸發授權**。本輪0工具／執行／寫入／派工。

H1依Root具名回報保 **ACCEPT_NARROW、1/1已用**；本輪未獨立核其raw。H2仍0。

### 必改／封清六點

1. **唯一head統一**
   以本次新指定的  
   `review/p3-desktop-final-20261027`  
   為準，替換文件內所有push至R2的範本。保R2原head不動；先核新branch不存在、無既有PR及其他觸發workflow。非match native push不等於全repo必然零run。

2. **機械merge不是source接受**
   `e90fc6…`仍含衝突，只是未接受input。Cloud限修：
   `podcast/tools/ep62-reselection.test.mjs`。  
   另外25條default差分須核融合後語義與closure，不因無文字衝突自動接受。保D四commits及84祖先；H1 exact4另核bytes／mode採入。

3. **selectors與protected pins須同時成立**
   H2前封「每個新test→實際required step」對照，不能只列manifest。七pins／M1 exact不得為掛測試而暗改；若現有selector無法納入完整新closure，須先具名裁修改，不能等H2發現漏跑才補。尚未接受的K／P／Raw／B等只是待辦，不預稱accepted。

4. **PR實測身分分欄**
   分列source head H2、base D、PR merge commit M、checkout SHA及tree T；勿要求所有API的`head_sha`都必等H2。五jobs須有完整實際steps／commands／footer及同T證據；paths filter窗口的「3000」本輪未有官方正文支持，**不採為可靠前提**。以最終真runs與覆蓋收據驗收，缺run不重開PR補觸發。

5. **normal FF不等於精確CAS**
   普通FF push只能拒非FF，**不能保證default仍恰為封定D**：若default移至H2的另一祖先，仍可成功。既要求CAS head/base，就須選有明確原子條件的既有promotion機制；沒有則不得稱CAS。標準PR merge的head guard也非base guard，不能只事後核tree補稱事前保證。政策不允時停，不繞保護。

6. **ready與promotion分門**
   staging／native install／release／restore按原承諾真驗，不推給Friday。全部source及同T gates、清場完成才可ready／考慮promotion。default push的required4另收；不論PR是否被GitHub自動標merged，都不代部署、Desktop或正式發布完成。

### 接受的最小序列

**D＋84融合受審 → 全部accepted exact deltas／完整closure封T → fresh前門 → 新head一次push → 一次Draft PR opened → 同T required4＋H2 native → ready gates → 具名受保護promotion → default push required4另驗。**

任何RED／partial／基底漂移均保原件停線；不偷偷synchronize。13個ancestor PR逐項承接承諾，7個nonancestor不自動關；native總2仍是Root設計額度，非本人hardcap，也不洗作者舊cap。