REJECT

# 同集論點重複 gate — Claude 獨立敵對複審 第1輪／最多3輪

- 審查者：Claude Code（Opus 5.5），獨立 session；未呼叫任何模型或 subagent，未改實作、測試或其他收據。
- 環境：physical cwd `/home/chenkuichen/app/jcv-podcast.worktrees/repetition-gate-20261016`；host `jcv-code-dev`（開發機）；HEAD `e4c9d2c4e6415bcee0a9abd3536824b01eb60d32`；shared-context check PASS（revision 43，state SHA `3318efad…22b1`）。沒部署，也沒連正式機。
- graph：主責已確認 codebase-memory 排除 `podcast/tools`；本輪全部依原始碼精確 grep／read 審查，不宣稱 graph 涵蓋完整。

## 結論

EP64 的第 39 行和第 97 行確實擋得到，EP61–63 也沒有誤報，brief／prompt／staged／錄前出口四處都實際接上。駁回原因是 P1：新 lib 在 import 時就硬讀 `data/stock-names.json`，讀不到就讓整支程式當掉。這已經讓 3 個 base 綠的既有測試轉紅，也會連帶拖垮 production tick、delivery、author、inbox lane 與殘鎖告警。另有 4 項 P2 誤報或覆蓋說明不實，修完再審。

## 來源 SHA（source-r1.json）

開審與收尾各核一次，12 檔全部相符、無漂移：

| 檔案 | SHA256 |
|---|---|
| podcast/editorial-method.md | 04bf68f3af91041b111eb65faf9b002051253894eaae522ce41e74ab3c2f3b3d |
| podcast/tools/build-cowork-brief.mjs | d91030b0e1b1162659c0bd90f6fc7cc3f16c4285187c5f2257f033948a069553 |
| podcast/tools/run-podcast-author-job.mjs | 708d3b1628cd7e6960b8e7ee305e2ac1e9b03a09081a810f99cdaaf309baeb1f |
| podcast/tools/check-cowork-staged.mjs | ebab97ebc8a740e21b1dea50de695294ee9f917e1d1350959418ba66aa2b82f6 |
| podcast/tools/lib/recording-ready-check.mjs | 5e753ae51cadae953f40c5e85109170e33a4931dd75ae77379440a6abe64e438 |
| podcast/tools/lib/script-repetition.mjs | 5cb17f71ef8b940e19429e6bbd9172ef4d9cc79a4de92c3d67d1d3d40e7e8f50 |
| podcast/tools/check-script-repetition.mjs | 632b0b4808dbc46969cd269865ff325169f3e66cd0bfca257c326b202663e66d |
| podcast/tools/lib/script-repetition.test.mjs | d91a544ebfa79ca7c0e833e28fda73a65093afe864f7c5254ae6884668f6ad88 |
| podcast/tools/check-recording-ready.test.mjs | 62cfe78aa4bc5b8ceee8eb139b1010714c9763e1045f674822b2beeda012825c |
| podcast/tools/check-cowork-staged.test.mjs | 739ca67e101f0f91d54d691e34b68b01997e1359559bbc6ddeda933f6a794f74 |
| podcast/tools/check-script-repetition.test.mjs | 144bb5a0fbdbd7b7982ad3c8b1322fcacafb3076a641fb3bc1f99c0aedb5ef24 |
| podcast/data/stock-names.json | 309194657ee7ba43e2d3f864e9adbf94570cc93a8e1bae268b8dcb0147fcc31e |

**本輪範圍外（不審、不簽）**：審查期間（約 20:51 CST）工作樹多出 3 個未追蹤檔，分別是 `podcast/tools/lib/script-repetition-candidate.mjs`、`script-repetition-candidate.test.mjs`、`script-repetition-adversarial*.test.mjs`。這 3 檔不在 source-r1 內，本 REJECT／後續 ACCEPT 都不涵蓋，不能拿本審查替它們代簽。

fixture provenance：4 份 fixture 的 SHA、bytes 與主 checkout 來源逐位元組相符（`provenance.json`）。

## 實跑結果

- `node --test podcast/tools/lib/script-repetition.test.mjs podcast/tools/check-script-repetition.test.mjs`：10/10 pass。
- `node --test --test-name-pattern 'EP64 組裝便宜|writing staged 對 EP64' podcast/tools/check-recording-ready.test.mjs podcast/tools/check-cowork-staged.test.mjs`：2/2 pass。
- CLI 掃 fixture：EP64 exit 1，命中「組裝」19、39、49、97、114 行，「鴻海」39、97、101 行，「緯創」39、97 行；EP61／62／63 exit 0。
- 主 checkout 唯讀掃全部歷史 `ep*/draft.md`（EP30–63）：只有 **EP41 被擋**（記憶體 120、172、178 行，見 P2-3）。另掃 EP57、58、59、62 的 staged broadcast-script，全部 PASS，**包括 EP58**（見 P2-4）。
- 主責同時跑的 `full-tests.log`：node 部分 4400 個測試、370 fail。其中大多與本改動無關，但下列 3 個經 base／HEAD 對照，確定由本改動造成（P1）。

## 必修

### P1-1 import 時硬讀名稱表，讀不到就讓整條 lane 當掉，3 個既有測試轉紅

- 位置：`podcast/tools/lib/script-repetition.mjs:6-9` 在模組最上層 `fs.readFileSync(new URL('../../data/stock-names.json', import.meta.url))`，沒有 try。
- import 鏈：`run-podcast-production-tick.mjs:8` → `run-podcast-delivery-job.mjs:8` → `run-cowork-handoff.mjs` → `check-cowork-staged.mjs:24` → `script-repetition.mjs`。author-job、inbox-job、`cowork-session-guard.mjs`（經 `lib/cowork-handoff-receipt.mjs`）也都會 import 到它。只要部署目錄沒有 `data/stock-names.json`，這些入口在 import 階段就丟 ENOENT。後果是整支 tick 和殘鎖告警都失效，不只是重複 gate 本身失效。
- 最小重現（我用 `git archive e4c9d2c` 匯出 base 到 scratchpad，兩邊各跑同一個 pattern）：
  - `node --test --test-name-pattern '程序外見證' podcast/tools/lib/production-lock.test.mjs`：base pass 2／fail 0，HEAD pass 1／fail 1（`ENOENT … /tmp/tick-stale-lock-*/data/stock-names.json`）。
  - `node --test --test-name-pattern 'manual delivery CLI shares' podcast/tools/run-podcast-delivery-job.test.mjs`：base 1／0，HEAD 0／1（同一個 ENOENT，stack 指到 `tools/lib/script-repetition.mjs:6:60`）。
  - `node --test --test-name-pattern '同一次殘鎖的手機則數' podcast/tools/send-ops-alert.test.mjs`：base 1／0，HEAD 0／1（`1 !== 3`：tick 先 crash，殘鎖告警的回碼和則數都變了）。
- 對照：`run-research-mainline-job`、`podcast-recording-deadline`、`run-podcast-author-job`（fail 1）在 base 也同樣紅，屬既有問題，不算本改動造成。
- `deploy/vm-runtime-manifest.json`（388 檔、逐檔列 `podcast/data/*`）目前沒有 `podcast/data/stock-names.json`、`lib/script-repetition.mjs`、`check-script-repetition.mjs`。所以 batch 重建 manifest 時若漏列名稱表，正式機的 tick 也會一樣在 import 時掛掉。
- 修法：
  1. 把名稱表改成在 `inspectScriptRepetition` 內 lazy 載入，用 try/catch 包住；讀不到就回傳明確的 `SCRIPT_REPETITION 名稱表無法讀取：…` issue。這樣只有 gate 本身 fail-closed，不會拖垮 import 它的程式。
  2. 補一個測試：在沒有 `data/` 的 sandbox 中 import `check-cowork-staged.mjs` 不 crash，而且掃描結果會回傳上述 issue。
  3. 上面 3 個 sandbox 測試要轉綠：可以補複製 `data/stock-names.json`，或靠第 1 點自然解決。
  4. GREEN 收據要附這 3 個測試的實跑結果。

## P2（修完或改寫說明再審）

### P2-1 一段完整說明拆成相鄰段落時會誤擋，連 EP64 照規則修好的版本都過不了

- 原因：`script-repetition.mjs:75-99` 以「段落」為計次單位，canonical 規則（`editorial-method.md:125`）的單位卻是「一處完整說明」。
- 反例 A（最小）：「最接近現金的，是低倍數的組裝，鴻海跟緯創。理由只有一個，價格要求低，兩檔都在自己的上車站下面。」接著一段「現價要它們做到什麼？鴻海兩百四十四塊，用十五倍本益比算……所以它跌得少，是因為本來就標得便宜。」結果是 BLOCK「鴻海」第 1、3 行。
- 反例 B（真稿）：把 EP64 fixture 的 19、39、49、114 行拿掉便宜論點，97–101 行一字不改，只留這一處完整說明。仍然 BLOCK「鴻海」97、101 行。換句話說，作者照規則修完還是過不了，只能把同一段說明裡的「便宜」也刪掉。
- 修法：同一主體的命中，若落在相鄰口播單位（中間沒有 heading、單位索引連續）就合併成一次「完整說明」，再數有幾處。原 EP64 仍會因 39 與 97 兩處而被擋。

### P2-2 短回扣豁免比 canonical 規則窄，口語常見寫法會誤擋

- 原因：`script-repetition.mjs:96` 只豁免兩種情況：獨立成段、去標點後 ≤48 字，而且開頭是「回到剛才／前面提過／如前／剛才的／稍後／等一下」。但 `editorial-method.md:127` 寫的是「開場預告或結尾回扣可用一句短引」。
- 反例（都跟在一段完整說明之後）：
  - 「剛剛說過，鴻海便宜，等法說。」BLOCK。EP64 自己的第 78 行就用了「剛剛那兩個條件」這種說法。
  - 「就像剛才講的，鴻海便宜，等法說。」BLOCK。
  - 開場長段落裡夾一句「今天第二段要講為什麼鴻海比較便宜」，BLOCK。
- 修法：改成以「命中所在的那一句」判斷。該句很短（例如去標點後 ≤40 字），而且句中任一處出現 `剛剛|剛才|前面|開場|回到|如前|稍後|等一下|待會`，就算短引；仍然最多一次。canonical 規則的條文同步改寫。

### P2-3 否定詞與「非估值的便宜」：一邊誤擋、一邊漏抓

- 原因在三處：`script-repetition.mjs:11` 的裸 `便宜`、`:52` 的子句主體承接、`:55` 的否定窗 `(?:不|非|…).{0,6}$`。
- 誤擋：
  - 「鴻海沒有便宜，本益比已經十六倍。」配「鴻海一點也沒便宜到哪裡。」BLOCK，因為否定詞表沒有 沒／沒有。
  - 真稿 EP41 的 draft（記憶體報價「會變便宜」是商品價格，不是股價論點）被 BLOCK 在 120、172、178 行。「台積電在美國設廠，那邊電價比較便宜」出現兩次也會 BLOCK。
- 漏抓：「鴻海不只便宜」「鴻海不但便宜」被當成否定，結果 PASS，因為 `不.{0,6}` 的窗太寬。「股價不高、本益比也便宜」同理。
- 修法：
  1. 否定詞改成緊鄰（0–2 字）的 `不|沒|沒有|沒那麼|並不|並非|不是|不算|談不上`，並排除 `不只|不但|不僅|不管`。
  2. 裸「便宜」只在兩種情況下才算：同一子句有公司或群組名（不靠前文承接），或有估值線索（本益比、倍、估值、股價、價格要求、標價、現價、上車站）。子句含報價、合約價、電價、油價、每GB 而沒有估值線索時，不算。
  3. 把 EP41 複製成負例 fixture，附 provenance。

### P2-4 覆蓋範圍說明偏寬，EP58 這個根因樣本其實抓不到

- 報告「根因與舊例」把 EP58（`ep58/cowork/review.md:242-245`：觀察態度講三輪）列為同類事故，但 **EP58 staged 稿在新 gate 下 PASS**。
- EP64 本身也有兩處重講沒被抓到：改判門檻「外資轉成買超＋台積電站回兩千五百五十」在 33、60、109 行講了三次，「等外資停止賣超再談」在 49、107 行講了兩次。這正是 canonical 規則點名的「門檻與撤回條件只講一次」，卻都 PASS。
- `editorial-method.md:135` 寫「低倍數以外的**完全異詞**重播……由內容互審」，讀起來像是：非價格論點只要用詞相同，機械就抓得到。實際上近似比對只看整段（≥36 字、三字集合 ≥0.72），句子嵌在不同段落裡就抓不到。
- 我在 scratchpad 試做「逐句近似」，對 EP64 33/60/109 是 0 命中，對舊稿則有雜訊。所以不要求用 regex 補這個缺口，但說明必須照實寫。
- 下列也都會 PASS：
  - 群組與成員分開講：「組裝廠本益比偏低」配「鴻海跟緯創價格要求低」。
  - 別名：「台積電」配「台積」。
  - 代名詞：「這兩家」。
  - 換說法：「估值在歷史低檔」配「標價不高」。
- 修法：報告與 `editorial-method.md:135` 明寫機械覆蓋只有兩條：整段近似抄寫，以及同一主體＋價格要求低詞表。觀察／保留態度、門檻與改判條件、群組↔成員、別名、代名詞都不在機械範圍；並註明 EP58 staged 是已知未覆蓋樣本。群組↔成員可以考慮補一張小對照表（例如組裝 → 鴻海、廣達、緯創、緯穎、英業達），這正是 EP64 寫法的直接變形；不補的話要寫成限制。

## P3（不擋，建議）

- 主體承接造成誤歸屬：EP64 第 23 行「比誰的價格要求低」被算成「台積電」的主體（前一子句帶進來的）。目前只出現一次，所以沒觸發。「A比B便宜」也會把 B 算進去（反例：台積電被當成便宜主體）。
- 名稱表有常用詞（宏觀、數字、統一、中華、全新、新興、聯合、全國、世紀、大量…），「宏觀來看…便宜」出現兩次就 BLOCK「宏觀」。建議加 stoplist。
- 錄前出口沒有起始集數。repo 慣例是「EP50 不倒打」，這次沒有設下限，所以 EP41 這類舊稿重跑會被擋。建議明定從哪一集起適用，或寫明刻意回溯。
- `editorial-method.md:131-133` 把門檻與詞表抄了一份，和 code 是兩個來源，也沒有同步測試。
- 沒有測試證明 `run-podcast-author-job.mjs:338` 的 prompt 句和 `build-cowork-brief.mjs:1880` 的 source_policy 真的存在。author-job 測試在 base 與 HEAD 都是 81 pass，表示新句子沒被任何測試涵蓋。

## 已驗、可保留的部分

- 接線：
  - staged：`check-cowork-staged.mjs:149` 的 `checkWritingOutput`，經 `checkStagedContent` 第 343 行呼叫。
  - 錄前：`lib/recording-ready-check.mjs:23` 讀 `draft.md`。
  - prompt：`run-podcast-author-job.mjs:338`。
  - brief：`build-cowork-brief.mjs:1880`。
  - canonical 只在 `editorial-method.md:123-135`，brief 與 prompt 只是指回去。
- 不靠 focus topics：加一個新 role 也躲不過檢查（測試第 29–35 行，加上我自己的反例都通過）。
- 公司組合重排、少一檔：以單一公司為 key，所以仍然會擋。
- 不同論點但長字串相似（台光電毛利往後排 vs 台燿毛利往前排，句型幾乎一樣）：PASS，沒有誤報。
- 同公司不同用途（漲跌、算式、法說、持倉，只要不帶「便宜」詞形）：PASS。
- RED 收據：`red.log` 與 `staged-red.log` 證明舊出口確實放行 EP64。
- 報告已寫明 `podcast/data/stock-names.json` 與新 lib、CLI 要交給 batch 重建 manifest、重 pin，並跑十 lane verify-only。本 PR 不部署，也沒有宣稱已在正式機生效。我確認 manifest 目前確實還沒列入這三樣。

## 未覆蓋與界線

- 本審不是內容 ACCEPT，也不證明任何中文改寫都不會語意重複。上述反例只代表我實際測過的那些案例。
- 沒跑全套 npm test（主責另跑）；只對 6 個可疑測試檔做了 base／HEAD 對照。
- 沒驗正式機 manifest、部署或十 lane。EP64 原件沒動，EP58、61 舊 review 只讀未改。
- 本輪只寫這一個檔。
