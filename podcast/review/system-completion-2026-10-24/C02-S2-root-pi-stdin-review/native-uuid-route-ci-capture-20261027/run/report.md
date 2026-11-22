本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定

- **A／B native路線：ADOPT_WITH_MODIFICATIONS。** 無已知根本阻斷，可作原scope內候選正常路徑；尚非production可用。
- **C重用v2.1：ADOPT_WITH_MODIFICATIONS。** 優於再造安全reader，但既有窄採不自動涵蓋新增CI包裝與故障出口。

273B witness可保為**原CSE附件落檔→真Bash/Python全bytes讀回**窄證；不再稱完全無機械入站。兩項歷史DENIED／400及額外model ack照保。

## A. UUID入站：必要封件

1. **32MiB須同時封壓縮與解壓界限。**  
   明列archive總bytes、解壓總bytes、member數及單件上限；16MiB fragment低於30MiB upload限制，不代表解壓容量安全。超限整包拒，不裁required inputs。

2. **manifest必由Root先釘。**  
   綁schema／nonce／CSE／writer／phase／request／P0或P1 ref、固定fragment全集及whole hash。UUID由真upload結果取得，不能採模型自述；片段重複、缺件、重排、額外尾bytes均拒。

3. **附件路徑不是authority。**  
   從原生事件核實UUID→實際落檔映射；接收器以祖先descriptor、NOFOLLOW／NONBLOCK、regular／nlink／前後identity安全讀。不能照273B witness的`lstat→open(path)`方式升格安全reader，也不能信模型提供任意路徑。

4. **verifier也須釘bytes／SHA及固定argv。**  
   attachment只能是資料，不能授權執行任意隨包程式。先完整驗archive，再受控extract到私有root；拒重名、alias、links、special files、traversal及解壓炸彈。解包後再驗原P0／P1 manifest與全部members。

5. **每mutation UNKNOWN-first。**  
   upload／session ingress各有durable intent；失連不得重送或換UUID重買。零query ingress不等零費用保證；後續普通請求與實際model/tool用量分帳。

## B. primary JSON Doc出站：可行但有硬門

把Doc定義為**首次生成原件**是成立的，不必假造既有local檔。須補：

- closed envelope及exact role集合；拒duplicate／escaped duplicate keys、非字串、缺件、超長、截斷和追加garbage。
- **不做NFC、CRLF或尾LF正規化。** JSON escape解碼後只UTF8 encode一次；拒無法合法UTF8編碼的unpaired surrogate。
- 真create結果ID、指定folder、same-CSE tool events及完整readback共同綁定；model聲稱ID／SHA不授權。
- 先封Doc／tool回件最大bytes與完整性判準。三text probe須覆蓋Unicode、引號／反斜線、空行、CRLF及尾LF；tiny probe不證實際研究／raw3容量。
- **生成內容的hash由Root算，不要求模型算。** 首次完整核收後immutable封存；後續同Doc若漂移，拒收，不悄悄刷新receipt。
- read工具若只preview或無可證完整內容，路線停住；Doc export整體SHA不得冒inner file SHA。

此路線可替代核心路徑對未接受Apps SDK的依賴；**不撤銷舊SDK負件，也不證writer／checker／lineage已接受。**

## C. CI capture：可重用，須防三個接口根因

### 1. C／T非自參照方案成立，但差異必須封死

C須包含全部實際執行的產品、tests、wrapper、capture及runtime資源。T相對C只准具名Root metadata；catalog不得藉「metadata」更改command、selectors或expected而不重新審核。

manifest內source pins取C；實際checkout取T，**執行前核每個C blob與磁碟bytes一致**。archive另記C／T／checkout，不能只信dependency_ref字串。

### 2. 不得把v2.1既有窄採外推到新故障出口

先核它是否真的支援：

- pin drift／unsafe leaf仍冷封可安全取得的完整raw；
- primary／secondary與export incomplete分帳；
- zero-byte evidence合法、每case至少一個非空；
- timeout後真群組kill／wait、pipe閉合及residual／unknown。

若不具備，wrapper不能靠exit0或吞錯補綠；需要具名獨立scope處理，**不是續修已final拒收helper**。

### 3. 同fast job接線不可漏跑或雙跑

可將新增heavy suites移出generic glob、改由固定catalog完整跑；但須列**移出集合＝catalog接管集合**，原selectors完全保留，拒漏項／重複。ISR filtered env後只注入封定proofroot／必要runtime值，不回灌整份parent env。

wrapper的deadline須涵蓋setup、capture、archive輸出及收尾；streaming frames保offset／length／SHA及終場footer，任何截斷＝INCOMPLETE，不能只有summary綠。

**結論：三方向可進具名source-only設計施工準備；新scope／caps、catalog、容量與actual工具契約先封。沒有Source／native接受，沒有CI或模型launch授權；原拒收final及退休額度不重開。**