# Podcast 正式營運規格：獨立審查委託

你是本輪獨立審查方（Claude：內容及流程；Codex：營運可靠性）。只調查、輸出規格建議；禁止修改任何檔案、執行製作 job、部署、重綁來源、刪鎖、再派模型或讀憑證。繁體中文，輸出約 1800–2500 字，stdout。

## 本人本輪要求
不額外花模型 API 費用，已訂閱 GPT 與 Claude。三方檢討整體流程，使用 codebase-memory-mcp，交付可落地規格書。連假仍很晚錄音，同類事故未改善；承諾週四及週六抓音檔轉逐字稿沒有實現；既定節目需求被當臨時加碼，規範與大量程式互相卡住；在開發環境產內容造成接線混亂。不是再加一份空泛流程。

## 環境及界線（已驗，共用 revision 5）
cwd /home/chenkuichen/app/jcv-podcast，host jcv-code-dev，P3 repo；正式 jcv-dev，部署另案授权。本輪無正式操作。Claude auth status = claude.ai / max；Codex login status = ChatGPT。這證明登入方式，不證明額外使用付費關閉或未來配額無限。CLI cost_usd 是用量估價，不能直接稱實際 API 帳單。
三方是 Pi 主責＋Claude Code＋Codex；Pi/Codex 不算三個獨立模型。Qwen 停用，不加 Gemini API。

## MCP 必做
完整讀 /home/chenkuichen/.pi/agent/skills/codebase-memory/SKILL.md。
使用你實際可用的 codebase-memory MCP：list_projects/index_status → search_graph → trace_path（相關函式 both）→ check_index_coverage。交付「MCP 使用證據」列 project、generation、查詢、具體結果、coverage；無 MCP 明報不可用，不冒稱使用。
父方 Verify tier 證據：project podcast-runtime-review，root /home/chenkuichen/app/jcv-podcast/podcast/tools，generation 2026-10-07T14:05:35Z，fast；runAuthorJob（run-podcast-author-job.mjs:373–1071）、runDeliveryJob（run-podcast-delivery-job.mjs:347–941）。runAuthorJob both depth 1：33 callees / 2 callers，包含 deliveryInputs、resolveAuthorWindow、callModel、authorPrepareDigest；不完整信任 graph，因 author/delivery freshness metadata_changed，須讀當版 source。其他七個工具的 metadata_match 不代表無遺漏。fast 排除 188 檔（tests 等）。全 repo jcv-podcast-temp-review 舊 generation 2026-10-07T03:37:38Z；refresh aborted_previous_preserved，不能稱新鮮。不用再次全量索引干擾製作。負向結論必須查 source，不以無 graph 結果說不存在。

## 必讀（有界範圍）
- AGENTS.md、INDEX.md、README.md、.podcast-local.json（只含路由，勿讀 envFile）。
- podcast/INDEX.md、episode-workflow.md、cowork-workflow.md、editorial-method.md、EPISODE-PLAYBOOK.md（辨 current 與 legacy），ep62/cowork/brief.research.json 的 source_policy/required_inputs。
- podcast/tools/run-temporary-vm-lane.mjs、run-podcast-author-job.mjs、run-podcast-delivery-job.mjs、run-podcast-production-tick.mjs；deploy/systemd-user/*timer、*@.service。
- podcast/tools/sync-published-registry.py、transcribe.py、build-transcript.mjs、select-prior-transcript.mjs、lib/transcript-authority.mjs。
- podcast/review/vm-temporary-runtime-2026-10-09.md、ep57-production-latency-repair-2026-09-23.md、ep59-opus-max-three-line-closure-2026-09-30.md。
- podcast/data/author-jobs/ep62/latest.json、delivery-jobs/ep62/latest.json、recording-preflight/ep62/latest.json，以及相關 reviewer 原件（只讀）。
不用讀整季內容、音檔或所有 data/raw，不碰外部 checkout。

## 已查到、仍需 source 複核
1. 臨時 runner 必須 mode=temporary-development-vm、today=temporaryRuntimeDate，enabledLanes 10 項不含音檔/ASR；現行 2026-10-09 啟用 9 項，00:00 expire。不是正式常駐服務。
2. timers author 16:30/18:30＋10 分鐘 tick；Persistent=false；service TimeoutStartSec=infinity，CPUQuota=100%、MemoryHigh=3G。資源與時序是否是瓶頸只能當假說，須留驗法。
3. EP62 author SELF_REVIEWED_DRAFT，delivery REPAIR_REQUIRED（兩輪上限已用），preflight OWNER_INPUT_REQUIRED。這是觀測當版 local state，不證明本人沒錄或通知送達。
4. 既有流程早已分錄前/圖卡/錄後，但 production tick 共用 production lock；審查實际串行，不能在規格裡假裝平行已實現。
5. transcript authority 必須非產出方 exact-byte 選定，asr_draft 合法；研究前缺選定會 BLOCK。既有 rebind 未實作，不能靠改 pointer 自動補救。

## 請依次回答
A. 事故根因表：事實/推論分開；每項 source path，哪些需求原已存在，缺「程式」「接線」「權限」「自然排程驗收」哪一層？不得替本人承認責任或美化未完成。
B. 最小可靠架構：正式 runner＋既有訂閱 CLI worker＋本機 ASR；比較正式 VM 原生登入 vs Mac worker（含 Mac 睡眠），選主方案，列切換必備條件。不搬 OAuth，不走個人 Web UI 自動化，不偷回退 API。P2 live OAuth 未驗收不能當依賴已可用。
C. 如何消除重複規範/卡 gate：需求→producer→消費者→阻擋 lane→通知→自然驗收；不能擅自降級雙審、R059、來源/交易真值。提案與現行行為分開。
D. 週四/六 RSS 精確集號→音檔 SHA→離線 ASR→builder→非產出方選定→Notion（現有程式）→下一集，有限重試、延遲上架、跨集 backlog、同音檔 NOOP、失敗通知與權限；建議時刻標 proposed，原本人未指定時間。
E. T−1 提前研究/預寫＋錄音日必要差分、連假交易日曆、真持倉 input deadline、訂閱限額、差分重審、deadline escalation。給量測 SLA 但不要虛稱本人已批准錄音時間。
F. 分期可實作工單（檔案、owner、相依、驗收、回滾），包括「不用聊天開發也能產一集」及週四/六至少各一次自然執行證據。不另開万能 agent、不建第二份 registry/課表/簽核帳。
G. 最強反證及待本人裁示項，只問真正無法自主決定的；不可把所有缺件都丟本人。
