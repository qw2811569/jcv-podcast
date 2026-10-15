# 第八輪：無receipt的歷史公開集保護

只讀design-only，不改檔／部署／製作／讀憑證／刷新索引／再派模型。stdout400–700繁體中文字。完整本目錄spec-input.md實算SHA=cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2；互讀../r7/claude-review.md與../r7/codex-review.md。

R7兩方ACCEPT/BLOCKERS0，Claude留P2=1：ep52等沒有transcript receipt，root source metadata漏搬／刪除後無public binding可識別，廣告又進voice corpus。主責接受而非將舊簽字外推。

本版只補§9 #14、§12.1末段：R03/cutover實查所有現有published-audio-source.json，真episode/metadata SHA inventory凍進release釘住production config；不挑transcript、不成第二authority、不造歷史receipt。列在inventory即便metadata丢也仍public，缺／drift EXCLUDED+GAP；md同集public-source引用行也保守標記，無metadata／無可驗binding則排除不假報audio身分。新job仍stamp/cutoverguard，不等inventory更新才保護；新public inventory在下次release/config pin合法更新。切換移轉盤點SHA，缺inventory證據不啟正式voice。

父層實查（非完整負向）：ep52/53/57/60 metadata存在、transcript receipt不存在；ep61兩者都有，印证Claude案例。不要將人工想像SHA當部署inventory；該工序須實作與真驗，當前規格簽收不算已搬資料。

MCP必做index_status→search_graph/trace_path→check_index_coverage→定點source，project podcast-runtime-review、generation2026-10-07T14:05:35Z；scope voice-lexicon-candidates.py／lib/post-transcript-voice.mjs／build-transcript-reading-projection.mjs及必要source證據。fast188排除不證全repo。native沒有可同服務cli据实說。

输出SUBJECT_SHA256、VERDICT=ACCEPT|REVISE、BLOCKERS=數、P2=數、該條／對方反證closure、真MCP工具generation。仍可提真功能缺口，不因輪次多強迫ACCEPT；但未實作／未知外部授權、工程細節或美化不是缺producer/consumer契約。只簽自己，不能稱完美／已部署／零帳單已驗。
