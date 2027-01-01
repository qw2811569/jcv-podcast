#!/usr/bin/env python3
"""Regression tests for scan_biaotai return-window corporate actions."""
from __future__ import annotations

import argparse
from contextlib import ExitStack
from datetime import date, timedelta
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import urllib.parse


MODULE_PATH = Path(__file__).resolve().parents[1] / "tools" / "scan_biaotai.py"
SPEC = importlib.util.spec_from_file_location("scan_biaotai", MODULE_PATH)
assert SPEC and SPEC.loader
SCAN = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SCAN)

EXDAILYQ_FIELDS = [
    "除權息日期", "代號", "名稱", "除權息前收盤價", "除權息參考價", "權值", "息值", "權值+息值",
    "權/息", "漲停價", "跌停價", "開始交易基準價", "減除股利參考價", "現金股利", "每仟股無償配股",
    "現金增資股數", "現金增資認購價", "公開承銷股數", "員工認購股數", "原股東認購股數", "按持股比例仟股認購",
]


def _exdailyq_row(
    *, day: str = "115/08/10", code: str = "9999", cash: str = "0",
    stock_per_k: str = "0", sub_shares: str = "0", sub_price: str = "0",
    orig_shares: str = "0", per_k_sub: str = "0",
) -> list[str]:
    return [
        day, code, f"假股{code}", "100", "98", "0", cash, cash, "除息",
        "110", "90", "98", "98", cash, stock_per_k, sub_shares, sub_price,
        "0", "0", orig_shares, per_k_sub,
    ]


def _exdailyq_body(rows: list[list[str]], *, stat: str = "ok", date_range: str = "20260724~20260821", fields: list[str] | None = None, total: int | None = None) -> dict:
    return {
        "stat": stat,
        "date": date_range,
        "tables": [{
            "title": "",
            "totalCount": len(rows) if total is None else total,
            "fields": EXDAILYQ_FIELDS if fields is None else fields,
            "data": rows,
        }],
    }


def _twse_empty() -> dict:
    return {"stat": "OK", "fields": ["資料日期", "股票代號", "權值+息值", "權/息", "詳細資料"], "data": []}


def _write_ledger(tmp: Path, events: dict | None = None) -> Path:
    path = tmp / "ledger.json"
    path.write_text(json.dumps({
        "covered_from": "2026-06-30",
        "covered_to": "2026-08-12",
        "events": events or {},
    }, ensure_ascii=False), encoding="utf-8")
    return path


class _FakeFetcher:
    def __init__(self, responses: dict[str, object]) -> None:
        self.responses = responses
        self.calls: list[tuple[str, str]] = []
        self.sources: dict[str, dict] = {}

    def json(self, source: str, url: str, cache_name: str, validator=None, max_age_seconds=None, refetch_invalid_cache=False, **_kwargs):
        self.calls.append((url, cache_name))
        resp = self.responses[cache_name]
        if isinstance(resp, Exception):
            raise resp
        if validator is not None:
            validator(resp)
        self.sources[cache_name] = {"source": source, "url": url, "cache": cache_name, "sha256": "0" * 64}
        return resp


class ReturnWindowTests(unittest.TestCase):
    def test_ma20_action_before_baseline_is_not_weekly_return_action(self) -> None:
        events = [
            {
                "date": "2026-07-20(Mon)",
                "cash_dividend": 1.5,
                "stock_dividend_ratio": 0.5,
            },
            {
                "date": "2026-07-28(Tue)",
                "cash_dividend": 2.0,
                "stock_dividend_ratio": 0.0,
            },
        ]
        selected = SCAN.return_window_events(
            events, date(2026, 7, 24), date(2026, 7, 29)
        )
        self.assertEqual([item["date"] for item in selected], ["2026-07-28(Tue)"])

    def test_single_cash_and_stock_event_matches_published_formula(self) -> None:
        actual = SCAN.adjusted_total_return_pct(
            100.0,
            90.0,
            [{
                "date": "2026-07-28(Tue)",
                "cash_dividend": 2.0,
                "stock_dividend_ratio": 0.1,
            }],
        )
        expected = ((90.0 * 1.1 + 2.0) / 100.0 - 1.0) * 100.0
        self.assertAlmostEqual(actual, expected, places=12)

    def test_multiple_events_multiply_shares_and_cashflows_in_date_order(self) -> None:
        actual = SCAN.adjusted_total_return_pct(
            100.0,
            80.0,
            [
                {
                    "date": "2026-07-27(Mon)",
                    "cash_dividend": 2.0,
                    "stock_dividend_ratio": 0.1,
                },
                {
                    "date": "2026-07-29(Wed)",
                    "cash_dividend": 1.0,
                    "stock_dividend_ratio": 0.2,
                },
            ],
        )
        # Event 1: shares 1 -> 1.1, cash +2.
        # Event 2: shares 1.1 -> 1.32, cash +(1.1 * 1).
        expected = ((80.0 * 1.32 + 3.1) / 100.0 - 1.0) * 100.0
        self.assertAlmostEqual(actual, expected, places=12)

    def test_subscription_cash_outflow_and_new_shares_are_both_counted(self) -> None:
        actual = SCAN.adjusted_total_return_pct(
            100.0,
            95.0,
            [{
                "date": "2026-07-29(Wed)",
                "subscription_ratio": 0.1,
                "subscription_price": 50.0,
            }],
        )
        expected = ((95.0 * 1.1 - 5.0) / 100.0 - 1.0) * 100.0
        self.assertAlmostEqual(actual, expected, places=12)


class TpexExDailyQCoverageTests(unittest.TestCase):
    ACTION_START = date(2026, 7, 24)
    WEEK_END = date(2026, 8, 21)
    EX_CACHE = "tpex_exdailyq_20260724_20260821.json"
    TWSE_CACHE = "twse_exright_20260724_20260821.json"

    def _run_fetch(self, tmp: Path, prepost_rows: list[dict], ex_resp: object, ledger_events: dict | None = None):
        ledger = _write_ledger(tmp, ledger_events)
        fetcher = _FakeFetcher({
            self.TWSE_CACHE: _twse_empty(),
            "tpex_prepost.json": prepost_rows,
            self.EX_CACHE: ex_resp,
        })
        listed, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=ledger)
        return listed, tpex, cov, fetcher

    def test_branch1_prepost_covers_window_skips_exdailyq_and_ledger(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            _, tpex, cov, fetcher = self._run_fetch(
                Path(td),
                [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150724", "CashDividend": "1.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                AssertionError("must not call exDailyQ"),
                ledger_events={"9998": [{"date": "2026-08-05", "cash": 3.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]},
            )
        self.assertFalse(any("exdailyq" in name for _, name in fetcher.calls))
        self.assertEqual(cov["tpex_covers_window"], True)
        self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost")
        self.assertEqual(cov["effective_from"], "2026-07-24")
        self.assertEqual(list(tpex), ["9999"])
        self.assertNotIn("9998", tpex)

    def test_branch2_exdailyq_success_unit_conversion_and_single_source(self) -> None:
        rows = [
            _exdailyq_row(day="115/07/27", code="9999", cash="2.5"),
            _exdailyq_row(day="115/08/05", code="9998", stock_per_k="100"),
            _exdailyq_row(day="115/08/10", code="9997", sub_shares="20000000", sub_price="71.00", orig_shares="16000000", per_k_sub="127.41952760"),
            _exdailyq_row(day="bad", code="00999B", cash="--"),
        ]
        with tempfile.TemporaryDirectory() as td:
            _, tpex, cov, fetcher = self._run_fetch(
                Path(td),
                [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150810", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0.1592744095", "SubscriptionPricePerShare": "71"}],
                _exdailyq_body(rows),
                ledger_events={"9995": [{"date": "2026-07-29", "cash": 4.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]},
            )
        ex_calls = [(u, n) for u, n in fetcher.calls if n == self.EX_CACHE]
        self.assertEqual(len(ex_calls), 1)
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(ex_calls[0][0]).query)
        self.assertEqual(qs["startDate"], ["2026/07/24"])
        self.assertEqual(qs["endDate"], ["2026/08/21"])
        self.assertEqual(cov["tpex_covers_window"], True)
        self.assertEqual(cov["tpex_source"], "TPEx exDailyQ")
        self.assertEqual(cov["effective_from"], "2026-07-24")
        self.assertIsNone(cov["tpex_exdailyq_error"])
        self.assertEqual([item["stock_id"] for item in cov["tpex_exdailyq_skipped"]], ["00999B"])
        self.assertEqual(sorted(tpex), ["9997", "9998", "9999"])
        self.assertAlmostEqual(tpex["9999"][0]["cash_dividend"], 2.5, places=12)
        self.assertAlmostEqual(tpex["9998"][0]["stock_dividend_ratio"], 0.1, places=12)
        expected_sub = (127.41952760 / 1000.0) * 20000000 / 16000000
        self.assertAlmostEqual(tpex["9997"][0]["subscription_ratio"], expected_sub, places=12)
        self.assertAlmostEqual(tpex["9997"][0]["subscription_price"], 71.0, places=12)
        self.assertEqual(tpex["9999"][0]["source"], "TPEx exDailyQ")

    def test_branch2_zero_rows_and_real_official_fetcher_caching(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cache_dir = Path(td) / "cache"
            ledger = _write_ledger(Path(td))
            fetcher = SCAN.OfficialFetcher(cache_dir=cache_dir)
            payloads = {
                "twse_exright": _twse_empty(),
                "tpex_exright_prepost": [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150825", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                "exDailyQ": _exdailyq_body([]),
            }

            class _Resp(io.BytesIO):
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    self.close()

            def fake_urlopen(req, timeout=90):
                url = req.full_url
                key = "exDailyQ" if "exDailyQ" in url else ("tpex_exright_prepost" if "tpex_exright_prepost" in url else "twse_exright")
                return _Resp(json.dumps(payloads[key]).encode("utf-8"))

            with patch.object(SCAN.urllib.request, "urlopen", side_effect=fake_urlopen), patch.object(SCAN.time, "sleep"):
                _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=ledger)
            self.assertEqual(tpex, {})
            self.assertEqual(cov["tpex_covers_window"], True)
            self.assertEqual(cov["tpex_source"], "TPEx exDailyQ")
            self.assertIn(self.EX_CACHE, fetcher.sources)
            self.assertTrue((cache_dir / self.EX_CACHE).is_file())

    def test_branch3_fallbacks_mark_unverified_and_keep_ledger_events(self) -> None:
        prepost = [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "1.0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}]
        ledger_events = {"9998": [{"date": "2026-08-03", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]}
        bad_cases = [
            ("wrong_date", _exdailyq_body([], date_range="20260725~20260821")),
            ("wrong_total_count", _exdailyq_body([], total=2)),
            ("network_error", RuntimeError("connection refused")),
            ("stat_error", _exdailyq_body([], stat="error")),
            ("missing_field", _exdailyq_body([], fields=EXDAILYQ_FIELDS[:-1])),
            ("out_of_window", _exdailyq_body([_exdailyq_row(day="115/07/23", code="00999B")])),
            ("all_rows_skipped", _exdailyq_body([_exdailyq_row(day="bad", code="00999B")])),
            ("common_dash", _exdailyq_body([_exdailyq_row(code="9999", cash="--")])),
            ("common_blank", _exdailyq_body([_exdailyq_row(code="9999", cash="")])),
            ("common_none", _exdailyq_body([_exdailyq_row(code="9999", cash=None)])),  # type: ignore[arg-type]
            ("common_pending", _exdailyq_body([_exdailyq_row(code="9999", cash="尚未公告")])),
            ("common_negative", _exdailyq_body([_exdailyq_row(code="9999", cash="-1")])),
            ("common_zero_orig", _exdailyq_body([_exdailyq_row(code="9999", sub_shares="1000", sub_price="50", orig_shares="0", per_k_sub="10")])),
            ("common_zero_sub_price", _exdailyq_body([_exdailyq_row(code="9999", sub_shares="1000", sub_price="0", orig_shares="1000", per_k_sub="10")])),
            ("common_all_zero", _exdailyq_body([_exdailyq_row(code="9999", cash="0", stock_per_k="0", sub_shares="0", sub_price="0", orig_shares="0", per_k_sub="0")])),
        ]
        for name, ex_resp in bad_cases:
            with self.subTest(case=name), tempfile.TemporaryDirectory() as td:
                cache_dir = Path(td) / "cache"
                ledger = _write_ledger(Path(td), ledger_events)
                fetcher = _FakeFetcher({
                    self.TWSE_CACHE: _twse_empty(),
                    "tpex_prepost.json": prepost,
                    self.EX_CACHE: ex_resp,
                })
                _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=ledger)
                self.assertEqual(cov["tpex_covers_window"], False, name)
                self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost+ledger_unverified", name)
                self.assertEqual(cov["effective_from"], "2026-08-15", name)
                self.assertTrue(cov["tpex_exdailyq_error"], name)
                self.assertNotIn(self.EX_CACHE, fetcher.sources, name)
                self.assertFalse((cache_dir / self.EX_CACHE).exists(), name)
                self.assertIn("9999", tpex, name)
                self.assertIn("9998", tpex, name)

    def test_branch2_missing_known_prepost_event_falls_back_to_branch3(self) -> None:
        prepost = [
            {"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"},
        ]
        ledger_events = {"9998": [{"date": "2026-08-03", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]}
        for name, ex_body in (
            ("empty_exdailyq", _exdailyq_body([])),
            ("other_stock_only", _exdailyq_body([_exdailyq_row(day="115/08/15", code="9997", cash="1.0")])),
        ):
            with self.subTest(case=name), tempfile.TemporaryDirectory() as td:
                _, tpex, cov, fetcher = self._run_fetch(Path(td), prepost, ex_body, ledger_events=ledger_events)
                self.assertIs(cov["tpex_covers_window"], False, name)
                self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost+ledger_unverified", name)
                self.assertIn("9999", cov["tpex_exdailyq_error"], name)
                self.assertIn("缺少滾動快照已知事件", cov["tpex_exdailyq_error"], name)
                self.assertNotIn(self.EX_CACHE, fetcher.sources, name)
                self.assertIn("9999", tpex, name)
                self.assertIn("9998", tpex, name)

    def test_same_day_duplicate_common_stock_rows_fall_back_to_branch3(self) -> None:
        ledger_events = {"9998": [{"date": "2026-08-03", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]}
        dup_cases = [
            ("exdailyq_identical", [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}], _exdailyq_body([_exdailyq_row(day="115/08/10", code="9999", cash="2.5"), _exdailyq_row(day="115/08/10", code="9999", cash="2.50")]), True),
            ("exdailyq_split_cash_stock", [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}], _exdailyq_body([_exdailyq_row(day="115/08/10", code="9999", cash="2.5"), _exdailyq_row(day="115/08/10", code="9999", stock_per_k="100")]), True),
            ("prepost_dup_covering_start", [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150724", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}, {"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150724", "CashDividend": "2.50", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}], AssertionError("must not call exDailyQ"), False),
            ("prepost_dup_after_start", [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}, {"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150815", "CashDividend": "0", "StockDividendRatio": "0.1", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}], AssertionError("must not call exDailyQ"), False),
        ]
        for name, prepost, ex_resp, expect_ex_call in dup_cases:
            with self.subTest(case=name), tempfile.TemporaryDirectory() as td:
                _, tpex, cov, fetcher = self._run_fetch(Path(td), prepost, ex_resp, ledger_events=ledger_events)
                self.assertEqual(any(n == self.EX_CACHE for _, n in fetcher.calls), expect_ex_call, name)
                self.assertIs(cov["tpex_covers_window"], False, name)
                self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost+ledger_unverified", name)
                self.assertIn("多列事件", cov["tpex_exdailyq_error"], name)
                self.assertNotIn(self.EX_CACHE, fetcher.sources, name)
                self.assertIn("9998", tpex, name)

    def test_branch3_end_to_end_main_finishes_with_unknown_tpex_status(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as td:
            repo = Path(td)
            root = repo / "podcast"
            tools = root / "tools"
            (tools / "lib").mkdir(parents=True)
            (root / "ep70").mkdir()
            (root / "data").mkdir()
            shutil.copy(repo_root / "podcast/tools/scan_biaotai.py", tools / "scan_biaotai.py")
            for name in ("friday-release-route.mjs", "workspace-roots.mjs", "sha256.mjs"):
                shutil.copy(repo_root / "podcast/tools/lib" / name, tools / "lib" / name)
            (root / "data/tpex-corporate-actions.json").write_text(json.dumps({
                "covered_from": "2026-06-30",
                "covered_to": "2026-10-20",
                "events": {"9998": [{"date": "2026-10-20", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]},
            }), encoding="utf-8")
            config = b'{"recordingNotionWriter":"claude-app"}'
            (repo / ".podcast-local.json").write_bytes(config)
            entry = {"episode": 70, "air_date": "2026-11-06", "slot_type": "fri", "status": "in_production"}
            (root / "episode-registry.json").write_text(json.dumps({"active_episode": "ep70", "episodes": {"ep70": entry}}))
            route = {
                "schema": "friday-release-route/v1", "episode": "ep70", "air_date": "2026-11-06",
                "route": "app-owner-ruled", "adoption": "R075/G15-2026-11-02", "producer": "post-close-trigger",
                "declared_at": "2026-11-06T08:30:00Z",
                "registry_identity": {k: entry[k] for k in ("episode", "air_date", "slot_type")},
                "configuration_scope": "route-fields/v1", "configuration_sha256": hashlib.sha256(config).hexdigest(),
            }
            (root / "ep70/friday-release-route.json").write_text(json.dumps(route))
            calendar = b'{"synthetic_calendar_bytes":true}'
            (root / "ep70/research-mainline-trading-calendar-2026-11-06.json").write_bytes(calendar)
            history = tools / "history.json"
            history.write_text(json.dumps({"schema_version": 1, "weeks": [], "called_in": {}}))
            args = argparse.Namespace(
                episode=70, week_start=date(2026, 11, 2), week_end=date(2026, 11, 6), price_start=date(2026, 10, 30),
                company_profile_replay=None, company_profile_replay_intake_sha256=None, output_dir=None, app_raw=True,
                app_calendar_sha256=hashlib.sha256(calendar).hexdigest(), selection_preflight=None,
                policy=repo_root / "podcast/data/biaotai-policy-q34-r6-2026-08-09.json",
                selection_policy=repo_root / "podcast/data/biaotai-selection-policy-a2-r1-2026-08-15.json",
                episode_registry=root / "episode-registry.json", episode_types=repo_root / "podcast/tools/episode-types.json",
                policy_ledger=tools / "ledger.jsonl", cache_dir=repo / "cache", refresh=False, history=history,
                verified_closure_last_session=None, no_history_write=False, no_policy_ledger_write=False,
            )
            days = []
            cursor = date(2026, 10, 1)
            while cursor <= args.week_end:
                if cursor.weekday() < 5:
                    days.append(cursor)
                cursor += timedelta(days=1)
            action_start = days[-SCAN.MAX_LOOKBACK_DAYS]
            prices = {
                d: {
                    "上市": {"9999": {"name": "假股甲", "close": 100.0, "high": 100.0, "shares": 1e7, "turnover": 1e9}},
                    "上櫃": {"9998": {"name": "假股乙", "close": 100.0, "high": 100.0, "shares": 1e7, "turnover": 1e9}},
                }
                for d in days
            }
            fake_fetcher = _FakeFetcher({
                f"twse_exright_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": _twse_empty(),
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1151102", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                f"tpex_exdailyq_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": RuntimeError("network down"),
            })
            with ExitStack() as stack:
                stack.enter_context(patch.object(SCAN, "__file__", str(tools / "scan_biaotai.py")))
                stack.enter_context(patch.object(SCAN, "parse_args", return_value=args))
                stack.enter_context(patch.object(SCAN, "OfficialFetcher", return_value=fake_fetcher))
                stack.enter_context(patch.object(SCAN, "fetch_price_history", return_value=(prices, {"market_as_of_date": "2026-11-06", "snapshot_sha256": "a" * 64})))
                stack.enter_context(patch.object(SCAN, "fetch_flow_day", return_value={"上市": {"9999": {"foreign_lots": 100, "trust_lots": 100}}, "上櫃": {"9998": {"foreign_lots": 100, "trust_lots": 100}}}))
                stack.enter_context(patch.object(SCAN, "fetch_benchmarks", return_value={m: {"start": 1000, "end": 1010, "return_pct": 1} for m in ("上市", "上櫃")}))
                stack.enter_context(patch.object(SCAN, "fetch_company_maps", return_value={"上市": {"9999": {"name": "假股甲", "industry_code": "24", "issued_common_shares": 1e9}}, "上櫃": {"9998": {"name": "假股乙", "industry_code": "24", "issued_common_shares": 1e9}}}))
                stack.enter_context(patch.object(SCAN.time, "sleep"))
                self.assertEqual(SCAN.main(), 0)
            payload = json.loads((root / "ep70/biaotai-raw-scan.json").read_text(encoding="utf-8"))
            cov = payload["metadata"]["corporate_action_coverage"]
            self.assertIs(cov["tpex_covers_window"], False)
            self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost+ledger_unverified")
            self.assertIn("network down", cov["tpex_exdailyq_error"])
            by_id = {row["stock_id"]: row for row in payload["evidence"]}
            self.assertIs(by_id["9999"]["price"]["ma20_adjust_verified"], True)
            self.assertIs(by_id["9999"]["price"]["corporate_action_verified"], True)
            self.assertIs(by_id["9999"]["gates"]["corporate_action_verified"], True)
            self.assertIsNone(by_id["9998"]["price"]["ma20_adjust_verified"])
            self.assertIs(by_id["9998"]["price"]["corporate_action_verified"], False)
            self.assertIs(by_id["9998"]["gates"]["corporate_action_verified"], False)
            self.assertEqual(by_id["9998"]["gates"]["quadrant_1_2"]["price_stage"], "UNKNOWN")
            self.assertEqual(by_id["9998"]["gates"]["quadrant_1_2"]["price_stage_basis"], "UNKNOWN")
            self.assertEqual([ev["date"] for ev in by_id["9998"]["price"]["ma20_dividends_in_window"]], ["2026-10-20(Tue)"])

    def test_branch3_prepost_duplicate_restores_once_matching_single_row(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]

        def run_with_prepost(prepost_rows: list[dict]) -> dict:
            with tempfile.TemporaryDirectory() as td:
                repo = Path(td)
                root = repo / "podcast"
                tools = root / "tools"
                (tools / "lib").mkdir(parents=True)
                (root / "ep70").mkdir()
                (root / "data").mkdir()
                shutil.copy(repo_root / "podcast/tools/scan_biaotai.py", tools / "scan_biaotai.py")
                for name in ("friday-release-route.mjs", "workspace-roots.mjs", "sha256.mjs"):
                    shutil.copy(repo_root / "podcast/tools/lib" / name, tools / "lib" / name)
                (root / "data/tpex-corporate-actions.json").write_text(json.dumps({
                    "covered_from": "2026-06-30", "covered_to": "2026-10-20", "events": {},
                }), encoding="utf-8")
                config = b'{"recordingNotionWriter":"claude-app"}'
                (repo / ".podcast-local.json").write_bytes(config)
                entry = {"episode": 70, "air_date": "2026-11-06", "slot_type": "fri", "status": "in_production"}
                (root / "episode-registry.json").write_text(json.dumps({"active_episode": "ep70", "episodes": {"ep70": entry}}))
                route = {
                    "schema": "friday-release-route/v1", "episode": "ep70", "air_date": "2026-11-06",
                    "route": "app-owner-ruled", "adoption": "R075/G15-2026-11-02", "producer": "post-close-trigger",
                    "declared_at": "2026-11-06T08:30:00Z",
                    "registry_identity": {k: entry[k] for k in ("episode", "air_date", "slot_type")},
                    "configuration_scope": "route-fields/v1", "configuration_sha256": hashlib.sha256(config).hexdigest(),
                }
                (root / "ep70/friday-release-route.json").write_text(json.dumps(route))
                calendar = b'{"synthetic_calendar_bytes":true}'
                (root / "ep70/research-mainline-trading-calendar-2026-11-06.json").write_bytes(calendar)
                history = tools / "history.json"
                history.write_text(json.dumps({"schema_version": 1, "weeks": [], "called_in": {}}))
                args = argparse.Namespace(
                    episode=70, week_start=date(2026, 11, 2), week_end=date(2026, 11, 6), price_start=date(2026, 10, 30),
                    company_profile_replay=None, company_profile_replay_intake_sha256=None, output_dir=None, app_raw=True,
                    app_calendar_sha256=hashlib.sha256(calendar).hexdigest(), selection_preflight=None,
                    policy=repo_root / "podcast/data/biaotai-policy-q34-r6-2026-08-09.json",
                    selection_policy=repo_root / "podcast/data/biaotai-selection-policy-a2-r1-2026-08-15.json",
                    episode_registry=root / "episode-registry.json", episode_types=repo_root / "podcast/tools/episode-types.json",
                    policy_ledger=tools / "ledger.jsonl", cache_dir=repo / "cache", refresh=False, history=history,
                    verified_closure_last_session=None, no_history_write=False, no_policy_ledger_write=False,
                )
                days = []
                cursor = date(2026, 10, 1)
                while cursor <= args.week_end:
                    if cursor.weekday() < 5:
                        days.append(cursor)
                    cursor += timedelta(days=1)
                action_start = days[-SCAN.MAX_LOOKBACK_DAYS]
                prices = {
                    d: {"上市": {}, "上櫃": {"9998": {"name": "假股乙", "close": 100.0, "high": 100.0, "shares": 1e7, "turnover": 1e9}}}
                    for d in days
                }
                fake_fetcher = _FakeFetcher({
                    f"twse_exright_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": _twse_empty(),
                    "tpex_prepost.json": prepost_rows,
                    f"tpex_exdailyq_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": RuntimeError("network down"),
                })
                with ExitStack() as stack:
                    stack.enter_context(patch.object(SCAN, "__file__", str(tools / "scan_biaotai.py")))
                    stack.enter_context(patch.object(SCAN, "parse_args", return_value=args))
                    stack.enter_context(patch.object(SCAN, "OfficialFetcher", return_value=fake_fetcher))
                    stack.enter_context(patch.object(SCAN, "fetch_price_history", return_value=(prices, {"market_as_of_date": "2026-11-06", "snapshot_sha256": "a" * 64})))
                    stack.enter_context(patch.object(SCAN, "fetch_flow_day", return_value={"上市": {}, "上櫃": {"9998": {"foreign_lots": 100, "trust_lots": 100}}}))
                    stack.enter_context(patch.object(SCAN, "fetch_benchmarks", return_value={m: {"start": 1000, "end": 1010, "return_pct": 1} for m in ("上市", "上櫃")}))
                    stack.enter_context(patch.object(SCAN, "fetch_company_maps", return_value={"上市": {}, "上櫃": {"9998": {"name": "假股乙", "industry_code": "24", "issued_common_shares": 1e9}}}))
                    stack.enter_context(patch.object(SCAN.time, "sleep"))
                    self.assertEqual(SCAN.main(), 0)
                return json.loads((root / "ep70/biaotai-raw-scan.json").read_text(encoding="utf-8"))

        single_row = {"SecuritiesCompanyCode": "9998", "ExRrightsExDividendDate": "1151106", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}
        dup_row = {**single_row, "CashDividend": "2.50"}
        single = run_with_prepost([single_row])
        dup = run_with_prepost([single_row, dup_row])
        single_ev = single["evidence"][0]
        dup_ev = dup["evidence"][0]
        cov = dup["metadata"]["corporate_action_coverage"]
        self.assertEqual(dup_ev["price"]["ma20"], single_ev["price"]["ma20"])
        self.assertAlmostEqual(dup_ev["price"]["ma20"], 97.625, places=6)
        self.assertEqual(dup_ev["price"]["adjusted_return_pct"], single_ev["price"]["adjusted_return_pct"])
        self.assertAlmostEqual(dup_ev["price"]["adjusted_return_pct"], 2.5, places=6)
        self.assertEqual(len(dup_ev["price"]["ma20_dividends_in_window"]), 1)
        self.assertIs(cov["tpex_covers_window"], False)
        self.assertIsNone(dup_ev["price"]["ma20_adjust_verified"])
        self.assertIs(dup_ev["price"]["corporate_action_verified"], False)
        self.assertEqual(dup_ev["gates"]["quadrant_1_2"]["price_stage"], "UNKNOWN")
        self.assertTrue(any(item["stock_id"] == "9998" and "同日多列" in item["detail"] for item in cov["tpex_exdailyq_skipped"]))

    def test_python_and_js_exdailyq_parser_parity(self) -> None:
        body = _exdailyq_body([
            _exdailyq_row(day="115/07/24", code="9999", cash="2.5"),
            _exdailyq_row(day="115/08/05", code="9998", stock_per_k="100"),
            _exdailyq_row(
                day="115/08/10", code="9997",
                sub_shares="20000000", sub_price="71.00",
                orig_shares="16000000", per_k_sub="127.41952760",
            ),
            _exdailyq_row(day="bad", code="00999B", cash="--"),
        ])
        py_url = SCAN._tpex_exdailyq_url(self.ACTION_START, self.WEEK_END)
        py_events, py_skipped = SCAN.parse_tpex_exdailyq_actions(body, self.ACTION_START, self.WEEK_END)
        collector_url = (Path(__file__).resolve().parents[1] / "tools" / "collect-reveal-scan.mjs").as_uri()
        js_script = (
            f"import fs from 'node:fs';"
            f"import {{ tpexExDailyQUrl, parseTpexExDailyQActions }} from {json.dumps(collector_url)};"
            "const body = JSON.parse(fs.readFileSync(0, 'utf8'));"
            "const skipped = [];"
            "const win = { start: '2026-07-24', end: '2026-08-21' };"
            "const actions = parseTpexExDailyQActions(body, win, null, 'TPEx exDailyQ', { skipped, includeStart: true });"
            "console.log(JSON.stringify({ url: tpexExDailyQUrl(win), actions, skipped }));"
        )
        completed = subprocess.run(
            ["node", "--input-type=module", "-e", js_script],
            input=json.dumps(body, ensure_ascii=False),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=True,
        )
        js = json.loads(completed.stdout)
        self.assertEqual(py_url, js["url"])
        py_flat = {
            (code, ev["date"][:10]): ev
            for code, evs in py_events.items()
            for ev in evs
        }
        js_flat = {
            (ev["code"], ev["date"][:10]): ev
            for ev in js["actions"]
        }
        self.assertEqual(sorted(py_flat), sorted(js_flat))
        for key in py_flat:
            for field in ("cash_dividend", "stock_dividend_ratio", "subscription_ratio", "subscription_price"):
                self.assertAlmostEqual(py_flat[key][field], js_flat[key][field], places=12, msg=f"{key}.{field}")
        self.assertEqual([item["stock_id"] for item in py_skipped], [item["stock_id"] for item in js["skipped"]])
        self.assertEqual([item["stock_id"] for item in py_skipped], ["00999B"])


if __name__ == "__main__":
    unittest.main()
