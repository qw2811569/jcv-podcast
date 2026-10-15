SUBJECT_SHA256=5b86189aeeb4abe5f46a3b6209c7a2f9cfbbf2f8caed31ce7a739f9da835b8cb
VERDICT=ACCEPT
BLOCKERS=0

已完整讀取 subject 與 R4 雙方原文，前後實算 SHA 相同。以下只代表 Codex 對本版的設計判定。

- **P1-CODEX-R4-01／Claude P2-1 關閉。** §12.1 明定新入口讀同 job 的 audio、SRT 與公開來源 metadata，驗集數、路徑、SHA、bytes及廣告界線；缺件零產稿，不回退 root。這直接處理現行 builder 的 ep-dir 音檔限制與固定 root source 讀入。legacy 保留原驗證，新入口限定核准 job root，兩者沒有互相放寬。
- **root receipt 轉接閉合。** candidate receipt 保留，新 root receipt 只轉換 outputs 路徑，實際來源仍指向 job 原件；mapping、兩份 receipt SHA 與 build-id 同時綁定。符合 authority 74–83 以 path＋SHA 判 coverage 的行為，不能把搬過去的錯路徑收據當作 covered，也不能選 unknown 避開失敗。
- **snapshot 補強成立。** 有效修正表與 episode controls 封存 bytes，記原路徑至 snapshot 的對照；builder 消費快照，工具與模型另綁不可變 manifest。因此合法更新全局 fixes 不會使舊版誤紅；原 job 音檔、SRT及產物仍須驗完整，沒有以歷史免追補放過新來源漂移。
- **Claude P2-2 關閉。** selection CLI 前 durable journal 保存完整原參數，包括 reason、selected_by、null review_evidence及 subject／lineage。這對應 authority 247–261 的同操作 orphan 續接限制。pointer 已落、sidecar 未完成時只能核對後補記，不能重新叫模型或改寫理由；未完成仍擋 downstream。
- **Claude P2-3 關閉。** 新 job 每次供下集 brief 消費均驗 manifest、sidecar、selection及 root receipt 的綁定 hash與 coverage，§9 負例11–12涵蓋錯 path及選定後 receipt 損毀。接受 Claude 最強反證：legacy readAuthority 確實不重驗 provenance；本版以新 job guard補足，保留封閉 v1與歷史免追補，不擅改聽校真值。

殘餘 P2＝0，本輪不要求改字。尚未實作屬後續工單驗收，不據此退稿。

實跑 native MCP：`index_status`、`search_graph`、`trace_path(selectTranscript,both,depth=1)`、`check_index_coverage`，再定點讀 source。project=`podcast-runtime-review`，generation=`2026-10-07T14:05:35Z`；三個核心路徑 metadata_match，author／delivery metadata_changed已讀當版。188檔排除不支持全 repo 否定。

全程只讀，未改檔、刷新 index、讀憑證、再派模型或部署；不代 Claude／Pi簽收，也不宣稱登入、製作或正式運行已成功。

