# S-C fixed Node writer：唯一候選傳輸契約

狀態：ROOT_PROPOSAL_FOR_SEMANTIC_REVIEW，尚非API/source接受。只在既有check-post-close-witness.mjs內新增writer分支，仍由post-close-trigger.sh的原producer OS lock／原控制流呼叫，不新增writer模組、服務或泛用任意target。

## 命令與payload

新branch命令選：
```text
node podcast/tools/check-post-close-witness.mjs
  --write-witness post-close|preclose
  --alert 0|1
  --podcast-root ABS
  --calendar-source-episode epN
  --selection-date DATE
  --calendar-source-json JSON
```
payload只從stdin讀一份完整UTF8 JSON raw bytes。shell的原Python片段只序列化原payload到stdout並接Node stdin，不再對canonical mkdir/write/replace；完整stdin先讀完/await完成後才入leaf。禁止payload file任意path、target參數、shell動態程式或JSON當authority。新增flags重複、unknown、缺值/type錯拒；--write-witness與原--check互斥。preclose只允alert0；post-close按原alert0/1分支，不新推斷誰需告警。

原--check／--episode／--podcast-dir與public reader契約保留唯讀；bound check另接既定四source flags核真pair，成功/失敗均不補檔/companion/PIN。未選新branch且真無owned bound evidence才保legacy；新branch或owned residue缺flag/partial不得降級。

## 固定targets與原schema

Node以physical ABS作podcast root，由原registry/operation解析E再exact比context E/own B，date只B.selection_date，不拿stdin的episode:auto當另一E或改原日期門。
- post-close固定targets：`.tmp/post-close/runs/<run_id>.json`、`.tmp/post-close/latest.json`；alert1另`.tmp/post-close/alerts/<run_id>.json`。run_id只原shell `YYYYMMDDTHHMMSSZ-PID`合法segment，不接受slash/dot/escape。
- preclose只有`.tmp/post-close/preclose-latest.json`，絕不寫post-close latest；保post_close_witness_written:false。
- post-close原closed15 keys＝schema_version、run_id、started_at、updated_at、status、phase、exit_code、episode、node_path、node_version、recording_lane_exit_code、release_lane_exit_code、strategy_evaluation_exit_code、message、log_path。schema/episode:auto/exit值均保；writer狀態closed8＝RUNNING、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、PENDING_OFFICIAL_DATA、DEFERRED、SKIPPED、REVIEW_REQUIRED（原block_run exit3），按原各phase/exit/alert實際呼叫，不統一要求exit0。全部早期weekend/runtime/date-window及late catch/retry也列actualeffects，不只happy-path。
- preclose原closed11 keys、schema、same E/ran_on/check時序、collect_disposition及skipped→null都保。writer不替payload補成功或改status。
同一raw可寫多fixedtarget，artifact bytes/SHA按原stdin，不能解析後重排hash；每target own sidecar為actualPayloadPath+'.calendar-source.json'。不在payload內新增source authority。

## stage／fresh／promotion

各target draft pair在自有stage形成；closed7 companion依已定稿wire。在既有Node檔內按mode真檢stage raw pair：post-close採上述closed15/writer closed8及各原phase/exit/alert語意；preclose採closed11及原status/時序/skipped→null，ran_on不強制等B.selection_date。preclose payload.artifact_path仍指intake，companion.artifact_ref則指實際receipt target。原validatePostCloseWitnessValue與current reader繼續只接受兩種ready狀態/原日期退出，不放寬也不拿ready-only reader拒合法RUNNING/terminal。checker/await在最終leaf外；最後fresh重讀checked pair、own B與全部refs，才同步做該fixedtarget既有promotion與readback。各actualphase/target/terminal/catch/resume與每promotion全列effects；不同pair不共用latest companion，不假稱兩rename原子，partial/resume沿原owntransaction/lock，sourceinvalid不得洗回canonical。

原producer OS ownership由shell控制流持有，不把可偽造PID/JSON當lock或新增重入搶鎖；Node每process自己取得真K private handle，不接跨processbrand。RAW_FIRST／consumed delivered/retry必先分類；不得為context/Nodewriter提前讀B、跑resolver或新寫witness，原no-write/collector0/model0保。

## 回傳與失敗

writer成功stdout只輸出機械結果與實際target/pair full refs，不成新authority；原stdin/args/actualruntime/clock/PID與結果保raw。typed source error保原name/code/critical/cause到stderr機械收據並以非零退出；不得重包成普通BUSY/optional。其他schema/IO錯同樣非零且保真cause。
shell對bound writer任何非零直接上拋停止，保完整stderr及child exit；不進block_run/write_witness/||true再寫另一份canonical，不能吞127。原legacy branch既定行為不由此改寫。無Node可用的新bound branch也只能停，不能Python fallback寫canonical。
此契約不聲稱stderr證明human actor、來源lease或兩rename原子；只是既有兩檔間的fixed publication API。

## 有限Done

真shell→真Node writer→原reader正常post-close各target/alert及preclose；每phase/target的雙OS source-drift在下一actual mutation前0write、canonical SHA/bytes/inode/missing態保；RAW_FIRST兩種consumed no-write／C14 literal closure／producer lock原測試不退。可先寫source，正常全鏈資料依A/B/V實件整合，不以fake-node／拒絕或fixture-only冒已驗。0額外金融策略或登入平台。

