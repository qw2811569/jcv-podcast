# 第一輪調查與主責綜合裁決（歷史）

以下保留第一輪當時範圍，不代表後續互審簽收狀態。第二輪交換、撤回／反駁、修文與最終同版複審請讀`MUTUAL-REVIEW.md`及各輪原件。

2026-10-09。本輪由 Pi 主責調查／整合、Claude Code 與 Codex 透過既有 launcher 分別獨立審查；沒有第四個模型、沒有 Qwen／Gemini API。Pi 與 Codex 屬同模型側，不稱三個獨立模型。

## 原件

- `brief.md`：兩方收到的同一份調查委託。
- `claude-output.json`：Claude 原始 CLI result；`claude-review.md` 為 result 正文提取。
- `codex-review.md`：Codex 真實最後輸出；`codex-run.log` 保留已 redaction 的執行原文。
- `SPEC.md`：主責按查實證據形成的工程提案，不是兩方對此最終文字逐字簽收。

兩方皆正常完成；沒有為趕交付將單方意見冒充對方簽字。

## 共識：採用

1. 正式 VM 單一製作責任＋既有訂閱 CLI＋離線 ASR，不重做萬能 agent。
2. 週四／六錄後鏈有既有工具卻缺排程端到端接線；前集 authority 又是下集必要來源，所以是核心製作依賴，不是可有可無的收尾。
3. T−1 收料與 T−1 模型研究／預寫是兩件事；現有 author 只在錄音日下午窗口跑，必須真正加入 preparation phase。
4. 分離正式 code release 與開發工作樹，保留來源 pin；不能靠解除 manifest 保護容忍製作中任意改 code。
5. 圖卡／delivery 已有平行工作，但共鎖與 delivery 內部串行仍需量測；不能宣稱平行化已解決全部遲錄。
6. EP62 有真實內容問題；同期間比較、相對排序理由、事件帳與稿同版應提早檢查，不取消來源／交易／雙審門檻。
7. 欠件要有工程 owner 與期限，不全部叫主持人救火；手跑、tests、timer active 不算自然營運成功。
8. 訂閱不等於無限，CLI 金額不等於帳單；額外付費必須另驗關閉，不自動改走付費 API。

## 分歧與主責取捨

| 議題 | 兩方提案／反證 | 本規格取捨 |
|---|---|---|
| 錄後起始時刻 | Claude 09:00／13:00等；Codex 07:00起；本人只指定週四／六 | SPEC暫提08:00、有界重查與backlog，明標待本人確認，不宣稱共識時刻 |
| 可錄SLA | Codex提輸入齊45分鐘；Claude先量測時間點 | 暫提90分鐘、60分鐘風險提醒；保留現行完整審稿順序，經真實量測與本人deadline定案 |
| Mac備援 | Claude不當即時備援；Codex列heartbeat備案 | 主方案正式VM；Mac僅替代架構選項，未完成單writer切換不能啟用，不兩機並寫 |
| 程式是否成為全部規範的唯一權威 | Claude提從lane匯出契約 | 不讓程式覆蓋本人裁示／內容權威；只由程式產接線／適用lane投影，canonical規則仍引用原件 |
| 未校ASR到Notion | Claude指出EP61 README禁止直接公開同步；Codex強調Notion不擋下集來源 | 採用分線：ASR可經非產出方合法選作研究；公開閱讀版另守適用審查／授權，預設不自動外送 |
| 產出／選定分離 | Claude指出selectTranscript只驗名字非空 | source已補驗，新增真run identity與review evidence；不將不同名字當身份驗證，也不倒改舊集 |
| ASR自動重試 | Claude最多3次，Codex最多2次 | 首次＋一次重試，共最多2次；來源／身份／drift零盲重試 |
| 正式runner是否另造 | Claude指出既有formal-vm-runtime分支 | source已補查tip624412f；先複審既有候選，不直接合併、不重做相同能力 |
| 延遲歸因精確分鐘數 | Claude重建EP61／EP62多個時間點與變更次數 | 保留於原文；主責只採已驗SOURCE_CHANGED／PIN_MISMATCH與晚窗結構，不把未完整重播的分鐘數當因果定論 |

## MCP 使用與限制

- Pi：native tools實跑 list_projects／index_status／search_graph／trace_path／check_index_coverage，當版 source fallback。
- Claude：review列27 projects、author33/2、delivery44/2、selectTranscript inbound與14 paths coverage；原始CLI為正常result。只有最終result輸出，未另保留每次MCP tool trace，不冒稱有逐呼叫原始證據。
- Codex：review列上述查詢；`codex-run.log` 可核對 `mcp: codebase-memory-mcp/<tool> started/completed`，包含list/index/search/trace/snippet/coverage。開頭曾報工具未出現，後續已實際找到並執行，不採最初不可用說法當最終狀態。

共同使用 `podcast-runtime-review` generation 2026-10-07T14:05:35Z；author/delivery等已變動必須讀source，fast排除檔案不作不存在證明。沒有刷新全repo成功證據，沒有以圖譜代替真實來源。

## 完成界線

本輪完成：查核、兩方真實審查、主責综合規格與分歧、分期工單、負例／自然驗收條件。

本輪未做：合併formal分支、改排程／正式環境、功能實作、修改EP62稿、Notion寫入、音檔下載／轉錄、宣稱下一週自然排程成功。沒有模型額外帳單讀回證據，不宣稱已證實新增費用為零。
