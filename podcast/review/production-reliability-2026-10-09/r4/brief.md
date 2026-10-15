# 第四輪：最後producer細節修補的同版簽收

只讀／design-only，不修改檔／部署／製作job／讀憑證／再派模型／刷新索引。stdout約600–1000繁體中文字。與前輪同範圍，勿重讀整季。

Subject本目錄`spec-input.md`，實算SHA須等於281222a6c984607c3ceffd5d24a9b436f96632c7194da5c0771594a8f22b49ef。
必讀：完整subject、`../r3/claude-review.md`、`../r3/codex-review.md`、`../r3/pi-review.md`。

第三輪兩方ACCEPT，但Pi仍REVISE，沒有將兩方接受外推成共同簽核：
- Pi P1-PI-R3-01：候選receipt outputs job path不能原样搬作root receipt。§12.1已補root-addressed v1新receipt，mapping與雙receipt SHA留job manifest，來源bytes一致，首次authority必認covered asr_draft，unknown不可掩蓋mapping失敗。
- Pi P1-PI-R3-02及Claude P2：下載／ASR所有output也在immutable job root，不落ep一層；既有audio/SRT/source receipt不覆寫。新增P3 output-root契約、不假設engine已支持新flag；source binding亦列journal。
- Claude P2：sidecar續接只在selected SHA/bytes與reviewed subject／lineage一致時補，auto首次SELECTING journal擋downstream直到雙收據一致；不同REPAIR_REQUIRED。voice在commit後獨立衍生GAP／重試，不回滚authority、不重ASR。
- Claude P2：delivery reviewer訂正為現行MODEL_TIMEOUT_MS預設8分鐘（source59–61），不是author prepare20；要調大staging先驗。
- Claude建議：billing evidence_kind區分machine／owner_attested＋原件日期，unknown零spawn，人工證據不當機器保證。
- 頁首改中性提案標示，簽收狀態外列不影響subject bytes。

請互讀對方R3及Pi新反證，確認新增producer consumer路径／recovery沒有反而破壞v1／舊authority。仍可指出其他重大問題，不因標題最後輪就配合接受。未實作本身不是設計blocker，missing契約才是；外部登入／授權仍阻部署，不說已驗。

MCP本輪至少index_status、對最強殘餘疑點search_graph／trace_path、check_index_coverage後讀source。project podcast-runtime-review，generation2026-10-07T14:05:35Z；author/delivery/brief changed；定點scope：build-transcript.mjs、lib/transcript-authority.mjs、lib/transcript-tiers.mjs、lib/post-transcript-voice.mjs、run-podcast-delivery-job.mjs。native不可用可同服務cli，據實分清。不得藉覆蓋排除188檔斷言全repo無功能。

输出：
SUBJECT_SHA256=<實算>
VERDICT=ACCEPT或REVISE
BLOCKERS=<數>
列新增條目的closure與對方／Pi最強反證回應；剩P2明報，若會改字要求同版再簽。REVISE須可直接補入的最小文字。附真MCP操作及generation，不代他人簽字，不稱完美／可部署。
