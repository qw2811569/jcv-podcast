# EP60 第二輪 ASR 校對提案交接

- 在做什麼：只交付誤聽修正提案與隔離驗證；本輪完成，不代表全篇人工聽校或 Notion 同步。
- 本人裁示：本次 brief「只寫提案，不改共用檔」；保留主持人口誤、口頭禪與數字。沒有另外編造裁示編號。
- 已定案：`proposed-fixes.json` 有17條新增提案、35句 needs_listening、11項保留決定；每條原字串均命中現存原始 SRT。`fix-evidence.json` 留逐條原件與理由，`changed-cues.json` 留18個改動cue的前後文。
- 原料落差：指定 large-v3 SRT 及兩個播前稿候選不存在。現存正式逐字稿、timing與gap recovery同指向 `ep60/published-audio/ep60-firstory.mlx-turbo.srt`，SHA256 `74008e751718c1d82120fd83dc9f840f361053a075b8e1751d58427d4d90786a`；未冒稱驗過不存在的來源。
- 音檔：從唯讀保留工作樹取雜湊相符音檔到 sandbox，SHA256 `e4de090c95e0f8810fd68967a498ecf3ae859a17c97b10d17f5d611fac77422c`，只為既有gap recovery的原音檔gate；未重新ASR，也未人工聽校。
- 驗證：基線markdown與閱讀投影等於正式檔exact bytes。原建置器與投影的副本／check均成功；550句、時間順序、既有11句gap與2處replacement不變。所有實際數字保留；04:43的8指改為三把尺是有本集重複IP證據的例外。35句待回聽保持原樣。222個正式輸入與EP60檔案SHA未變；詳見 `validation.json`。
- 額外限制：錄後詞库候選因缺播前稿留GAP；投影0支已驗短影音。這兩項不代稱已完成，建置／投影PASS只指此次文字提案驗證。
- 未完待辦：本人或原製作主責回聽 needs_listening，尤其起餐老餅、Marshure三處、讀耳朵、數字及既有辨識不清段落。
- 下一步：審閱提案與逐句diff；有明確後續派工再由原主責採用共用修正表並同步。不在本輪改表、改正式集數檔、寫Notion、commit或刪鎖。
- 所有本輪產出均留在本P3 `data/transcript-proofread/ep60/`，未修改外部checkout。
