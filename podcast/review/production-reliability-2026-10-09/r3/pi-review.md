# Pi第三輪自審

SUBJECT_SHA256=cc12deab34c9f3ac8a08698558f1dfba519fc889e13bb20faa6c93033eb484f4
VERDICT=REVISE
BLOCKERS=2

承認主責修文仍有兩個producer契約需補到文字，不能因Codex已ACCEPT就跳過。

1. P1-PI-R3-01：candidate receipt在不同output root生成後，outputs[*].path可能仍指向job子目錄。直接搬同一receipt到ep root會讓authority不認covered產物（當版transcriptReceiptFor/listTranscriptCandidates）。首次升格必須重產root-addressed v1 receipt，其來源identity／產物bytes仍與candidate一致，sidecar綁兩receipt SHA與明確path mapping；不可把候選receipt原樣移作canonical，也不容選定unknown掩蓋缺失。
2. P1-PI-R3-02：已選定root稿未寫，不代表其audio／SRT／published-audio-source不被ASR前步驟間接覆寫。下載與transcribe也須在immutable job root，不能保護builder卻讓前段換掉既有source鏈。新版只產job version；first-install journal納入必要首次source binding，已有不同root來源零覆寫。voice衍生工序需在commit後独立receipt，失敗只補voice、不重轉錄／重build／不改authority。

其餘接受兩方R2反證與§12修法；Codex R3撤回必須新增root命名的主張是合理取捨，最小相容仍能保護第一版。T−1不freeze root、day-ready啟動、controlled pair／brief revision及營運入口不再靠空規範。

MCP本輪native index_status、search_graph、trace_path(selectTranscript,both,depth1)、check_index_coverage八路徑；generation2026-10-07T14:05:35Z。author/delivery/brief changed，不以graph代source；本輪讀authority58–89／247–295、buildersource_audio及輸出段、post-transcript-voice全檔、author窗口與模型計數、brief正式市場／freeze保護；fast188排除仍不證全repo。
