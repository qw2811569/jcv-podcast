# 第三輪：修訂後同版複審／簽收

只讀規格審查，禁止改檔／部署／製作job／讀憑證／再派模型。約900–1400繁體中文字，stdout。不要廣搜或重讀整季。

Subject：本目錄`spec-input.md`，先實算SHA256，必須等於cc12deab34c9f3ac8a08698558f1dfba519fc889e13bb20faa6c93033eb484f4。完整读這份規格，§12為新增接線契約，前文圖／state／依賴也已修；design-only，尚未實作或上線。

交換原件：上一層`r2/claude-review.md`、`r2/codex-review.md`、`r2/pi-review.md`。兩方互讀對方第二輪，逐項回應自己與對方P0/P1，不能只看主責摘要。

主責修法：
1. 不採Codex的新增version root檔名方案，而採最小相容：bounded builder candidate；首次root exclusive transaction＋consumer未commit保護；既有authority不寫root，新version只候選、rebind另案。ASR/build cache分開。
2. 不直接改closed v1 selection欄位；run-bound證據在job sidecar，v1首次選定讀回後綁其SHA。機器判定不傳會升human_reviewed的`--review-evidence`；歷史v1不追補。
3. T−1獨立preparation receipt，不碰root freeze/brief/methods/event pair。當日正式handoff比對來源／方法後採用。改ready-driven開始門，不再空等16:30，預算含preparation、總數不增。
4. 接受Claude「收盤前不升格event」但仍需解已升格後寫稿改條件，所以完整R04加入受控pair＋official brief/freeze/manifest revision transaction，保留舊版、consumer PREPARING擋下、commit後同版重審。首波R07不冒稱有此功能。
5. 計費unknown零spawn，policy有效receipt、設定更動失效、遠端設定無法即時偵測的限制明列；本輪review不冒稱已實作零費防護。
6. 研究／公開兩線，Notion不擋研究；公開ASR預設不送。R08需R04/R05/owner-input，首波允許人工但明記，不說無聊天。
7. 具名值班配置、outbox／ACK分開；本人回覆優先有界CLI依現有schema＋nonce／ep／身份，驗本人真的能用；不行則完整R08前完成adapter，沒接通不能簽成功。
8. 明確有限service／child timeouts、單ASR、deadline監控保留資源，clock不重設、模型輪次不重設。設定值是提案，配置授權未完成阻部署，不阻設計清楚。

MCP本輪必做：index_status→對最強殘餘疑點search_graph/trace_path→check_index_coverage，定點source。project podcast-runtime-review，generation2026-10-07T14:05:35Z，author/delivery/build-cowork-brief changed，勿只信graph。已讀source位置：builder437–489、tiers8–41、authority247–295及closed fields、promote-friday-events180–198。不刷新索引。native工具未出現可用codebase-memory-mcp cli，同服務結果要明報。

输出：
SUBJECT_SHA256=<實算>
VERDICT=ACCEPT或REVISE
BLOCKERS=<重大未解項數>
逐項closure：自己的第二輪IDs與對方最強反證，採用／仍反對理由。沒有問題可ACCEPT，但不要說完美或保證可部署。仍REVISE须給可直接替換的最小文字，避免只說「要驗」；不把implementation尚未執行本身當規格缺陷，也不把不清楚的producer／consumer／rollback混成待外部驗。
附真MCP tool及generation；不得代另一方簽字。
