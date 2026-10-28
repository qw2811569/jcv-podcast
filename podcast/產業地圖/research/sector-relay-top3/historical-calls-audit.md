# 歷史主張與公開替代資料稽核

稽核日：2026-09-09(Wed)。結果截點：2026-09-08(Tue)。唯讀盤點既有主張；沒有改寫舊稿、補寫舊預測的持有期間，或下載大量音檔。

## 結論與範圍

**下列已查 manifests 中，原先即固定「產業主線接棒後 60 個交易日進入全市場前三強」、具事前可驗版本及完整分類母體、且結果已成熟的樣本為 0。** 這是本次已查範圍的結論，不代表全部歷史節目都沒有產業觀點。既有週頻選股有價值，但不能改成原先未承諾的 60 日命中率。

現在可分開做兩件事：既有週頻主張依原規則結算；較早公開內容整理成歷史案例研究。後者若事後才加上 60 日視窗，必須標明「事後案例分析」，並包含同時期失敗、觀望與空手主張，不能當成事前登記的策略驗證。

## 已查結構化資料

下列路徑相對於 `docs/self-media/podcast/`。筆數之間可能重疊，不可相加當獨立樣本數。

| 檔案 | 已查範圍 | 原規則／限制 |
| --- | --- | --- |
| `data/strategy-evaluation/issuance-index.json` | 1 個 cohort：EP46，2026-08-14(Fri) | `q1-a2-live-vs-a1-shadow`，週頻；相關有效性另受原 issuance／void 規則約束。 |
| `data/strategy-evaluation/a3-a2-issuance-index.json` | 1 個 cohort：EP52，2026-09-04(Fri) | `q1-a3-live-vs-a2-shadow`，固定個股名單；結果尚未成熟。 |
| `data/strategy-evaluation/research-mainline-shadow-index.json` | 2 個 cohorts：EP50，2026-08-30(Sun)；EP52，2026-09-04(Fri) | EP50 為旺矽 6223 個股 pilot；EP52 為 CASH。不是六條產業的 60 日全市場排序。 |
| `data/strategy-evaluation/research-mainline-shadow-policy-v1.json` | 上列 research-first policy | 明訂 `MONDAY_OPEN`，評分 `monday_open_to_friday_close_return_pct`；不可事後換成 60 日。 |
| `ep{38,40,42,44,46,48,50,52}/published-calls.json` | 8 份、61 筆 calls；各集筆數 11／7／8／8／8／7／7／5 | `window` 皆下一週；最早 issued 為 2026-07-17(Fri)。沒有成熟的 60 日原定命題。 |
| `data/forecast-roster.json` | 較早 EP32：2026-06-26(Fri)，12 rows；EP34：2026-07-03(Fri)，19 rows | 分組敘述包含 primary／evidence／counter-example 等角色，不是全部可算預測；亦為週頻、缺全市場固定分類母體。 |

61 筆 calls 是檔案內列數，不等於 61 個獨立產業判斷，也不保證每一列都已對外發布。8 份 `published-calls.json` 中，僅 EP40／42／44 有非空 `published_at`；其中僅 EP44 有非空 `published_urls`。必須另讀原始對外版本，不能用檔名推定已發布。

`ep52/production-run-receipt.json` 本次讀到 `disposition: REVIEW_REQUIRED`、`release_data_status: INCOMPLETE`；它證明該次工程執行狀態，不證明全部資產已發布。另一方面，`ep52/published-audio-source.json` 留有 Firstory、Apple、音檔 SHA 與上架時間，是公開音訊的另一類證據。兩者不能混為一談。

## 較早公開節目：有案例，尚非 60 日事前驗證樣本

本次唯讀查詢 [Firstory 官方 RSS](https://feed.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4)，回傳 53 集。EP00–EP29 共 30 集位於 2026-03-12(Thu) 至 2026-06-17(Wed)；其中較早的節目可供後續建立成熟的歷史案例，仍需逐筆交易日對齊與原音確認。

| 原始公開入口 | 可研究的觀點線索 | 不可直接算 60 日命中的原因 |
| --- | --- | --- |
| [EP19，2026-05-13(Wed)](https://open.firstory.me/story/cmp4562bl0mru01xd37694ig8) | 記憶體主線延續、金融與生技資金移動。 | 現在的 RSS 敘述可變動；須核對當時音訊措辭、範圍與期間，尚無完整全市場 PIT 分類。 |
| [EP20，2026-05-15(Fri)](https://open.firstory.me/story/cmp71w53c01al01vi1ca7c2e3) | 記憶體主線、華邦電／南亞科；光通訊等待條件。 | 週頻觀察不能事後改寫為「一季內產業前三強」。應保留主張、觀望及失效條件。 |
| [EP11，2026-04-15(Wed)](https://open.firstory.me/story/cmo01fuhv01gf01vq2ga5cwki) | 研究未來三個月的投資方法。 | 一般方法論談三個月，不等於事前指定某產業及全市場排名標準。 |

RSS 的發布時間可證明集數存在，不能單獨證明今天看到的 description 就是當天文字。後續若做語意案例，保存 GUID、官方音訊 URL／SHA、實際發話逐字及時間碼；找不到原始內容就維持未核，不幫舊稿補主線或 60 日承諾。

## TWSE 月報／月訊能否替代逐日產業報酬指數

| 已查官方來源 | 實際取得／核對內容 | 對本次回測的判定 |
| --- | --- | --- |
| [股價指數月報入口](https://www.twse.com.tw/zh/trading/statistics/index01.html) | 公開索引文字只有年度查詢表單；本機第一次讀頁即回存取阻擋頁。本次未取得該表單的報表 endpoint 與完整月資料。 | **未驗證**月檔是否含逐日產業總報酬指數。不能據頁名宣稱可以取代逐日請求，也不能斷言完全沒有。停止重試受阻頁。 |
| [集中市場月訊：2026 年 4 月，10 頁 PDF](https://www.twse.com.tw/rwd/staticFiles/product/publication/0005000110.pdf) | 第 3 頁為大盤／寶島指數當月走勢與月漲跌、極值；其餘有市值、成交、監理、國際比較、金融大事紀與證券異動。 | 本份 PDF **沒有完整「每日 × 各產業」總報酬指數數值表**，不能取代 60 交易日回測所需端點；金融大事紀可供背景案例，事件日仍與出版日分開。 |
| [TWSE OpenAPI 官方目錄](https://openapi.twse.com.tw/) | 有 `indicesReport/MI_5MINS_HIST`（大盤價指數）及 `indicesReport/MFI94U`（大盤報酬指數）等項。 | 目錄中可見的大盤指數項目，不等於已取得所有產業的歷史報酬序列。本次沒有驗成新的產業 TR 月檔來源。 |

`MI_INDEX` 受阻狀態交由主研究紀錄保留，本子任務沒有再請求該 endpoint，也沒有更換身分或其他繞過方式。月訊內容與月報資料是不同產品，不能以其中一份 PDF 推論另一份報表的所有欄位。

## 已有 API 的有界價格 probe

新 runner：`stock-snapshots.mjs`；測試：`stock-snapshots.test.mjs`，6／6 通過。預設只產生計畫，需要 `--collect` 才抓資料；每個請求只取指定交易日的 `TaiwanStockPriceAdj`，不帶今日 `StockInfo`，保留原始 ETF 等證券。

依本次 spec／calendar，45 個決策點推得 93 個不重複日期，範圍 2022-10-07(Fri) 至 2026-08-28(Fri)。**93 日期批次已停止；僅保留一個日期的驗證，其他 92 個未要求抓取，不是 API 缺檔。**

- 真實取樣：2023-01-03(Tue)，2,391 筆，2,391 筆有正的還原收盤價，45 筆交易量為零。
- raw 453,935 bytes；gzip 96,429 bytes。保存 `data/stock-price-adj-2023-01-03.json.gz` 與 `data/stock-snapshots-manifest.json`。
- manifest 留來源 URL、exact date、擷取時間、原始回應與 gzip 的 SHA-256。續跑先核對兩種 SHA 及全部列日期，合格快取不再打 API。
- runner 有 150 日期上限、單回應 8 MiB 上限、20 秒請求 timeout、800 ms 請求間隔；沒有自動重試。錯日、錯狀態、重複代碼、毀損快取與傳輸失敗均拒收；不輸出 token 或錯誤 body。
- 這只驗證已授權 API 能供應該日期的多證券還原價。**價格回應不證明普通股母體完整，也不證明 PIT 產業歸屬。** MOPS 歷史月份檔已發現分類回填，詳見 `mops-membership-audit.md`；在分類問題解決前不擴大抓取。
