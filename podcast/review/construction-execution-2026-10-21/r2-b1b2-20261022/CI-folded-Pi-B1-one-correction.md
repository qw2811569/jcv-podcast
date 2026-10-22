# folded parser：唯一一次定點修正 Pi B1

Pi已FULLread cb3兩檔及raw，結論REVISE，唯一blocker是本輪closed dialect的no-tab漏了內容內部tab（完整報告SHA c62e07e6027747566ed84e7393d0bdc19f7bd82c9d20d8fe42380b00d61f9ce6）。其餘exactname／順序／M1／五test positives／真CI5 old/new replay均通。Root已在原724候選真正重現：`_folded_plain("          a\tb\n          c\n",8,C)`接受為`a\tb c`，續行`a\n b\tc`也接受；這是實跑不是只猜。

現在使用此包允許的**唯一一次source correction**：
- 只把content收錄條件裡 `line[column] != "\t"` 改為整行不含tab（`"\t" not in line`），其餘邏輯不改；仍保留內部spaces/#/exact命令值，不作normalization。這是Root本輪窄dialect的明確拒收，不宣稱YAML標準本身禁止內容tab。
- 在你新增的 `test_unsupported_folded_shapes_refuse` 補兩個subtest：第一內容行內部tab、續行內部tab，均要求原 `CI_WORKFLOW_FOLDED_DIALECT`。原51案及既有方法body/assertion、其他19test、WF2/M1a4f/19commands/其他5Native/Source28/45+50/FD/baseline全部保持；仍full56cases，不加framework或外部dep。
- 只跑同注入點2反例after、targeted5＋full56一次，保存不同檔名raw/exit/版本不要覆寫任何原件。舊724對這2case接受的Root原件已保留，不重造過去錯誤。若重放真CI5（簡短）也用新檔名，保留之前cb3結果，仍source-only非新同樹CI。
- README只對齊這一個收斂點，原426揭露的missingraw不刪；不再動pin、不操作VM/CI/metadata。把新2檔exact bytes放 `raw/ci-folded-step-name/correction-after/` 或同等**新路徑**，附cb3→correction精確diff與新SHA清單，不覆寫before/after歷史原件。真commit/push回收。

完成就收口；Root/Pi/獨立Claude只審這個差分，之後Root exactapply/repin/freeze完整CI6。不要自行找下一包，不重跑72或其他長suite。你不是獨佔repo，保留其他人檔案。
