**裁定：REJECT；X兩產品source未閉合，25最低groups的proof INCOMPLETE。** 以下僅原2prod／2tests修正map；原R1須Root另授，不授施工、重跑或外送。

## 一、F24：真spawn後同步bookkeeping會nested leaf

**`run-podcast-delivery-job.mjs:524起`**

`startGuard→sourceEffect(start)`內，K3的start同步呼叫onSpawn；onSpawn再呼叫`sourceEffect(atomic)`，重取同source leaf。結果可能是**child已spawn，PID持久化遭BUSY／重入拒絕**，不是spawn0。

須由同一次leaf完成真start與同步PID記帳，onSpawn不得另取leaf；等待在外，K3 cleanup／cause原樣保留。

## 二、F23／F25：部分persist已守，但stage與canonical adoption仍漏

**delivery `421、561–607、adoptDelivery:179–190、880／917附近`**

- job／round目錄、snapshot copies、closeRound原文封存仍直接寫，未展開各stage／budget／history effects。
- `adoptDelivery`仍直接逐檔atomic，兩處caller都未接source；public export也可直接呼叫。**Notion await後漂移，canonical adoption仍可能發生**，不能靠後續receipt leaf補救。
- pending receipt、delivery receipt、DELIVERED的persist有局部接線，但缺own checked pair、closed7及partial/readback。

須在原outer ownership內守各actual群，保已合法費用／effects，不refund或重買。

## 三、F26：RPC initiation方向成立，catch仍違約

**`guardNotionClient`新增段、`746起、912起、956–993`**

這裡**不是leaf回傳Promise**：callback只同步指定`pending`，回傳undefined；原stdio client在第一個await前寫stdin，Promise由外層await。兩個save雖宣告async，atomic/persist亦同步執行、Promise在外等待。這些不能只因async字樣判錯。

但：
- recordable catch把source-critical轉`NOTION_FAILED`後persist；outer catch再分類、persist／note。
- 若source已恢復，這些business寫入可能成功；若仍漂移，新拒絕亦可能遮掉原error/cause。
- finally reconcile可能再產effects。

須先辨source-critical／K3 cleanup原物件上拋；逐search/read/create/update/每append、resume及每response-save採證。保先前合法Notion效果，不fork／retry洗回。驗證只用同步initiation fidelity相同的零外網transport。

## 四、共同context／typed與immutable來源未閉合

**delivery新增source段、CLI；web `webCalendarFence`**

- delivery未核B.selection_date、operation purpose及actual demand union；CLI比registry日期不能代B核驗。
- CLI漏duplicate、缺值型態與physical ABS；JSON.parse覆寫duplicate後才驗shape。
- delivery用JSON.stringify比較ref；web的`exactKeys`要求key順序，會錯拒合法重排descriptor。
- 新context拒絕多為普通Error／`WebSessionError`，不是既定typed critical。
- 兩者依ambient PIN選B，既consumed／reservation resume未見持久綁自己的immutable B/G；不能以目前PIN收編舊intent。
- required判定還須涵蓋owned artifact／sidecar partial，不只binding PIN家族；early unavailable不能冒來源已驗。

補原API邊界，不新增authority／schema。

## 五、F27–F30：web部分接線可保，分群與歷史來源仍缺

**`podcast-web-session.mjs:523–546、1020–1077`**

可保：packet逐blob與manifest、reservation、NOOP/race/final journal已分別包同步leaf；原authority、exact-parent、r0/r1 cap及API值未被改成成功journal名稱。

未閉：
- `writeRevisionContext`一次leaf涵蓋context blobs與context JSON；原F28兩群未分開。
- `completeRevision`一次leaf涵蓋raw／derived、receipt及fault boundaries；F30 receipt獨立commit前沒有再次fresh。
- packet來源bytes在leaf外讀核，最後採用未重核同checked來源關係；各target closed7、partial/readback證據未交。
- readLineage／cutover只驗原lineage資料，未核bound own來源；resume亦未證使用reservation自己的B，而非目前PIN。

須保原winner／loser／NOOP及已耗cap，不因source拒絕另開counter；canonical consumer仍為false，不增加cutover授權。

## 證據界線

4 blobs只證交付版。兩新增tests只驗「未綁集數塞descriptor」拒絕，不能證bound正常、call/save序列、spawn或25群雙OS。

dev/final raw、before/executed/after、normal、PID/barrier/counters、target bytes/SHA/inode、companion/readback及cleanup均未回；**不據此推未跑，也不以READY／static pins補證。**

schedule／Drive／prewrite grant不屬X；原legacy、金融與時間門不放寬。X source、25群及92／43／90/fullK2/C14/CI/native/formal全部held。