# 第六輪：公開來源舊consumer與新job識別

只讀design-only，不改檔／部署／製作／讀憑證／刷新index／再派模型。stdout500–900繁體中文字；不因輪次多強迫接受，真重大缺口仍退稿。

完整subject本目錄spec-input.md，實算SHA=f2825531381e697402ff7e6062d6c3f8eedbf749b7d2d7c61e28490110e38b5b。必互讀../r5/claude-review.md、../r5/codex-review.md；上輪Claude REVISE/BLOCKERS1，Codex ACCEPT，尚未共同簽收。

§12.1／§9修訂：
1. 接受Claude P1-CLAUDE-R5-01：first-install必要第六件root published-audio-source.json，exclusive copy job同bytes／SHA，已有不同版本停止，不覆写。voice的廣告排除、reading projection來源標示與md root引用都有同一份metadata；consumer guard驗其SHA。來源audio仍immutable job，不把公開版當母帶。§9新增voice仍排除廣告與reading/source引用不落空負例。
2. 接受Claude P2：newjob分類不能靠journal有無。parent的v1 selected_by用reserved p3-postrecord/v1:<build-id>:<reviewer-run-id>；只路由不充當身份證明，身份仍真launcher／人工證據。新前綴或畸形前綴缺任一job資料REPAIR_REQUIRED，不fallback legacy；歷史selected_by不追改。新producer人工fallback也標同前綴。
3. 避免bootstrap循環：保留v1 core readback給selector／orphan受控續接，新增consumer helper包core+newjob guard，brief/resolver／自動public sync改用；parent core讀回後補sidecar READY，再consumer最終確認，不向模型提供bypass旗標。consumer不能退回core放行。
4. exact journal review_evidence機器null；真正人工聽校存實際evidence path/hash，和現有人工參數契約一致。

MCP必做index_status→search_graph/trace_path→check_index_coverage→定點source，project podcast-runtime-review、generation2026-10-07T14:05:35Z。scope authority/tier/selection、build-transcript (source/MD/receipt)、voice-lexicon-candidates.py、build-transcript-reading-projection.mjs、build-cowork-brief.mjs。brief changed讀current；fast188排除不作全repo否定。native沒有可同服務cli如實說。

輸出SUBJECT_SHA256、VERDICT=ACCEPT|REVISE、BLOCKERS=數，對新條目及對方最強反證closure、P2若有明列、真MCP工具/generation；REVISE給最小修文。只簽自己，未實作本身不是設計缺口，不稱完美、零帳單已驗或可部署。
