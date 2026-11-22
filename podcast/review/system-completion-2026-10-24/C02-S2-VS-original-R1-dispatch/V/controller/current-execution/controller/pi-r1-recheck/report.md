**裁定：REJECT_V_R1_RED_AND_INCOMPLETE。** 原唯一R1已使用；本次複驗不授補修、重跑、第三container或apply。

真Node22 focused為 **63 tests／59 PASS／4 FAIL／0 skip**，不與初票相加。七檔final-before／executed／after／delivered一致及四個legacy body exact，是可保留的版本進展，不抵功能與Done。

## 原六點複驗

### 1．入口／own context：**OPEN**
四flags改按出現計數、拒null，root及ref欄序比較有改善。但：
- `main:84–134`的check／inputs、scheduled提前返回仍未核bound context。
- public job先依inspect返回，後才接handle；缺handle仍可走legacy。
- `calendarSourceContext:65–82`仍強制比ambient PIN，未以已issued／resume自己的immutable binding解來源。
- state保存三key是進展，但不足補上述routing；context錯誤仍多為普通Error。

### 2．F31全部effects：**OPEN**
`writeState(ctx)`已加leaf，涵蓋部分reservation、await後state及stop；onSpawn不再取nested leaf的方向保留。

但current job **686 journal rename、773/775 brief mkdir/write、921 r2 header**仍未lastfresh。child brief仍指定canonical輸出，沒有attempt材料→fresh adoption閉合。不能以state寫入受保護推論八stage／各attempt／resume全部完成。

### 3．typed不洗business：**OPEN，局部改善**
runner、assembly及commit catch加入`isSourceCritical`先上拋，修到初票的重要缺陷。

但F全文inspect仍將完整checker拋錯轉成RECOVERY_REQUIRED／POLICY_BLOCKED；其中可能包含K typed source拒絕。inventory catch亦未先分類。普通commit rollback仍在source leaf之外進行restore/unlink/journal，未證當時source仍valid。完整typed/cause及cleanup行為沒有動態收據。

### 4．真正獨立v4：**OPEN**
loader不再對v4回null，policy-v3尾端也不再硬拒v4，兩個舊阻點有修。

但loader仍讀legacy CALENDAR並經parser取得舊brand；validator仍走`assertTradingCalendar`及legacy window推導，**不是從own G/B／annual projection作獨立v4 dispatch**。job 946仍傳`issuance.calendar_source`自比。checker新增E/purpose及部分時間檢查，但未閉合actual lookback/range union、完整policy對應與decision時間；`Date.parse`比較亦不能證六位微秒次序。

### 5．closed7各target pair：**OPEN**
本次全部hunks仍未實作各payload的companion、checker前雙raw pins、lastfresh exact pair promotion及partial/recovery。native43也沒有相關收據；不是僅缺README。

### 6．setup／原tests與證明：**OPEN**
module import不再立即解析workspace，已能載入job tests；但`main`仍在`parseArgs`前解析workspace，真FAIL40顯示writer `--now`拒絕被`PODCAST_WORKSPACE_ROOT_UNSET`遮蔽。

另三FAIL：
- **24**：extra-key descriptor未在parseArgs拒絕，`Missing expected exception`；不是import setup。
- **46**：actual MODEL_STAGE_FAILED，非預期ISSUED；根因未證，不能逕稱fixture問題。
- **57**：actual ISSUED，原assert要求DECISION_INPUT_INVALID；是未通過的行為回歸，不能以舊assert文字仍在抵銷。

原assert literal保留可收，但**原行為不退未閉合**。新增v4 identity測試只證常數，不證正常v4。

## 原Done與停票界線

native43未交seq9 STOCK→COMMITTED→完整checker正常artifact包、逐port兩獨立OS PID/barrier/nextEffect0、checked-pair收據。只能判**未交、不可驗**，不推論所有活動從未發生；59 PASS亦不能代替。

缺失actual、before、callbacks及時序不可事後補造；只有既有真raw/source的mapping可另作metadata。四FAIL與兩container歷史全部保留，R1不得稱未用。

**V source不接受、不apply；43/90/92、fullK2/C14/CI、S2/native/formal全held。**
