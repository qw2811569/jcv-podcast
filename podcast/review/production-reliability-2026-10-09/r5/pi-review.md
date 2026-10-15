# Pi第五輪設計簽收

SUBJECT_SHA256=5b86189aeeb4abe5f46a3b6209c7a2f9cfbbf2f8caed31ce7a739f9da835b8cb
VERDICT=ACCEPT
BLOCKERS=0

接受Codex P1-CODEX-R4-01與Claude第四輪三項P2：上輪我的ACCEPT未涵蓋builder job input，不能外推。新subject完整讀後，§12.1已明定job audio/SRT/source metadata有界輸入、無root fallback、legacy不放寬；新錄後來源缺metadata不產稿，明列public／ad界線。

修正表與episode control封存有效bytes、immutable release／model identity，避免用可變root當正在build的輸入，或合法全局修訂倒灌已選定版本。candidate→root只改output identity、來源仍綁原job；root v1 receipt與sidecar producer lineage對得上。

SELECTING前durable exact參數包含reason／selected_by／null review_evidence，orphan只能重放原操作；newjob consumer每次驗已選定subject及root receipt／coverage，不依legacy弱驗證放過provenance drift，亦不回補歷史v1。§9負例11–12把這些驗收收進同批R03。

沒有未解重大設計反證。仍是工程待辦而非測試PASS；本輪不改code、排程、正式host、EP稿／外部Notion。本人deadline、native登入／費用設定、操作端能用、staging與自然排程均須真實後驗，沒有承諾完美或永久準時。

MCP與source：同任務native index_status/search_graph/trace_path/check_index_coverage，generation2026-10-07T14:05:35Z；authority coverage／orphan、builder音檔限制41–45及public binding338–357、deliverytimeout59–61已讀當版，另已讀voice、author、brief freeze。first-round tools SHA重核無drift；fast188排除不作全面缺功能證明。
