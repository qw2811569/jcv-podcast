# 第七輪：第六輪殘餘P2同版確認

只讀design-only；不改檔／部署／製作／讀憑證／刷新索引／再派模型。stdout500–800繁體中文字。完整讀本目錄spec-input.md，實算SHA=2e33523da24dec3250527d170c955a98d63110d07b102ed4df0f410f3033cc7f；互讀../r6/claude-review.md、../r6/codex-review.md。

上輪兩方ACCEPT/BLOCKERS0，但Claude留三項P2。主責不把補字外推舊簽字，再修§12.1／§9：
1. P2-a bare CLI可漏prefix：candidate/root transcript receipt加optional producer_job stamp（不動closed selection），consumer見prefix或stamp即strict、兩build-id要相同。production config必填pin postrecordGuardFromEpisode，cutover及後集即使marker遺失也strict；部署盤點不回溯誤套歷史selection，不從latest猜。新候選錯誤訊息／人工流程改指parent，不推bare selector。缺prefix的新job不偷改已選定收據，而是repair。前綴／stamp只路由，實際身份仍trusted receipt。
2. P2-b pending/repair詞矛盾：合法live SELECTING、資料完整、within timeout為PENDING但仍阻消費；壞／缺journal、錯身份、timeout reconcile失敗才repair，兩者均不抑制deadline。前述「缺sidecar一律repair」已直接改成此例外。
3. P2-c voice歷史corpus來源被刪會反向eligible：newjob先consumer guard，已知public歷史集讀既有public binding／已驗source SHA；缺／drift／無法確認原有公開來源EXCLUDED+GAP，不提用詞，metadata無可驗binding保守排除，不重寫legacy authority。§9加入全corpus重跑、marker遺失／普通CLI、live pending三負例。

請對三項與對方最強反證closure，新producer_job receipt兼容、cutover界線及core bootstrap若有真問題仍可退稿；不因輪次多強迫接受。只改這些已知殘餘，無新功能實作；未實作不等於設計缺口。若P2仍有則明列，但勿把未來工程選擇／文字美化冒充缺input/consumer。

MCP至少index_status→search_graph/trace_path→check_index_coverage→定點source；project podcast-runtime-review、generation2026-10-07T14:05:35Z，scope authority/selection/transcript receipt解析、voice public-source gate、brief current authority reader。brief changed需source；fast188排除非全repo證明。不刷新index，native沒有可同服務cli如實說。

输出SUBJECT_SHA256、VERDICT=ACCEPT|REVISE、BLOCKERS=數、P2=數（若有給具體功能影響及最小修文）、closure/MCP工具generation。只簽自己，不稱完美、可部署或零帳單已驗。
