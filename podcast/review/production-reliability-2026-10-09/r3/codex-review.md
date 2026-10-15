SUBJECT_SHA256=cc12deab34c9f3ac8a08698558f1dfba519fc889e13bb20faa6c93033eb484f4
VERDICT=ACCEPT
BLOCKERS=0

完整讀過本版規格及 Claude／Codex／Pi 第二輪原件；結束前重算 SHA 仍相同。以下只簽 Codex 的設計判定，不代另一方簽字。§12 已把重大缺口補成可實作契約，尚未執行實作本身不構成本輪 blocker。

1. **P1-01 關閉；接受 Claude P1-D、Pi P1-PI-01。** 圖與狀態機已拆研究來源、公開閱讀兩線。合法 authority 可供下集，公開版另經審查、授權及讀回；Notion pending 不倒灌研究。未校 ASR 預設不外送，公開閱讀版修正也不得無聲替換研究 authority，原先正文與圖不一致已解。

2. **P0-02 關閉；接受 Claude P0-A、Pi P1-PI-02 的反證。** source 確認 builder 原地寫 root、authority 只認第一層且 v1 欄位閉合。我撤回新增 version root 檔名的必要性：bounded candidate、首次 exclusive transaction、receipt 最後寫與未 commit consumer 保護，已能維持最小相容。既有 authority 零 root 覆寫，新版僅留候選；ASR／build cache 分開。run-bound 證據放 sidecar，首次選定讀回後綁收據 SHA，不追補歷史；模型判定禁止使用會升格 human_reviewed 的參數。

3. **P0-03 關閉；接受 Claude P0-B／P1-C、Pi P1-PI-03。** preparation 不碰正式 brief、freeze、方法快照及事件 pair；當日採用須比較來源與方法，再完成正式交接。開始門改為 ready-driven，preparation 納入每集總預算。接受 Claude「收盤前不升格」作首波限制；仍維持已升格後寫稿修訂需要 transaction，因前者無法解決後者。完整 R04 現已規定整套 brief／freeze／manifest 與 pair 同版切換、舊版封存、PREPARING 阻讀及整套恢復，沒有把人工刪檔當 revision。

4. **P0-04 關閉；接受 Claude P1-G、Pi P1-PI-05。** unknown／衝突零 spawn，放行 receipt 綁主機登入、設定 digest、政策版與有效期，設定或版本改變即失效。遠端付費設定無法即時偵測的限制已明列；本輪訂閱登入不能證明新增帳單為零。這是待實作防護，規格未冒稱已有機械保證。

5. **P1-05 關閉；接受 Claude P1-E／P1-H、Pi P1-PI-04。** R07 只承諾常駐、單 writer 與錄後研究來源；完整 R08 另須 R04／R05／R06、revision 及 owner-input。有限 service／child timeout、單 ASR、監控保留資源均已列明，重啟不得重設輪次或 deadline。接受 Pi 的雙時鐘反證：缺來源仍可能逾固定期限，90 分鐘只是驗收目標。配置授權待完成阻部署，不再被拿來遮蔽架構缺口。

6. **P1-06 關閉；接受 Claude P1-F、Pi P1-PI-06。** 值班配置必須有實際收件及承接入口，transport 與 ACK 分記。本人回覆沿既有 schema，驗身份、ep、nonce、期限及輸入 SHA；部署前驗本人確實能用。不能使用 CLI 時，完整 R08 前須完成同 parser adapter；首波人工轉錄明記介入，不能簽成無聊天成功。規格外送與節目頁同步 scope 也已分清。

本輪實跑同服務 **`codebase-memory-mcp cli`**，未出現 native MCP 工具：依序 `index_status`、`search_graph`、`trace_path(both, depth=1)`、九路徑 `check_index_coverage`。project=`podcast-runtime-review`，generation=`2026-10-07T14:05:35Z`。追查 authority 與 Friday promotion；author／delivery／brief builder 為 metadata_changed，已讀當版 source，其餘關鍵 builder／tiers／authority／pair 亦定點核對。fast 排除 188 檔，不作全面不存在證明。未刷新索引、改檔、部署、製作 job、讀憑證或再派模型。

