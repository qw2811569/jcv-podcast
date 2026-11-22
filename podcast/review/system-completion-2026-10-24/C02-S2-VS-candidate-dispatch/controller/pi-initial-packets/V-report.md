**裁定：REJECT（source有實質缺陷，原Done亦INCOMPLETE）；首次focused RED是import/setup失敗，不是產品guard實測RED。**

本次僅依提供原文判讀，未使用工具。這是V初票的唯一獨立初審，不消耗或授予定點修正／執行。

## 一、保留的窄進展

- 四個transport flags已加入；writer禁`--now`及scheduled原時段判斷未被刪除。
- writer有真K2 read／refresh接線，非只相信CLI JSON；亦有E/date/purpose比對。
- `startGuard`確實由job傳到launcher再傳`runChild`；commit新增settlement lock外、source leaf內的同步effect結構。
- issuance保留原payload並新增v4及三key `calendar_source`；legacy四個frozen底層body未見本票修改。
- runner／assemble兩處已有typed source先上拋的局部處理。

上述均不等於逐port閉合、正常STOCK成功或V source接受。

## 二、實質source缺陷與一次bounded correction map

### 1. `run-research-mainline-job.mjs`：入口及bound routing

`calendarSourceContext:62–73`讀optional PIN後，無flags直接`return null`；**即使已有合法PIN也能退回legacy**。public job同樣接受null。check／inputs未呼叫此context；scheduled及job的提前返回，也可能先於own-source核驗。

修正範圍：

- 原operation先選E，再辨owned residue／v4 job／issuance及required branch；flags缺漏不得降級。
- public job、check、inputs、resume、ALREADY及journal shortcuts均須遵守同一原branch義務。
- consumed／issued以自己保存的immutable binding_ref讀K，不強迫等於ambient PIN。
- 新job須持久保存其own context；目前僅`ctx.calendarSourceHandle`記憶體欄位不足以支援跨process resume。
- 四flags按**是否出現**驗完整性；目前Boolean判法會把JSON `null`等當未提供。
- binding_ref須closed full triple；不要用`JSON.stringify`比較物件key順序。root須符合ABS／physical規則；context不符應critical typed拒絕，不能只拋普通Error。

### 2. `research-mainline-job.mjs`：F31尚大量未接

`mkdir:640`、journal rename:671、runs/state:677–678、brief寫入、reservation及await後state仍在最後leaf外。一次初始refresh不能覆蓋後續effects。

沿原八stage／兩attempt逐項補：

- prompt／attempt材料、reservation、resume／INTERRUPTED、done/outputSHA、no-attempt adoption、revision、mutual prefix、stop/history等實際write ports。
- child輸出先到attempt材料；目前brief仍直接指定canonical輸出，不能只在返回後驗hash便算fresh adoption。
- 每await返回後，下一persist／adopt重新fresh。
- reservation前真source拒絕須0 spend；合法reservation後才發現漂移則保留既耗budget，不refund/rebuy。
- `onSpawn`同步bookkeeping留在同一次start leaf，不再nested leaf；其他write不能借用這個例外。

### 3. `commitIssuance:953–1013`：typed拒絕被洗成business結果

catch缺typed先上拋，會執行restore／unlink／journal分類，再讓caller `stop()`寫business state。**即使source拒絕發生於第一個commit write前，也可能被轉成rollback結果。**

在任何business rollback前保留原typed source error；相關generic catches亦須逐一核對。K3 cleanup-incomplete保原error、cause及cleanup真值；正常drain保原error identity。ordinary checker failure仍保原CAS rollback；finally只清自己取得的lock。

### 4. strategy／lineage／checker：v4目前存在兩個硬阻點

不只loader漏v4：

1. `loadResearchMainlineCalendarForIssuance`對v4回null，完整validator必拒缺calendar。
2. validator尾端仍要求v3 policy只能配issuance-v3；**即使補calendar，合法v4＋effective policy-v3仍被拒。**

在既有owner檔內完成獨立v4 dispatch：

- 從K私有handle的own G/B、annual projection、policy lineage及range推導；不可冒legacy calendar brand或把v4剝成v3。
- 保四個frozen底層body及legacy validators／module初始化不加K gate，避免遞迴。
- v4只兼容原effective policy-v3及原金融尺，不創policy-v4或放寬v1–v3。
- assembly目前傳`calendarSource: issuance.calendar_source`是自比，不是來源驗證；改用當次已驗handle所得descriptor。
- checker亦須核E/date/purpose、effective full refs、所需range union與時間關係，而非只read一個binding後比較三key。
- 明確核`bound≤cutoff≤decision≤issued`及既有authority時間門。

### 5. companion：本票變更尚未實作共同契約

提供的全部hunks沒有payload／sidecar pair採證或promotion接線。對本票契約涵蓋的實際payload targets，補closed7、完整suffix、raw triples及每target獨立pair。

checker前固定同pair兩份raw pins；await在leaf外；最後fresh重讀exact pair及own fullsource再同步promotion。final只改artifact_ref.path語義值；partial不得消費，也不宣稱兩rename原子。

### 6. import setup及既有tests

`WORKSPACE_ROOT`在module初始化即解析，使public main的隔離dependency injection尚未生效就失敗。可在本票CLI檔延後到真正需要default時解析，或依既有明確設定接好測試環境；**不得用空root fallback、skip或改弱assert**。新增transport test也尚未執行，且其內容未證明JSON closed rejection。

## 三、原Done缺的真證據

### 正常鏈

以可用frozen K2 fixture及合法LOCAL_SYNTHETIC seq1–8前歷史，真跑：

**K producer → public main/job → synthetic own-party memos／proposal／mutual → ep68 sequence9 STOCK v4 → index／journal COMMITTED → 原完整checker。**

須保存entry11/02、exit11/06、exceptions空但G inventory非空、full refs、簽字、時間／range及金融gates的實件。另證正常check／inputs／revision／scheduled與resume；不能再以K2未接受概括免除此候選證明。

### A/B兩個獨立OS process

按原F31–F33 actual port map交normal及negative：

- A持own B/G，在leaf外barrier；
- B改已bound own ref；
- A恢復後typed拒絕，**下一個實際write／spawn counter為0**；
- 保存PID/start、barrier、前後bytes/SHA/inode、actual error/cause、callback及lock cleanup。

覆蓋原stage／attempt、await adoption、revision／resume、真`runChild` spawn/onSpawn及F33入口；K3既有proof不能代V caller整合。summary census、無child PID或import失敗後的「0 mutation」均不能抵此證據。

## 四、收件與執行邊界

原Node22結果只收 **21 PASS＋1 job-file setup FAIL**；不得稱job normal已covered，也不得冒Node24。原source-before是seed，不是final execution-before，不能回填。

全部source與tests靜態修齊後，僅由Root在原修輪／整合budget內具名release既定focused及必要原proof；封真final-before、executed、after、delivered同版，保存完整runtime/raw。第一次RED仍停，不自動補碼重跑。

修正只限V五prod／兩existing tests；不改K2/K3、金融尺、其他owner或原assert。**V未接受；原92、43rows/90groups、fullK2/C14/CI、fullS2/native/formal全部held。**
