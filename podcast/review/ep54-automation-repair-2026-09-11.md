# EP54 事故：下一週自動化修復驗收

事故日：2026-09-11(Fri)。適用下一週 2026-09-16(Wed) EP55、2026-09-18(Fri) EP56 及後續正常週三／五。

## 為何上次試跑過，正式執行仍出錯

先前分開測了抓資料、交接與出圖，沒有把「新一期如何開始、官方回應讀到一半、已交出的來源會不會被另一個排程覆寫、全部圖卡由誰啟動」放在同一條驗收範圍。結果有四個實際缺口：

1. registry 停在 EP54，缺少真正定時入口呼叫既有 rollover。下週二若沿用舊 active，下一集原料不會自然開始。
2. 週五只有 15:30／17:30，最後一次暫時失敗就沒有重試；財務 OpenAPI 的整段 body 讀取另有未設期限的路徑。
3. raw-first 已正確讓研究不等出圖，卻缺獨立圖卡 consumer。三組列在契約裡，不代表會有程式啟動產製。
4. 舊 17:15 refresh 仍可覆寫 Cowork 已讀行情；EP53 實際已播但系列進度仍 prepared，會阻擋下一週。

MOPS 307、PDF 原件交付、Friday 事件檔升格的早先修復，見 [當日恢復紀錄](ep54-postclose-recovery-2026-09-11.md)。本輪不改 EP54 稿件、標題、既有圖卡或本人交易。

## 已改並安裝

| 層次 | 現在的行為 |
|---|---|
| 下集初始化 | `ensure-production-episode.mjs` 在原 trigger 的 OS lock 內先執行；只建立緊接的週三／五，重跑不改 bytes，不把前集假標 published。漏週、日期矛盾、已有未登記目錄均明確停止。 |
| 供料排程 | 週三 15:01、16:00、17:30、18:00；週五 15:30、16:00、17:30、18:00。週二 18:30／20:30、週四 18:30 的 T−1 保留。Cowork 原排程維持 16:30／18:30，本輪沒有另建桌面任務。 |
| 傳輸 | TPEx 同官方 URL 的 VM 備援、完整 body 期限、MOPS 有限重試；財務 JSON 補 30 秒完整讀取期限、最多兩次 direct，TPEx 可再走既有有界 relay。收據保留原來源與傳輸證據，SSH 認證失敗不繞過。 |
| 原料版本 | 已交出的 witness／brief 不被補跑換版；EP53 起舊 recording refresh 明確跳過，不和 raw-first 搶同一份 canonical。 |
| PDF | prepare 串接真文件 collector，直接交原始 PDF bytes／SHA；預設沒有 OCR 或文字擷取衍生檔。 |
| 圖卡 | 獨立 `com.jiucai.podcast.cards` 每 600 秒檢查，只在當期錄製日 15–23 時啟動付費作業；EP55 起適用。週三兩組、週五三組，數量依集型契約；缺組不能完成。週五等 research 自審通過，不等整篇口播稿。 |
| 圖卡互審 | 實際呼叫 Claude Code 產製、Codex 獨立反證；未完成的第二輪讀前輪反證。每個模型子程序最多 20 分鐘、每份原料最多兩輪付費嘗試；輸入尚未過驗不耗額度。完成後同版不再呼叫模型。 |
| 圖卡驗收 | 每組圖片、來源對照、製程收據、視覺簽核、QA 都要通過；保護行情、Cowork 原件、稿件與錄音綁定。已完成後圖片改動會要求重新審查，不能沿用綠燈。 |
| 系列進度 | 依 EP53 已發布逐字稿的實際 CoWoS 段落補登 covered；原本 pending 的研究與觀點欄位保留。status 額外列出 `covered_with_pending_research`，不把實際已講過冒充研究合格。 |

正常分工仍是：Code 供原料與圖卡，Cowork 研究寫稿與自審；錄製音檔交來後才做逐字稿與短影音。缺本人交易事實不能沿用上集猜測。

## 實際安裝證據

2026-09-11(Fri) 23:56，已先建立 `.tmp/card-jobs` log 目錄，再安裝及載入以下兩份 LaunchAgent。沒有重啟 Mac、變更網路，也沒有 kickstart 本期 postclose 重新收 EP54。

- `com.jiucai.podcast.postclose`：`launchctl print gui/501/...` 顯示新 11 格；repo＋installed checker PASS。來源與安裝檔 SHA 同為 `42c3d7d189adb84ac93e31a5b87d56d145485759442f53f942c9c6a0e0c0ae7b`。
- `com.jiucai.podcast.cards`：來源與安裝檔 SHA 同為 `48509ea6bbfc41aecbcd3933f243a74f957e520c67a6e036fe4033e46896f86f`。真實 kickstart 後 `runs=1`、`last exit code=0`、`run interval=600 seconds`。
- 圖卡 stdout 635 bytes，實際結果 `NOT_DUE`（EP54 已有三組共 12 張，不追改舊集）；stderr 0 bytes。這只證明 daemon 能起來及正確略過本期，**不代表 AI 圖卡整條已跑完**。
- 使用 daemon 的 PATH 實查 wrapper 可找到 Claude Code `2.1.268`、Codex CLI `0.153.4`。
- 舊 postclose plist 備份：workspace `.tmp/podcast-recurrence-20260911/postclose-before-install.plist`。本輪沒有刪使用者檔案，磁碟可用約 23 GiB。

**最終安裝更新：2026-09-12(Sat) 00:01。** 依 Claude 第四輪指出的清理風險，兩個服務的 stdout／stderr 改到 `/Users/chenkuichen/Library/Logs/jiucai-podcast/`（先建目錄）；圖卡執行次數、原文與 lock 改放 `podcast/data/card-jobs/`，不再依賴 `.tmp`。兩服務重新載入，cards 再次真啟動得到 `NOT_DUE`／exit 0，來源與 installed bytes 全同。最終 postclose plist SHA 為 `da540a177cd1ef35d951aa275e43bc67ed7bf5006afdafeac9373ad66a8030a2`；cards plist SHA 為 `5f0637371536a2c5c6ebdc10f7da80a443123f7569fbdbee9753e8de95a87d70`。上方 23:56 SHA 是首次安裝歷史，非最終版本。

## 回歸與現場核對

- 整合 217 tests PASS，涵蓋 scheduler／新一期 rollover／postclose 重試分類／真 OS 鎖競爭／獨立圖卡 worker／原件 PDF／產業進度／財務 producer／Friday 事件升格。額外 MOPS transport 12 tests PASS；產業 26 tests 在 status 變更後再跑 PASS。以上有重複測試，不加總成虛假的測試數。
- 真 HTTP loopback 的半截 body → 真 fetchOfficial 與 relay adapter → isolated raw/cache SHA 完整，成功；SSH auth 失敗的負例成功。不是單測一個假 fetch。
- 真 CLI 隔離演練：9/15 建 EP55、9/16 重跑不改；9/17 建 EP56、9/18 重跑不改。正式 registry 仍留 EP54，沒有為測試提前切集。
- 現場唯讀 TPEx relay：891 列，2,508 ms，`ssh:jcv-dev` 代取 `https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O`；取得時間 `2026-09-11T15:42:47.825Z`，1,072,022 bytes，response SHA `f64bdf4901031c93d5666fa835765c66bfc7557c2916e124df7e612f770933a8`。未寫本期 raw。
- EP54 卡面四道驗收再跑 PASS：三組／12 張、像素與出圖時一致。稿件 SHA 保持 `e0660264a9bfdf42635b3d16805ff46e9a5f39edf8a75f50074ffabb4755629b`；標題敘述 `a1d8624aacbf14822d05b148e79e061668f38ab8cb03faeebc4fcec9a12e5740`。
- 最後路徑更新及注入 fetchImpl 不啟動真 SSH 的負例再跑 62 tests PASS，包含真 OS lock、plist parser、card worker、財務及 scheduler。這批與前述大部分重複。
- 財務 OpenAPI 的正式 `fetchJson(globalThis.fetch, ...)` 再作唯讀現場檢查：TPEx 月營收 `mopsfin_t187ap05_O` 回 891 列、496,010 bytes、299 ms，direct 成功，未寫 raw。這次驗的是財務 collector 的實際傳輸函式，與前述基本資料 relay probe 為不同路徑。
- 依第五輪覆核，postclose checker 同步新增持久日誌路徑驗證；stdout／stderr 各自缺失、改回暫存、帶 `..` 都會紅。scheduler＋真卡鎖 suite 9 tests PASS，installed checker 再跑 PASS。

## 互審與尚未發生的驗收

實際 Claude Code 參與：第一輪 Sonnet 改 scheduler；第二、三輪 Opus 反駁 worker／bootstrap／進度語意。Codex 以實際 consumer 程式碼反證兩項錯誤指控，Claude 第三輪明確撤回，其他具體缺口修正後達成共識；不是互相代簽。原文在 workspace `.tmp/podcast-recurrence-20260911/claude-{repair,round2,round3,round4}.md`。第四輪 Opus 對財務 transport 新修補給 **APPROVE**，並自行讀回 launchd 狀態解除安裝前阻擋；其建議的 fetchImpl 負例已加測。最後的日誌／狀態路徑遷移另交第五輪限定覆核。

下週 2026-09-16(Wed)／2026-09-18(Fri) 的自然排程尚未發生；不得宣稱已證明完整無人流程或保證官方/API 永遠可用。Mac 登入環境、網路與 Claude/Codex 授權仍是實際前提。正式圖卡 AI 全流程目前是控制流、故障與真服務啟動驗收，尚未用未來原料驗證產製品質。

**收尾覆核：APPROVE。** Claude 於 2026-09-12(Sat) 親自重跑 scheduler suite 7 PASS、postclose producer lock suite 3 PASS、repo＋installed checker PASS，確認第五輪唯一阻擋解除。原文 `workspace/.tmp/podcast-recurrence-20260911/claude-close.md`；其原文把 producer lock 口頭稱作「卡鎖」，實際命令是 `post-close-producer-lock.test.mjs`，本紀錄依實際命令標示。Code 的獨立卡鎖對抗測試已另行通過。

程式與 runtime 進度目前保留在使用者這份工作樹，未 commit／push；新 checkout 不得假定含有這批未提交變更。

## 2026-09-12(Sat) Cowork 回饋後的追加修復

上輪驗收仍漏了規範實際交付、稿件階段收據更新及自動口吻檢查。上面的 APPROVE 只對應上輪列出的測試範圍，不能拿來宣稱這三項早已完成。

### 規範交付與分工

`build-cowork-brief.mjs` 自 EP55 起，週三／週五、research／writing 均綁七份原件：`cowork-workflow.md`、`production-guideline.md`、`ep-planning-checklist.md`、`EPISODE-PLAYBOOK.md`、`card-format-system.md`、`short-video-tagging.md`、`handoff-gate.md`。沿既有 receipt 驗 path／SHA／bytes；缺檔、修改內容與刪除綁定都會紅。EP54 凍結 brief 不追綁。

每階段另有讀序及舊分工覆蓋說明。圖卡、逐字稿、短影音仍由 Code 主責；舊 playbook 的輪替寫稿與錄後才做標題不復活，發布成品 gate 不倒灌成錄音 blocker。私有 Codex skill adapter 的過時 description 也同步現行 canonical，原本失敗的 discovery 測試回綠，沒有放寬斷言。

### 口吻的機械檢查

`check-cowork-style.mjs` 可供 Cowork 自審前唯讀檢查；同一分析器已接進 EP55+ 正式 writing staged gate，稿件與標題敘述都驗。明文禁用的雙破折號、報告式宣告及框架開場列出檔名行號；粗體與慣用句密度列為待審定位，不冒充自然度評分。單個 em dash 只計數提示，與既有公開 linter 的雙破折號門檻分清楚；實質否定判斷、第一人稱與無 MUST-SAY 標籤都不因此失敗。

Claude 反駁後，`public-style-rules.mjs` 成為公開 linter 與 Cowork 共用的破折號／內部備查邊界，關掉「同一行 lint-ignore 起訖導致後面整份不檢查」的舊漏洞。明文內部備查與 HTML 註解不誤當公開口播，未閉合的邊界明確報錯。

實際 EP55 consumer fixture 已驗：重簽自審仍有禁用句 → writing check 紅；修正並重新自審 → 綠。不能以自評 PASS 跳過機械錯誤。Claude 最後限定複審 APPROVE，三支 suite 73 tests PASS；這不等於廣播稿內容已自然、有觀點。

### 收據對帳的範圍

研究原料 producer 的 run_id／exit code 保留原事實；目前交付觀察另用 `current_delivery_state`／`current_observed_at`。`writing prepare` 成功後及 Cowork 正常釋放 guard 後自動更新；對帳失敗不撤銷已完成的釋放。`status`、`check`、`reconcile --dry-run` 維持唯讀。

兩個真 writer 共用短鎖，覆寫前將舊收據原始 bytes 存入 `.tmp/post-close/cowork-handoff-history/objects/<SHA>.json`，並保留索引；這是工作回執，不能當可重生快取清除。沒有逾時接管 session guard，也不因對帳重抓原料。`recording_ready: null` 表示這層未判定可否錄音，不能把未知寫成 false。

EP54 現稿 SHA 是 `e0660264a9bfdf42635b3d16805ff46e9a5f39edf8a75f50074ffabb4755629b`，舊自審與 Notion 本地回執綁的是 `35a5ef194841345c783e10943e6144feb93dcdba38c4dc834221ba0324d5fca2`；現行 writing check 另報 selection report 與 replay 不符。對帳須揭露這些版本差異，不能直接蓋「全部成功」。本輪沒有改稿、更新 Notion 正文或偽造新的自審。

互審原文：workspace `.tmp/cowork-feedback-20260912/claude-review.md`、`claude-round2-review.md`、`claude-style-close-review.md`；收據第一輪原文在 podcast `.tmp/cowork-feedback-20260912/receipt-review.md`。收據的 readiness 語意、歷史原 bytes 與 producer 競爭缺口，由 Codex 具體反駁後交 Claude 修改，並由獨立唯讀 agent 核對。正式對帳讀回與最後整合測試在下方追加。

### 最後讀回：2026-09-12(Sat) 08:44，Asia/Taipei

- Claude 收據第二輪已完成五項修正，原文 `workspace/.tmp/cowork-feedback-20260912/receipt-round2-review.md`。Codex 再補「標題變更但 script 未變」及「別集回執具有相同文字 SHA」兩個負例，先見紅後修正；Notion 本地宣稱須同時對上稿件、標題與集號，遠端未查仍是 `remote_verified:false`。
- 所有模型修改與暫時 mutation 還原結束後，Codex 一次重跑 11 支相關測試檔，**407 tests PASS／0 fail**。涵蓋方法綁定、正式 writing 口吻負例、共用公開 linter、技能路由、對帳、自審版本、guard、真 producer／reconcile 競爭及盤後 trigger。這是本輪測試總數，不與上方重複批次相加。
- 正式執行 `node tools/run-cowork-handoff.mjs --episode ep54 --phase writing --mode reconcile`，再讀回最新 JSON。`current_observed_at=2026-09-12T00:44:28.585Z`，`current_delivery_state=DRIFT_REVALIDATION_REQUIRED`；三項為舊交付稿 SHA、自審版本、selection report replay 不一致。對帳執行成功不代表三項缺口已消失。
- 原 producer `run_id=20260911T092923Z-74332`、`prepare_exit_code=1` 保留，另加 `status_scope=research-input-handoff-only`。最新收據 SHA 為 `0207b28c938493b4bb10e74958fa410c2c3b8897187070201a98c7d0d5308103`。
- 被取代的舊收據原始 bytes 封存在 `.tmp/post-close/cowork-handoff-history/objects/6fc4309fed0478d869cb3bf222b9fa3af8be0f02e622d4e4a0f6b8bad7057b40.json`，重新雜湊與更新前完全一致。原 raw witness SHA 仍是 `29f73a948187224b80d5ec9606495bf780a55db0c22eceefe9a0689bfdbd3111`；EP54 稿、標題與更新前相同。
- 本輪不重抓資料、不改 EP54 正文、不替 Cowork 補寫自審，也不把舊 Notion 回執充當目前遠端內容的證明。下週自然排程尚未發生，程式測試／正式對帳與自然無人交付仍分開記。磁碟可用約 23 GiB，沒有建立大型原料副本。
- 新 Python writer 及 Node 模組已在這台排程使用的工作樹路徑；本輪未 commit／push。未來移到新 checkout 必須攜帶這些新檔，不能只搬已追蹤的 shell。
