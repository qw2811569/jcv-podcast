**尚有兩項必要修正，均在既有兩source內完成，不需第三module。**

### 1．post-close是closed15，不是closed16
以提供的`POST_CLOSE_WITNESS_KEYS`為準，共15欄：schema_version、run_id、started_at、updated_at、status、phase、exit_code、episode、node_path、node_version、recording_lane_exit_code、release_lane_exit_code、strategy_evaluation_exit_code、message、log_path。

請把提案「原closed16」改成「上述原closed15」，不得補造第16欄。preclose原closed11保留；其payload內`artifact_path`仍指intake，**companion.artifact_ref則必指實際receipt target**，不可混用。

### 2．writer enum須closed8，並明確分開stage checker與ready reader
真`block_run`在exit3會產生`REVIEW_REQUIRED`，目前closed7漏列。替換為：

`RUNNING、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、PENDING_OFFICIAL_DATA、DEFERRED、SKIPPED、REVIEW_REQUIRED`。

同時將「既有真內容checker檢查同pair」具體定為：

- 在既有Node檔內按mode驗**stage raw pair**：post-close採closed15及writer closed8，phase／exit／alert維持各原caller語意，不統一要求exit0。
- preclose採原closed11、原status／時序／skipped→null規則；`ran_on`不能強制等於B.selection_date。
- 原`validatePostCloseWitnessValue`與current reader繼續只接受兩種ready狀態及原日期／退出規則，**不為writer放寬reader**。也不能直接用這個ready-only validator拒絕合法RUNNING／terminal出版。

### 其餘契約可採
stdin完整讀取、檢查與await均在final leaf外；每fixed target有自己的draft pair及sidecar，即使payload raw相同也不共用伴檔。最後fresh核同checked bytes、own B及全refs，再作既有同步promotion/readback；不宣稱兩rename原子。

producer真outer OS lock保留；不得以shell預檢後Python replace、JSON brand或PID敘述替代。RAW_FIRST／consumed retry必在context讀B、resolver及writer前分類，各early phase／catch／resume同樣受約束。

bound writer任何nonzero均直接停止，不經`block_run`再寫、不`|| true`、不Python fallback；source原code/cause保真傳遞。stderr只是診斷收據，不是授權。

以上僅語意裁定，未實測、未接受source；Root另行seed／submit release及最終同版驗證仍held。

**INCOMPLETE_S_C_PORT：僅需修正closed15及closed8／mode-specific stage validation兩項。**

