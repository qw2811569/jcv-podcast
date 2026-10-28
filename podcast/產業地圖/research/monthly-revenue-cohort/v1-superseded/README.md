# 全市場月營收波段壓力測試

這份研究只回答一個窄問題：**股票在營收月份結束前已具相對動能時，下一次月營收加速，是否穩定增加後續 5／20／60 個交易日的相對報酬？**

結論是 `GO-DESCRIPTIVE-ONLY`，但研究命題為 `NO-STABLE-INCREMENTAL-RECEIPT-EDGE-DEMONSTRATED`。可以公開「月份與單一月營收不是買點」；不能公開「歷史證明月營收公布後會漲」。

## 固定方法

- 規格先鎖：[spec.json](./spec.json)，SHA-256 `c8076c8bf18bcf4a6b813203a96d9fa71dcff278e3a72a5aaf57544abdd14be5`。
- 資料截止 `2026-09-01(Tue)`。
- 三個資料集逐項使用：`TaiwanStockMonthRevenue`、`TaiwanStockPriceAdj`、`TaiwanStockTotalReturnIndex`（`data_id=TAIEX`）。
- 每個 checkpoint 從當時所有有四碼代號、完整月營收基期與完整共同價格窗的公司形成母體；沒有使用 2026 年熱門族群名單。
- 動能窗固定結束在營收月份最後一個 TAIEX 交易日，往前 20 sessions；不把公告前後幾天混進動能訊號。
- checkpoint 固定為次月 10 日之後第一個 TAIEX session，以該日收盤為起點，固定列 5／20／60 sessions。
- 主要 benchmark 是 `TaiwanStockTotalReturnIndex/TAIEX`；另以同 checkpoint 全體 eligible 股票報酬中位數做橫斷面去中位數。
- 兩種收據訊號都是事前主結果：單月 YoY 加速度、3 個月 YoY 平均加速度。禁止只挑較漂亮的一種。
- 統計單位先在每個 checkpoint 內取股票中位數，再跨 checkpoint 報中位數與正值比率；`n_obs` 不是獨立交易次數。

## 母體與結果

- 正式輸入請求共 932 組：1 組 total-return benchmark、58 個全市場月營收 snapshots、873 個全市場單日調整價 snapshots；沒有 API rate-limit 或 payload gate failure。
- 2,154 檔曾進 eligible 母體，78,413 筆 eligible stock-month，40 個有完整 60-session 路徑的 checkpoint。
- 13,700 筆排除逐筆留在 `exclusions.jsonl.gz`。資料截止下，2026-05、2026-06、2026-07 營收期還沒有完整 60-session 路徑，因此整月保留為排除，不拿較短窗口硬湊。

Holdout（checkpoint year ≥ 2025）中，在「月結前相對動能為正」的同一層比較，正收據相對非正收據的日期配對中位差如下：

| 收據定義 | 5 sessions | 20 sessions | 60 sessions |
| --- | ---: | ---: | ---: |
| 單月 YoY 加速度 | +0.5608pp `[+0.0494, +0.7679]` | +0.5342pp `[-0.4138, +1.5843]` | +1.3863pp `[-0.0205, +3.6282]` |
| 3M YoY 平均加速度 | +0.4351pp `[-0.1173, +0.8246]` | +0.5546pp `[+0.3297, +1.2022]` | +0.9669pp `[+0.0094, +2.1433]` |

> 上表刻意不把 bootstrap 區間叫做信賴區間或顯著性；20／60-session 結果在相鄰月 checkpoint 之間高度重疊，這個 resampling 也沒有消除序列相依。

兩種事前訊號在不同 horizon 並未同時給出一致的穩健邊界。因此，較誠實的說法是：**月營收可能帶來小幅方向性資訊，但不足以單獨授權進場或加碼；它只能是下一張收據的 checkpoint。**

## 重跑

```bash
node --env-file=.env.local docs/self-media/podcast/產業地圖/research/monthly-revenue-cohort/run.mjs
node docs/self-media/podcast/產業地圖/research/monthly-revenue-cohort/verify.mjs
```

Raw API response cache 只放 `.tmp/industry-map-monthly-revenue-cohort/cache/`，不會把 token 或完整上游 response 寫進研究目錄。重跑產物由 [run-manifest.json](./run-manifest.json) 記 SHA-256。
