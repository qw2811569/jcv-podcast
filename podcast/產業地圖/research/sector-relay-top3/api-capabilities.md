# 這次實際使用與核查的資料接口

核查日：2026-09-09(Wed)。本頁區分「API 能回資料」與「資料能否回答本題」。不用把接口存在誤當研究已完成，也不用先假設必須另買資料庫。

| 來源 | 已有能力與實測 | 本題使用方式／限制 |
| --- | --- | --- |
| FinMind TaiwanStockTotalReturnIndex | 已有 Sponsor 接口；1,179 個共同交易日與 TAIEX 含息指數 | 已與取得的 89 日 TWSE 原件逐日比對，差異 0；其餘日未完成第二源核對 |
| TWSE MI_INDEX，type=IND | 官方每日各產業報酬指數，取得 89 日後收到安全回應並停止 | 1,090 日缺口明列，上櫃結果不能代替上市；半導體大類也無法拆成封裝／HBM／2奈米 |
| TPEx indexInfo/idxsm | 58 個月原件、1,179 個共同交易日完整 | 本輪實測僅上櫃大類。上市未齊，雙市場桶結果不發布 |
| FinMind TaiwanStockPriceAdj | 2023-01-03(Tue) 全市場單日實回 2,391 列，含ETF等非普通股 | 只驗證價格能力，價格回應不認證歷史產業母體；可重跑小型快照腳本已提供 |
| FinMind TaiwanStockIndustryChain | 最新查詢 6,872 條分類；2023 全年查詢 0 條 | date 是更新日期，不能當作歷史生效日；目前全市場候選研究可以使用，歷史事前名單不可由此冒充 |
| FinMind TaiwanStockIndustryChainMoneyFlow | 2023-01-03(Tue) 實回551列；有成交額、占比及成分數 | 官方明載依目前分類回溯；是成交分布，不能命名為買賣淨流入，也沒有產業總報酬 |
| MOPS 重訊／月營收 | `api/mops-announcements.js`、`api/mops-revenue.js` 已接 | 官方公告日／時間可核發布時點；公司總營收不能代替某產品營收 |
| MOPS 歷史月營收 HTML | 2022-11、2023-01共8頁、3,743個股月份，出表時間為2026年 | 240列已放入2023-07才生效的新類，不能直接當歷史成分；具名反例另存 `mops-membership-audit.md` |
| 歷史法說與 PDF | `podcast/tools/collect-editorial-intake.mjs` 搜月份，`collect-research-documents.mjs` 封存 PDF＋SHA＋逐頁解析 | 可逐筆重建當時產品曝險；現有collector標 `publication_time_verified:false`，須核實公開時間後才進事前研究 |
| CMoney notes／鉅亨／RSS研報 | `api/cmoney-notes.js`、`api/_lib/cnyes-target-price.js`、`api/analyst-reports.js` 已接 | 公開觀點與共識來源；不是歷史成分／營收曝險資料庫 |

## 為何細支線仍須核實

實查 3037、8046 在 FinMind 是「硬板、軟板、IC載板製造」，不是獨立 ABF；3711 是 IC封裝測試，不能將所有收入算成先進封裝。台達電可同時有多個產品標籤，標籤數不是獨立成分股數或收入權重。

歷史官方文件可以補證據，所需欄位是公司、子產業、文件頁碼、原件SHA、核定公開日、適用區間與曝險依據。缺少當時產品資料者標未知；後來轉型的收入不能回填早年。只有六鏈部分龍頭文件也不能冒稱全市場同層成分已覆蓋。

## 官方說明

- [FinMind 產業鏈分類](https://finmind.github.io/tutor/TaiwanMarket/Others/)
- [FinMind 產業鏈成交分布與歷史回溯口徑](https://finmind.github.io/tutor/TaiwanMarket/Chip/)
- [TWSE 每日收盤行情](https://www.twse.com.tw/zh/trading/historical/mi-index.html)
- [TPEx 產業分類指數及其報酬指數](https://www.tpex.org.tw/zh-tw/indices/stock-index/industrial/idxsm.html)

資料缺口不改寫成策略失準，也不以現行分類替補後宣稱驗證成功。

本次 FinMind 分類／主檔四個取樣的原件與查詢參數、抓取時間及 SHA，已由暫存移至 `data/classification-probe/query-{0..3}.{json.gz,meta.json}` 保留，未存取權杖。預設研究重跑使用官方指數原件，這些能力證據不會混入績效計分。

另有[產業代碼歷史接口實測](./api-capabilities-audit.md)：核對官方代碼後，`TaiwanStockPrice` 的半導體指數 `036` 在2023-01-03(Tue)查詢回0筆；目前同日全市場還原價封包亦無三碼指數列。這只記錄實測範圍，不推論所有歷史接口都不支援，也不拿空回應補入指數計分。
