## 裁定：ADOPT_MODS—僅重排私有Source-only施工

**不必把K接受保留為任何寫碼的前置條件；須保留為P0執行／採用／ownership handoff的硬門。** 可先準備未接受candidate，再依序準備PhaseII candidate及native adapter獨立tests；不代表任何Source GO或正常鏈接受。本輪未派工、未授launch。

必要三項約束：

1. **隔離與依賴污染**
   每個candidate明標`UNADOPTED / READY_UNTESTED`，釘完整依賴pins、ABI版本、owner allowlist及provenance。不得寫入舊failed tree、BEFORE投影、獨立tests／expected，亦不得取代正式dependency ref。上游任何變動均令下游保持未採，重審exact delta，不沿用舊相容性結論。

2. **test獨立性與owner交接**
   P0產品作者不得修tests、oracle、controller或baseline。獨立T須先停作者、封Source，再於**accepted K**上完成真BEFORE baseline並獲接受；其後才可給產品執行fresh GO。提早寫好的產品不得反向調整BEFORE或把框架失敗解釋成產品RED。PhaseII亦同，未接受P0不能授其執行。

3. **隱性執行與額度洗帳**
   Cloud編寫所需控制面須明列既有允許範圍；「ZERO model/task/network」應明確指**作者不得另啟**，不能與既有Cloud author本身混稱零。禁止所有imports／AST／compile／probe／tests及額外writer；交件只Source／diff／引用命令。原停票、UNKNOWN、退休額度永久保留；rebase不重置caps。

因此，允許的是**可拋棄的私有施工重疊**，不是提前交棒。K仍未接受、P0仍無baseline GO；14:06Z／當日完成均不得預支承諾。