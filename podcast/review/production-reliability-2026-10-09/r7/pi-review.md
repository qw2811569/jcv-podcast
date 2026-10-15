# Pi第七輪同版設計簽收

SUBJECT_SHA256=2e33523da24dec3250527d170c955a98d63110d07b102ed4df0f410f3033cc7f
VERDICT=ACCEPT
BLOCKERS=0
P2=0

完整讀subject與兩方R6原件。三項Claude殘餘均已納入，不把前版簽字外推新SHA。

- P2-a：新job transcript receipt有producer_job stamp、selection有prefix、正式config有pinned cutover episode，任一識別就嚴格驗，不因普通bare CLI或proof資料遺失降級。optional stamp不觸closed selection；現有transcript receipt parser只驗核心欄位，不拒此額外metadata。錯誤訊息與手動作業改parent路徑；真reviewer仍驗lineage，不信標記字串。
- P2-b：有效live SELECTING within timeout回pending但不消費；資料壞／缺、身份錯、timeout reconcile失敗才repair，前段措辭已改同一規則。deadline／ACK升級獨立，不拿pending藏逾時。
- P2-c：全歷史voice corpus對newjob過consumer helper，已知public來源缺／漂移、metadata無可驗binding保守EXCLUDED＋GAP，不重新把廣告當主持人用詞、不改legacy pointer／聽校事實。

維持core bootstrap→sidecar READY→consumer最終讀回，切換集數需真cutover盤點，不把latest當事實。producer／consumer、版本／crash／回滾、cost unknown、值班input及自然驗收均可按R01–R08實作；未解重大設計項與本輪P2均0。

MCP同任務native index_status/search_graph/trace_path(readTranscriptAuthority,inbound2)/check_index_coverage八路徑已完成；generation2026-10-07T14:05:35Z。current source核authority receipt62–78、封閉selection／core返回、brief710–715、voice公開排除、reading metadata及builder音檔限制；brief changed已fallback。fast188排除不證全面性。無新功能測試／staging／正式操作。

這是本人任務範圍的設計簽收，不代表全球無缺陷、永久準時、帳單零新增或正式環境已部署。外部授權、native登入／費用讀回、deadline與操作端及真自然回執仍是獨立必要門檻。
