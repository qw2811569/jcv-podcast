**裁定：REJECT_S_A_R1_RED_AND_INCOMPLETE。** 原唯一R1已用；不授補修、重跑、新Cloud或apply。

## 真raw：三FAIL是產品行為回歸，不只是fixture缺件

真Node22：**67 tests／64 PASS／3 FAIL／0 skip，exit1**。

- **60、61**：新增containment無條件套用legacy `--out`，使原成功路徑改為`CALENDAR_SOURCE_OUTPUT_OUTSIDE_ROOT`、exit1。這是source改動造成的相容性回歸，不是原先缺import closure。
- **62**：同一guard先攔截，遮蔽原「full release不得使用recording fallback」的業務拒絕；actual1而非expected2。**未證原金融拒絕路徑仍正確到達**。
- bound輸出須containment，不代表可不分branch改掉既有legacy出口。三FAIL亦沒有證明bound正常或source漂移guard。

## 六修點

### 1．F04 context／operation／range：**OPEN**
`collect-market-pack.mjs:45–145`

有改善：非空candidate range在首個official fetch前交K核驗。

未閉：
- 仍只按flags進bound；new profile／owned B／sidecar residue缺flags可legacy。
- `indexOf`／Boolean／`JSON.parse`仍未拒完整unknown、repeat、missing及nested duplicate keys；root未自驗physical ABS。
- range僅取舊closure過濾後candidate首尾，未完成baseline、fallback、actual sessions需求union及own G／operation purpose驗證；空candidate跳過range核驗仍fetch。
- containment在fetch之後，且造成上述legacy回歸。
- draft／sidecar partial及逐publication證據未閉合。

### 2．F05 checked pair／rollback：**部分改善，OPEN**
`promote-draft.mjs`

已補checker前兩份raw pins、leaf exact reread、nested closed keys、逐欄binding ref比較、final雙readback；final companion只改artifact path。

但：
- checker是否確實讀到這兩份raw仍無採證；checker期間替換、返回前復原的情況不能只靠前後pins排除。
- duplicates、required residue、operation purpose／actual range、path containment仍未完整處理。
- rollback只看final bytes相同及draft不存在，**不足證本transaction ownership**；同bytes foreign replacement仍可能被移走，check後rename亦非no-clobber保證。
- catch未區分typed source錯與ordinary IO，未完成source-valid rollback條件。
- checker失敗雖保更多stderr，仍統一exit1；未保原child exit及完整typed transport。
- partial／catch／resume與sector-board真checker契約未證。

### 3．F06 operation isolation：**source有合理替代，proof未閉**
`collect-editorial-intake.mjs:697–734`

`AsyncLocalStorage.run(calendarContext, …)`取代共享globals；legacy亦明確run null。**不能因未用顯式lexical參數就判ambient錯綁仍存在。**

但未交兩個不同root/E的async operation與legacy交錯證據。required residue仍未實作；main未核actual range／purpose，resume也未持久綁定transaction自己的immutable B。ALS隔離不等於transaction來源身分成立。

### 4．F06 prepared／recovery／每effect：**實質缺陷仍在**
`collect-editorial-intake.mjs:263–412`

- prepared只有payload，沒有prepared checked pair／own B。
- output-existing只檢companion「存在」，不驗raw、triple、B/G/fullrefs，仍可complete或刪prepared。
- recovery先move/link/unlink，再用**本次context**新造companion：可把舊prepared收編到新B。
- commit仍先publish並刪prepared，最後寫sidecar；sidecar失敗留下partial，沒有完整可驗恢復。
- prepare、mkdir、stage、rename、link、cleanup仍未按actual effect完成最後fresh；一層outer leaf不能抵工單要求。
- 無context時上述檢查與sidecar直接略過，owned partial可降legacy。

### 5．三phase／children／parent／builders：**OPEN**
`runNode`只對四個basename附context，是局部接線，不是全部children閉合。

明確port斷點：
- 它會傳四flags給`check-editorial-intake.mjs`，但該檔`parseArgs:35–58`**不接受這些flags**；bound真caller會遇usage拒絕。
- postclose parent own pair／immutable B/G/fullrefs未閉合。
- pack改名、stage relocation與各自sidecar未見完整接線。
- pure builders仍無已驗calendar fact/range輸入；`buildPostcloseDelta`繼續直接使用舊closure來源。

三phase真public caller→commit→真checker正常鏈皆未證。原15:01等literal保留不等於bound日期／來源鏈完成。

### 6．checkers／typed：**OPEN**
`check-market-pack.mjs:28–83`新增companion closed shape及session首尾range，可保留；但仍：
- 無flags略過bound residue；
- JSON duplicates、完整descriptor／root／path檢查不足；
- refs用`JSON.stringify`比較，誤把key順序當語義；
- purpose只是等於B值，未證operation適用與完整session需求。

`check-editorial-intake.mjs`維持原JSON-only reader，沒有own companion／B/G核驗。

`runNode:95–123`則把**所有**bound child失敗改成`CHILD_PROCESS_FAILED critical=true`：普通業務失敗被錯標，真source error的name/code/cause也未保真。最後CLI又只印message、統一exit1；不是完整typed傳遞。

## 證據界線

- 十檔hash一致可支持版本一致；`source-before`無時間／順序原件，**不能由hash相同證明真正pre-run封版**，亦不據此指控偽造。
- 唯一test改動只是補舊stub promote fixture的readonly imports；沒有新增bound normal或雙OS cases。該stub PASS只收舊transport。
- 五groups census是`PARTIAL_STATIC`，不是actual effects、barrier或counter收據。
- 真collector→dual-market checker→promote、三phase正常鏈、prepared recovery matrix、兩OS interleaving及cleanup前原件均未證；不能metadata回填。

**S-A source未接受。64個PASS不擴正常鏈接受；原92、43rows/90groups、fullK2/C14、整合CI及S2/native/formal全部held。**