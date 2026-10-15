# Pi第四輪設計簽收

SUBJECT_SHA256=281222a6c984607c3ceffd5d24a9b436f96632c7194da5c0771594a8f22b49ef
VERDICT=ACCEPT
BLOCKERS=0

讀完整subject與兩方R3原件。只簽設計，不簽尚未執行的工單／正式部署。

- 關閉P1-PI-R3-01：root-addressed v1新receipt與candidate receipt分開，mapping及雙SHA由job manifest追；首次authority必covered asr_draft，不以unknown掩蓋錯path。選定schema閉合與legacy bytes保持。
- 關閉P1-PI-R3-02：下載／ASR亦isolated immutable，source audio／SRT／source receipt一併保護；P3新output-root明標需實作，不假定engine已能路由。不同版本不偷換原件。
- 接受Claude的sidecar crash反證：SELECTING期間downstream pending，只對相同SHA／bytes／lineage補記sidecar、不同REPAIR_REQUIRED；voice獨立GAP不重轉錄或回滾。
- 接受Claude8分鐘timeout勘誤，當版source59–61確認；人工計費證據加kind不變成機器保證。
- 接受Codex已撤回必須新增root版本命名，首次相容＋既有版本不寫root的設計足夠；controlled rebind維持另案，不要夾進first-install。
- 維持R04整套revision必要性，僅禁止早升格不足以解當日pair／寫稿改版；但R07首波不冒稱已具此能力。

前輪P0/P1在§12均有producer、consumer、版本／crash、NOOP與驗收要求；§12為前文概述的細化及明示優先解釋，不能回到§5短版直接原地呼叫builder。值班input端是否本人真的可用仍須部署前真驗，不能用設計簽收取代手機／操作端驗收。

本轮native index_status／search_graph／trace_path(selectTranscript,both,depth1)／check_index_coverage八路徑已完成，後續又query listTranscriptCandidates/runPostTranscriptVoice；generation2026-10-07T14:05:35Z。當版source已核authority receipt coverage／selected與human_reviewed、builder source_audio／寫入、post-voice、authorwindow／calls、brief凍結與當日投影、deliverytimeout。first-round evidence所列全部tools SHA本輪重驗無drift；fast排除188檔不證全repo。

沒有新功能測試／staging／正式操作；共用context rev5 PASS。剩余部署授权、主機原生登入／額外付費設定讀回、deadline／提案時刻、本人實際操作端與自然排程證據，都是明列的執行門檻，不是已證實成功。
