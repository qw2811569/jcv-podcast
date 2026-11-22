# EP67 今晚可用來源原件

正式registry真讀回：EP67／2026-10-28／wed／in_production。以下市場與對帳資料的實際截至日是2026-10-27，不是10/28收盤。

## ep67/.editorial-intake-staging/preclose-VcbD00/market-pack.provisional.json

```json
{
 "schema_version": "market-pack/v1",
 "episode": 67,
 "baseline_date": "2026-10-23",
 "session_dates": [
  "2026-10-27"
 ],
 "as_of": "2026-10-27",
 "fetched_at": "2026-10-27 20:30:03",
 "rows": [
  {
   "date": "2026-10-27",
   "market": "twse",
   "index_id": "TAIEX",
   "index_basis": "price_index",
   "index_close": 46096.23,
   "index_change_pts": 54.8,
   "turnover_ntd": 1031683538938,
   "turnover_scope": "all_twse_securities",
   "breadth": {
    "scope": "ordinary_share",
    "universe_count": 1087,
    "advancing": 464,
    "declining": 523,
    "unchanged": 89,
    "no_comparison": 9,
    "not_traded": 2,
    "limit_up": 9,
    "limit_down": 2,
    "limit_scope": "same_as_breadth",
    "master_reconciliation_method": "not_available",
    "unmatched_master_codes": []
   },
   "institutional_flows": {
    "dealer_proprietary": {
     "buy_ntd": 9007716092,
     "sell_ntd": 8239495006,
     "net_ntd": 768221086,
     "data_status": "published"
    },
    "dealer_hedge": {
     "buy_ntd": 35473740121,
     "sell_ntd": 48640735317,
     "net_ntd": -13166995196,
     "data_status": "published"
    },
    "investment_trust": {
     "buy_ntd": 38392407004,
     "sell_ntd": 14787900746,
     "net_ntd": 23604506258,
     "data_status": "published"
    },
    "foreign_ex_dealer": {
     "buy_ntd": 514123007104,
     "sell_ntd": 522161880243,
     "net_ntd": -8038873139,
     "data_status": "published"
    },
    "foreign_dealer": {
     "buy_ntd": 0,
     "sell_ntd": 0,
     "net_ntd": 0,
     "data_status": "published"
    },
    "three_major_total": {
     "buy_ntd": 596996870321,
     "sell_ntd": 593830011312,
     "net_ntd": 3166859009,
     "data_status": "published"
    }
   }
  },
  {
   "date": "2026-10-27",
   "market": "tpex",
   "index_id": "TPEX_WEIGHTED",
   "index_basis": "price_index",
   "index_close": 379.2,
   "index_change_pts": -2.49,
   "turnover_ntd": 176474000000,
   "turnover_scope": "tpex_listed_stocks",
   "breadth": {
    "scope": "ordinary_share",
    "universe_count": 894,
    "advancing": 305,
    "declining": 491,
    "unchanged": 74,
    "no_comparison": 0,
    "not_traded": 24,
    "limit_up": 13,
    "limit_down": 9,
    "limit_scope": "tpex_highlight_includes_conversion_certificates",
    "master_reconciliation_method": "recomputed_from_quotes",
    "unmatched_master_codes": []
   },
   "institutional_flows": {
    "foreign_ex_dealer": {
     "buy_ntd": 72533938852,
     "sell_ntd": 70187491470,
     "net_ntd": 2346447382,
     "data_status": "published"
    },
    "foreign_dealer": {
     "buy_ntd": 0,
     "sell_ntd": 0,
     "net_ntd": 0,
     "data_status": "published"
    },
    "investment_trust": {
     "buy_ntd": 6171809852,
     "sell_ntd": 3499542234,
     "net_ntd": 2672267618,
     "data_status": "published"
    },
    "dealer_proprietary": {
     "buy_ntd": 1938794943,
     "sell_ntd": 1761435877,
     "net_ntd": 177359066,
     "data_status": "published"
    },
    "dealer_hedge": {
     "buy_ntd": 2853805207,
     "sell_ntd": 2870127963,
     "net_ntd": -16322756,
     "data_status": "published"
    },
    "three_major_total": {
     "buy_ntd": 83498348854,
     "sell_ntd": 78318597544,
     "net_ntd": 5179751310,
     "data_status": "published"
    }
   }
  }
 ],
 "source_evidence": [
  {
   "source_id": "twse_index_2026-10-27",
   "role": "index_primary",
   "market": "twse",
   "metric_paths": [
    "rows[date=2026-10-27,market=twse].index_close",
    "rows[date=2026-10-27,market=twse].breadth"
   ],
   "endpoint": "TWSE MI_INDEX 價格指數",
   "returned_date": "2026-10-27",
   "raw_sha256": "b1118290810b3b4ea66fa0e53f6cfaa9e2556a95d235d12a69956b580db17f01",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "twse_index_cross_2026-10-27",
   "role": "index_cross",
   "market": "twse",
   "metric_paths": [
    "rows[date=2026-10-27,market=twse].index_close",
    "rows[date=2026-10-27,market=twse].turnover_ntd"
   ],
   "endpoint": "TWSE FMTQIK",
   "returned_date": "2026-10-27",
   "raw_sha256": "15d450af65091dc5a37795f2e04e904c04e1620c920c104348b921ea581848df",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "twse_flow_2026-10-27",
   "role": "flow_primary",
   "market": "twse",
   "metric_paths": [
    "rows[date=2026-10-27,market=twse].institutional_flows"
   ],
   "endpoint": "TWSE BFI82U",
   "returned_date": "2026-10-27",
   "raw_sha256": "0d2a8144ab5125a924935161ff4a55d1847c5ec8c95a042c04b6c0d08887acb6",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "twse_flow_cross_2026-10-27",
   "role": "flow_cross",
   "market": "twse",
   "metric_paths": [
    "rows[date=2026-10-27,market=twse].institutional_flows"
   ],
   "endpoint": "derived: TWSE T86 shares × MI_INDEX security VWAP",
   "returned_date": "2026-10-27",
   "raw_sha256": "420e72a31ca087322a99d3af2b6fbaa6def29b7fac307243d2c0241d00a705b9",
   "fetched_at": "2026-10-27 20:30:03",
   "selector": {
    "method": "detail_shares_x_daily_security_vwap",
    "input_raw_sha256": {
     "quotes": "b1118290810b3b4ea66fa0e53f6cfaa9e2556a95d235d12a69956b580db17f01",
     "institutional_detail": "d81741dfad41d893deb4b61947b374cfe228c46f082901b274e3e2e34e46140e"
    }
   }
  },
  {
   "source_id": "tpex_index_2026-10-27",
   "role": "index_primary",
   "market": "tpex",
   "metric_paths": [
    "rows[date=2026-10-27,market=tpex].index_close",
    "rows[date=2026-10-27,market=tpex].turnover_ntd"
   ],
   "endpoint": "TPEx highlight",
   "returned_date": "2026-10-27",
   "raw_sha256": "ad1c78d912793fb02ccf60443b492367d3f18641e5d0a5230931a116bcab241c",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "tpex_index_cross_2026-10-27",
   "role": "index_cross",
   "market": "tpex",
   "metric_paths": [
    "rows[date=2026-10-27,market=tpex].index_close"
   ],
   "endpoint": "TPEx tradingIndex",
   "returned_date": "2026-10-27",
   "raw_sha256": "396faa395c14c7097c8a5d499c531fad440abbcbd6ff33e58cdecb426ccb9923",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "tpex_flow_2026-10-27",
   "role": "flow_primary",
   "market": "tpex",
   "metric_paths": [
    "rows[date=2026-10-27,market=tpex].institutional_flows"
   ],
   "endpoint": "TPEx insti/summary",
   "returned_date": "2026-10-27",
   "raw_sha256": "2afe8d23a508065d27fc579c59842e8318c211af42847df73f66f1288b08e580",
   "fetched_at": "2026-10-27 20:30:03"
  },
  {
   "source_id": "tpex_flow_cross_2026-10-27",
   "role": "flow_cross",
   "market": "tpex",
   "metric_paths": [
    "rows[date=2026-10-27,market=tpex].institutional_flows"
   ],
   "endpoint": "derived: TPEx insti/dailyTrade shares × dailyQuotes security VWAP",
   "returned_date": "2026-10-27",
   "raw_sha256": "50da1b0fb89cf8dd9aca394745a7d06478efa97b7d069d12e323b3b56e3c8f78",
   "fetched_at": "2026-10-27 20:30:03",
   "selector": {
    "method": "detail_shares_x_daily_security_vwap",
    "input_raw_sha256": {
     "quotes": "b024320fab9fe43c4895a6c9894c2631c59c531f96c80439ebf1fa98b3e0fe85",
     "institutional_detail": "f07111f8111eae7ac92a068fcbeaaea524be56540bbffc1f22bbc33e8c3bed82"
    }
   }
  }
 ],
 "validation": {
  "overall": "FAIL",
  "date_coverage": "1 個交易日",
  "index_crosscheck": "pending-checker",
  "breadth_reconciliation": "pending-checker",
  "flow_identities": "pending-checker",
  "flow_crosscheck": "pending-checker",
  "errors": [
   "provisional：盤中資料不得進 canonical"
  ]
 },
 "extensions": {
  "recording_freshness": {
   "price_as_of": "2026-10-27",
   "institutional_as_of": "2026-10-27",
   "is_fallback": false,
   "fallback_reason": null
  }
 }
}

```

## ep67/weekly-scorecard-2026-10-27-data.csv

```csv
"code","name","added_date","start_date","start_open_raw","week_start_date","week_start_close_raw","end_date","end_close_raw","cumulative_cash_dividend_per_share","cumulative_published_return_pct","cumulative_debug_raw_return_pct","weekly_cash_dividend_per_share","weekly_published_return_pct","weekly_debug_raw_return_pct","weekly_event","weekly_event_yield_pct","weekly_event_value_pct","status","status_label","discipline_marker","group","source","source_memberships","official_crosscheck"
"3037","欣興","2026-05-23","2026-05-25","1020.0000","2026-10-20","1055.0000","2026-10-27","1060.0000","1.9802","4.12","3.921569","0.0000","0.47","0.473934","","","","主攻","主攻","追蹤","創意供應鏈 / 創意圖卡","創意圖卡 ABF 第3層","guc-chain","TWSE MI_INDEX 官方抽核:match"
"3711","日月光投控","2026-05-23","2026-05-25","598.0000","2026-10-20","660.0000","2026-10-27","651.0000","6.5848","9.96","8.862876","0.0000","-1.36","-1.363636","","","","主攻","主攻","追蹤","創意供應鏈 / 創意圖卡","創意圖卡 封測第4層","guc-chain","TWSE MI_INDEX 官方抽核:match"
"8046","南電","2026-05-23","2026-05-25","940.0000","2026-10-20","1305.0000","2026-10-27","1255.0000","2.0000","33.72","33.510638","0.0000","-3.83","-3.831418","","","","Watch(5/29 -9.21% 5 日對賬最差)","Watch","持倉","創意供應鏈 / 創意圖卡","創意圖卡 ABF 第3層","guc-chain","TWSE MI_INDEX 官方抽核:match"
"3189","景碩","2026-05-23","2026-05-25","664.0000","2026-10-20","945.0000","2026-10-27","941.0000","1.5176","41.95","41.716867","0.0000","-0.42","-0.423280","","","","主攻(+19.70% 5 日對賬冠軍)","主攻","追蹤","創意供應鏈 / 創意圖卡","創意圖卡 ABF 第3層","guc-chain","TWSE MI_INDEX 官方抽核:match"
"3231","緯創","2026-05-25","2026-05-26","149.5000","2026-10-20","189.0000","2026-10-27","190.5000","5.5006","31.10","27.424749","0.0000","0.79","0.793651","","","","主攻(5/29 +9.69% 兌現)","主攻","持倉","下半年 A 級","真重疊 + 5-28 A 級","overlap|a-grade","TWSE MI_INDEX 官方抽核:match"
"6669","緯穎","2026-05-25","2026-05-26","5600.0000","2026-10-20","1925.0000","2026-10-27","1950.0000","144.3915","6.44","-65.178571","0.0000","1.30","1.298701","","","","Watch(5/29 -1.45% 標籤對)","Watch","追蹤","NVIDIA / AMD 真重疊","真重疊","overlap","TWSE MI_INDEX 官方抽核:match"
"2356","英業達","2026-05-25","2026-05-26","69.0000","2026-10-20","60.0000","2026-10-27","63.0000","2.0000","-5.80","-8.695652","0.0000","5.00","5.000000","","","","Radar(5/29 +17.98% 標籤錯 已 escalate)","Radar","持倉","NVIDIA / AMD 真重疊","真重疊","overlap","TWSE MI_INDEX 官方抽核:match"
"2376","技嘉","2026-05-28","2026-05-29","350.5000","2026-10-20","355.0000","2026-10-27","357.5000","12.0000","5.42","1.997147","0.0000","0.70","0.704225","","","","主攻","主攻","持倉","下半年 A 級","5-28 A 級","a-grade","TWSE MI_INDEX 官方抽核:match"
"8086","宏捷科","2026-05-28","2026-05-29","168.5000","2026-10-20","126.0000","2026-10-27","119.0000","1.6800","-28.38","-29.376855","0.0000","-5.56","-5.555556","","","","Watch(5/29 -2.59% 控波動失效)","Watch","持倉","下半年 A 級","5-28 A 級","a-grade","TPEX dailyQuotes 官方抽核:match"

```

## ep67/weekly-scorecard-2026-10-27-weekly-scan.json

```json
{
  "meta": {
    "episode": "EP67",
    "requested_end": "2026-10-27",
    "resolved_end": "2026-10-27",
    "as_of_label": "2026-10-27（星期二）",
    "scope": "weekly_close_to_close"
  },
  "rows": [
    {
      "id": "3037",
      "name": "欣興",
      "published_return_pct": 0.473934,
      "debug_raw_return_pct": 0.473934,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 1055,
      "close_end": 1060,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3711",
      "name": "日月光投控",
      "published_return_pct": -1.363636,
      "debug_raw_return_pct": -1.363636,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 660,
      "close_end": 651,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "8046",
      "name": "南電",
      "published_return_pct": -3.831418,
      "debug_raw_return_pct": -3.831418,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 1305,
      "close_end": 1255,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3189",
      "name": "景碩",
      "published_return_pct": -0.42328,
      "debug_raw_return_pct": -0.42328,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 945,
      "close_end": 941,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3231",
      "name": "緯創",
      "published_return_pct": 0.793651,
      "debug_raw_return_pct": 0.793651,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 189,
      "close_end": 190.5,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "6669",
      "name": "緯穎",
      "published_return_pct": 1.298701,
      "debug_raw_return_pct": 1.298701,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 1925,
      "close_end": 1950,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "2356",
      "name": "英業達",
      "published_return_pct": 5,
      "debug_raw_return_pct": 5,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 60,
      "close_end": 63,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "2376",
      "name": "技嘉",
      "published_return_pct": 0.704225,
      "debug_raw_return_pct": 0.704225,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 355,
      "close_end": 357.5,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "8086",
      "name": "宏捷科",
      "published_return_pct": -5.555556,
      "debug_raw_return_pct": -5.555556,
      "return_basis": "raw_no_action",
      "return_status": "ok",
      "corporate_action_flag": false,
      "corporate_action_types": [],
      "adjustment_method": "none",
      "cash_dividend_per_share": 0,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 126,
      "close_end": 119,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 4,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TPEX dailyQuotes 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    }
  ]
}

```

## ep67/weekly-scorecard-2026-10-27-cumulative-scan.json

```json
{
  "meta": {
    "episode": "EP67",
    "requested_end": "2026-10-27",
    "resolved_end": "2026-10-27",
    "as_of_label": "2026-10-27（星期二）",
    "scope": "cumulative_since_added"
  },
  "rows": [
    {
      "id": "3037",
      "name": "欣興",
      "published_return_pct": 4.115701,
      "debug_raw_return_pct": 3.921569,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 1.980153,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 1020,
      "close_end": 1060,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 105,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3711",
      "name": "日月光投控",
      "published_return_pct": 9.96402,
      "debug_raw_return_pct": 8.862876,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 6.584838,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 598,
      "close_end": 651,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 105,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "8046",
      "name": "南電",
      "published_return_pct": 33.723404,
      "debug_raw_return_pct": 33.510638,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 2,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 940,
      "close_end": 1255,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 105,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3189",
      "name": "景碩",
      "published_return_pct": 41.945416,
      "debug_raw_return_pct": 41.716867,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 1.517564,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 664,
      "close_end": 941,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 105,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "3231",
      "name": "緯創",
      "published_return_pct": 31.104095,
      "debug_raw_return_pct": 27.424749,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 5.500622,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 149.5,
      "close_end": 190.5,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 104,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "6669",
      "name": "緯穎",
      "published_return_pct": 6.44359,
      "debug_raw_return_pct": -65.178571,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend",
        "stock_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 144.391544,
      "stock_dividend_ratio": 1.9827946,
      "subscription_ratio": null,
      "close_start": 5600,
      "close_end": 1950,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 104,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE t187ap45_L 股利金額官方抽核",
          "fields": [
            "公司代號",
            "股東配發-盈餘轉增資配股(元/股)",
            "股東配發-法定盈餘公積轉增資配股(元/股)",
            "股東配發-資本公積轉增資配股(元/股)"
          ],
          "as_of": "2026-10-27",
          "role": "stock_dividend_ratio"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "2356",
      "name": "英業達",
      "published_return_pct": -5.797101,
      "debug_raw_return_pct": -8.695652,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 2,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 69,
      "close_end": 63,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 104,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "2376",
      "name": "技嘉",
      "published_return_pct": 5.420827,
      "debug_raw_return_pct": 1.997147,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 12,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 350.5,
      "close_end": 357.5,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 101,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TWSE TWT49U 除權除息計算結果表官方抽核",
          "fields": [
            "資料日期",
            "股票代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值+息值"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TWSE MI_INDEX 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    },
    {
      "id": "8086",
      "name": "宏捷科",
      "published_return_pct": -28.379822,
      "debug_raw_return_pct": -29.376855,
      "return_basis": "total_return_adjusted",
      "return_status": "ok",
      "corporate_action_flag": true,
      "corporate_action_types": [
        "cash_dividend"
      ],
      "adjustment_method": "cash_addback_total_return",
      "cash_dividend_per_share": 1.68,
      "stock_dividend_ratio": 0,
      "subscription_ratio": null,
      "close_start": 168.5,
      "close_end": 119,
      "requested_end": "2026-10-27",
      "resolved_end": "2026-10-27",
      "trading_days_used": 101,
      "source_trace": [
        {
          "dataset": "FinMind TaiwanStockPrice 整理以官方為準",
          "fields": [
            "open",
            "close"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "FinMind TaiwanStockDividendResult 整理以官方為準",
          "fields": [
            "date",
            "stock_and_cache_dividend",
            "stock_or_cache_dividend"
          ],
          "as_of": "2026-10-27"
        },
        {
          "dataset": "TPEx exDailyQ 除權除息計算結果官方抽核",
          "fields": [
            "除權息日期",
            "代號",
            "權/息",
            "除權息前收盤價",
            "除權息參考價",
            "權值",
            "息值",
            "權值+息值",
            "現金股利",
            "每仟股無償配股"
          ],
          "as_of": "2026-10-27",
          "role": "corporate_action_amount"
        },
        {
          "dataset": "TPEX dailyQuotes 官方抽核",
          "fields": [
            "name",
            "open",
            "close"
          ],
          "as_of": "2026-10-27",
          "role": "crosscheck"
        }
      ]
    }
  ]
}

```

## 10/28當週原課綱

```json
[
  {
    "week": 8,
    "air_date": "2026-10-28",
    "episode": null,
    "chain_id": null,
    "topic_id": "ccl",
    "topic_label": "CCL／板材漲價",
    "subtitle": "OCP 過後，CCL 材料升級真的走到採購了嗎？",
    "purpose": "cross_chain",
    "revisit_of": "W07",
    "material_status": "Q4 暫定主線・錄前重排",
    "valuation_focus": null,
    "valuation_scope": [
      "pcb-ccl"
    ],
    "valuation_gap": "9/18 研究情境不能代替錄音前現價；聯茂為研究倍數，三把尺與同層公司須重算。"
  }
]
```
