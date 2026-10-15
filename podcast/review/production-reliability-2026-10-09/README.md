# 正式營運優化方案入口

先讀 [SPEC.md](SPEC.md)，互審交換與同版簽收見 [MUTUAL-REVIEW.md](MUTUAL-REVIEW.md)；[REVIEW.md](REVIEW.md)只記第一輪歷史。這些是本機文件入口，不是使用者可開的網頁，對話交付另貼可閱讀方案。

**結論：** 不新增模型 API，不重做萬能 agent；隔離正式 release，沿用訂閱 CLI與離線 ASR，把週四／六錄後鏈、T−1 準備、失敗責任與自然驗收接完整。

優先實作：
1. 既有需求／通知責任盤點及 subscription-only 防護。
2. 音檔 → ASR → builder → 非產出方權威選定；公開 Notion 閱讀版另守審查門檻。
3. 複審既有 `formal-vm-runtime` 候選，在 staging 驗過後，取得授權才切正式。
4. 提前研究／差分及共享鎖隔離；用至少一次週四、一次週六自然排程與無開發聊天的一集驗收。

規格是提案，不是已上線證據。建議時刻待本人確認；本輪沒有改排程、正式環境或當集稿件。

**互審已完成：** 第八輪Pi／Claude／Codex同版ACCEPT、重大未解項與P2皆0；最終SPEC SHA256為`cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2`。所有交換、退回與修文原件保留`r2/`至`r8/`，不是一次各審完就整合。

本目錄 `evidence-manifest.json` 是本輪結束時觀測到的來源／審查檔案 hashes，不是凍結製作原料、不會改任何 gate 的權威。

以上舊manifest限第一輪快照；最終同版與文件／來源驗證改讀`mutual-evidence-manifest.json`，不混用舊SPEC hash。
