# 需求／抱怨 → 現行接線 → 施工 → 驗收

這是施工索引，不是新的內容／交易／實錄authority。下面是需求**family**，B0每family展開有效子條款／cohort，保留原path/line與最新作用域；不能用family一行宣稱31項逐條都驗完。已查依據見R1兩方原件及source-baseline，direct原話／recorded決議與整理摘要分開。

| ID／需求 | 已知原件入口（repo相對） | producer→consumer與現況 | 工單／必驗 |
|---|---|---|---|
| F01 不要太晚才可錄 | decisions/owner-rulings.jsonl R051取代R048；10/1 feedback第二則 | preclose/delta→author→delivery→Notion；現author16:30/18:30窗，50分鐘工程預算未實測，週三晚到資料可更短 | R04/R05/R06/R08；16:20未ready延後／16:30目標／17:00上限、晚來源、慢卡/ASR/配額耗盡 |
| F02 固定週四／六錄後自動 | 已簽SPEC §5；本輪需求整理，歷史原話由R1分級 | RSS/ASR/builder→authority→下集brief；新薄runner／job guard待實作 | R03；自然兩個weekday、exact item、首六件／orphan／不可改已選版本 |
| F03 主持人不用重講或救工程 | USER-INTENT U01–04；EPISODE-PLAYBOOK §1；已簽SPEC §7/12.4 | registry／流程→bounded input/通知/ACK；工程分類和实际承接仍待補 | R01/R06；兩句意圖、版本漂移、無回覆非無交易、無ACK升級 |
| F04 使用已有能力，不把session限制當產品不能 | USER-INTENT U01/U02；preview/claude-conversation-route-report.md | nativeCLI→Artifact；Linux已實證，標準wrapper guard限制不是能力不存在 | R01/R02/R07；能力／模式／host／credential分層probe，未知不假定 |
| F05 固定三段、集型與前集/同型集 | EPISODE-PLAYBOOK §3–6；ep-planning-checklist.md；editorial-method.md | prior actual與parent Friday→research/thesis/script/gates；不是最近週三替上週五 | R01/R04；wed/fri、缺實錄、錯slot/registry、重複主題 |
| F06 實質研究不是數字流水帳 | editorial-method.md §研究/第一段；review/ep53-full-replay-20260910/user-feedback-research.md；ep58-friday-content-and-card-incident-2026-09-25.md | 官方原件→同層/上下游/替代研究→主筆全文→語義peer；PASS不證深度 | R01/R04/R08；單公司不能推全市場、現金優先仍須取捨、比較與改判點 |
| F07 未來價值與財報口徑 | editorial-method.md未來股價；tools/lib/forward-valuation-contract.mjs | raw/PDF→同期間前瞻與倍數→script/card重算 | R01/R04；缺料降主張、不EPS×4、不把官方分類當結論／虛機率 |
| F08 上市上櫃與週三R059 | INDEX.md coverage LOCK；cowork-workflow.md R059；editorial-method.md第一段 | market projection resolver→brief/writing/recording gate；current source需按cohort | R04；EP≥62 wed air-date/休市/late-start、Friday N/A、來源已綁漂移不能回昨天 |
| F09 週三課綱與研究機會 | cowork-workflow.md；industry-map-roadmap.md；wednesday-artifact.md | curriculum/roadmap/series→research→writer；教材／持倉不互代 | R01/R04；課綱逐月理由、已播真進度、候選未核准；Artifact pending不擋稿 |
| F10 Friday事件／主線／四週開獎 | EPISODE-PLAYBOOK §6；editorial-method.md；ep58/ep60 incident原件 | original pair/index→reveal/forecast/mainline→script/card；流程漏發不是CASH | R01/R04/R06；假研究review、漏發、官方休市、window、receipt兩代撕裂 |
| F11 主筆整份稿與真雙審 | cowork-workflow.md；editorial-method.md §全文四問；10/1決議第4題 | staged/review→Claude第二讀/Codex反證/Claude final→recording gate | R01/R04/R08；改結構重整全章再全稿、自簽不代簽、同SHA、缺review不降級 |
| F12 口吻與最新本人裁示 | voice-lexicon-奎叔.md G/G6；pre-write-transcript-review.md；10/1 R045/R046 | 已綁snapshot/回看前兩集→writer/style/self-review→非產出實錄反證 | R01；31條細目／superseded／記錄非原話；沒有免責口播/時間字数硬上限；不不中途換詞庫 |
| F13 本人交易與公開事實 | EPISODE-PLAYBOOK §7.3；production-guideline；已簽SPEC §12.4 | owner source/signoff→稿→gate；本人新回覆入口待auth/ep/version/CAS證明 | R01/R06；真身分、stale/重放/錯集、已錄已發布不回改，不補造交易 |
| F14 Notion唯一當版與五完成線 | R052；cowork-workflow.md Notion；handoff-gate.md；SPEC §12.4 | podcast sync→remote readback→delivery；三方各自入口，共頁sole writer；transport不證已讀／ACK | R06；當版link可用、作者修改/remote drift、續同步零模型；雙模型修ASR錯字與Notion交付保留，不冒稱人工聽校 |
| F15 圖卡、shorts與獨立交付 | card-format-system.md；short-video-tagging.md；cowork-workflow.md | canonical數字→卡/visual/双簽；音檔→段落時間→shorts | R01/R05/R06；本人既定交付清單不縮，草稿像素≠CARDS_VERIFIED，慢lane不拖稿 |
| F16 Voice學習不能混廣告／AI稿 | voice/pre-write原件；已簽SPEC §12.1；ep52等public metadata | 實錄/provenance→成對分析→lexicon候選；新guard／歷史inventory待作 | R03；無receipt歷史公開集、source drift、EXCLUDED+GAP、ASR不冒稱聽校 |
| F17 不新增模型API／買credits | 已簽SPEC §2/12.3；本輪已知要求摘要 | P2 policy receipt→P3 spawn；完整前檢未實作／帳單未證 | R02；每次有效policy、unknown零spawn、登入/版本改即失效、不換模型fallback |
| F18 環境／pin／原件安全 | AGENTS；shared facts；已簽SPEC §3/12.1 | 明確host/workspace/release→sole writer→immutable job／coreconsumer | R03/R05/R07；不搬OAuth/queue、不刪鎖／追改舊selection、不混formal與dev |
| F19 測試／文件不能代真交付 | ep58 incident；USER-INTENT U03/U04；已簽SPEC §9 | peer/tests→staging→natural receipts；既有runtime tests不代表新功能 | R08；缺結果不能关單、人工補救另帳，四次录前＋周四六各一次自然鏈 |
| F20 原生介面看得懂且能用 | 本輪原生HTML／本人已看到；USER-INTENT U03 | prototype→操作契約；現在DEMO非auth真intake、不曾共同實點 | R01/R06；集/版本/as-of/due/ACK/stale；owner只回答真問題，frontend不授權，Notion真連結 |
| F21 Cowork事後建議／T−1吸收 | decisions/owner-rulings.jsonl R053/R055；R045/R046 | 雲端讀Notion原稿→建議頁→前一天Claude/Code取用→下一集方法/稿的窄採用；非本機ASR替代，接線待查 | R01/R04/R06；週四／六建議與音檔鏈各驗一次；兩集回看、採用原句與來源版本，方法不在消費中變更 |
| F22 Telegram與非技術操作端 | R054；R1 C22 direct_user source（見HISTORY） | production-notify→Telegram手機；真收件／雙向reply/auth需驗，不能要求本人CLI/VSCode逐步催 | R01/R06；HTTP200+ok:true≠手機實收≠ACK；stale/錯集回覆、token不入前端 |
| F23 已播RSS與已發卡片真值 | R056；R1 C21；R059/R061 | RSS exact item→registry/bookkeeping/series covered；圖卡須另一公開來源，不以source檔存在推定 | R01/R03/R06；已播不等實錄才covered，實錄仍供研究/回看；IG實讀/同版簽認、不追改公開事實 |
| F24 當集單次例外不變全域門檻 | R062（ep62 only）與R050 | exact owner授權→當次staged自審／Notion；非雙簽採用、完整gate仍BLOCK | R01/R06；綁ep/bytes/授權scope、狀態另標，不重置額度、不複用往後集 |
| F25 原生週三地圖雲端與可容pending | R057/R058；R055 | 精簡Notion投影→原生同URL更新；選甲允許pending人工修，不承諾自動修所有版本 | R01/R06/R07；immutable候選/intent/unknown對帳、獨立錄音線，不私加常駐重試隊列 |
| F26 VM圖卡與正式觀點資格 | R060/R061 | P3 cards→episode-verdict綁draft/sector SHA→雙簽/gate；data模式只草稿 | R01/R05/R07；不等Mac出卡；EP62起稿改/榜改verdict失效，末次await後重驗 |

## 覆蓋與排除

family包含現行scope，不表示每條已施工。B0將每個子要求狀態設 `mapped_existing`（有真source與consumer）、`mapped_gap`（有工單／負例）、`authority_conflict`（阻受影響batch）、`history_unavailable`（列缺口／影響）。重大要求不得用`out_of_scope`或只引用已簽SPEC跳過；如原始抱怨不可取，仍以有效canonical需求實作，不把summary當原話。

本包沒讀完整claude.ai／手機／全部Codex/Pi歷史；不含無關P4遊戲/課程或P1行情引擎全面重構。跨repo依賴consumer與owner保留，不會藉整頓P3編輯外部checkout。規範失效與舊環境衝突只在新方法版本／新brief forward生效，歷史原件和消費中SHA不能抹掉。
