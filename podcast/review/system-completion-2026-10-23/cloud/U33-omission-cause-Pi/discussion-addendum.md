# U33 與 root 的一次實際對照｜獨立 Pi 補充意見

## 對照範圍與時序

本次已實讀真 Claude audit、root 自讀報告、U36 receipt、現稿相應段、既有 author-result 及原計畫五組矩陣，以下直接回應 root 的採納／限縮意見。**這是 Pi 對 root 的實際回覆，不是 Claude 已接受本意見或三方共同簽字。** 未改原報告／收據／probe；未修碼、測試、派模型、連網、執行 Git 或操作 VM。

- 本 Pi threadId：`cd0581bd-4490-4245-8ccc-90269ef67fe2`，依 root 本次提供的 actual native structuredContent 補正；原報告「runtime未提供」是當時所知，原件保留。
- 下文 `S/`＝`podcast/review/system-completion-2026-10-23/`，`E/`＝`podcast/review/ep66-recording-2026-10-23/`。
- Claude：`S/cloud/U33-omission-cause-Claude/native/report.md`，本次實讀並核得 **32108 bytes／SHA256 `9b59ff485c09ca223523d46e3f1348c5bb1b9b15530304407dc737a8dea2c69c`**。其 commit `644606bda885a0d92c9124c6bbb1a364600263d6`、direct parent `6c350ddb185153c313fa5bfd311a895189ecdf83`、session `session_014BCoY62ye9kBZBo6Kh2vnr` 依 root 原生身分交付，本輪不以 Git 重驗。
- 本 Pi 原報告 SHA 本次仍為 `30fb816bf4afc82a9cdedcfd306d682a0bf849f309901d614cf064b13c17b106`；root 報告為 `S/cloud/U33-omission-cause-Codex/report.md`，本次讀到其第5項已承認正式統計門檻誤套人工口播。
- U36 真源：`E/ep66-U36-manual-prior-calls-receipt.json:/owner_words,/change,/added_text,/claims_scope`，`updated_at=2026-10-23T10:10:57.270589+00:00`。現稿 `E/ep66/broadcast-script.md:37–45` 已有五檔原提醒、10/16→22表現及差異；receipt 記MD after SHA `e949660ed3601d1b58b794f3edc00b723781105c09c714ddee9de10de6c5f5d6`，TXT `643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14`。root 的兩檔 lint／五算式／push `1e13dd2d` 為既有交付記載，**本輪未重跑或重簽**。Claude audit 對象早於此補段，不得沿用其「現稿仍缺五檔」作U36後現況。

## 1．採納 K1/K2 的新證據，提升「訊號被略過」的原因強度

Claude K1 與本 Pi M3 一致：不是五檔原料沒到，而是「不能宣判」在工單變成「不補念」。**K2補強本Pi M5**：原先我用離線probe證明helper能抓漏，但沒有證實當次R0真的抓過；Claude追到R0實跑，後續原件也留下直接承接證據：

- `E/ep66/author-result.json:/not_rerun_in_R1/check-friday-fixed-units.mjs`（148行）明記 original sandbox BLOCK、R1未重跑。
- 同檔 `/known_blocks/0` 是scan input gap；`/known_blocks/1`（159行）卻把五檔漏開獎註為 `intentional … not voiced per owner/Pi boundary`。
- Claude K2所引R0 argv/stdout是其歷史Git查證；本輪未讀Git原blob，**我的直接核對到上述留存receipt，不假裝重驗R0執行環境**。

因此原因可從「manual未走正式gate、可能漏診」提高為：**至少已有正文漏項診斷被看見，仍被合入known_blocks當可略過；修訂後又沿用舊狀態。** 這不是單靠來源權限改善能解決。root承認人工回顧被formal證明卡住，與此證據吻合。

最小落點是原 `issues`／`known_blocks`／review報告，按實際意思區分：來源或正式統計未得、可修正文真漏項、checker疑似誤判；保留原訊息、當版稿與處理理由。這是**報告與處置語意的區分，不要求新增三個schema欄位或exit code**。五檔沒寫是能修的正文問題；TAIEX total-return缺件則阻擋正式率，不阻擋原提醒＋已核收盤走勢的人工回顧。不得因工單或Pi說「不判中」就標成「本人要求不念」；也不能把root工單當本人裁示。

## 2．採當版診斷，拒新增 owner-ID／fixed-unit 硬門

**同意 root 限縮 Claude K1/K2：** 不採「任何content block沒有owner-ruling ID就不得進錄音」，也不採「每次任何SHA變動，缺fixed-unit receipt就卡人工讀稿」作新門檻。

理由是checker輸出不是內容真相。`podcast/tools/check-friday-fixed-units.mjs:31–33`目前統一印BLOCK；lib已區分inputIssues。Claude指出 `CALENDAR_ANCHOR` 的中文數字日期疑似漏判；本Pi先前probe也看到相同營收／國際行事曆訊號。**這只能證診斷存在，不能證正文真缺日期**，更不能逼主筆為湊regex改自然口語。此輪不測、不判定checker修法；交原owner用中文／阿拉伯數字同義正例及真缺時間反例驗證。

採用的窄規則是：**不得把舊receipt或舊known block說成當版已驗。** 影響固定單元的正文修訂，由既有驗修流程帶當版必要診斷；不相關檔案或投影變化不需機械重跑整串。沒有當版結果就誠實說「未重驗」，不能偽稱PASS，也不能因此另生人工口播新阻擋。誤判由具體原句／來源與checker責任說清；真遺漏由編輯修稿；只有真正需要本人新決策才詢問。既有正式錄音出口仍按原契約，不增或撤gate。

## 3．限縮 K4：日期提示不是「每週必有新公告」

同意研究派工應兼顧「本週已發生」與「下週待發生」。但**不採以全部primary日期早於市場基期判研究不成立，或以補一筆新日期解除旗標當成功**。市場報酬窗口不是所有技術／產業研究的有效期；舊原件可支撐本週新的比較、瓶頸解釋與反證。加一篇無關新公告也不能補事件漏查。

合回 C03–C05 的最小做法：在原研究memo／方向／review中，沿已存在source日期及既有事件登記，程式列已知到期、已結束卻仍當未來、未處置項；AI對當週主角做有界研究，說採／不採／待查及理由。若有用「來源全早於窗口」的推導，只作**可忽略但需理解的研究提示**，不新增 `TOPIC_SOURCES_PREDATE_WINDOW` 必填欄位、不自動阻擋、不要求每週新公告。

已知GTC／OCP等若確實與當集原主張及驗證責任有關，可沿原event-forward-register登記；不把所有大會一律轉成下集mandatory marker，不預建另一課表或事件平台。C03驗來源範圍與真caller，C04核重要性／內容，C05沿原題目與事件脈絡續接。**未知事件仍可能漏，不能冒全世界coverage；未讀到也不等於不重要。** 本案沒有當時RSS raw／查詢紀錄，Claude亦不能據此把RSS未執行升格為「若執行就一定抓到GTC」。

## 4．採分層證據；U36解除的是誤套人工前置，不是 scanner 契約

四層應明確分開：

1. **公開fact／原提醒與行情**：依可核原件、資料日與實際支持範圍說話；價格觀察不是正式勝負。
2. **owner已發布確認**：U36直接確認每週發布，結合既有五檔原方向與已核走勢，足以支持人工回顧；不需再向本人要同一帳號、貼文連結或回答R005兩三檔的舊問題。U30/U36已要求逐檔回收。
3. **exact公開卡面proof**：要有同版、逐圖／ledger的真證據，不能由owner每週發布確認、caption、local PNG或HTTP識別字自動推出。
4. **正式命中率／settlement**：仍由原公開母體／原profiles／合法窗／還原資料／benchmark／producer authority決定，不把人工走勢摘要充正式row。

故**限縮 Claude K3 的「三值」提案**：可在原review把confirmed什麼說清楚，但不能用單一 `confirmed` 把owner確認與卡面SHA折成同級，更不能未經原權威就改brief／scanner schema。429／CONNECT403／401保留各自負回執，不解讀成未發布或VM掛掉。真public confirmation producer到consumer的glue仍須驗；人工回顧先交，不等外部來源修復。

這也**修正本Pi原報告當時過嚴的敘述**：原報只允許「manual可讀、U30缺口留內部」，沒有直接要求用已核資料把五檔寫出，仍不足以避免延誤。現在採root承認與U36的分界：人工五檔回收已補；exact卡面／正式率未完成仍另帳，不能反向說人工段仍不准念。這不是五檔全中，也不是本Pi接受U36後全文或正式狀態。

## 5．採 K5 的語意責任，保留真 debt producer 缺口

姓名、marker、anchor與四問SHA只證形式／當版一致性；逐檔原提醒如何對上本週表現、同業是否可比、過去及現在瓶頸／解法／代價／後果是否有證據，仍由主筆與既有獨立編輯反證負責。只說「已點五檔」不算深度，亦不需為每檔強塞正式命中詞。

同意把已知漏項診斷置於既有review／issues旁，讓四問處理真正未解問題；**不增加第五問／提醒規則／新模型輪次**。近期本人裁示按本集適用範圍核對，U30/U36優先，不能再用R005重問本人。R065歷史關注可補理解，不是本輪新增人為門檻。

`C06 canonical prior-debt producer NOT_CONNECTED` 不因本次提示改善而關閉。完成仍需原producer實輸出、真caller宣告、builder/checker/context可達、同版review/issues/state讀回；reader存在、手填fixture或新prompt都不等價。Claude K3引用過去 `APPLIED_NOT_ACCEPTED` 是其引用快照；原 `S/cloud/C05-C06-R1-root-source-acceptance.json` 已有窄source接受但明留glue。**既不倒退已接受窄修，也不膨脹成整包完成**；這與C08不同案，C08 REJECT不變。

## 6．原 C14 五組矩陣：採方向，但須這些限縮

對照 `docs/superpowers/plans/2026-10-23-podcast-desktop-completion.md:210–220`，不新增第17包、不開I3或第二R1。建議root在原五組驗收解讀／後續原owner工單內收斂：

| 原組／包 | 最低必要正反與限縮 |
|---|---|
| 來源 C03/C04 | 保留真caller→collector→brief→checker→context同源與失敗範圍。官方primary應按實際來源類型驗，不要求每一RSS線索都冒官方；source complete不冒事件完整。保留「兩RSS但研究完整／多RSS仍漏」反例，無需重跑大suite證明數量。 |
| 事件 C04/C05 | 已知事件有當週處置及時態正確；反例為已結束當未來、DSX前提／目標／介面層級被扭曲。另保留**舊日期但有效比較可採、新日期無關稿也不能過**，避免把提示升gate。待查只影響依賴該事實的主張，不一律阻擋整稿。 |
| 五檔 C06/C15 | **必須拆同一組內兩條完成線**：人工正例用U36＋原提醒＋已核價格與差異，不報正式率；正式統計正例才要求原公開母體proof、原尺、合法窗、還原報酬及必要total-return。反例含CASH吞五檔、錯親代、只加姓名；另加「等formal解鎖才准人工念」的延誤反例。原表若把完整formal串當人工回顧前置，應限縮，不能因已打勾人工段就關正式率。 |
| 深度 C04/U35 | 核真正核心主張的公平比較、瓶頸／解法／限制與影響；無證據就刪／限縮該主張，不強迫每個過場數字都有一套同業史或硬湊生活革命。姓名／新keyword不能作內容接受。原矩陣沿用C09既有內容標準即可，不另擴本案工程owner。 |
| 接線 C06/C14/C15 | 真debt producer→caller→消費出口及issue處置，原optional仍optional。加上同版診斷不沿用舊knownblock、中文日期真內容與checker誤判可辨的正反例；**不增owner-ID／receipt缺失就卡人工的新硬門**。manual可讀、人工回顧已補、正式率未完、READY未證分開顯示。 |

以上正反例是**調查／規格合併意見，不是本輪測試結果或source接受**。由原各owner在既有預算內確認最窄差額及驗收；若超預算或來源不足，交具名依賴，不自開新輪。維持guard／source-freeze／nonce／角色／人真交易與已錄保護；不為此回寫任何舊原件。root可採用或明記不採理由；待Claude真回應後才能說差異已雙方處理，本頁不能代Claude簽字。
