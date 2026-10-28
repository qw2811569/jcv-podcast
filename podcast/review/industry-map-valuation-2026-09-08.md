# 產業地圖｜估值三把尺交付與互審

日期：2026-09-08(Tue)，Asia/Taipei。共同市場截點：2026-09-07(Mon)。

固定入口：[估值三把尺](https://34-80-207-76.sslip.io/podcast-cron/industry-map/#valuation)、[光通訊與被動元件延伸](https://34-80-207-76.sslip.io/podcast-cron/industry-map/#more-branches)。沿用原登入與網址。

## 內容結論

原六條是第一批研究／教學主線，不是低估篩選名單。價格是否已反映成長，須結合未來獲利、市場預期與後續驗證；歷史倍數位置只回答相對自身過去的定價。本版尚未完成未來獲利共識對照，不宣稱「利多反映幾成」、輪動勝率或買進排序。

- 三把尺固定為本益比 P/E、股價營收比 P/S、股價淨值比 P/B；各自畫歷史位置，沒有平均成推薦分數。
- 原六鏈18個角色去重16家公司。8家完整三尺；鴻海2317與台燿6274保留官方P/E、P/B，股數表分歧使P/S停用；緯穎6669股本事件口徑待核，整組不畫；5家海外保留名單但無台股替代值。
- P/E、P/B是近三年有效日資料；P/S是36個歷史月末、逐點同日未還原價與股數，分母固定落後兩個日曆月的連續十二月營收。當期P/S營收窗2025-08至2026-07。修訂資料與固定落後口徑有侷限，不能冒稱當時可交易回測。
- 新增兩個延伸教學區，分清光通訊應用、矽光子技術與共同封裝光學 CPO 的重疊關係，以及電容／電感／電阻與電網重電的差異。上詮、國巨作產品位置例子，未宣稱供應排名或買進訊號；這次未完成這兩區的全套個股估值。
- 保留90分鐘課程、半年條件式接棒、原圖片／熱點與六鏈參考庫，未改排程、登入、持倉看板或實際交易。

## 來源與資料覆核

唯一數值來源：`../產業地圖/data/valuation.json`；SHA256 `a59bf226016f9f4f12d6694c9727142dc973cfefbae4f44402f755bdb8187fee`。定義與原始資料封存見 `../產業地圖/research/valuation-rulers/README.md`、`evidence-2026-09-07.tar.gz`。封存不含憑證且未部署至網站。

用既有共享查詢程式取得FinMind資料，交叉核對TWSE BWIBBU、MI_QFIIS、公司基本資料及TPEx估值／行情／外資股數表。獨立資料agent驗算11檔407個P/S點，最終再對實際上線的8個當期P/S逐一從原始資料重算，全部相符。2317／6274停用依據是官方表股數衝突，不以單一同源查詢成功掩蓋。

根repo工作紀錄：`.tmp/course-valuation-20260908/independent-data-qa.md`。以其最終追加版本為準；舊版之後還有股數狀態調整，差異不僅是文字校正。

## 真正 Claude 與 Codex 互審

本機Claude CLI：Opus初審、Sonnet口徑複審與最終成品審查。不是把內建GPT agent稱作Claude。

Claude實跑 `verify-valuation.mjs`，親讀資料與renderer、查看桌機／手機截圖，最終GO限本機範圍。根repo `.tmp/course-valuation-20260908/final-signoff.md` SHA256：`1a32b83697dc90c3670afa04e8f729840b1b3647b422570b2d8be09cd479a167`。

Codex主辦核對來源、實作、修正手機分位標籤交疊；另由獨立agent核算資料與VM發布。Claude文件對舊資料SHA差異的簡略歸因，以本紀錄及最終資料覆核的完整變更說明為準。

本機五組gate全數PASS：主課程／半年時間軸／整合接棒64組輸入／90分鐘教學／估值16家公司×3尺寸×2主題。估值另測錯誤股數、整組停用、虛構海外值、篡改值不得畫點與文字不重疊。

## VM發布與驗收

只更新既定10個靜態檔。凍結archive SHA256：`f894d37715c1efb8e8f02c39dc9fbcb92d2031f71db8bc4b43301ee9726b3ea2`；manifest：`4d97f115abe30c5aa2bdcb1db907aa185e27e79426cf8391762344476bde3586`；發布runner：`d3e0b588c59d4699d2cdb822e5f15c7dc9c244c9cc697a6573a53077bdf981a1`。

同VM replay在 `/tmp/wave-timeline-replay.9PX9Yz` 通過7個拒絕負例、實際ERR回滾及10檔雜湊；獨立agent檢查收據、stage與live基準後給GO-publish。replay log SHA256：`2dfb1b8546ecc8dc558077f32733dd0844c0ac3cb4eb498ac04a9be89ceb52d1`。

已原子切換至 `/var/www/podcast-dashboard/industry-map-f894d37715c1efb8e8f02c39dc9fbcb92d2031f71db8bc4b43301ee9726b3ea2`。主辦另開SSH讀回指標與10檔SHA，全符凍結manifest。舊版cb0f1e40…保留可回復。外網無憑證請求仍401、原Basic realm、private/no-cache/must-revalidate，未更動nginx或服務。

發布後瀏覽器驗收：17:35:34、17:35:58兩輪均PASS，實際發布包維持不變。每輪96個估值組合（16公司×2主題×3尺寸）、21個接棒真實點擊組合、6個月閱讀隔離、舊錨點與sticky命中、資料數值／標籤幾何均通過，頁面錯誤與必要資源錯誤為0。驗收前後再次從SSH核對10檔SHA、live指標與保留舊版。

首跑幾何測試失敗有保留：375×812最後一組checkbox底緣812.296875，中心命中正確且沒有被sticky區遮蔽；1366×768與390×844各7組及375前6組皆嚴格通過。只將測量函式加0.5 CSS像素容差，每個尺寸另真實篡改DOM造成1像素裁切，確認同一判斷拒絕且還原後通過。未改網站、viewport或凍結包。QA helper SHA256 `67a720ebada29508d1e991859d25fb7b4f6a75cd7f6b4db043f50232bd92f369`；根repo `.tmp/course-valuation-20260908/valuation-live-qa-v2.log`、`valuation-live-qa-v3.log`為完整兩輪JSON，`deploy-audit.md`保留獨立核驗。

驗收範圍：SSH讀取真正發布檔案至記憶體後以隔離瀏覽器執行；外部圖片／字型封鎖。此路徑不等於已登入外網瀏覽器的完整視覺驗收，完整圖片／課程版型另由本機既有gate驗證。
