# K3 bounded 診斷：原作者 RED 未重現，source 仍不接受

唯一 supervisor 原 test 在 accepted84ee root 與 unacceptedK3 candidate，使用同一 Node24.13.1／既有 Ajv loader／Python3.12.3，各一次皆 exit0、1/1、0skip。兩份真 supervisor receipt 均 DRAINED/timed_out:true/exit_code124，child.log空、late marker不存在；clock、Python實體binary SHA、原stdout/stderr及清理前fixture全部分列保留。沒有重跑 direct／card 或大suite，setup修正0次。

這不能抹掉作者Node22實際 code1/expected124 RED，也不能判定確為Node版本差。作者只留test stdout，沒有當次child.log、Pythonidentity或supervisorreceipt，可定位的因果材料不足。兩版本機結果相同，僅未支持「候選在本機環境導致本case新regression」。原INCOMPLETE與0採用結論不變。

## 原件與執行界線

先核候選兩source＋12作者raw（含manifest）全部14/nativeblob exact，9 accepted input/caller/fixture和loader exact，candidate八個readonly相關input與baseline相同。前後24pins不變，root84ee／candidate f068 ref不動。

原test `ep64-card-rescue.test.mjs:155–175` 未修改：fixture mkdtemp、producer.lock、python supervisor和child marker皆只在fixture root下；未走正式card entry、Notion、通知或canonical。用每版專屬TMPDIR定位owned fixture，額外observation-only preload在原t.after rmSync前copy到evidence，隨即原rmSync清理。不改任一test assertion/註冊/helper/產品；preload全文與argv保留。capture內lock/receipt只是當次synthetic fixture，非EP64正式原件。兩個wrapper/child pid於讀回均不存在。清理copy不參與PASS判定。

## 10cases 實際對映與缺口

`matrix.json`逐case記line、覆蓋與缺口，10case不等於L/G/B所有子要求完成。L1–L4、G1、G2/G3合併、G4、G5、B1、B2各有實際測試；重點未達如下：

- cleanup groupgone:false/kill無效從未測；fd close在真spawn之後失敗未測；fd開關無洩漏無獨立斷言。
- thenable-after與asyncbookkeeping只斷言error名，沒有保存PID確認清理；async/prethenable也未斷言log0/onSpawn0；rejectingPromise/unhandled事件未覆蓋。
- nonfunction guard缺測；saved thunk僅missing-start案例做microtask/timer，不包含guard保存後throw/abort。正常guard test未斷言exitcode/groupgone；L4清理後只有有限poll沒有assert gone。
- B1/B2確有各自真OS writer、request/ack與drift bytes，onSpawn0/log0，但共用同一種「guard進入前writer已完成」時間窗；B2僅多guardcheck字串且未assert，沒有額外distinct fence窗。沒有落盤hash/orderedclocktranscript，不能稱已封全部source refs/fences；writer的ack等待無deadline，失敗可掛測試。
- 作者REPORT說instrumentation僅open，但L3:49–54實際也mock spawn做同步throw identity；測試本身可用，文案需更正，不能把mock當真spawn。其餘normal/nonzero/timeout皆真OSchild，不能把這項文案差額擴成全部10case無效。

## 兩項靜態 source 缺陷（本次未另動態注入）

S1 `run-child.mjs:44–51`：rejectAfterCleanup await waitGroupGone，但丟棄其布林，false仍無條件reject原error。沒有證明真正groupgone，與「清理完成才terminal」承諾不符。既有G4/G5只覆kill成功，不覆boundedwait false，不能冒已驗cleanup失敗安全。

S2 `:68–77/113`：child在spawn返回後已存在，finally先closeSync，之後才設pgid/掛listeners。若closeSync拋錯，guard分支看見started=true但pgid=null，直接reject、不kill、不wait、尚無error/close listener。這是可追的控制流程缺口，沒有原測試實證；不把它寫成已發生production leak。修正僅guarded起步cleanup，不藉此更改舊no-guard同步throw rejection契約。

## 可續修的兩檔候選（不是新工單、尚未派）

1. `lib/run-child.mjs`：將已產child的PID/生命週期所有權建立在任何後續close/bookkeeping可throw前；新guard失敗依實際child存在進cleanup，不只靠晚設pgid。檢查waitGroupGone真結果，不把超時/仍活冒clean terminal；保原sourcecritical error identity與無guard舊API，不加入K2/helper/shell改動。清理尚未完成時的bounded表示需root/Pi定契約，不能私造已清欄位或吞127。
2. `lib/run-child.test.mjs`：補S1/S2有界故障注入＋真OSchild/最終groupgone觀測，測試finally精確回收自己group；補上述thenable/async bookkeeping PID終局、nonfunction、saved-afterthrow/abort、fdclose/無洩漏、guarded正常結果、B1/B2原orderedbyte/hash/clock與有界writer。新增必要負例但保所有舊assert，修REPORT對mock範圍的敘述。兩source外只追加作者evidence，不動任何caller/Pythonfixture或K2。

本票僅完成bounded診斷；未派Cloud/Pi，未編修產品、未接受source、未做native/fullS2聲明。後續由root據這兩source候選再決定。
