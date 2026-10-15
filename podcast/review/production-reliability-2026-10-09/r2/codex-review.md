SUBJECT_SHA256=c5a388c1e47c83dcc2e786561d3ae4faf1c7452663b41d769b37f2f3d6b9a223
VERDICT=REVISE

這是 design-only 判定。方向成立，但版本、採用與營運續接契約仍不完整，不能僅列「實作時再驗」。以下修法可直接納入規格。

**P0/P1 重大未解項**

1. **P1-01｜§3、§5.2：研究與公開同步仍混成單線。** 正文允許 Notion pending 不擋研究，圖與狀態機卻要求先完成 Notion。替代文字：「AUTHORITY_SELECTED 後分成研究來源與公開閱讀兩線；前者供下集 brief，後者另經審查／授權、同步及讀回。各線獨立記 due_at、retry_at；不得用單一 POSTRECORD_COMPLETE 表示兩線成功。」負例：Notion 待審時，研究可凍結合法來源，公開線仍顯示 pending。

2. **P0-02｜§5.2、R03：版本保護尚無可用 producer／consumer 契約。** `build-transcript.mjs:391–489` 固定覆寫 root 稿、timing 與 receipt；authority 只認一層候選及固定 receipt。替代文字：「R03 同批修改 builder、tiers、authority 與後置 consumer：以版本 digest 命名 root 產物，exclusive 寫入，最後提交完整版本 receipt；候選只取已驗 receipt 的輸出，v1 保留相容。ASR identity 綁音檔、引擎／模型／prompt；build identity 再綁 SRT、工具與所有矯正輸入 digest。NOOP 須重驗完整輸出；矯正變更只重建，不重轉錄。已選定版本不可覆寫。」另須獨立的 run-bound 模型選定證據：現行 `selectTranscript:272–276` 一旦傳 `reviewEvidence` 就升為 `human_reviewed`，不能沿用。負例：新模型、新矯正、自選、半套產物、換名字代簽皆不得破壞舊 authority 或冒充聽校。

3. **P0-03｜§4、R04：T−1 不能只新增 phase 名稱。** author 當版 `443–445` 拒絕非播出日；brief builder `2020–2021` 要求市場 ready，`2172–2182` 禁止已消費研究重綁。替代文字：「preparation 使用獨立 brief／freeze，綁題目交接、preclose、前集 authority、方法快照與真實截點；當日必需市場及週五期末開獎列 deferred、不可消費。錄音日建立帶 preparation parent digest 的新 revision，保留母版並沿用方法版。Friday event pair、研究、稿及簽字在交易 marker／短鎖內完成同版驗證，最後 CAS 採用；失敗保留舊 active 版本並阻止半版消費。」負例：T−1 沒有當日行情仍能預研究，卻不能取得可錄 PASS；事件 pair 修一半、中斷或舊簽字均拒絕採用。`promote-friday-events:180–198` 現行只有保留／拒絕差異，不能當 revision 已完成。

4. **P0-04｜§2.2、R02：未知額外計費仍可能啟動。** 「待確認、不能宣稱零費用」不足以履行 subscription-only。替代文字：「每次 spawn 前驗有效計費設定，拒絕 API key、bearer override、helper、base URL、cloud／gateway 與另計費功能；設定無法解析或 extra usage 狀態未知，一律不啟動模型。各執行端原生登入證據與付費關閉讀回分開保存。」負例：OAuth 正常但 helper 存在、帳號付費狀態未知，模型呼叫數必須為零。本輪未實測此防護。

5. **P1-05｜§8–9：首波 cutover 與完整成功混淆。** 替代文字：「R07 首波僅驗正式單 writer、錄後鏈與相應交付，不宣稱提前製作及完整無聊天營運；R08 必須相依 R04、R05、受控 revision 與營運回覆入口完成後才起算。」既有 formal 候選值得沿用，但其 service 仍是 `TimeoutStartSec=infinity`，不能視為 §7 有限 timeout 已實現。負例：只有 R07 PASS，或 child 未終止，皆不得簽完整驗收／切 writer；回滾須驗 durable receipts 可由舊版安全續接。

6. **P1-06｜§7、§10、R06：owner、回覆與可讀交付尚未閉環。** 替代文字：「服務配置具名值班收件者、承接期限及升級者；durable outbox 以 episode／lane／input digest／status 去重，送達與承接分記。R06 提供本人可用的回覆 adapter，例如既有 Telegram 通知對話，驗本人身份、request_id、episode／版本及防重放後，寫既有 holdings／signoff，不新增逐件審批。通知附可讀狀態、待答問題及內容摘要；Notion 僅由既有程式按指定頁面 scope 寫入。」負例：發送成功無承接、跨集重放、缺回覆、只有 local link，皆不得算營運完成。

**Concede／Refute 與第一輪狀態**

- 對 Claude：接受最強反證「流程加速仍不能消除真實內容退件」，維持双審與真值 gate；反駁「程式成为全部規範權威」，`cowork-workflow.md` 明定本人裁示與方法快照邊界，程式只能投影接線。
- 對 Pi：接受版本 producer、雙線狀態及工單相依反證；第7點「排程空白」不適用此凍結版，§5 已列 08:00、重查間隔及重試上限。時刻可配置；timeout／budget 必須有驗證上界，不能把接線缺口推成本人前提。
- 撤回第一輪 Mac 即時備援、45分鐘承諾及線性 Notion 交接；維持單 writer、release 隔離、有界重試與自然驗收。上述六項仍未解。

**MCP 使用證據**

本輪實跑 native `index_status`、`search_graph`、`trace_path(both, depth=1)`、八路徑 `check_index_coverage`。project=`podcast-runtime-review`，root=`podcast/tools`，generation=`2026-10-07T14:05:35Z`、fast；author 為33 callees／2 callers，selection 為10／1。author、brief builder 是 `metadata_changed`，已讀當版 source；其餘六路徑為 `metadata_match`，關鍵 builder／authority／events／notify 亦讀 source。188檔排除未作不存在證明；formal 分支只讀 `git show`。未刷新索引、改檔、部署、製作、讀憑證或再派模型。