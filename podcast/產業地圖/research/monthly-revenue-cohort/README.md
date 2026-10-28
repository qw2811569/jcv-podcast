# 全市場月營收波段壓力測試 v2

這份研究只回答一個窄問題：股票在營收月份結束前已有相對動能時，下一次月營收加速，後續 5／20／60 個交易日是否呈現不同路徑？

方法狀態是 `GO-DESCRIPTIVE-ONLY`；命題不做二元通過／駁回。可公開「月份是收據 checkpoint，不是買點」；不可公開「歷史證明月營收公布後會漲」。

## 為何有 v2

v1 spec SHA-256 為 `c8076c8bf18bcf4a6b813203a96d9fa71dcff278e3a72a5aaf57544abdd14be5`。它先要求 60-session 路徑完整，才讓同一 stock-period 進 5／20-session 統計；獨立審查判定這會以較長未來存續性篩掉短窗。

v1 的 spec、runner、summary、ledgers 與 manifest 全部封存在 [v1-superseded](./v1-superseded/)，只作方法失敗證據，不再引用其短窗數字。v2 改為每個 horizon 各自做 complete-case eligibility；訊號、checkpoint、benchmark 與 date-cluster 統計沒有因績效調整。

v2 規格是 [spec.json](./spec.json)，SHA-256 `ec87afa43948be437e6f229d40c6887263b8745a96285a1fc63b2758a549ad6b`。狀態明載為 `predeclared-before-v2-recomputation-after-v1-method-audit`，沒有冒充第一次抓資料前的盲測。

## 固定方法

- 資料截止 `2026-09-01(Tue)`。
- 資料集逐項使用 `TaiwanStockMonthRevenue`、`TaiwanStockPriceAdj`、`TaiwanStockTotalReturnIndex`（`data_id=TAIEX`）。FinMind 是目前可查到的歷史 period records，可能含後續修正，不是 release-vintage database。
- 每個 checkpoint 從當期所有四碼代號、完整月營收基期與共同價格窗的公司形成母體；沒有使用 2026 熱門族群名單。
- 動能窗固定結束在營收月份最後一個 TAIEX session，往前 20 sessions；不把公告前後行情混進動能訊號。
- checkpoint 是次月 10 日之後第一個 TAIEX session，以該日收盤為起點。
- 5／20／60 sessions 各自判定 outcome path 是否完整；缺 60D 不會再排除完整的 5D／20D。
- 主要 benchmark 是 `TaiwanStockTotalReturnIndex/TAIEX`。同 checkpoint 全體 eligible 股票中位數只用來看 absolute cell，不是 receipt paired difference 的獨立驗證，因為同日共同 benchmark 在兩組相減時會代數抵消。
- 單月 YoY 加速度與 3M YoY 平均加速度都是共同主結果；三個 horizon 也全部固定列出。
- 先在每個 checkpoint 內取股票中位數，再跨 checkpoint 報中位數、正值日期比率、`n_dates` 與 `n_obs`。`n_obs` 不是獨立交易次數。
- 相鄰月的 20／60-session outcome 互相重疊。v2 不發布無法處理這項序列相依的簡單 i.i.d. bootstrap 區間。

## 母體

| Horizon | Candidates | Eligible | Excluded | Eligible stocks | Checkpoints | 最後可用營收期 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 5 sessions | 92,113 | 85,178 | 6,935 | 2,174 | 43 | 2026-07 |
| 20 sessions | 92,113 | 82,937 | 9,176 | 2,170 | 42 | 2026-06 |
| 60 sessions | 92,113 | 78,413 | 13,700 | 2,154 | 40 | 2026-04 |

輸入 ledger 共 941 列：1 組 total-return benchmark、58 個全市場月營收 snapshots、882 個全市場單日調整價 snapshots。月營收與價格 snapshots 都有日期、唯一代號與最低筆數 gate；月營收另有相鄰月份四碼筆數衰退超過 20% 就中止的 fail-closed gate。逐筆排除保存在 `exclusions.jsonl.gz`。

## Holdout 的 receipt 增量

下表在各 horizon 自己完整的「月結前相對動能為正」樣本中，比較同一 checkpoint 的正收據組中位數減非正收據組中位數；期間為 checkpoint year ≥ 2025。

| 收據定義 | 5 sessions | 20 sessions | 60 sessions |
| --- | ---: | ---: | ---: |
| 單月 YoY 加速度 | +0.4894pp；70.0%；20 dates | +0.4687pp；63.2%；19 dates | +1.3863pp；64.7%；17 dates |
| 3M YoY 平均加速度 | +0.3062pp；65.0%；20 dates | +0.4842pp；78.9%；19 dates | +0.9669pp；76.5%；17 dates |

每格依序是「日期配對中位差；正值日期比率；可配對 checkpoint 數」。描述上六格皆為小幅正差，但這仍不能變成「月營收是買點」：

- 兩個 20-session「正動能＋正收據」cell 相對同 checkpoint 全體 eligible 股票中位數，分別只有 `-0.1764%` 與 `-0.0419%`，正值日期比率皆 `47.4%`。
- 歷史 period records 不是公告當時 vintage；沒有交易成本、流動性、重疊持倉、產業／市值控制或真實個別公告時刻。
- 20／60-session 月份彼此序列重疊，不能把 checkpoint 當完全獨立樣本。

因此可用結論是：**單月營收在本歷史樣本呈現小幅方向差，但不足以單獨授權進場或加碼；它只能是 checkpoint，後面仍要接產品組合、毛利率、訂單／出貨與同層廣度。**

## 重跑與驗證

```bash
node --env-file=.env.local docs/self-media/podcast/產業地圖/research/monthly-revenue-cohort/run.mjs
node docs/self-media/podcast/產業地圖/research/monthly-revenue-cohort/verify.mjs
```

Raw API cache 只放 `.tmp/industry-map-monthly-revenue-cohort/cache/`，不會把 token 寫進研究目錄。正式 artifact 由 [run-manifest.json](./run-manifest.json) 記 SHA-256。
