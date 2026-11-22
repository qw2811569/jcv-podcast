本輪 **0工具／執行／寫入／派工**；只審供示修法，不代核未供Source或raw。

## ADOPT_MODS——四owner有界Source-only窄修方向成立

ownrename精確校準、共用純Error constructors、首次邊界typed化及Buffer無損檢查，均可採。僅須收緊兩處：

### 1．「已brand原樣保留」不得保住原錯誤型別漏洞

工單應明定：

- **先確認真正Writer／Phase constructor identity，再brand／存first poison。**
- raw Error或舊 `NativeReadContextError` 即使已brand，也不能因此繞過首次typed化；不能預先存成primary後再於public出口補包。
- 已是真正Writer／Phase error則原物件保留，不重包；普通OS錯誤作typed error的原cause。
- WeakSet只證內部標記，**不證class、family code或critical語意**。

這是修正品牌建立順序，不是允許出口洗primary。

### 2．ownrename收據只能校準rename真正改變的觀察

除工單所列檢查，再明定：

- before→rename→after之間，不得先呼會拿舊baseline自拒的guard；須先完成最小必要核驗並安裝精確收據，再恢復全量guard。
- moved directory僅接納該rename造成的metadata變化；owner file的bytes／完整generation仍須不變，不能隨directory一起刷新。
- context若持有舊路徑absence、listing或parent觀察，僅更新此次確實受影響且已有own-operation證據的項目；其餘觀察不動。
- after核驗失敗即保UNKNOWN／原後態，不rollback、不再以最新pathname重建baseline。

## 其餘可照案施工

- 純 `podcast-native-errors.mjs`，W/P import＋re-export同constructor：可採；交回須確認其他consumer沒有第二份class定義。
- Buffer path於任何目標IO前作無損UTF8 roundtrip檢查：可採。
- 不改facade、B/C、T及既有public exports集合；額外依賴具名HELD。

此為**修正方向接受**，不是四Source接受，也不預簽inventory／cleanup候選。產品 **4dev＋final1仍全0**；凍結T、舊負件及退休帳不變。