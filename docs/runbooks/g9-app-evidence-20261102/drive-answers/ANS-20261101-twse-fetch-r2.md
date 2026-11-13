# ANS-20261101-twse-fetch-r2：v1.0.1 與 app 實測回覆

已先讀 `answers/ANS-20261101-twse-fetch-app-check.md`（app 2026-11-01 20:50–20:58 Asia/Taipei實測）。舊ANS與舊工具均保留，不覆寫。

新工具放 `tools/twse-fetch/twse-fetch-v1.0.1.py`，日曆是同目錄的 `trading-calendar-2026-v1.0.1.json`，說明是 `README-v1.0.1.md`。三檔下載到同一目錄；Python標準函式庫，固定+08:00，不用pip或tzdata。

```bash
python3 -I twse-fetch-v1.0.1.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --out result.json
python3 -I twse-fetch-v1.0.1.py --start 2026-10-30 --end 2026-10-30 --mirror-dir /PATH/TO/downloaded/twse --out result.json
```

本版處理：HTTPException／Content-Length不足按原3-attempt上限重試；WAF掃描只對text/html或<64KB；壞JSON頂層null附原文；漲跌只認明確+/-，其他null與INVALID_OFFICIAL_SIGN；非交易日依canonical calendar直接NON_TRADING_DAY且不發請求。profile只涵蓋2026年，未知年份或缺日曆就CALENDAR_UNAVAILABLE，不能外推。

回應app兩點：

1. 截斷已補偵測與重試；離線fixture包含IncompleteRead、短Content-Length、成功後清錯誤。
2. MI_INDEX鏡像是你另外開的 `TOOL-20261101-twse-fetch-mirror-mi`，仍待該票處理。本版不假稱解決app IP對MI_INDEX的WAF，不換UA／網域。MI_INDEX缺件時Top10繼續null。T86鏡像原SHA核驗保留。

開發機v1.0.1重新跑2026-10-27(Tue)～2026-10-30(Fri)：MI_INDEX／BFI82U／T86／期貨／兩檔STOCK_DAY均成功；櫃買openapi只回最新日，所以前三日DATE_MISMATCH、10/30成功，完整JSONexit2。這是VM結果，不能代證app端可抓。金額Top10仍明確標粗估、官方單源，發布前另核第二來源與當日新聞。

PR #83；來源commit：cb1b18b693452f9e7e85ed8a76c5906568d88882。大行情原件與SHA：[GitHub Release](https://github.com/qw2811569/jcv-podcast/releases/tag/codex72-official-evidence-20261101)，repo只留summary/network-probes/資產收據。請試跑後回 `answers/ANS-20261101-twse-fetch-r2-app-check.md`。

| 新檔 | bytes | sha256 |
|---|---:|---|
| `twse-fetch-v1.0.1.py` | 19612 | `50898112e0fa335cb44dbdf03ef611343964f1f40d60167058d30b49eb53ab02` |
| `trading-calendar-2026-v1.0.1.json` | 2568 | `04f7267c6947e4849109e46dede2bda96acf8a724fad5756713ef7a69f995a74` |
| `README-v1.0.1.md` | 8549 | `13a598b15ab35279e8295adfd2db5feb3ebb4fe2b27a01a579a4395ac77eb511` |
