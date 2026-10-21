# 同集論點重播修復

一直再犯，是因為「同論點只完整說明一次」早已寫進規範，但程式只驗作者自行登錄的焦點與角色，主筆 prompt 沒點名這個檢查，也沒在交稿／錄前掃未登錄的公司論點。加一個新 role、漏登一組公司，仍可能通過。這次把檢查接到 staged 寫稿驗收及唯一錄前出口；EP64 的「組裝便宜」原文現在會帶行號 BLOCK，正常市場引用、估值、新事件、持倉則保留。

## 根因與舊例

- `podcast/editorial-method.md` 原第133行已有「每個事件或核心論點只有一個完整說明段」；不是完全沒規則，缺的是可執行定義與強制全稿掃描。本次就在原位置擴充〈同集論點重複〉，其餘入口只引用，不複製規則。
- `podcast/ep58/cowork/review.md:242-245`：本人錄後指出第二段逐檔落在觀察。review 承認奇鋐、雙鴻、國巨先重述舊條件，最後排序又講一次保留態度，「同一個保留態度講了三輪」。當時修了事件四欄強制口播，但沒有把全稿重複變成 gate。
- `podcast/ep61/cowork/review.md:318`：已指出追加稿和現稿第53、55行及開場是同一題，整段貼上會重念一輪。
- `podcast/ep62/cowork/review.md:86`：正例是台星科與矽格估值一次講完，展望只引用結論。`podcast/ep63/cowork/review.md:148`：舊營收線不重講，將篇幅留給新跨層比較。
- `voice-profile-奎叔.md` 的比喻／口吻重複，以及 `audience-and-tone.md` 的免責只講一次，各有較窄範圍。`tools/audience-tone-review.template.md:110-113` 及 transcript-proofread sandbox 副本所說 occurrence 重複，是校對 candidate 的逐處理由，並非同集論點 gate；本次不把那條誤認成根因。
- 實際 producer/consumer：`build-cowork-brief.mjs` 綁 editorial_method → `writingBriefText` 產生主筆 prompt → `checkWritingOutput` 驗 staged → `check-recording-ready.mjs` → `lib/recording-ready-check.mjs`。既有 `inspectScriptFocus` 只遍歷 contract.topics；其無法證明 topics 已覆蓋全稿，且不同 role 只驗字串錨點，不驗論點是否真的不同。

## 定義與校準

權威只在 `podcast/editorial-method.md`〈同集論點重複〉：公司／公司組合＋論點＋本段新增資訊。公司的名字再次出現不等於重複；重排相同公司或改字、數字、role 不會自然變成新論點。

機械檢查有兩條：整段近似抄寫，以及同一公司／具名群組的低價格要求詞表。連續同主體、無 heading 切換是同一處完整說明，可自然分段；跨處才計重播。一句短引一次，也可放在長段中；帶具體日期、事件與營運驗證的短引另算新用途。命中回原件行號。比較對象、否定句與商品／電價另有負例。

EP64 完整原件、EP41商品報價及 EP61–63三份原稿均複製成 fixture，逐位元組與來源核對。`tools/fixtures/script-repetition/provenance.json` 留來源、SHA256及bytes；這些是文本回歸樣本，不是重新驗證行情數字，不追改已錄原件。EP64 第39行和第97行同樣以低倍數組裝排到現金後，是會被抓出的重播；市場段的個股漲跌、法說日期與持倉事實本身不按名字次數退件。

## 驗證與界線

- RED：`red.log` 記錄舊錄前出口對 EP64 三段原文回 `READY EP56`（fixture 集型為 Friday）；focus contract 已有效且具名兩檔。這證明不是缺來源／缺角色誤判。`staged-red.log` 證明 staged 未攔本項。
- 首版GREEN（source-r1）：`targeted-tests.log`／`.exit`，四份相關 test files 共81項全部通過（exit 0），包含真 CLI、EP64完整原件、EP61–63正例、staged與錄前出口。`green-gates.log` 另留兩個入口的集中驗證。首版完整 `npm test` 已結束：Node 4400項／4030通過／370失敗，Python221項／5 errors，exit 1；不宣稱全套通過。逐項名稱與錯誤在 `full-test-results.json`，完整原始log留在同目錄 `full-tests.log`，PR附無損 `full-tests.log.gz`（`gzip -dc`讀取）。Claude用base／HEAD對照辨識出3個本次 eager import 造成的sandbox回歸，現已改為真正掃稿才載入、缺表回掃描issue；`lock-regression-green.log`實跑6項（含子測試）全通過。其餘錯誤不能未查就一概宣稱baseline。`baseline-files.json` 證明指定base本來就沒有 `ep62/forecast-contracts.json`。
- 獨立 Claude 複審：第一輪 `REJECT`（`claude-r1-review.md`／`.exit=0`），已逐項處理，第二輪同樣 `REJECT`（`claude-r2-review.md`），第三輪 `ACCEPT`（`claude-r3-review.md`／`.exit=0`）；Codex亦對同一份source-r3簽ACCEPT，沒有第4輪；最多三輪，走既有 launch-claude.sh。
- 此掃描機械覆蓋只有「整段近似抄寫」及「同一主體＋低價格要求詞表」。EP58 staged 的反覆觀察、EP64第33／60／109行的改判門檻都仍未覆蓋；同詞句嵌在不同長段、群組↔成員、別名、代名詞、名稱表外或詞表外改寫也無完整保障。既有內容互審仍必須核對，沒有另花內容模型輪次。PASS不是內容ACCEPT。
- 新 runtime 依賴 `podcast/data/stock-names.json` 及新 lib／CLI 必須納入該批 runtime manifest 並重 pin，部署 owner 仍須做十 lane verify-only。本 PR 不部署、不連正式機。

本 PR 要併進 `codex-bugfix-batch-brief.md` 那一批部署；由該批主責整合後重建 manifest 與驗收，不能把本地測試當正式生效。

## 第一輪修正對帳

- P1：lazy載入＋錯誤issue；缺data的sandbox可import staged checker而不crash，掃描則fail closed。production-lock、delivery OS lock、send-ops-alert三條既有流程重驗6項全過。
- P2-1：把「一處說明」與自然段分開；EP64只保留97–101行的正常估值推導現在可過。原兩個獨立重播的合成負例加上章節邊界，明示測的是兩處說明，不將相鄰自然段當兩個單元；近似抄寫仍獨立擋。
- P2-2：短引用命中所在句判斷，包含剛剛、剛才、第二段要講等口語；長開場中的短引可過，重複兩次短引仍擋。
- P2-3：收窄否定距離、識別不只／不但；商品報價、電價、每GB與股價估值分開。EP41原件新負例PASS、provenance已補。
- P2-4：明列EP58及改判門檻仍未覆蓋，沒有以機械低價掃描代替全稿語意互審。
- 額外反例：比較的B不當便宜主體；群組不跨句偷綁下一家公司；簡短價格承接後有真正新事件用途可過。`adversarial-red.log`及`claude-r1-fixes-red.log`留修前失敗，`r1-fixes-green.log`17項通過。

## 擴大測試的後續發現（已收斂）

- `targeted-p2-env-attempt.log`：362項／281 pass／81 fail。這次誤設PODCAST_WORKSPACE_ROOT為P2，使tracking-universe研究來源落到不存在的P2 docs；不是程式修正，已保留失敗原件並用正確設定拆開重跑。
- `author-regression.log`：明示P1研究workspace後，author完整82項全過，exit0；Claude複審本身仍走P2既有launcher，不混淆研究來源與模型入口。
- `r2-targeted-tests.log`：不覆蓋fixture原設定的相關範圍中，只剩EP64節錄整合測試失敗；它把原稿分散的39／97／101行直接貼成同一處，與新定義不符。已在第三輪候選補回第41行轉題並取得最終282項全過。這份舊exit1仍保留，不冒充GREEN。

## 第二輪修正對帳

- P1：整合fixture保留原件第41行的轉題（39／41／97／101），重現原本分散說明；仍斷言唯一錄前出口必須BLOCKED，不改成容許READY。
- P2-1：短引不認裸「排名前面／價格回到」，含因為／理由或已展開原因的句子不免檢；補第二段細講、第二段就來講、第三段再講及後面會把原因講清楚等預告。原因只在指向未來的預告片語內可留，不能藉此重說理由。
- P2-2：比較解析排除本益比等詞；跨逗號的「比B便宜」沿用A主體，公司／群組都處理，不把B計入。
- P2-3：文件明寫連續同主體的同詞重述只有達整段近似門檻才擋，其餘仍人工互審；裸群組缺股票／估值線索的便宜敘述也明列未完整涵蓋。
- `r2-fixes-red.log`保留修前兩類失敗；`r2-fixes-green.log`21項全過。`corrected-ep64-scan.json`只在記憶體中移除fixture第19／39／49行，完整保留97–101及114行，確認修正衍生樣本可過、未改錄音原件。
- 最終GREEN：`final-targeted-tests.log`／`.exit=0`，282項全過（含brief、staged、唯一錄前出口及新掃描）；`final-author-regression.log`／`.exit=0`，82項全過；三條受影響鎖定／告警流程另6項全過。第三輪在這些收據完成後才送出，沒有第四輪。

剩餘P3建議未冒稱解決：名稱表中的一般詞可能造成誤報，泛稱股票的子句可能承接前一家公司，事件日期中文／數字寫法未正規化，沒有EP起始門檻。詳見`claude-r2-review.md`的P3；它們屬本次有限詞形掃描的風險，不能把PASS解讀成全稿語意零重複。

## 最終簽核與交付

Codex與Claude對同一份`source-r3.json`工程範圍均ACCEPT，manifest本身SHA256為`196b960a607dd597397caabe592160b4981af676f68390ad91cb3c966fe9a62f`。三輪launcher原文／exit均保留，沒有加購第4輪。這不代表正式部署或內容零重複。

Claude第3輪的新P3亦保留、不在簽核後改code：「比起」比較可能誤指B；「比X便宜的是Y」可能漏抓Y。已簽核版本仍有這些句型限制，原文與最小反例在`claude-r3-review.md`，交後續批次owner參考。最後版鎖定／交付／告警重跑收據另見`final-lock-regression.log`，不沿用舊時間的log冒稱最終版本。

PR：https://github.com/qw2811569/jcv-podcast/pull/9；目標 `migration/podcast-standalone-20261007`，施工base `e4c9d2c`，程式commit `cf3f362`。本PR要併進`codex-bugfix-batch-brief.md`那一批部署，本任務沒有部署。
