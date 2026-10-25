# EP66 原四張：原資料已補與正常入口收斂

本輪已實取 **16/16 官方價量／法人原回應，共10,073,724 bytes**，不是工單替代資料：10/19、20、21、22 × TWSE MI_INDEX／T86、TPEx dailyQuotes／dailyTrade。每個 .raw 保原HTTP bytes，旁邊receipt列真取得時間、requested/returned date、URL、SHA與原scanner parser筆數；全部date/parser PASS。沒有挑股、跑全scanner、抓公司表/MA20或寫canonical。

- [16筆真原件與完整receipt](market-price-flow-raw-20261025T041642820456Z/fetch-receipt.json)
- [來源／原碼pin／完整接縫表](source-and-raw-map.json)
- [既有命令與修約後唯一真EP66正向目標](existing-entries-and-positive-target.json)
- [九份原SB raw的精確正式機唯讀回收清單](formal-raw-readback-request.json)

## 可直接使用的真資料

1. 原SB是全市場1976列：上市1084、上櫃892；觀測窗10/16收盤→10/22收盤。它有逐股價格與公司行動摘要，但沒有scanner的逐日法人週流量、MA20與四格選位結果，不能整份冒biaotai-scan。這次16raw補了19–22四日兩市場價量/法人。
2. 原SB 10個source_evidence raw中，現packet只找到1份exact TPEx 10/22價量；另9份列精確SHA及原data/raw相對路徑，Root/external可從已驗正式readback入口只取這9份，無需掃整機。新重抓價量可用，但不冒稱其SHA就是舊SB當時來源。
3. Root/strict剛取得真「發行量加權股價報酬指數」10/16、19–22五日原件；16→22總報酬−2.270825%。已pin receipt，不再列缺，也不拿價格指數替代。
4. 原Q1 research issuance確實FROZEN/CASH；不代表Q2–Q4是零檔。EP64五個原責任與原profile已逐筆封在source map；U36人工回收不升成formal hit-rate。原contracts及calls觀察窗19→23均保byte不改。

## 目前能否不改source走完整scanner？

**目前沒有已證可整條通過的現成路徑。** 不是HTTP失能：本輪16原件真取成功。Root最後兩筆正式stderr已定位TPEx company Date=1151023，而market as-of是1151022；這與原SB TWSE master21是不同證據，不混成根因。

現scanner live gate要求公司表Date exact market-asof22；replay也在scan_biaotai.py:2695–2704拒returned_date晚於22及非交易session。真formal Date23原cache只能證原觀測，**不會自行變成合法22來源**。它還要求postclose intake built_at及公司observed_at都在holiday slot23；真現在25重建不能倒填23。

已有正常有限實體replay root：cowork-workflow.md:250–260。collector可沿 `--podcast-dir` 使用該root並保留真現在built_at；但是否把EP66的pack.as_of解析成22，還取決於實際載入的 `lib/market-closure.mjs` 版本。**目前main helper只有9/25、9/28、10/9的靜態map，沒有10/23，也不讀任何closure資料檔；所以main collector/API不能僅靠換podcastDir就接通EP66 closure22。** lib/editorial-intake.mjs:444–450只是有呼叫closure helper的機制，不代表main已具有EP66的entry。先前先以舊錯誤字串判斷、再把機制概稱成EP66已可用，均已在 [root-binding-addendum.md](root-binding-addendum.md)更正並封source版本pins。collector本身沒有`--replay`；handoff/materials的`--replay`另按原契約使用。

## 最小必要的真正常案，交Root裁定

A. **歷史讀取／公司日期接口**：優先只定位 `scan_biaotai.py::load_company_profile_replay` 與現有paired replay flags；沿既有replay-receipt原preclose→真新postclose SHA鏈，分清slot23、market22、原觀測22/23、真新取得25。TPEx closed-day報表Date23如要准入，必須具名限定：雙市場官方閉市證據、原raw/date/time未改、只以22行情母體投影、原公司行動/股數口徑核驗，不把25新資料稱為23已知。普通live exact-date不得放寬。缺這項語義裁定不能只改數字或手造postclose。既有測試落點 `tools/test_scan_biaotai_holiday.py`；本輪0修改/0測試。若需producer配合，只在真正既有replay receipt鏈接縫做最小變更，別重寫collector或再造通用wrapper。

B. **EP64→EP66 definition-lock接口**：`prepare-reveal-inputs.mjs::prepareRevealInputs` L65硬要求parent_population，原EP64 contracts缺該欄；但既有init-reveal-adjudication已用缺省published-calls。可對歷史缺欄採同一有限相容判定並仍驗五ID與兩原SHA。只有在實際載入的closure helper確實供應10/23→10/22時，L49／67–71才會把原計畫window.end23跟lastcomplete22比較；目前main缺該entry，expectedWindowEnd仍是air_date23，previous-window反而會match EP64後先卡parent_population。下一個正常方案應先封同版closure來源，再保原source23與SHA，在新lock衍生effective end22、記其closure依據，不回改舊calls。這樣現check-definition-lock的price.end==evaluation.end及collect-reveal-scan的effective end COMPLETE判準可原樣保留；不先要求改這兩consumer。既有 `prepare-reveal-inputs.test.mjs:91` 的休市fixture已先把parent終點改成lastsession，尚未覆真正immutable23→effective22情形；原負件及 `collect-reveal-scan.test.mjs`／`check-definition-lock.test.mjs` 都保。

C. **公開母體**：A2既有owner-confirmation正常契約確實存在，但現在的新recorded_at會因cutoff拒；不能再問本人同一答案後假稱通過。Root/strict正核EP64 Notion，這條尚不由本輪替代。RSS只證音檔已發，不證五檔公開卡圖的exact母體；empty URL/versions也不能反說未發。

## 製卡正常接法與驗收停止點

命令JSON提供一條修約後真EP66 scanner正向命令：固定原episode、19→23 slot、16基期、verified-closure-last-session22、原policy/history/registry/type/source ledger，paired intake+actual SHA，no-history/no-policy-ledger寫。**該命令尚未授權執行，不能填假SHA。** 必收actual argv、source/input pins、16raw真時戳、非空雙市場normal、原排序及所有typed負件；舊Cloud/修輪/cap不重置。

完整資料到齊後，原core4正常renderer CLI本就接`--root`／`--review-dir`；它明示不組card-data/projection，這兩份由當集作者按真scanner/issuance/verdict投影，沒有另一個可直接神奇補資料的prepare-card-data CLI。public presentation API也會拒data_pending或null報酬，不能硬塞「平手」、全零矩陣、口播手工收益或假EP64/C10 fixture。四張仍是封面、上週逐檔開獎、籌碼矩陣、觀察排行；新增電源5不代替。

本交付只準備真原件及精確接線。未動口播、既有15圖、產品source、tests、正式writer、refs或模型，沒有把資料準備升格成四張完成。
