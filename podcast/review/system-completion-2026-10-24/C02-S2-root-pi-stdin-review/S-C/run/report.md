**REJECT_S_C_EXTRA：code未閉合；F42 normal／兩OS proof INCOMPLETE。** 本次僅supplied-text、0工具。以下路徑均在`podcast/tools/`。

1. **語法／實際行為**：`post-close-trigger.test.mjs` regexp已修，完整final確為123/123、0fail/0skip、exit0；原shell測試現已載入並真跑，不只literal保留。legacy RAW_FIRST、重試不覆寫及producer鎖測試成果可保；原117/17/100、R1 16/15/1負件不抹。仍沒有真bound shell→Node writer→reader全鏈；shell fixture未傳context，走legacy writer。

2. **caller/writer/reader語義**：shell改`created`對齊writer，collect失敗／skipped分帳仍有assert，非刪斷言洗綠。直接Node READY→bound reader正例亦真PASS。但`validateWriterPayload`把READY recording限0，shell原允3且可產READY，故合法3出口仍不相容；blocked-release writer仍可收-1而reader拒。preclose時序及各phase/exit/alert未全閉。

3. **checked pair／`check-post-close-witness.mjs`**：`sameRef`逐欄比較修復key順序問題；`publishOne`雙raw重讀、final只改path、雙readback保留。**`validateCurrentPostCloseWitness`驗過`raw`後仍再次readFileSync取`witnessRaw`解析返回**，不是返回已驗bytes；只換parser未修根因。partial/crash/resume、own transaction與cleanup仍缺實作閉合及證據。

4. **required／typed／UTF8**：fatal TextDecoder及合法U+FFFD正反例真PASS。reader新增post-close residue搜尋有進展，仍漏own B且shell仍僅按額外argv選bound，漏flags可Python直寫。context缺失／pair錯配多走非critical `PostCloseWitnessError`；purpose只驗兩enum，未核operation需求range。K原錯未重包可保，不等完整typed/cause傳遞。

5. **children／source-critical**：RAW_FIRST兩處witness check已傳context；collector、promote、slot、reveal、evaluation等仍未傳。`resolve_raw_first_mode`可把source拒絕當first-delivery續跑；直接child、retry及best-effort仍可進FAIL witness／alert／交接收據。`run_or_block`少數grep不能抵typed-first。B有限stage例外不外推C，也不要求Python stage逐fs持brand。

**證據分帳**：五檔before/executed/current完整bytes相等；有actual argv、runtime22及開始UTC。缺獨立after/import closure、PID/ns/結束UTC及本次dev各版raw，不能算dev0或倒填時序。直接writer正例、呼叫前drift與OS鎖測試，不能代每target/phase兩OS barrier→nextPublication0；normal payload/pair、partial/resume/cleanup原件仍缺，外票pending不免責。

本次唯一覆核完成；不授下一修／重跑、不重問批准、不自動採用或整合。K、43/90/92、CI/native/formal全held。