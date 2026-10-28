# EP58 週五內容與圖卡事故｜2026-09-25

## 本人錄後指出的問題

第二段把國巨／奇鋐香港活動沒有新增展望的事實，仍拉成多段「觀察」。原稿末段其實已把現金排第一、嘉晶排在尼克森前面；問題不是完全沒有排序，而是排序太晚出現，前面逐檔重播上週條件，主持人錄完仍覺得冗長、每檔都只剩觀察。原稿保留為實際錄製版本，不追改。

## 可核對的成因與修復

1. `check-friday-events.mjs` 原先等於要求每件事都播，並把研究帳的四欄依序逐字放進口播。這讓「沒有新公告」也佔篇幅。現已允許 `broadcast:false` 並保留完整研究帳；要播的事件先講結果與更新後看法，不再念研究流程。
2. 互審沒有做「真實聽完這段值不值得播」的編輯判斷。`data/delivery-jobs/ep58/claude-review-2.md` 與 `codex-review-2.md` 聚焦六千張出處、奇鋐 3.64% 的邏輯、查核門檻等，沒有指出三段法說的舊條件占去新錢結論前的大量篇幅；末段有現金排序又讓內容看似過關。已把反例同時接進 `editorial-method.md`、主筆 prompt 與跨模型／同模型互審 prompt：即使末段有「現金第一」，逐檔重播上週查核表仍退稿；先講本週改判證據、現金與最強候選的取捨，其他未變標的壓成一句或留在圖卡／研究包。宏觀風險與載板／液冷／AI 電源的判斷分開，依本人 9/25 錄後裁決。
3. 圖卡流程曾把上一期模板或技術 PASS 當成交付。本期明列三組卡；`每週台股大小事` 與 `上週大小事開獎` 已各出四張，但《下週族群風向》未完成前不得宣稱三組完成。
4. 9/25 休市時，上櫃 company profile 即時端改為 9/25 出表，掃描器要求最後交易日 9/24，故中斷。改由已驗 research brief 的 SHA 指向 9/25 當時取得、內嵌 9/24 資料的 frozen intake；輸出明列 replay，不冒充同日 live。其後 MA20 發現官方 TPEx 日曆少 9/8，已從 EP53 歷史 raw 的 SHA `491d76f0…` 補入累積帳，20 日覆蓋驗證 PASS。
5. 更深的工程錯誤：`run-slot.mjs` 在掃描完成就登記 append-once 選股索引，MA20 與研究主線檢查尚未過；缺口修正後的新掃描因索引舊雜湊而被拒絕。已將登記移到三項檢查之後，並新增 MA20 紅燈不得有索引的反例測試。EP58 既有登記保留原樣，不能私自重簽；本期《下週族群風向》release 維持 BLOCKED，等本人裁定可追溯更正或未發行。

## EP58 反例的實際剪法（供下一集主筆／互審學，不追改錄音）

原稿先分別複述奇鋐第三季毛利率門檻、雙鴻兩檔相對報酬門檻、國巨產品組合門檻，再各說一次香港場沒有新資料。應先合併沒有新增展望的兩場，保留真正改判的相對價格證據：「奇鋐、國巨香港場沒有新的第三季指引，不能因活動本身升級；奇鋐相對雙鴻差距拉大，從主線候選降回觀察。這週新錢我先留現金；嘉晶有公司數字，但四天漲三成多後我不追。」原條件留研究包供回查。這只是錄後編輯示例，不冒充本人錄過或批准的新口播。

## 分開驗收

- 口播：EP58 已錄，原稿不追改；修的是 EP59 起每週五寫稿與驗稿入口。
- 事件圖卡：《每週台股大小事》四張已按本人錄後裁決重建、Codex 跨模型複查與 Claude 當版第二讀通過，並以 release 模式出圖。《上週大小事開獎》原版 Claude 審查 `REJECT`（`.tmp/podcast-ep58-repair/event-review-card-content-claude-result.md`）：三張重播同一奇鋐差距，國巨卡只有「沒新簡報＋漲價＋觀察」。已把國巨／奇鋐／雙鴻分成「漲仍不升級／公司面與同業位階分開／贏家也不追」三種判斷；第二讀再抓出卡④「沒有整層一起漲」和三檔全漲互相矛盾，已改為「各漲各的」。Claude 最終定點覆核 `ACCEPT`，Codex 當版跨模型複查見 `ep58/reviews/event-review-final-20260925.md`；兩組共八張 `check-weekly-taiwan-watch --stage release`、當版 `check-card-qa` PASS，已簽並以 release 模式出圖。原版有關 20.25 個百分點與 9/29 的卡面 QA 斷言已改綁本版結論。這是本機圖卡就緒，不等於已發布或與實錄音檔逐字核對。
- 族群風向：更正後 scanner ①0／②1／③2／④2，MA20 官方日曆檢查 PASS；finalization 與索引仍綁舊 scan，renderer 的 exact-SHA gate 正確擋下，零張公開版。
- 排程：程式測試通過不等於下一次自然排程已實測；下次需核對由排程觸發後的完整 receipt。
- 休市週工程：`hybrid-quadrant-selection` 只有在官方已確認兩市休市、且 scan 的 `market_as_of_date` 等於最後完整交易日時才接受早於週五的 market-pack；`run-slot` 將本輪 Node 絕對路徑傳給 Python scanner 的 immutable verifier，避免 launchd 的 PATH 缺 `node`。單元測試通過不等於本輪舊發行索引已修好。

## 2026-09-25 本人補充裁定與後續接線

- 下週事件卡遇到高美債殖利率、上市外資賣超時，不把載板、液冷、AI 電源一起降級；各產業看自己的法人、股價與公司證據再判斷。事件卡《每週台股大小事》已標「錄後更新」，原錄音不改。
- EP58 起，埋伏格從選股週後第一個 TWSE 交易日開盤計算；2026-09-28(Mon) 休市，故本輪入場日是 2026-09-29(Tue)。政策 v2、發行與結算驗證、研究主線 profile、圖卡產生器的 Q1 時鐘已接線；v1 既有 cohort 保留週一尺。相關 20 項測試 PASS。這只是規則接線，不代表 EP58 Q1 已正式發行。
- `node ep58/下週族群風向/shot.mjs` 仍以 `finalization 未 exact pin sources`、exit 1 擋下。舊版已進 append-once 索引，新 scan 不得無痕重簽；是否做可追溯更正版或標為本期未發行，等本人對已送選項回覆。卡片未出，不能宣稱三組圖卡完成。
- Claude 短範圍唯讀反證確認：舊 A3 cohort cache/index 以 2026-09-25 週為不可覆寫鍵，且 discovery 會用原路徑驗舊 finalization 與 scan；單把新 SHA 寫回同名檔不是更正。Codex 定點複核：A3 cache 有 ep58 一筆、A3 index 有 2026-09-25 一筆；A2 issuance cache/index 無 ep58。Claude 提議更正版另開帳與原版本作廢標記，尚未採用或實作；原掃描 bytes 目前未在 EP58 或本輪暫存找到，不能聲稱可還原。更正設計須另外處理舊路徑不可驗與後續週次 discovery，不得直接鬆綁 append-only gate。
- 回歸範圍要分開報：v2 首交易日與研究主線 profile 的 20 項定點測試 PASS；較廣的 `tools/forecast-contract-qualifiers.test.mjs` 仍紅，臨時 fixture 先缺 `hybrid-quadrant-selection.mjs` import，補足後又碰到 EP50+ 卡面 `card-qa.config.json` 缺件。測試 fixture 未補成綠，試修已撤回；不能把 20 項 PASS 說成整套圖卡測試 PASS。

## 同日後續修復（覆蓋上一項測試狀態，不改歷史紀錄）

`tools/forecast-contract-qualifiers.test.mjs` 的合成資料已補齊相依模組、卡面字型設定與 `frozen-calls.json`，不放寬正式 freeze/check gate；`node --test tools/forecast-contract-qualifiers.test.mjs` 現為 21/21 PASS。該測試也已加入 `npm run test:podcast-runtime`，避免未來只跑固定回歸時漏掉。這只修復測試護欄，不解除 EP58 第三組圖卡的 append-once 索引與 finalization 不一致；圖卡仍維持 BLOCKED。

加入後實跑 `npm run test:podcast-runtime`：567/567 PASS、exit 0。`node tools/run-podcast-card-job.mjs --check` 仍是 exit 1／`REPAIR_REQUIRED`，清楚列出《下週族群風向》缺 HTML 與四張 PNG，另外兩組各四張僅為 `PRESENT_UNVERIFIED`；這是整集圖卡不能宣稱完成的當版收據。

再把事故真正經過的 `run-slot.test.mjs`（MA20 未過不能先登記）及 `strategy-evaluation-loop.test.mjs`（append-once 不可重簽）納入固定回歸，重跑 `npm run test:podcast-runtime` 為 663/663 PASS、exit 0。這讓「掃描先登記、來源還沒驗」與「無痕重簽」都列入下次日常測試，不只寫在文件。

圖卡排程原先只確認掃描／定案檔存在，未核定案 SHA 真正對上 scan、receipt、first-pass。`run-podcast-card-job.mjs` 現已加上 EP58 起的前置核對：四檔齊但內容不符時零模型呼叫、零新增輪次；若四檔尚缺，其他獨立圖卡仍能先做。正負例加入 `run-podcast-card-job.test.mjs`，49/49 PASS。當版唯讀 `node tools/run-podcast-card-job.mjs --check` 明確回 `WAITING_CARD_INPUT`，原因是 `finalization scan_sha256 與 biaotai-scan.json 實際 bytes 不同`。舊兩輪花費與舊索引都不被這項修復抹去。

上述接線後固定回歸 `npm run test:podcast-runtime` 再跑為 665/665 PASS、exit 0；前述 663 是加入本項前的實跑紀錄。

後續查到撕裂來源的第二個入口：已登記 append-once 選股 cohort 之後，`run-slot` 仍容許再次跑 scanner，失敗回復只還原 finalization marker，scan／receipt／first-pass 可能留下新 bytes。現已在 `scan-biaotai` 之前檢查 A2/A3 登記 cache；已登記或無法驗證 cache 時直接停，絕不按檔案時間搶佔或覆蓋。反例測試確認舊三份來源 bytes 原樣保留，定點 55/55 PASS；完整 `test:podcast-runtime` 666/666 PASS，`git diff --check` PASS。這防止下一次同類事故，**不**修復 EP58 舊登記。

Codex × Claude 第二輪互審的接受／反駁與待驗 schema 見 `ep58/reviews/append-only-correction-review-20260925.md`。9/25 台北時間 23:59:59.999 前，EP58 Q1 只能列 `PENDING`，不能提前記漏發或把舊 A3 空格說成研究主線 `CASH`；第三組仍未出圖。舊 finalization SHA 在 A3 cache 有錨，舊 receipt／first-pass 有相符暫存，但舊 scan bytes 未找到，版本更正必須揭露此缺口，不能虛構可重放性。

補上 cache 遺失而 index 仍在的反例：scanner 現同時查兩份 cache 與兩份 index；同週任何一份已登記都拒絕重跑。`run-slot.test.mjs` 56/56 PASS。舊 finalization 另以 exact bytes 複存 `ep58/superseded/selection-finalization-g1.json`，與原檔同為 566 bytes、SHA-256 `768a025e0df38211d3ba6f84b75b4cbcf9cfc5029d2d36629853a0f246170c5f`；這只是保存舊錨，不代表更正 overlay 已生效。

四本帳 guard 更新後，完整 `npm run test:podcast-runtime` 再跑 667/667 PASS、exit 0。仍須以真實排程和 EP58 可公開第三組實際出圖分別驗收，不能把測試通過當成成品完成。

## 22 時後：EP58 可追溯來源更正，公開仍受 Q1 擋住

舊 A3 cohort cache/index 原文未回寫。舊 finalization 566 bytes exact 複本、舊 receipt 416143 bytes、舊 first-pass 的 gzip（523586 bytes，解壓後 SHA 與舊索引一致）放在 `ep58/superseded/`；舊 scan bytes 確實遺失，`selection-source-correction.json` 明列 `scan_bytes_available:false`。current finalization 重簽到當前 scan `8cb1ecc5…`、receipt `503425dc…`、first-pass `f1b83ed6…`，但**不**回寫舊 A3 entry。更正 resolver 要求舊 archive SHA、舊 index/cache、當前 marker/source、兩代實際選取與可計分資格一致，且更正時間早於觀察窗；任一不符就停。`node tools/check-strategy-issuance-registration.mjs` 實跑 `PASS ... a3_a2_cohorts=4`。獨立合成反例驗舊檔漂移、新 SHA 漂移、逾期與無更正直接重簽皆紅。完整 runtime 668/668 PASS。

`ep58/下週族群風向/shot.mjs` 現在在畫卡前另跑唯讀策略登記核對，不能只靠新 marker 自稱合法。已實跑四張 1080 草稿，輸出 `DRAFT_RENDERED_Q1_UNISSUED_RELEASE_BLOCKED`；圖像已逐張人工查看，卡二呈現 EP56 六檔開獎，卡三、四呈現 EP58 當期五檔。這仍非公開成品：Q1 研究 issuance/index 缺件、`frozen-calls` 等三份尚未簽收。`check-card-qa` 在草稿階段因 scope/frozen-calls 缺件 exit 1（正確擋住）；`run-podcast-card-job --check` 是 `REPAIR_REQUIRED`，不是完成。9/25 23:59:59.999 台北前不提前記 `MISSED_ISSUANCE`。

## 2026-09-26(Sat) 跨模型重查：前述修復仍未關閉漏發根因

Claude 唯讀回查當版 runner、EP56／EP58 收據及本機排程（原文暫存於 workspace `.tmp/ep58-correction-review/omission-prevention-claude.md`），結論 `REJECT`：**研究主線 issuance 沒有 writer、owner 或截止前時鐘**。EP56 在 2026-09-18(Fri) 已首次漏發，EP58 是連續第二次；我們先前主要修掃描、圖卡等待及來源誠實，沒有追到上游沒人做正式 STOCK／CASH 決策。`run-podcast-author-job.mjs` 只負責研究與稿，`run-podcast-release-job.mjs` 只檢查 issuance 而不產生它。當天第一筆由排程點名 Q1 缺件的 release 收據到約 21:30 才出現，已太晚支援順利出卡。

Claude 另抓到：EP60 的觀察週 2026-10-09(Fri) 休市，現行 v2 沒有週五休市出場規則；seq 1–4 的四週 review 目前不存在，正常第 5 次發行會被 checker 擋，但再記 `MISSED_ISSUANCE` 卻可能通過。因此不能把「卡片等來源不再花掉最後一輪模型」說成下週發行已修好。本人已收到休市規則的二選一問題；Codex 與 Claude 各自從原始 issuance／settlement 做四週回顧，未形成雙向簽核前不回寫 `index.reviews[]`、不代選新 policy。

本次另修唯讀圖卡狀態與通知：已驗 index／settlement 的漏發週，`--check` 不再沿用「先決來源仍缺」，而回 `REVIEW_REQUIRED` 或缺圖時 `REPAIR_REQUIRED`；只有草稿 4/4 不稱可發布。未登記或 SHA 漂移回 `INPUT_BLOCKED`。通知將 Q1 正式發行缺件交給研究主線 Codex＋Claude，而不是只交週五 release lane；4/4 像素但未驗收會寫成「草稿（未驗收）」。這兩項只是誠實回報，**不是 issuance writer 或午夜後自動補卡**。定點 63/63 測試通過，EP58 現場唯讀 `node tools/run-podcast-card-job.mjs --check` 為 exit 1、`REVIEW_REQUIRED`、`process_settlement:MISSED_ISSUANCE`；本集仍不可宣稱三組圖卡完成。

本機既有十分鐘 production tick 又加了**讀取而不寫入**的研究主線預檢：週五 16:30 起，先查 registry、正式 index、四週 review 及 issuance，再啟動耗時的圖卡／稿件 consumer；缺四週互審就報 `FOUR_WEEK_REVIEW_REQUIRED`，未發行就報 `ISSUANCE_REQUIRED`，負責人標「研究主線（Codex＋Claude）」，不再等 20:30 release 或卡片模型跑完才知道。登記檔存在仍須原策略 checker 驗過才稱 `ISSUED_VERIFIED`；假 review、檔案存在但未登記都有負例。這是提早發現與明確歸責，**仍未建立自動產生研究主張的 writer**，下次自然排程與真人實際回應尚待驗。新預檢 3 例與 tick／通知 2 例均通過，已接入 `test:podcast-runtime`。

再查出單靠 tick 內的預檢仍可能被上一輪長時間持有的 card worker 鎖擋掉，16:30 根本進不了 tick。已在既有 `podcast-card-trigger.sh` **取卡片鎖之前**執行獨立、唯讀的同一預檢並去重通知；真 shell＋Mac OS 鎖測試讓第一輪卡片 writer 持鎖、第二輪仍先跑預檢但沒有第二位卡片 writer，14/14 PASS。這只是確認下一次 launchd 觸發時會先查，不冒稱已驗過下一個週五的自然排程。

又確認 launchd 同一個長時間執行的 job 未必會啟動第二個 instance，因此 shell 前置檢查本身也不是可靠的 16:30 時鐘。另建立獨立 LaunchAgent `com.jiucai.podcast.mainline-preflight`，不拿 card writer lock，每 600 秒及週五 16:30／18:30 各觸發；只讀來源並沿既有通知去重。2026-09-26(Sat) `launchctl bootstrap gui/501` exit 0、`launchctl print` 顯示兩個 calendar trigger 與 600 秒 interval、手動 `kickstart` 後 `runs=1 / last exit code=0`。**這是週六非到期路徑與排程註冊證據，不是下週五正式決策完成證據。**

四週策略 checker 原本只在第 5 週有正式 issuance 時才要求第 1–4 週 review；連續漏發可永遠繞過檢討。現改為第 5 週無論正式發行或 `MISSED_ISSUANCE`／`VOID_*`，都要求前四週已 terminal 結算且有真 review；第五週若已漏發，可如實留 process terminal，之後補簽真回顧才恢復 checker 綠燈，不會為了驗收把漏發改成 CASH。定點負例 21/21 PASS。這一改動也不替本輪憑空產生 review：目前 `index.reviews=[]`，下週前仍須雙方獨立與互審。

Claude 後續反證指出預檢還有兩個 fail-open：真實 registry 若在 10/02 16:30 仍停 `ep58`，原碼回 `NOT_DUE`；第 5 週若以漏發結案，第 6 週也不再提醒第 1–4 週 review。已改成週五到點但 registry 日期／型別不符時 `INPUT_BLOCKED`，並逐個四週區間追未簽 review，不以當前週次模四取零才提醒。兩個反例在 `research-mainline-preflight.test.mjs`，當版定點 5/5 PASS。獨立 LaunchAgent 也改由 `~/Library/LaunchAgents/` 載入，`launchctl print` 讀回來源路徑與週五 16:30／18:30、600 秒觸發；尚未經登出重登入及下週五自然執行驗證。固定回歸 `npm run test:podcast-runtime` 735/735 PASS、exit 0。

跨模型的四週獨立草稿與互審在 workspace `.tmp/ep58-correction-review/`；雙方目前同意正式策略 receipt 應 `REJECT`，不是把 0/1 筆成功率或 10/10 文件評分說成策略已驗證。`node tools/backup-raw.mjs --check` 顯示全庫 1078 份 raw 尚未列入備份收據，其中 EP54 開獎用的 09/14、09/18 TWSE 原檔仍只在本機 gitignored `data/raw/`；正式回顧的重播／出處保障尚未補齊。另沒有研究主線正式發行 writer，Mac 通知只是提醒，不會自行生成 STOCK／CASH 決策。以上維持開放，不能拿 735 個 runtime PASS 取代真實下次交付。

## 2026-09-26(Sat) 圖卡重驗中斷與成本收據補洞

Claude 對 `run-podcast-card-job.mjs` 的 hostile review 連續抓到四條串接反例：已驗收卡片重驗中斷會留下 `CHECKING_INPUT` 並被誤報成從未驗收；中斷回執若丟掉 `attempts`／`model_usage_history`，同日下一輪可能重買模型；來源 A 經合法再審成 B 後若仍把 A 當最後驗收基準，下一次中斷會誤報來源漂移；A 已驗收、B 付費輪在 gate 中斷時，舊回執不能蓋掉 B 輪已花額度與成本。這些是源碼與合成 fixture 的問題，並非 EP58 真實回執發生過。

已在原 runner 保留上一個 verified digest、雙簽路徑、模型輪次與用量歷史；中斷後只重跑 gate，不把 `REVIEW_REQUIRED` 當未製作而再買模型；B 成功後更新最後驗收來源 digest。B 尚未驗收而中斷時仍判來源需重審，不冒稱驗收通過，但保留當輪已花費的次數與用量。新反例放入既有 `run-podcast-card-job.test.mjs`，先實測 A→B 成功後 digest 舊值的負例為紅，再修至綠；同日 gate 中斷、費用讀取與不重買也實跑通過。Claude 最後對「A 已驗收→B 付費輪→gate 中斷，額度與用量不丟」給唯讀 `ACCEPT`，明示自己沒有執行測試；實跑由 Codex 完成。

驗收：`node --test tools/run-podcast-card-job.test.mjs tools/run-podcast-production-tick.test.mjs` 60/60；`npm run test:podcast-runtime` 739/739；`git diff --check` PASS。EP58 真實 `--check` 仍回 `ALREADY_VERIFIED`，三組各 4/4；`data/card-jobs/ep58/latest.json` SHA-256 仍為 `40078c8e0283b1f23024f0f0a180368bf9e4f21a675903a02562871d98d7e85f`，未重簽或改寫。這只證明本機與合成反例，不代表下週自然排程、公開貼文或乾淨檢出已驗收。Card runner／tick 的 import 閉包仍有多個未版控執行依賴；不得把本機 739 PASS 當成 clean checkout PASS。

乾淨檢出風險已做隔離探針：從 `git archive HEAD podcast/tools package.json` 建臨時副本，只覆蓋主筆、圖卡、release、預檢與 checker 的當版 import 閉包（28 個未版控模組＋21 個已追蹤未提交模組），五個入口 `import()` 全部成功；加入當版兩支圖卡／tick 測試及改版的 `tools/episode-types.json` 後，在副本跑 60/60 PASS。少了這份 JSON 時「週三兩組卡」反例會紅，表示光算 JS import 閉包仍不足。臨時副本已清除。這是隔離的**程式連結與合成測試**，沒有證明動態 shell、內容規範、registry、自然 launchd 與 clean checkout 完整可交付；目前同 repo 有 499 個其他 staged 檔，不可為了修 Podcast 而整包提交。

Claude 對使用者質疑的 145 項週五測試做了逐項與 mutation 審計，原文 exact-byte 封存於 [`ep58-friday-test-suite-audit-claude-2026-09-26.md`](ep58-friday-test-suite-audit-claude-2026-09-26.md)。結論是零項可安全直接刪除、八項可保留每列斷言而合併成三項（僅省約 0.06 秒）；優先修的是六處「產品檢查拔掉而測試仍綠」的假護欄。當版已補同一事件重複口播 marker、forward `broadcast:false`、legacy stance、互審順序與角色等負例，不為壓低測試數刪掉邊界案例。2026-09-26(Sat) 重跑 `node --test tools/check-friday-events.test.mjs tools/run-podcast-author-job.test.mjs tools/run-podcast-delivery-job.test.mjs tools/promote-friday-events.test.mjs tools/podcast-friday-drill.test.mjs`：175/175 PASS、0 fail、1.76 秒。這仍只證明定點回歸，不能替代自然排程或 EP58 公開發布驗收。

## 2026-09-26(Sat) 圖卡契約縮水防線

Claude 聚焦反證指出：通知的 `expected_roles` 與圖卡 inventory 都由同一份 episode contract 取得；如果契約本身誤刪 `friday_carousel`，兩者會一起縮小，通知可能錯報完成。圖卡 consumer 現另有獨立、固定的 EP55 起交付底線：週五必須同時有 `friday_carousel`、`weekly_taiwan_watch`、`weekly_event_review`，週三必須有 `weekly_scorecard`、`sector_board`。契約缺任一組時，在計算 inventory 前拋 `CARD_ROLE_CONTRACT_DRIFT`，由 production tick 轉為 `WORKER_ERROR` 警示，不會呼叫模型或發完成通知。合成反例直接改掉週五契約的 `friday_carousel` required role 和 manifest 後，`inspectCardSets` 與正常 worker 均拒絕；子程序存活的 durable receipt 仍保有全角色清單。`node --test tools/run-podcast-card-job.test.mjs tools/podcast-friday-drill.test.mjs`：66/66 PASS、0 fail。這是契約防漏護欄，不等於 EP58 的主線 issuance 或下一輪自然排程已完成。

Claude 定點覆核原文在 workspace `.tmp/sector-card-integrity/contract-tripwire-claude.md`：接受「角色縮水不會假完成」，並指出固定路徑搬成 dynamic、週三缺反例、錯誤通知指向舊 `latest.json` 三項。當版再補 `friday_carousel` 與週三兩卡必須留在 static manifest 的底線；同一表格反例驗週五刪角色、週三刪角色、週五固定卡改動態路徑。production tick 拋錯時的通知直接帶 `CARD_ROLE_CONTRACT_DRIFT`，並明說 `latest.json` 可能是上輪成功；shell 通用警示也改指當輪 log，避免讀舊回執誤會已完成。`node --test tools/run-podcast-card-job.test.mjs tools/run-podcast-production-tick.test.mjs tools/podcast-friday-drill.test.mjs tools/podcast-card-trigger.test.mjs`：78/78 PASS、0 fail。尚未實跑下一個自然排程，通知「本人已讀」也無法由本機 transport 證明。

## 2026-09-26(Sat) 官方休市表來源與獨立排程

研究主線 v2 需要正式 TWSE 休市表，原先只有讀取驗證，沒有原料產生者。新增 `tools/prepare-research-mainline-calendar.mjs`：只在當集週五台北時間 16:30 後從政策釘定的 TWSE OpenAPI 取原始 bytes，驗 MIME、年度、schema 與 SHA；已存在的當集檔只讀驗證，不覆寫。把它接在獨立的 `podcast-mainline-preflight-trigger.sh`，日曆失敗也仍跑主線 preflight，不讓卡片 writer 的長鎖遮住主線；安裝版 LaunchAgent 與 repo plist 一致。9/26 手動 kickstart 的實際結果是 `NOT_DUE`，隨後 EP58 舊案 `TERMINAL_VERIFIED/MISSED_ISSUANCE`；**不是週五自然排程驗證**，也沒有發行 STOCK/CASH。

Claude 定點反證（workspace `.tmp/sector-card-integrity/calendar-producer-claude.md`）實際重放抓出 calendar 與 mainline 共用通知 key，若官方來源失敗會每 10 分鐘交互洗版。已改用獨立 `calendar` lane，並加入雙 lane 第二輪都去重的測試；例外路徑也補專屬通知。當版 `node --test tools/podcast-friday-drill.test.mjs tools/podcast-card-trigger.test.mjs tools/run-research-mainline-job.test.mjs`：34/34 PASS、0 fail；週五內容五檔回歸 175/175 PASS、0 fail、約 1.67 秒。Claude 另外指出跨年週只會 fail closed、不會算錯交易日，但 2026-12-25 前仍需跨年度政策與資料契約；此輪不自行改規則。正式四週 review 未簽、提案與 candidate universe producer 未備，研究主線 writer 故意未接排程；10/09(Fri) 休市的出場裁決仍待本人決定。
