SUBJECT_SHA256=281222a6c984607c3ceffd5d24a9b436f96632c7194da5c0771594a8f22b49ef
VERDICT=REVISE
BLOCKERS=1

完整讀過 subject 與三份 R3 原件，結束前重算 SHA 一致。本輪只代表 Codex 的 design-only 判定。

新增條目的 closure：

- **Pi P1-PI-R3-01 關閉。** §12.1 明定重產 root-addressed v1 receipt、保留 candidate receipt、mapping 與雙 receipt SHA；首次候選必須是 covered `asr_draft`，不能用 `unknown` 掩蓋轉接失敗。符合 authority 以 path＋SHA 判 coverage 的 consumer。
- **Pi P1-PI-R3-02 的寫入保護已補齊。** 下載、ASR 與 builder 全部隔離到 immutable job root，首次 source binding 納入 journal，已有不同來源禁止覆寫；但 builder 如何讀這套新來源仍缺契約，見下項。
- **Claude 三項 P2 已關閉。** ASR 不落 ep 第一層；sidecar 續接須核 selected SHA／bytes、subject 與 lineage，SELECTING 期間阻 downstream；voice 在 commit 後獨立補跑，GAP 不倒退 authority。delivery 預設也已訂正為 source 的 8 分鐘。
- **接受 Claude 的固定檔名反證及 R3 Codex 的撤回。** 保留首次 canonical 命名、v1 閉合欄位與歷史免追補，可避免新增保護反而破壞舊 authority。billing 的 machine／owner_attested 區分亦已明列。

**P1-CODEX-R4-01：job 來源尚未接到 builder 的輸入契約。** §12.1 明寫 bounded output 與 transcribe output-root，卻未明定 builder 接受 job 音檔及 job provenance。[builder:43](/home/chenkuichen/app/jcv-podcast/podcast/tools/build-transcript.mjs:43) 目前拒絕 ep 目錄外的 `--audio`；314–355 又固定讀 root `published-audio-source.json`，並要求它與 CLI 音檔 path／SHA 一致。因此只改輸出位置仍會拒絕新 job，或讀到舊公開來源。這是缺少 consumer 契約，不是以尚未實作退稿。

可直接補入 §12.1 的最小文字：

> 新job builder新增有界輸入契約，顯式讀取parent manifest綁定的job音檔、SRT及published-audio-source；逐項驗episode、path／SHA／bytes及廣告／公開來源界線，不回退讀root舊來源。job音檔限於核准job root，禁止symlink／越界；legacy入口維持原驗證。candidate及首次root receipt均保留這些來源identity。負例涵蓋首次無root source、已有不同root source、job binding漂移，且舊authority／來源bytes不變。

剩餘 P2＝0；上述補字會改 SHA，須再簽同版。

本輪實跑 **native MCP**：`index_status`、兩次 `search_graph`、`trace_path(selectTranscript／runPostTranscriptVoice,both,depth=1)`、五路徑 `check_index_coverage` 後讀 source。project=`podcast-runtime-review`，generation=`2026-10-07T14:05:35Z`；delivery metadata_changed，已讀當版。188 檔排除不支持全 repo 否定結論。未改檔、刷新索引、派模型或執行 job；外部登入／授權仍阻部署，不代他方簽字。