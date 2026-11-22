**裁定：REJECT；存在真產品syntax RED及實質source缺陷，原Done亦INCOMPLETE。**

本次只依訊息原文審查，未使用工具；不授權修碼、重跑或新增修輪。

## 一、真raw的接受界線

- Node22真focused：117 tests／17 PASS／100 FAIL／0 skip。
- `main()`非async卻含`for await`，是**產品Node SyntaxError**，也使原reader CLI失效；不是fixture setup錯。
- shell真raw是line153的Bash `unexpected token ')'`，collector尚未到達。不能稱Python SyntaxError；第二個preclose heredoc錯位目前只有靜態依據。
- 兩個新增bound writer tests均FAIL，未證正常writer或REF_DRIFT guard。
- 17項OTHER_ASSERTION不能全歸因syntax；未提供的失敗block仍未完成歸因。
- 原source-before是seed；after／executed同交付不能補最終執行前pin。

## 二、保留的窄source進展

已加入既有Node檔內的固定writer分支，沒有第三writer模組；post-close closed15／writer closed8含REVIEW_REQUIRED、preclose closed11已列入。payload保stdin raw，targets及完整suffix基本符合設計，每target各呼叫一次K leaf。

原ready reader的兩status validator未被放寬；preclose沒有把ran_on硬等於B.selection_date。這些是source進展，尚無正常執行接受。

## 三、原owner內一次bounded correction map

### 1．先修兩種語法，但不能到此結案

**`check-post-close-witness.mjs:368–393`**

使stdin讀取位於合法async入口，完整讀完及validation後才入leaf；保正確await／錯誤退出，不能改成葉內等待。

**`post-close-trigger.sh:90–169、280–330`**

兩個新shell函式都必須移出原Python heredoc及legacy函式之外；正確配對delimiter，保留原Python atomic publication行為只供合法legacy branch。不能只改第一個`PY`便宣稱preclose也完成。

### 2．`publishOne:133–158`：checked pair尚未成立

目前只驗companion頂層keys；沒有驗nested closed keys、contract、payload triple、B triple、E/date/purpose/generation。final leaf也**沒有重讀stage companion**，而是重新生成另一份。

須在既有Node檔完成：

- checker前固定payload及sidecar兩份raw pins，驗完整closed7語義與同pair關係。
- leaf內重讀**兩份exact checked raw**，再核own B/fullsource及operation條件。
- final companion由已驗內容只改artifact_ref.path；不能用fresh資料重新生成來掩蓋stage companion漂移。
- canonical payload及sidecar均真readback核raw／triple；目前只readback payload。
- stage、promotion、partial、crash/resume及cleanup各自採證。既有partial不得被reader消費，也不能因source拒絕blind restore／重建canonical。
- 不宣稱兩rename原子；較早合法target成功與後一target拒絕分開記錄。

### 3．`validateWriterPayload:87–111`：closed keys不等於stage語義

post-close只完整限制兩種ready的phase／overall exit，其他writer狀態仍缺原caller語義；時間只是非空字串，lane exits亦未對照各原出口。

preclose缺checked_at／ran_on原時序及status與collect/check結果的一致性，例如錯誤check exit仍可搭PRECLOSE_READY。

依**原phase／exit／alert callsites**補mode-specific驗證，不創新門檻、不統一exit0。保preclose skipped→null、intake artifact_path及post_close_witness_written:false；ready reader仍維持原日期／recording限制。

### 4．CLI／operation／bound reader

**`parseCli`、`writeBoundPostCloseWitness`、`validateCurrentPostCloseWitness`**

- 新flags目前可重複覆寫；補重複、缺值、type及ABS physical root檢查。`Number(value)`不能把非字面`0|1`的輸入當合法alert。
- exported writer本身亦須拒未知mode／非法alert，不能只仰賴CLI。
- 原operation依registry／lane選E後再比context；不得以context選集。purpose須過實際operation gate，不只是重述K允許的兩個enum；range沿原需求核驗。
- `--check`目前忽略新context flags，仍只讀legacy payload。bound check須唯讀核payload＋own companion＋immutable B/fullrefs；缺context／partial必拒，不能補檔或用ambient PIN換來源。
- 保原public reader及legacy CLI輸出契約。現在在`POST_CLOSE_WITNESS_BLOCKED`與原message間插入name/code，**會破壞本包仍保留的原stderr assertions**；不能改assert迎合。bound機械錯誤收據另按既定契約保真。

### 5．shell routing／children／typed失敗

`BOUND_WITNESS_WRITER`目前只看額外argv，已有bound residue但漏flags仍可進Python legacy。

在原RAW_FIRST分類之後、真正需要publication時完成required routing；所有bound writer caller都須保原child exit/stderr並直接停止，不能只修`block_run`／`defer_run`兩處。

另外：

- `run_or_block:334–343`仍把所有child非零交`block_run`；typed source拒絕不能先再寫BLOCKED witness。
- 真collector／slot／release等原child ports須傳已封context；不改A/B source，不自造它們的替代port。
- consumed delivered／handoff-retry仍先分類，不能為取得B/context提前resolver、K import故障或writer。
- 原producer OS lock所有權、BUSY不搶不刪、C14 literal closure及retry no-write原assert全部保留。PID／JSON不能替代ownership。
- 新增頂層K依賴是否影響legacy／consumed故障隔離，須用原測試與caller證據確認，不能只憑「分類位置未改」宣告不退。

## 四、必需的normal與A/B雙process證據

**正常：** 真shell→真Node writer→原current reader；展開原RUNNING、兩ready、BLOCKED、PENDING、DEFERRED、SKIPPED、REVIEW_REQUIRED及各實際phase／alert／retry／catch／resume。每run/latest/alert/preclose target交payload、companion、B/G/full refs及publication/readback原件；preclose不得動post-close latest。terminal writer合法，不表示ready reader應接受terminal。

A/B/V實件是全鏈資料依賴，可精確列pending；但不能用此免除已有frozen fixture可做的真writer正常證明。fake-node只算transport。

**負例：** 每原actual target／phase／crash-resume port，A真process在leaf外barrier，B另一真process改bound own ref；A下一實際publication counter=0。保存PID/start、barrier、actual typed error/cause、callback及canonical bytes/SHA/inode或missing態。既有新增測試是**呼叫writer前就漂移**，即使修到PASS，也不能代這組interleaving證明。

另交consumed delivered/retry在baseline/import故障下的brief／staged／witness不變及collector0/model0；producer contention及失敗釋鎖保原測試。

## 五、後續邊界

上述全部靜態修齊後，才由Root在原一次定點修正／整合budget內具名release既定focused及原proof；保首次RED，第一個新RED仍停，不追加probe洗綠。

只改S-C兩source／三existing tests及具名evidence；不改helper、其他owner、金融尺或原assert。缺失before／actual／normal／雙process證據不能metadata回填。

**S-C未接受；K2、原92、43rows/90groups、same-version fullK2/C14/CI及fullS2/native/formal全部held。**
