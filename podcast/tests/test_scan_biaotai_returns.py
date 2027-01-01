#!/usr/bin/env python3
"""Regression tests for scan_biaotai return-window corporate actions."""
from __future__ import annotations

import argparse
from contextlib import ExitStack
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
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
    return {"stat": "OK", "fields": ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"], "data": []}


def _write_ledger(tmp: Path, events: dict | None = None) -> Path:
    path = tmp / "ledger.json"
    path.write_text(json.dumps({
        "covered_from": "2026-06-30",
        "covered_to": "2026-08-12",
        "events": events or {},
    }, ensure_ascii=False), encoding="utf-8")
    return path


class _FakeDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        fixed = datetime(2026, 11, 6, 18, 0, 0, tzinfo=ZoneInfo("Asia/Taipei"))
        return fixed.astimezone(tz) if tz is not None else fixed.replace(tzinfo=None)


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
            shutil.copy(repo_root / "podcast/data/official-empty-means-zero-fields.json", root / "data/official-empty-means-zero-fields.json")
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
                stack.enter_context(patch.object(SCAN, "datetime", _FakeDateTime))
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
            self.assertEqual(payload["metadata"]["generated_at_asia_taipei"], "2026-11-06T18:00:00+08:00")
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
                shutil.copy(repo_root / "podcast/data/official-empty-means-zero-fields.json", root / "data/official-empty-means-zero-fields.json")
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
                    stack.enter_context(patch.object(SCAN, "datetime", _FakeDateTime))
                    stack.enter_context(patch.object(SCAN, "__file__", str(tools / "scan_biaotai.py")))
                    stack.enter_context(patch.object(SCAN, "parse_args", return_value=args))
                    stack.enter_context(patch.object(SCAN, "OfficialFetcher", return_value=fake_fetcher))
                    stack.enter_context(patch.object(SCAN, "fetch_price_history", return_value=(prices, {"market_as_of_date": "2026-11-06", "snapshot_sha256": "a" * 64})))
                    stack.enter_context(patch.object(SCAN, "fetch_flow_day", return_value={"上市": {}, "上櫃": {"9998": {"foreign_lots": 100, "trust_lots": 100}}}))
                    stack.enter_context(patch.object(SCAN, "fetch_benchmarks", return_value={m: {"start": 1000, "end": 1010, "return_pct": 1} for m in ("上市", "上櫃")}))
                    stack.enter_context(patch.object(SCAN, "fetch_company_maps", return_value={"上市": {}, "上櫃": {"9998": {"name": "假股乙", "industry_code": "24", "issued_common_shares": 1e9}}}))
                    stack.enter_context(patch.object(SCAN.time, "sleep"))
                    self.assertEqual(SCAN.main(), 0)
                doc = json.loads((root / "ep70/biaotai-raw-scan.json").read_text(encoding="utf-8"))
                self.assertEqual(doc["metadata"]["generated_at_asia_taipei"], "2026-11-06T18:00:00+08:00")
                return doc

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
        formal_errs: list[dict] = []
        formal_bad: set[str] = set()
        py_formal_events, py_formal_skipped = SCAN.parse_tpex_exdailyq_actions(
            body, self.ACTION_START, self.WEEK_END,
            unreadable=formal_errs, bad_stocks=formal_bad, source_file="tpex_exdailyq.json",
        )
        self.assertEqual(formal_errs, [])
        self.assertEqual(formal_bad, set())
        self.assertEqual([item["stock_id"] for item in py_formal_skipped], ["00999B"])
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
        py_formal_flat = {
            (code, ev["date"][:10]): ev
            for code, evs in py_formal_events.items()
            for ev in evs
        }
        js_flat = {
            (ev["code"], ev["date"][:10]): ev
            for ev in js["actions"]
        }
        self.assertEqual(sorted(py_flat), sorted(js_flat))
        self.assertEqual(sorted(py_formal_flat), sorted(js_flat))
        for key in py_flat:
            for field in ("cash_dividend", "stock_dividend_ratio", "subscription_ratio", "subscription_price"):
                self.assertAlmostEqual(py_flat[key][field], js_flat[key][field], places=12, msg=f"{key}.{field}")
                self.assertAlmostEqual(py_formal_flat[key][field], js_flat[key][field], places=12, msg=f"formal.{key}.{field}")
        self.assertEqual([item["stock_id"] for item in py_skipped], [item["stock_id"] for item in js["skipped"]])
        self.assertEqual([item["stock_id"] for item in py_skipped], ["00999B"])

    def test_jp131_tpex_ledger_single_file_parity_with_js(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir(parents=True)
            base_path = data_dir / "tpex-corporate-actions.json"
            live_path = data_dir / "tpex-corporate-actions.live.json"
            base_path.write_text(json.dumps({
                "events": {"9991": [{"date": "2026-08-08", "cash": 9.9, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}]},
            }), encoding="utf-8")
            live_doc = {
                "windows": [{"from": "2026-08-01", "to": "2026-08-31", "source": "exDailyQ", "as_of": "2026-08-21", "source_sha256": "a" * 64, "row_count": 3}],
                "events": {
                    "9999": [{"date": "2026-08-03", "cash": 11.66059068, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                    "9998": [{"date": "2026-08-04", "cash": 3.5, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                    "9995": [{"date": "2026-08-12", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                    "9994": [{"date": "2026-08-13", "cash": 4.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                },
                "excluded": [
                    {"stock_id": "9997", "date": "2026-08-05", "field": "現金股利", "reason": "bad", "from": "2026-08-01", "to": "2026-08-31", "last": None},
                    {"stock_id": "9996", "date": None, "field": "除權息日期", "reason": "bad date", "from": "2026-08-01", "to": "2026-08-31", "last": None},
                    {"stock_id": "9995", "date": "2026-07-05", "field": "現金股利", "reason": "out of window", "from": "2026-07-01", "to": "2026-07-31", "last": None},
                    {"stock_id": "9994", "date": None, "field": "除權息日期", "reason": "other month", "from": "2026-07-01", "to": "2026-07-31", "last": None},
                ],
                "covered_from": "2026-08-01",
                "covered_to": "2026-08-31",
                "gaps": [],
            }
            live_path.write_text(json.dumps(live_doc), encoding="utf-8")

            py_ledger = SCAN.read_tpex_ledger(base_path, live_path)
            assert py_ledger is not None
            py_events, py_excl_issues, py_excl_codes = SCAN.tpex_ledger_events(
                py_ledger, date(2026, 8, 1), date(2026, 8, 21)
            )
            helper_url = (Path(__file__).resolve().parents[1] / "tools" / "lib" / "tpex-corporate-actions.mjs").as_uri()
            js_script = (
                f"import {{ readTpexLedger, selectTpexEvents }} from {json.dumps(helper_url)};"
                f"const {{ ledger, hasLive }} = readTpexLedger({{ podcastDir: {json.dumps(td)} }});"
                "const sel = selectTpexEvents(ledger, { start: '2026-08-01', end: '2026-08-21', includeStart: true });"
                "console.log(JSON.stringify({"
                "  hasLive,"
                "  events: Object.fromEntries([...sel.events.entries()].map(([k, v]) => [k, v.map(e => ({ date: e.date, cash: e.cash, stock_ratio: e.stock_ratio, sub_ratio: e.sub_ratio, sub_price: e.sub_price }))])),"
                "  excluded: sel.excluded.map(i => [i.stock_id, i.date, i.field]).sort(),"
                "  excluded_codes: [...sel.excludedCodes].sort(),"
                "}));"
            )
            js = json.loads(subprocess.run(["node", "--input-type=module", "-e", js_script], capture_output=True, text=True, check=True).stdout)
            self.assertTrue(js["hasLive"])
            self.assertEqual(sorted(py_excl_codes), ["9996", "9997"])
            self.assertEqual(sorted(py_excl_codes), js["excluded_codes"])
            self.assertNotIn("9991", py_events)
            self.assertNotIn("9991", js["events"])
            self.assertEqual(sorted([i["stock_id"], i["date"], i["field"]] for i in py_excl_issues), js["excluded"])
            py_norm = {
                sid: [{"date": ev["date"][:10], "cash": ev["cash_dividend"], "stock_ratio": ev["stock_dividend_ratio"], "sub_ratio": ev["subscription_ratio"], "sub_price": ev["subscription_price"]} for ev in evs]
                for sid, evs in py_events.items()
            }
            self.assertEqual(py_norm, js["events"])

            for bad_body in ("{broken", json.dumps({"windows": [], "excluded": []})):
                live_path.write_text(bad_body, encoding="utf-8")
                with self.assertRaises(SCAN.DataAbort) as ctx:
                    SCAN.read_tpex_ledger(base_path, live_path)
                self.assertIn("tpex-corporate-actions.live.json", str(ctx.exception))
                js_fail = subprocess.run(["node", "--input-type=module", "-e", js_script], capture_output=True, text=True)
                self.assertNotEqual(js_fail.returncode, 0)
                self.assertIn("tpex-corporate-actions.live.json", js_fail.stderr)

    def test_jp131_fallback_reads_merged_live_omits_empty_keys_and_excludes_bad_stock(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir(parents=True)
            base_path = data_dir / "tpex-corporate-actions.json"
            live_path = data_dir / "tpex-corporate-actions.live.json"
            base_path.write_text(json.dumps({"events": {}, "covered_from": "2026-07-01", "covered_to": "2026-10-15"}), encoding="utf-8")
            fake_fetcher = _FakeFetcher({
                f"twse_exright_{SCAN.compact(date(2026, 10, 1))}_{SCAN.compact(date(2026, 11, 6))}.json": _twse_empty(),
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9995", "ExRrightsExDividendDate": "1151102", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                f"tpex_exdailyq_{SCAN.compact(date(2026, 10, 1))}_{SCAN.compact(date(2026, 11, 6))}.json": RuntimeError("network down"),
            })
            # 沒有 excluded 時 unverified_stocks / unreadable_cells 為空
            _, _, cov_clean = SCAN.fetch_corporate_actions(fake_fetcher, date(2026, 10, 1), date(2026, 11, 6), ledger_path=base_path)
            self.assertEqual(cov_clean["unverified_stocks"], [])
            self.assertEqual(cov_clean["unreadable_cells"], [])
            self.assertNotIn("tpex_excluded_stocks", cov_clean)
            self.assertNotIn("tpex_ledger_issues", cov_clean)

            # 有 excluded 與壞數字事件時，統一進 JP-120 的 unverified_stocks / unreadable_cells；正常股照常回傳
            live_path.write_text(json.dumps({
                "events": {
                    "9998": [{"date": "2026-10-10", "cash": 2.0, "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                    "9996": [{"date": "2026-10-22", "cash": "bad", "stock_ratio": 0, "sub_ratio": 0, "sub_price": 0}],
                },
                "excluded": [
                    {"stock_id": "9997", "date": "2026-10-20", "field": "現金增資認購價", "reason": "bad", "from": "2026-10-01", "to": "2026-10-31", "last": None},
                    {"stock_id": "9994", "date": None, "field": "除權息日期", "reason": "bad date", "from": "2026-10-01", "to": "2026-10-31", "last": None},
                ],
                "covered_from": "2026-07-01",
                "covered_to": "2026-11-05",
            }), encoding="utf-8")
            _, tpex_events, cov = SCAN.fetch_corporate_actions(fake_fetcher, date(2026, 10, 1), date(2026, 11, 6), ledger_path=base_path)
            self.assertIs(cov["tpex_covers_window"], False)
            self.assertEqual(cov["unverified_stocks"], ["9994", "9996", "9997"])
            self.assertEqual({c["stock_id"] for c in cov["unreadable_cells"]}, {"9994", "9996", "9997"})
            self.assertEqual(next(c for c in cov["unreadable_cells"] if c["stock_id"] == "9994")["date"], "")
            self.assertNotIn("9997", tpex_events)
            self.assertNotIn("9996", tpex_events)
            self.assertEqual(tpex_events["9998"][0]["cash_dividend"], 2.0)

    def test_jp131_excluded_stock_skipped_by_jp120_rankings(self) -> None:
        import sys
        tests_dir = str(Path(__file__).resolve().parent)
        if tests_dir not in sys.path:
            sys.path.insert(0, tests_dir)
        from test_scan_biaotai_quadrants import A3_SELECTION_POLICY, a2_q1_selection_row, a3_peer_row, evidence_row

        data_dir = Path(__file__).resolve().parents[1] / "data"
        q34_policy, _ = SCAN.load_policy(data_dir / "biaotai-policy-q34-r7-2026-10-11.json")

        # 1) Real A3 select_quadrants_1_2: excluded 9999 skipped, 9998 ranked
        excluded_a3 = a2_q1_selection_row("9999", industry_code="35", foreign_lots=300, trust_lots=300, q=0.05, weak_ntd=30_000_000, persistence=0.8)
        excluded_a3["metrics"]["adjusted_return_pct"] = None
        excluded_a3["metrics"]["excess_pct_points"] = None
        excluded_a3["gates"]["corporate_action_verified"] = False
        excluded_a3["status"]["trigger"] = False
        candidate_a3 = a2_q1_selection_row("9998", industry_code="35", foreign_lots=200, trust_lots=200, q=0.04, weak_ntd=25_000_000, persistence=0.6)
        peers_a3 = [
            a3_peer_row("9997", industry_code="35", excess_pct_points=1.0),
            a3_peer_row("9996", industry_code="35", excess_pct_points=2.0),
            a3_peer_row("9995", industry_code="35", excess_pct_points=3.0),
        ]
        sel12, _, _ = SCAN.select_quadrants_1_2([excluded_a3, candidate_a3, *peers_a3], selection_policy=A3_SELECTION_POLICY)
        self.assertEqual([r["stock_id"] for r in sel12["latent"]], ["9998"])

        # 2) Real select_quadrants_3_4: excluded 9999 skipped, 9998 ranked
        excluded_q34 = evidence_row("9999", foreign_lots=-2000, trust_lots=-2000, recent2_foreign_lots=-400, recent2_trust_lots=-400, raw_return_pct=-1.0, excess_pct_points=0.0, industry_code="35")
        excluded_q34["metrics"]["adjusted_return_pct"] = None
        excluded_q34["metrics"]["excess_pct_points"] = None
        excluded_q34["gates"]["corporate_action_verified"] = False
        excluded_q34["price"] = {"end_close": 99.0, "ma20": 100.0}
        normal_q34 = evidence_row("9998", foreign_lots=-1000, trust_lots=-1000, recent2_foreign_lots=-200, recent2_trust_lots=-200, raw_return_pct=-1.0, excess_pct_points=-1.0, industry_code="35")
        normal_q34["price"] = {"end_close": 99.0, "ma20": 100.0}
        sel34, _, _ = SCAN.select_quadrants_3_4(
            [excluded_q34, normal_q34], policy=q34_policy, published_calls=[], selection_week_end=date(2026, 10, 16),
        )
        self.assertEqual([r["stock_id"] for r in sel34["flow_out"]], ["9998"])

    def test_jp131_shared_tpex_ledger_loader_parity(self) -> None:
        from lib.tpex_ledger import TpexLedgerError, load_tpex_ledger
        with tempfile.TemporaryDirectory() as td:
            base = Path(td) / "tpex-corporate-actions.json"
            live = Path(td) / "tpex-corporate-actions.live.json"
            self.assertEqual(load_tpex_ledger(base, live), (None, None))
            self.assertIsNone(SCAN.read_tpex_ledger(base, live))

            live.write_text(json.dumps({"events": {}, "covered_to": "2027-01-01"}), encoding="utf-8")
            self.assertEqual(load_tpex_ledger(base, live)[0]["events"], {})
            self.assertEqual(SCAN.read_tpex_ledger(base, live)["events"], {})

            for bad_body in (json.dumps({"events": {}, "excluded": {}}), "{broken"):
                live.write_text(bad_body, encoding="utf-8")
                with self.assertRaises(TpexLedgerError):
                    load_tpex_ledger(base, live)
                with self.assertRaises(SCAN.DataAbort):
                    SCAN.read_tpex_ledger(base, live)


class StrictOfficialNumbersTests(unittest.TestCase):
    ACTION_START = date(2026, 7, 24)
    WEEK_END = date(2026, 8, 21)

    @staticmethod
    def _twse_flow_row(code="9999", name="假股甲", foreign="1000", trust="2000", length=19):
        row = ["0"] * length
        row[0], row[1] = code, name
        if length > 4:
            row[4] = foreign
        if length > 10:
            row[10] = trust
        return row

    @staticmethod
    def _tpex_flow_row(code="9998", name="假股乙", foreign="-1000", trust="3000", length=16):
        row = ["0"] * length
        row[0], row[1] = code, name
        if length > 4:
            row[4] = foreign
        if length > 13:
            row[13] = trust
        return row

    def test_flow_parsers_reject_unreadable_and_short_rows_without_zero_or_digit_extraction(self) -> None:
        bad_values = ["", "   ", "--", "註3", None]
        for bad in bad_values:
            for side, kwargs, idx_len in (
                ("foreign", {"foreign": bad}, 4),
                ("trust", {"trust": bad}, 10),
            ):
                with self.subTest(market="TWSE", side=side, bad=bad):
                    errs: list[dict] = []
                    body = {"data": [self._twse_flow_row(code="9999", **kwargs)]}
                    rows = SCAN.parse_twse_flows(body, unreadable=errs, source_file="t86_20260821.json", day_iso="2026-08-21")
                    self.assertFalse(rows["9999"]["flow_verified"])
                    self.assertIsNone(rows["9999"][f"{side}_lots"])
                    self.assertNotEqual(rows["9999"][f"{side}_lots"], 0.0)
                    self.assertNotEqual(rows["9999"][f"{side}_lots"], 3.0)
                    self.assertEqual(len(errs), 1)
                    self.assertEqual(errs[0]["file"], "t86_20260821.json")
                    self.assertEqual(errs[0]["date"], "2026-08-21")
                    self.assertEqual(errs[0]["stock_id"], "9999")
                    self.assertEqual(errs[0]["raw_value"], bad)

            for side, kwargs in (("foreign", {"foreign": bad}), ("trust", {"trust": bad})):
                with self.subTest(market="TPEx", side=side, bad=bad):
                    errs = []
                    body = {"tables": [{"title": "三大法人買賣明細", "data": [self._tpex_flow_row(code="9998", **kwargs)]}]}
                    rows = SCAN.parse_tpex_flows(body, unreadable=errs, source_file="tpexinsti_20260821.json", day_iso="2026-08-21")
                    self.assertFalse(rows["9998"]["flow_verified"])
                    self.assertIsNone(rows["9998"][f"{side}_lots"])
                    self.assertEqual(len(errs), 1)
                    self.assertEqual(errs[0]["stock_id"], "9998")
                    self.assertEqual(errs[0]["raw_value"], bad)

        # Short rows (missing cell)
        twse_errs: list[dict] = []
        twse_short = SCAN.parse_twse_flows({"data": [self._twse_flow_row(length=8)]}, unreadable=twse_errs, source_file="t86_short.json", day_iso="2026-08-21")
        self.assertFalse(twse_short["9999"]["flow_verified"])
        self.assertEqual(twse_short["9999"]["foreign_lots"], 1.0)
        self.assertIsNone(twse_short["9999"]["trust_lots"])
        self.assertEqual(twse_errs[0]["raw_value"], "<missing>")

        tpex_errs: list[dict] = []
        tpex_short = SCAN.parse_tpex_flows({"tables": [{"title": "三大法人買賣明細", "data": [self._tpex_flow_row(length=10)]}]}, unreadable=tpex_errs, source_file="tpex_short.json", day_iso="2026-08-21")
        self.assertFalse(tpex_short["9998"]["flow_verified"])
        self.assertEqual(tpex_short["9998"]["foreign_lots"], -1.0)
        self.assertIsNone(tpex_short["9998"]["trust_lots"])
        self.assertEqual(tpex_errs[0]["raw_value"], "<missing>")

        # Absent row stays official_source_row_present=False and not counted as unreadable
        absent = SCAN.institutional_flow_observation(day=date(2026, 8, 21), market="上市", stock_id="9997", market_rows=twse_short)
        self.assertFalse(absent["official_source_row_present"])
        self.assertEqual(absent["foreign_lots"], 0.0)
        self.assertEqual(absent["trust_lots"], 0.0)

    def test_fetch_flow_day_aborts_when_all_rows_unreadable(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            cache = Path(td)
            day = date(2026, 8, 21)
            (cache / "t86_20260821.json").write_text(json.dumps({
                "stat": "OK", "date": "20260821",
                "data": [
                    self._twse_flow_row(code="9999", foreign="註1", trust="壞2"),
                    self._twse_flow_row(code="9998", foreign="壞3", trust="壞4"),
                    self._twse_flow_row(code="9997", foreign="壞5", trust="SIXTH_OMITTED_MARKER"),
                ],
            }), encoding="utf-8")
            (cache / "tpexinsti_20260821.json").write_text(json.dumps({
                "stat": "ok", "date": "20260821",
                "tables": [{"title": "三大法人買賣明細", "data": [self._tpex_flow_row(code="9998", foreign="1000", trust="2000")]}],
            }), encoding="utf-8")
            fetcher = SCAN.OfficialFetcher(cache)
            with patch.object(SCAN.urllib.request, "urlopen", side_effect=RuntimeError("no network")), patch.object(SCAN.time, "sleep"):
                with self.assertRaises(SCAN.DataAbort) as ctx:
                    SCAN.fetch_flow_day(fetcher, day)
            msg = str(ctx.exception)
            self.assertIn("t86_20260821.json", msg)
            self.assertIn("9999", msg)
            self.assertIn("9998", msg)
            self.assertIn("9997", msg)
            self.assertIn("外陸資買賣超股數(不含外資自營商)", msg)
            self.assertIn("投信買賣超股數", msg)
            self.assertIn("註1", msg)
            self.assertIn("共 6 格", msg)
            self.assertIn("前 5 格", msg)
            self.assertNotIn("SIXTH_OMITTED_MARKER", msg)

    def test_fetch_price_day_historical_aborts_when_all_rows_unreadable(self) -> None:
        twse_fields = ["證券代號", "證券名稱", "成交股數", "成交筆數", "成交金額", "開盤價", "最高價", "最低價", "收盤價", "漲跌(+/-)", "漲跌價差"]
        tpex_fields = ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)"]
        day = date(2026, 8, 19)
        fetcher = _FakeFetcher({
            "mi_20260819.json": {
                "stat": "OK", "date": "20260819",
                "tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [
                    ["9999", "假股甲", "5000000", "100", "500000000", "100", "101", "99", "註3", "+", "1"],
                    ["9997", "假股丙", "5000000", "100", "500000000", "100", "101", "99", "註3", "+", "1"],
                ]}],
            },
            "tpexq_20260819.json": {
                "stat": "ok", "date": "20260819",
                "tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [
                    ["9998", "假股乙", "100", "0", "100", "101", "99", "100", "5000000", "500000000"],
                ]}],
            },
        })
        with self.assertRaises(SCAN.DataAbort) as ctx:
            SCAN.fetch_price_day(fetcher, day, require_complete=False)
        msg = str(ctx.exception)
        self.assertIn("TWSE MI_INDEX", msg)
        self.assertIn("註3", msg)
        self.assertIn("共 2 格", msg)

    def test_read_price_row_reads_all_columns_before_deciding(self) -> None:
        twse_fields = ["證券代號", "證券名稱", "成交股數", "成交筆數", "成交金額", "開盤價", "最高價", "最低價", "收盤價", "漲跌(+/-)", "漲跌價差"]
        tpex_fields = ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)"]
        # 收盤是官方沒成交記號、但成交股數讀不懂：必須保留該列並記壞格
        u_bad: list[dict] = []
        r_bad = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [
            ["9999", "假股甲", "註3", "0", "0", "--", "--", "--", "--", " ", "0.00"],
        ]}]}, unreadable=u_bad, source_file="mi.json", day_iso="2026-08-19")
        self.assertIn("9999", r_bad)
        self.assertIs(r_bad["9999"]["price_verified"], False)
        self.assertIsNone(r_bad["9999"]["close"])
        self.assertEqual([e["field"] for e in u_bad], ["成交股數"])
        self.assertEqual(u_bad[0]["raw_value"], "註3")
        self.assertIs(SCAN.has_usable_price(r_bad["9999"]), False)

        # 全部 6 欄都合法且收盤是沒成交記號：照舊跳過
        u_skip: list[dict] = []
        r_skip = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [
            ["9999", "假股甲", "0", "0", "0", "--", "--", "--", "--", " ", "0.00"],
        ]}]}, unreadable=u_skip, source_file="mi.json", day_iso="2026-08-19")
        self.assertEqual(r_skip, {})
        self.assertEqual(u_skip, [])

        # 有量（零股或盤後成交）但收盤是官方沒成交記號：照舊跳過、不標不全、不記壞格
        u_twse_vol: list[dict] = []
        r_twse_vol = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [
            ["9999", "假股甲", "6000", "1", "600000", "--", "--", "--", "--", " ", "0.00"],
        ]}]}, unreadable=u_twse_vol, source_file="mi.json", day_iso="2026-08-19")
        self.assertEqual(r_twse_vol, {})
        self.assertEqual(u_twse_vol, [])
        u_tpex_vol: list[dict] = []
        r_tpex_vol = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [
            ["9998", "假股乙", "---", "---", "---", "---", "---", "---", "6000", "600000"],
        ]}]}, unreadable=u_tpex_vol, source_file="tpexq.json", day_iso="2026-08-19")
        self.assertEqual(r_tpex_vol, {})
        self.assertEqual(u_tpex_vol, [])

        # 同一列開／高／低三格壞掉：一次全記
        _, _, errs = SCAN.read_price_row(
            ["9998", "假股乙", "100", "0", "註開", "註高", "註低", "100", "5000000", "500000000"],
            SCAN._PRICE_SPECS["tpex"], stock_id="9998", source_file="tpexq.json", day_iso="2026-08-19",
        )
        self.assertEqual([e["field"] for e in errs], ["開盤", "最高", "最低"])
        self.assertEqual([e["raw_value"] for e in errs], ["註開", "註高", "註低"])

        # has_usable_price 共用判斷
        self.assertIs(SCAN.has_usable_price({"price_verified": True, "close": 100.0}), True)
        self.assertIs(SCAN.has_usable_price({"price_verified": False, "close": 100.0}), False)
        self.assertIs(SCAN.has_usable_price({"price_verified": True, "close": None}), False)

    def test_parse_price_rows_close_markers_vs_unreadable(self) -> None:
        twse_fields = ["證券代號", "證券名稱", "成交股數", "成交筆數", "成交金額", "開盤價", "最高價", "最低價", "收盤價", "漲跌(+/-)", "漲跌價差"]
        tpex_fields = ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)"]
        for marker in ("--", "---"):
            u_twse: list[dict] = []
            r_twse = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [["9999", "假股甲", "0", "0", "0", "--", "--", "--", marker, "", "0"]]}]}, unreadable=u_twse, source_file="mi.json", day_iso="2026-08-19")
            self.assertEqual(r_twse, {})
            self.assertEqual(u_twse, [])
            u_tpex: list[dict] = []
            r_tpex = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [["9998", "假股乙", marker, "0", "--", "--", "--", "--", "0", "0"]]}]}, unreadable=u_tpex, source_file="tpexq.json", day_iso="2026-08-19")
            self.assertEqual(r_tpex, {})
            self.assertEqual(u_tpex, [])
            # 最高價是官方沒成交記號：照舊留該列、high=None、price_verified=True、不記壞格
            uh_twse: list[dict] = []
            rh_twse = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [["9999", "假股甲", "5000000", "100", "500000000", "100", marker, "99", "100", "+", "1"]]}]}, unreadable=uh_twse, source_file="mi.json", day_iso="2026-08-19")
            self.assertIsNone(rh_twse["9999"]["high"])
            self.assertIs(rh_twse["9999"]["price_verified"], True)
            self.assertEqual(uh_twse, [])
            uh_tpex: list[dict] = []
            rh_tpex = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [["9998", "假股乙", "100", "0", "100", marker, "99", "100", "5000000", "500000000"]]}]}, unreadable=uh_tpex, source_file="tpexq.json", day_iso="2026-08-19")
            self.assertIsNone(rh_tpex["9998"]["high"])
            self.assertIs(rh_tpex["9998"]["price_verified"], True)
            self.assertEqual(uh_tpex, [])
        for bad in ("", "   ", "註3", "尚未公告", "１００", "0", "-1", None):
            with self.subTest(bad=bad):
                u_twse = []
                r_twse = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [["9999", "假股甲", "5000000", "100", "500000000", "100", "101", "99", bad, "+", "1"]]}]}, unreadable=u_twse, source_file="mi.json", day_iso="2026-08-19")
                self.assertIn("9999", r_twse)
                self.assertIsNone(r_twse["9999"]["close"])
                self.assertIs(r_twse["9999"]["price_verified"], False)
                self.assertEqual(len(u_twse), 1)
                self.assertEqual(u_twse[0]["field"], "收盤價")
                self.assertEqual(u_twse[0]["raw_value"], bad)

                u_tpex = []
                r_tpex = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [["9998", "假股乙", bad, "0", "100", "101", "99", "100", "5000000", "500000000"]]}]}, unreadable=u_tpex, source_file="tpexq.json", day_iso="2026-08-19")
                self.assertIn("9998", r_tpex)
                self.assertIsNone(r_tpex["9998"]["close"])
                self.assertIs(r_tpex["9998"]["price_verified"], False)
                self.assertEqual(len(u_tpex), 1)
                self.assertEqual(u_tpex[0]["field"], "收盤")
                self.assertEqual(u_tpex[0]["raw_value"], bad)

                # 最高價讀不懂：不可退回收盤價、price_verified=False、記壞格
                uh_twse = []
                rh_twse = SCAN.parse_twse_prices({"tables": [{"title": "每日收盤行情", "fields": twse_fields, "data": [["9999", "假股甲", "5000000", "100", "500000000", "100", bad, "99", "100", "+", "1"]]}]}, unreadable=uh_twse, source_file="mi.json", day_iso="2026-08-19")
                self.assertIn("9999", rh_twse)
                self.assertIsNone(rh_twse["9999"]["high"])
                self.assertIs(rh_twse["9999"]["price_verified"], False)
                self.assertEqual(len(uh_twse), 1)
                self.assertEqual(uh_twse[0]["field"], "最高價")
                self.assertEqual(uh_twse[0]["raw_value"], bad)

                uh_tpex = []
                rh_tpex = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": tpex_fields, "data": [["9998", "假股乙", "100", "0", "100", bad, "99", "100", "5000000", "500000000"]]}]}, unreadable=uh_tpex, source_file="tpexq.json", day_iso="2026-08-19")
                self.assertIn("9998", rh_tpex)
                self.assertIsNone(rh_tpex["9998"]["high"])
                self.assertIs(rh_tpex["9998"]["price_verified"], False)
                self.assertEqual(len(uh_tpex), 1)
                self.assertEqual(uh_tpex[0]["field"], "最高")
                self.assertEqual(uh_tpex[0]["raw_value"], bad)

    def test_high_unreadable_vs_no_trade_marker_in_main(self) -> None:
        clean_flows = lambda day, unreadable: {
            "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
            "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
        }
        prev_week = {
            "episode": 69, "week_start": "2026-10-26", "week_end": "2026-10-30",
            "signals": [{
                "stock_id": "9999", "trigger": True, "exited": False,
                "trigger_streak_weeks": 3, "total_buy_lots": 1000.0,
                "price_state": "latent", "week_high": 105.0, "end_close": 100.0,
            }],
        }
        # 官方沒成交記號：high=None、price_verified=True，week_high 照舊退回 close=100.0
        def no_trade_high(prices, days):
            prices[date(2026, 11, 4)]["上市"]["9999"]["high"] = None
        rc, _, payload_ok = self._run_synthetic_main(ledger_events={}, flow_day_map=clean_flows, price_override=no_trade_high, history_weeks=[prev_week], app_raw=False)
        self.assertEqual(rc, 0)
        by_id_ok = {row["stock_id"]: row for row in payload_ok["evidence"]}
        self.assertEqual(by_id_ok["9999"]["price"]["week_high"], 100.0)
        self.assertNotEqual(by_id_ok["9999"]["status"]["label"], "資料不全")

        # 最高價讀不懂：week_high=None、資料不全，第 4 週也不得誤判未創高退場
        def bad_high(prices, days):
            prices[date(2026, 11, 4)]["上市"]["9999"] = {
                "name": "假股甲", "close": 100.0, "high": None, "shares": 1e7, "turnover": 1e9,
                "price_verified": False,
                "unreadable_cells": [{"file": "mi_20261104.json", "date": "2026-11-04", "stock_id": "9999", "field": "最高價", "raw_value": "註3", "reason": "bad"}],
            }
        rc, out, payload_bad = self._run_synthetic_main(ledger_events={}, flow_day_map=clean_flows, price_override=bad_high, history_weeks=[prev_week], app_raw=False)
        self.assertEqual(rc, 0)
        self.assertIn("讀不懂的格子：1", out)
        by_id_bad = {row["stock_id"]: row for row in payload_bad["evidence"]}
        self.assertIsNone(by_id_bad["9999"]["price"]["week_high"])
        self.assertEqual(by_id_bad["9999"]["status"]["label"], "資料不全")
        self.assertEqual(by_id_bad["9999"]["status"]["exit_reasons"], [])
        self.assertEqual(payload_bad["exits"], [])

    def test_corporate_action_every_column_rejects_bad_values_and_keeps_valid_units(self) -> None:
        detail_fields = [
            "(每股配發現金股利)除息",
            "A. 按普通股股東持股比例每千股無償配股",
            "按股東持股比例每千股認購",
            "每股認購金額",
        ]
        prepost_fields = [
            "CashDividend",
            "StockDividendRatio",
            "SubscriptionRatioToNewSharesIssued",
            "SubscriptionPricePerShare",
        ]
        valid_detail = {
            "fields": detail_fields,
            "data": [["0.12 元／股", "10.5 股", "98.92674000 股", "1,217 元／股"]],
        }
        with tempfile.TemporaryDirectory() as td:
            ledger = _write_ledger(Path(td))
            fetcher = _FakeFetcher({
                "twse_exright_20260724_20260821.json": {
                    "stat": "OK",
                    "fields": ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"],
                    "data": [["115年08月10日", "9999", "100.00", "99.88", "0.12", "權息", "9999,20260810"]],
                },
                "twse_exright_detail_9999_20260810.json": valid_detail,
                "tpex_prepost.json": [{
                    "SecuritiesCompanyCode": "9998", "ExRrightsExDividendDate": "1150724",
                    "CashDividend": "1.5", "StockDividendRatio": "",
                    "SubscriptionRatioToNewSharesIssued": "", "SubscriptionPricePerShare": "",
                }],
            })
            listed, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=ledger)
            self.assertAlmostEqual(listed["9999"][0]["cash_dividend"], 0.12, places=12)
            self.assertAlmostEqual(listed["9999"][0]["stock_dividend_ratio"], 0.0105, places=12)
            self.assertAlmostEqual(listed["9999"][0]["subscription_ratio"], 0.09892674, places=12)
            self.assertAlmostEqual(listed["9999"][0]["subscription_price"], 1217.0, places=12)
            self.assertEqual(tpex["9998"][0]["stock_dividend_ratio"], 0.0)
            self.assertEqual(cov["unreadable_cells"], [])

        # Corrupt every TWSE TWT49U pure cash cell
        for bad in ("", "--", "註3", "<missing>"):
            with self.subTest(table="TWT49U", bad=bad), tempfile.TemporaryDirectory() as td:
                row = ["115年08月10日", "9999", "100.00", "95.00", bad, "息", ""]
                fields = ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"]
                if bad == "<missing>":
                    row = ["115年08月10日", "9999", "100.00", "95.00", "息", ""]
                    fields = ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權/息", "詳細資料", "權值+息值"]
                fetcher = _FakeFetcher({
                    "twse_exright_20260724_20260821.json": {"stat": "OK", "fields": fields, "data": [row]},
                    "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150724", "CashDividend": "1", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                })
                listed, _, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
                self.assertNotIn("9999", listed)
                self.assertIn("9999", cov["unverified_stocks"])
                self.assertEqual(len(cov["unreadable_cells"]), 1)
                if bad == "<missing>":
                    self.assertEqual(cov["unreadable_cells"][0]["field"], "__row_width__")
                else:
                    self.assertEqual(cov["unreadable_cells"][0]["field"], "權值+息值")
                    self.assertEqual(cov["unreadable_cells"][0]["raw_value"], bad)

        # Corrupt every TWSE TWT49UDetail column (blank allowed on 3 whitelisted cols only; missing/--/註3 always rejected)
        for col_idx, fname in enumerate(detail_fields):
            for bad in ("", "--", "註3", "<missing>"):
                blank_allowed = fname != "(每股配發現金股利)除息"
                with self.subTest(table="TWT49UDetail", field=fname, bad=bad), tempfile.TemporaryDirectory() as td:
                    vals = ["0.12 元／股", "10 股", "0 股", "0 元／股"]
                    d_fields = list(detail_fields)
                    if bad == "<missing>":
                        vals.pop(col_idx)
                        d_fields.pop(col_idx)
                    else:
                        vals[col_idx] = bad
                    fetcher = _FakeFetcher({
                        "twse_exright_20260724_20260821.json": {
                            "stat": "OK",
                            "fields": ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"],
                            "data": [["115年08月10日", "9999", "100.00", "99.88", "0.12", "權息", "9999,20260810"]],
                        },
                        "twse_exright_detail_9999_20260810.json": {"fields": d_fields, "data": [vals]},
                        "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150724", "CashDividend": "1", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                    })
                    listed, _, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
                    if bad == "" and blank_allowed:
                        self.assertIn("9999", listed)
                        self.assertEqual(cov["unreadable_cells"], [])
                    else:
                        self.assertNotIn("9999", listed)
                        self.assertIn("9999", cov["unverified_stocks"])
                        self.assertTrue(any(c["field"] == fname and c["raw_value"] == bad for c in cov["unreadable_cells"]))

        # Corrupt every TPEx prepost column
        for fname in prepost_fields:
            for bad in ("", "--", "註3", "<missing>"):
                blank_allowed = fname != "CashDividend"
                with self.subTest(table="tpex_prepost", field=fname, bad=bad), tempfile.TemporaryDirectory() as td:
                    item = {
                        "SecuritiesCompanyCode": "9998", "ExRrightsExDividendDate": "1150724",
                        "CashDividend": "1.0", "StockDividendRatio": "0",
                        "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0",
                    }
                    if bad == "<missing>":
                        del item[fname]
                    else:
                        item[fname] = bad
                    fetcher = _FakeFetcher({"twse_exright_20260724_20260821.json": _twse_empty(), "tpex_prepost.json": [item]})
                    _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
                    if bad == "" and blank_allowed:
                        self.assertIn("9998", tpex)
                        self.assertEqual(cov["unreadable_cells"], [])
                    else:
                        self.assertNotIn("9998", tpex)
                        self.assertIn("9998", cov["unverified_stocks"])
                        self.assertTrue(any(c["field"] == fname and c["raw_value"] == bad for c in cov["unreadable_cells"]))

    def _run_synthetic_main(
        self, *, ledger_events: dict, flow_day_map: dict,
        tpex_prepost: list[dict] | None = None,
        twse_exright: dict | None = None,
        twse_details: dict | None = None,
        price_override: object = None,
        history_weeks: list[dict] | None = None,
        called_in: dict | None = None,
        exdailyq_resp: object = None,
        app_raw: bool = True,
    ):
        repo_root = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as td:
            repo = Path(td)
            root = repo / "podcast"
            tools = root / "tools"
            (tools / "lib").mkdir(parents=True)
            (root / "ep70").mkdir()
            (root / "data").mkdir()
            shutil.copy(repo_root / "podcast/tools/scan_biaotai.py", tools / "scan_biaotai.py")
            shutil.copy(repo_root / "podcast/data/official-empty-means-zero-fields.json", root / "data/official-empty-means-zero-fields.json")
            for name in ("friday-release-route.mjs", "workspace-roots.mjs", "sha256.mjs"):
                shutil.copy(repo_root / "podcast/tools/lib" / name, tools / "lib" / name)
            (root / "data/tpex-corporate-actions.json").write_text(json.dumps({
                "covered_from": "2026-06-30", "covered_to": "2026-10-30", "events": ledger_events,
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
            history.write_text(json.dumps({"schema_version": 1, "weeks": history_weeks or [], "called_in": called_in or {}}))
            args = argparse.Namespace(
                episode=70, week_start=date(2026, 11, 2), week_end=date(2026, 11, 6), price_start=date(2026, 10, 30),
                company_profile_replay=None, company_profile_replay_intake_sha256=None,
                output_dir=None if app_raw else (root / "ep70"), app_raw=app_raw,
                app_calendar_sha256=hashlib.sha256(calendar).hexdigest(), selection_preflight=None,
                policy=repo_root / (
                    "podcast/data/biaotai-policy-q34-r6-2026-08-09.json"
                    if app_raw else "podcast/data/biaotai-policy-q34-r7-2026-10-11.json"
                ),
                selection_policy=repo_root / "podcast/data/biaotai-selection-policy-a2-r1-2026-08-15.json",
                episode_registry=root / "episode-registry.json", episode_types=repo_root / "podcast/tools/episode-types.json",
                policy_ledger=tools / "ledger.jsonl", cache_dir=repo / "cache", refresh=False, history=history,
                verified_closure_last_session=None, no_history_write=False, no_policy_ledger_write=True,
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
            if callable(price_override):
                price_override(prices, days)
            fixtures = {
                f"twse_exright_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": twse_exright if twse_exright is not None else _twse_empty(),
                "tpex_prepost.json": tpex_prepost if tpex_prepost is not None else [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1151102", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                f"tpex_exdailyq_{SCAN.compact(action_start)}_{SCAN.compact(args.week_end)}.json": exdailyq_resp if exdailyq_resp is not None else RuntimeError("network down"),
            }
            if twse_details:
                fixtures.update(twse_details)
            fake_fetcher = _FakeFetcher(fixtures)
            buf = io.StringIO()
            def fake_fetch_flow_day(fetcher, day, *, unreadable=None):
                return flow_day_map(day, unreadable)
            with ExitStack() as stack:
                stack.enter_context(patch.object(SCAN, "datetime", _FakeDateTime))
                stack.enter_context(patch.object(SCAN, "__file__", str(tools / "scan_biaotai.py")))
                stack.enter_context(patch.object(SCAN, "parse_args", return_value=args))
                stack.enter_context(patch.object(SCAN, "OfficialFetcher", return_value=fake_fetcher))
                stack.enter_context(patch.object(SCAN, "fetch_price_history", return_value=(prices, {"market_as_of_date": "2026-11-06", "snapshot_sha256": "a" * 64})))
                stack.enter_context(patch.object(SCAN, "fetch_flow_day", side_effect=fake_fetch_flow_day))
                stack.enter_context(patch.object(SCAN, "fetch_benchmarks", return_value={m: {"start": 1000, "end": 1010, "return_pct": 1} for m in ("上市", "上櫃")}))
                stack.enter_context(patch.object(SCAN, "fetch_company_maps", return_value={"上市": {"9999": {"name": "假股甲", "industry_code": "24", "issued_common_shares": 1e9}}, "上櫃": {"9998": {"name": "假股乙", "industry_code": "24", "issued_common_shares": 1e9}}}))
                if not app_raw:
                    stack.enter_context(patch.object(SCAN, "load_published_call_ledger", return_value=([], {})))
                    stack.enter_context(patch.object(SCAN, "latest_prior_published_q2_baseline", return_value={"public_q2_stock_ids": [], "source_episode": None, "source_selection_week_end": None, "source_selection_week_end_label": None, "source_published_calls_path": None, "source_published_calls_sha256": None, "source_scan_path": None, "source_scan_sha256": None, "source_published_at": None}))
                    stack.enter_context(patch.object(SCAN, "q2_entry_baseline_for_ledger_week", side_effect=lambda lp, we, b: b))
                    stack.enter_context(patch.object(SCAN, "owner_override_exclusion_snapshot", return_value=None))
                    stack.enter_context(patch.object(SCAN, "selection_experiment_required", return_value=False))
                stack.enter_context(patch.object(SCAN.time, "sleep"))
                stack.enter_context(patch.object(SCAN.sys, "stdout", buf))
                rc = SCAN.main()
            self._last_history = json.loads(history.read_text(encoding="utf-8"))
            md_path = root / "ep70/biaotai-scan.md"
            self._last_markdown = md_path.read_text(encoding="utf-8") if md_path.exists() else ""
            out_file = root / ("ep70/biaotai-raw-scan.json" if app_raw else "ep70/biaotai-scan.json")
            doc = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(doc["metadata"]["generated_at_asia_taipei"], "2026-11-06T18:00:00+08:00" if app_raw else "2026-11-06T18:00:00+08:00")
            return rc, buf.getvalue(), doc

    def test_main_prints_zero_unreadable_and_handles_four_zero_sub_price_ledger_rows_without_abort(self) -> None:
        clean_flows = lambda day, unreadable: {
            "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
            "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
        }
        rc, out, payload = self._run_synthetic_main(ledger_events={}, flow_day_map=clean_flows)
        self.assertEqual(rc, 0)
        self.assertIn("讀不懂的格子：0", out)
        self.assertEqual(payload["metadata"]["unreadable_cells_count"], 0)
        self.assertEqual(payload["validation"]["unreadable_cells_count"], 0)

        # Simulated 4 cash-capital-increase rows with sub_price=0 (matching HA's 1/1 16:43 report)
        bad_ledger = {
            "9998": [
                {"date": "2026-10-16", "cash": 0, "stock_ratio": 0, "sub_ratio": 0.225, "sub_price": 0},
                {"date": "2026-10-19", "cash": 0, "stock_ratio": 0, "sub_ratio": 0.070, "sub_price": 0},
                {"date": "2026-10-21", "cash": 0, "stock_ratio": 0, "sub_ratio": 0.280, "sub_price": 0},
                {"date": "2026-10-23", "cash": 0, "stock_ratio": 0, "sub_ratio": 0.023, "sub_price": 0},
            ]
        }
        rc, out, payload = self._run_synthetic_main(ledger_events=bad_ledger, flow_day_map=clean_flows)
        self.assertEqual(rc, 0)
        self.assertIn("讀不懂的格子：4", out)
        by_id = {row["stock_id"]: row for row in payload["evidence"]}
        self.assertIs(by_id["9998"]["price"]["corporate_action_verified"], False)
        self.assertIsNone(by_id["9998"]["price"]["ma20_adjust_verified"])
        self.assertIs(by_id["9999"]["price"]["corporate_action_verified"], True)
        self.assertTrue(all(c["file"] == "tpex-corporate-actions.json" and c["field"] == "sub_price" and c["raw_value"] == 0 for c in payload["metadata"]["unreadable_cells"]))

        # Single stock unreadable flow: main continues, other stock unaffected, bad stock has None lots & flow_verified=False
        def bad_one_flow(day, unreadable):
            if day == date(2026, 11, 6) and unreadable is not None:
                unreadable.append({"file": "tpexinsti_20261106.json", "date": "2026-11-06", "stock_id": "9998", "field": "外資", "raw_value": "註3", "reason": "bad"})
                return {
                    "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                    "上櫃": {"9998": {"foreign_lots": None, "trust_lots": 100.0, "flow_verified": False}},
                }
            return clean_flows(day, unreadable)

        rc, out, payload = self._run_synthetic_main(ledger_events={}, flow_day_map=bad_one_flow)
        self.assertEqual(rc, 0)
        self.assertIn("讀不懂的格子：1", out)
        by_id = {row["stock_id"]: row for row in payload["evidence"]}
        self.assertIs(by_id["9998"]["gates"]["flow_verified"], False)
        self.assertIsNone(by_id["9998"]["metrics"]["foreign_lots"])
        self.assertIsNone(by_id["9998"]["metrics"]["weak_share_ratio"])
        self.assertIs(by_id["9999"]["gates"]["flow_verified"], True)
        self.assertEqual(by_id["9999"]["metrics"]["foreign_lots"], 500.0)

        # Verify build_markdown includes unreadable count and detail table
        md = SCAN.build_markdown({
            "metadata": {
                "episode": 70, "rule_source": "scan_biaotai.py", "rule_version": "test",
                "week_start_zh": "a", "week_end_zh": "b", "price_start_zh": "c",
                "policy_version": "p", "policy_sha256": "0" * 64,
                "unreadable_cells_count": 1,
                "unreadable_cells": [{"file": "t86.json", "date": "2026-11-06", "stock_id": "9998", "field": "外資", "raw_value": "註3"}],
            },
            "market_summary": {m: {"benchmark_return_pct": 0.0, "regime": "正常週", "evidence_count": 1, "trigger_count": 0} for m in ("上市", "上櫃")},
            "main_ranking": [], "expressed_ranking": [], "flow_out_ranking": [], "divergence_ranking": [],
            "divergence_shadow_ranking": [], "quadrant_34_candidate_counts": {"flow_out": 0, "divergence": 0},
            "same_quadrant_cooldown": [], "overflow_display": [], "overflow": [], "exits": [],
        })
        self.assertIn("讀不懂的格子：1", md)
        self.assertIn("註3", md)

    def test_missing_shared_empty_means_zero_json_fails_closed(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as td:
            root = Path(td) / "podcast"
            tools = root / "tools"
            lib = tools / "lib"
            lib.mkdir(parents=True)
            shutil.copy(repo_root / "podcast/tools/scan_biaotai.py", tools / "scan_biaotai.py")
            for name in ("tpex_ledger.py", "pinned_python.py", "pinned-python.json"):
                shutil.copy(repo_root / "podcast/tools/lib" / name, lib / name)
            shutil.copy(repo_root / "podcast/tools/lib/strict-number.mjs", lib / "strict-number.mjs")
            (root / "data").mkdir()
            shutil.copy(repo_root / "podcast/data/ordinary-share-rule.json", root / "data/ordinary-share-rule.json")
            shutil.copy(repo_root / "podcast/data/sector-taxonomy.json", root / "data/sector-taxonomy.json")

            py_ok = subprocess.run(
                ["python3", "-B", "-c", f"import importlib.util; s=importlib.util.spec_from_file_location('m', {str(tools / 'scan_biaotai.py')!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); assert m.number('12.5') == 12.5; assert m._parse_official_number(12.5, table='T', field='F') == 12.5"],
                capture_output=True, text=True,
            )
            self.assertEqual(py_ok.returncode, 0, py_ok.stdout + py_ok.stderr)

            py_str = subprocess.run(
                ["python3", "-B", "-c", f"import importlib.util; s=importlib.util.spec_from_file_location('m', {str(tools / 'scan_biaotai.py')!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m._parse_official_number('12.5', table='T', field='F')"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(py_str.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", py_str.stdout + py_str.stderr)

            py_res = subprocess.run(
                ["python3", "-B", "-c", f"import importlib.util; s=importlib.util.spec_from_file_location('m', {str(tools / 'scan_biaotai.py')!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m._parse_official_number('', table='TPEx tpex_exright_prepost', field='StockDividendRatio')"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(py_res.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", py_res.stdout + py_res.stderr)

            py_get = subprocess.run(
                ["python3", "-B", "-c", f"import importlib.util; s=importlib.util.spec_from_file_location('m', {str(tools / 'scan_biaotai.py')!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m.get_official_empty_means_zero_fields()"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(py_get.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", py_get.stdout + py_get.stderr)

            js_ok = subprocess.run(
                ["node", "--input-type=module", "-e", f"const m = await import({(lib / 'strict-number.mjs').as_uri()!r}); if (m.strictFinite(12.5) !== 12.5 || m.parseOfficialNumber(12.5, {{table:'T',field:'F'}}) !== 12.5) process.exit(2)"],
                capture_output=True, text=True,
            )
            self.assertEqual(js_ok.returncode, 0, js_ok.stdout + js_ok.stderr)

            js_str = subprocess.run(
                ["node", "--input-type=module", "-e", f"const m = await import({(lib / 'strict-number.mjs').as_uri()!r}); m.parseOfficialNumber('12.5', {{table:'T',field:'F'}})"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(js_str.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", js_str.stdout + js_str.stderr)

            js_res = subprocess.run(
                ["node", "--input-type=module", "-e", f"const m = await import({(lib / 'strict-number.mjs').as_uri()!r}); m.parseOfficialNumber('', {{table:'TPEx tpex_exright_prepost',field:'StockDividendRatio'}})"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(js_res.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", js_res.stdout + js_res.stderr)

            js_obj = subprocess.run(
                ["node", "--input-type=module", "-e", f"const m = await import({(lib / 'strict-number.mjs').as_uri()!r}); m.getOfficialEmptyMeansZeroFields()"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(js_obj.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", js_obj.stdout + js_obj.stderr)

            # 缺 number_patterns 時 Python 與全形數字皆必停
            broken = json.loads((repo_root / "podcast/data/official-empty-means-zero-fields.json").read_text(encoding="utf-8"))
            broken.pop("number_patterns", None)
            (root / "data/official-empty-means-zero-fields.json").write_text(json.dumps(broken), encoding="utf-8")
            py_no_pat = subprocess.run(
                ["python3", "-B", "-c", f"import importlib.util; s=importlib.util.spec_from_file_location('m', {str(tools / 'scan_biaotai.py')!r}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m.get_official_number_patterns()"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(py_no_pat.returncode, 0)
            self.assertIn("official-empty-means-zero-fields.json", py_no_pat.stdout + py_no_pat.stderr)

            for fw, unit in (("１２.５", False), ("１２.５ 元／股", True)):
                with self.assertRaises(SCAN.DataAbort):
                    SCAN._parse_official_number(fw, table="T", field="F", allow_unit_suffix=unit)

    def test_blocker1_short_rows_do_not_shift_into_neighbor_columns(self) -> None:
        # 上市 T86：原外資 -1000、投信 -3000，隔壁格為 +2000、+4000；刪掉外資那格不可變雙買
        twse_fields = [f"f{i}" for i in range(12)]
        twse_full = ["9999", "假股甲", "0", "0", "-1000", "2000", "0", "0", "0", "0", "-3000", "4000"]
        twse_short = twse_full[:4] + twse_full[5:]
        u: list[dict] = []
        twse_rows = SCAN.parse_twse_flows({"fields": twse_fields, "data": [twse_short]}, unreadable=u, source_file="t86.json", day_iso="2026-11-06")
        self.assertIs(twse_rows["9999"]["flow_verified"], False)
        self.assertIsNone(twse_rows["9999"]["foreign_lots"])
        self.assertIsNone(twse_rows["9999"]["trust_lots"])
        self.assertTrue(any(c["stock_id"] == "9999" and c["field"] == "__row_width__" for c in u))

        # 上櫃三大法人：刪掉外資那格不可變雙買
        tpex_fields = [f"f{i}" for i in range(16)]
        tpex_full = ["9998", "假股乙", "0", "0", "-1000", "2000", "0", "0", "0", "0", "0", "0", "0", "-3000", "4000", "0"]
        tpex_short = tpex_full[:4] + tpex_full[5:]
        u2: list[dict] = []
        tpex_rows = SCAN.parse_tpex_flows({"tables": [{"title": "三大法人買賣明細", "fields": tpex_fields, "data": [tpex_short]}]}, unreadable=u2, source_file="tpexinsti.json", day_iso="2026-11-06")
        self.assertIs(tpex_rows["9998"]["flow_verified"], False)
        self.assertIsNone(tpex_rows["9998"]["foreign_lots"])
        self.assertIsNone(tpex_rows["9998"]["trust_lots"])
        self.assertTrue(any(c["stock_id"] == "9998" and c["field"] == "__row_width__" for c in u2))

        # 上櫃 dailyQuotes：少 1 欄時不得把成交股數讀成成交金額
        q_fields = ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)", "成交筆數"]
        q_short = ["9998", "假股乙", "100", "0", "100", "100", "100", "100", "500000", "10"]
        u3: list[dict] = []
        q_rows = SCAN.parse_tpex_prices({"tables": [{"title": "上櫃股票行情", "fields": q_fields, "data": [q_short]}]}, unreadable=u3, source_file="tpexq.json", day_iso="2026-11-06")
        self.assertIs(q_rows["9998"]["price_verified"], False)
        self.assertIsNone(q_rows["9998"]["shares"])
        self.assertIsNone(q_rows["9998"]["turnover"])
        self.assertTrue(any(c["stock_id"] == "9998" and c["field"] == "__row_width__" for c in u3))

        # 上市 TWT49UDetail：少 1 欄時不得把 "10 股" 讀成現金股利 10 元
        d_fields = [
            "(每股配發現金股利)除息",
            "A. 按普通股股東持股比例每千股無償配股",
            "按股東持股比例每千股認購",
            "每股認購金額",
        ]
        d_short = ["10 股", "0", "0"]
        with tempfile.TemporaryDirectory() as td:
            fetcher = _FakeFetcher({
                "twse_exright_20260724_20260821.json": {
                    "stat": "OK",
                    "fields": ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"],
                    "data": [["115年08月10日", "9999", "100.00", "99.88", "0.12", "權息", "9999,20260810"]],
                },
                "twse_exright_detail_9999_20260810.json": {"fields": d_fields, "data": [d_short]},
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150724", "CashDividend": "1", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
            })
            listed, _, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
            self.assertNotIn("9999", listed)
            self.assertIn("9999", cov["unverified_stocks"])
            self.assertTrue(any(c["stock_id"] == "9999" and c["field"] == "__row_width__" for c in cov["unreadable_cells"]))

    def test_blocker2_ledger_missing_keys_are_rejected_not_zeroed(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            ledger = _write_ledger(Path(td), {"9998": [{"date": "2026-08-03", "stock_ratio": 0, "sub_price": 65}]})
            fetcher = _FakeFetcher({
                "twse_exright_20260724_20260821.json": _twse_empty(),
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150815", "CashDividend": "1.0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                "tpex_exdailyq_20260724_20260821.json": RuntimeError("network down"),
            })
            _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=ledger)
            self.assertNotIn("9998", tpex)
            self.assertIn("9998", cov["unverified_stocks"])
            self.assertTrue(any(c["stock_id"] == "9998" and c["field"] == "cash" and c["raw_value"] == "<missing>" for c in cov["unreadable_cells"]))

    def test_blocker3_bad_corporate_action_nulls_returns_ma20_called_in_while_jp118_fallback_keeps_values(self) -> None:
        clean_flows = lambda day, unreadable: {
            "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
            "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
        }
        def price_drop(prices, days):
            for d in days:
                if d == date(2026, 11, 6):
                    prices[d]["上櫃"]["9998"]["close"] = 95.0
                    prices[d]["上市"]["9999"]["close"] = 95.0
        bad_prepost = [
            {"SecuritiesCompanyCode": "9998", "ExRrightsExDividendDate": "1151103", "CashDividend": "註3", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"},
        ]
        prior_called = {
            "9998": [{"episode": 68, "selection_week_end": "2026-10-30", "quadrant": 1}],
        }
        rc, out, payload = self._run_synthetic_main(
            ledger_events={}, flow_day_map=clean_flows, tpex_prepost=bad_prepost,
            price_override=price_drop, called_in=prior_called,
        )
        self.assertEqual(rc, 0)
        by_id = {row["stock_id"]: row for row in payload["evidence"]}
        bad = by_id["9998"]
        self.assertEqual(bad["status"]["label"], "資料不全")
        self.assertIsNone(bad["price"]["adjusted_return_pct"])
        self.assertIsNone(bad["metrics"]["adjusted_return_pct"])
        self.assertIsNone(bad["metrics"]["excess_pct_points"])
        self.assertIsNone(bad["price"]["ma20"])
        self.assertIsNone(bad["price"]["ma20_adjust_verified"])
        self.assertIsNone(bad["status"]["called_in_label"])
        # JP-118 對照組：無壞格但整批覆蓋未驗證，9999 仍保留既有數值
        good = by_id["9999"]
        self.assertIsNotNone(good["price"]["adjusted_return_pct"])
        self.assertIsNotNone(good["metrics"]["excess_pct_points"])
        self.assertIsNotNone(good["price"]["ma20"])

    def test_major1_and_major2_incomplete_does_not_exit_breaks_streak_and_nulls_scores(self) -> None:
        prev_week = {
            "episode": 69, "week_start": "2026-10-26", "week_end": "2026-10-30",
            "signals": [{
                "stock_id": "9998", "trigger": True, "exited": False,
                "trigger_streak_weeks": 1, "total_buy_lots": 1000.0,
                "price_state": "latent", "week_high": 100.0, "end_close": 100.0,
            }],
        }
        def wed_bad_flow(day, unreadable):
            if day == date(2026, 11, 4):
                if unreadable is not None:
                    unreadable.append({"file": "tpexinsti_20261104.json", "date": "2026-11-04", "stock_id": "9998", "field": "外資", "raw_value": "--", "reason": "bad"})
                return {
                    "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                    "上櫃": {"9998": {"foreign_lots": None, "trust_lots": 100.0, "flow_verified": False}},
                }
            return {
                "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
            }
        rc, out, payload = self._run_synthetic_main(ledger_events={}, flow_day_map=wed_bad_flow, history_weeks=[prev_week], app_raw=False)
        self.assertEqual(rc, 0)
        by_id = {row["stock_id"]: row for row in payload["evidence"]}
        row = by_id["9998"]
        # Major 1: 上週入選、本週資料不全，不判退、不進 exits、不寫進 history signals
        self.assertEqual(row["status"]["label"], "資料不全")
        self.assertEqual(row["status"]["exit_reasons"], [])
        self.assertEqual(payload["exits"], [])
        ep70 = [w for w in self._last_history["weeks"] if w["episode"] == 70][0]
        self.assertFalse(any(s["stock_id"] == "9998" for s in ep70["signals"]))
        # Major 2: 壞格那天斷開，不可跨週三接連買；q=None 時分數皆為 None
        self.assertIsNone(row["metrics"]["foreign_streak_days"])
        self.assertIsNone(row["metrics"]["trust_streak_days"])
        self.assertIsNone(row["metrics"]["q_weaker_side_over_adv"])
        self.assertIsNone(row["metrics"]["C"])
        self.assertIsNone(row["metrics"]["latent_score"])
        self.assertIsNone(row["metrics"]["expressed_score"])
        self.assertIsNone(row["metrics"]["raw_lane_score"])
        self.assertIsNone(row["metrics"]["display_score"])
        # 排序時 None 放最後（不拋 TypeError）
        def _fake_ev(sid: str, name: str, score: float | None) -> dict:
            return {
                "stock_id": sid, "name": name, "market": "上市", "industry_code": "24", "industry": "假產業",
                "status": {"trigger": True, "label": "新訊號", "called_in_status": None, "called_in_label": None, "previous_total_buy_lots": None, "trigger_streak_weeks": 1, "last_day_fading": False},
                "metrics": {"price_state": "latent", "display_bucket": "latent", "foreign_lots": 100.0, "trust_lots": 100.0, "adjusted_return_pct": 1.0, "excess_pct_points": 0.0, "display_score": score, "raw_lane_score": score},
            }
        ranked, _, _ = SCAN.select_quadrants_1_2([
            _fake_ev("9998", "假股乙", None),
            _fake_ev("9999", "假股甲", 12.5),
        ])
        self.assertEqual([r["stock_id"] for r in ranked["latent"]], ["9999", "9998"])

    def test_major4_volume_and_exdailyq_single_bad_row_are_counted_without_whole_fallback(self) -> None:
        # 1) 成交量／成交值壞格進 unreadable_cells
        u_vol: list[dict] = []
        p_rows = SCAN.parse_tpex_prices({
            "tables": [{
                "title": "上櫃股票行情",
                "fields": ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)"],
                "data": [["9998", "假股乙", "100", "0", "100", "100", "100", "100", "--", "註3"]],
            }]
        }, unreadable=u_vol, source_file="tpexq.json", day_iso="2026-11-06")
        self.assertIs(p_rows["9998"]["price_verified"], False)
        self.assertIsNone(p_rows["9998"]["shares"])
        self.assertIsNone(p_rows["9998"]["turnover"])
        self.assertEqual(len(u_vol), 2)

        def bad_vol_price(prices, days):
            prices[date(2026, 11, 6)]["上櫃"]["9998"] = {
                "name": "假股乙", "close": 100.0, "high": 100.0, "shares": None, "turnover": None,
                "price_verified": False,
                "unreadable_cells": [{"file": "tpexq_20261106.json", "date": "2026-11-06", "stock_id": "9998", "field": "成交股數", "raw_value": "--", "reason": "bad"}],
            }
        clean_flows = lambda day, unreadable: {
            "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
            "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
        }
        rc, out, payload = self._run_synthetic_main(ledger_events={}, flow_day_map=clean_flows, price_override=bad_vol_price)
        self.assertEqual(rc, 0)
        self.assertIn("讀不懂的格子：1", out)
        by_id = {row["stock_id"]: row for row in payload["evidence"]}
        self.assertEqual(by_id["9998"]["status"]["label"], "資料不全")
        self.assertIsNone(by_id["9998"]["metrics"]["avg_daily_volume_lots"])

        # 2) exDailyQ 多列只有一檔壞：維持 Branch 2，只標那一檔
        with tempfile.TemporaryDirectory() as td:
            fetcher = _FakeFetcher({
                "twse_exright_20260724_20260821.json": _twse_empty(),
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150727", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                "tpex_exdailyq_20260724_20260821.json": _exdailyq_body([
                    _exdailyq_row(day="115/07/27", code="9999", cash="2.5"),
                    _exdailyq_row(day="115/07/28", code="9998", cash="註3"),
                ]),
            })
            _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
            self.assertEqual(cov["tpex_source"], "TPEx exDailyQ")
            self.assertIs(cov["tpex_covers_window"], True)
            self.assertIn("9999", tpex)
            self.assertNotIn("9998", tpex)
            self.assertIn("9998", cov["unverified_stocks"])
            self.assertTrue(any(c["stock_id"] == "9998" and c["raw_value"] == "註3" for c in cov["unreadable_cells"]))

        # 3) exDailyQ 全部普通股列壞而退回 Branch 3：壞格仍進 unreadable_cells
        with tempfile.TemporaryDirectory() as td:
            fetcher = _FakeFetcher({
                "twse_exright_20260724_20260821.json": _twse_empty(),
                "tpex_prepost.json": [{"SecuritiesCompanyCode": "9997", "ExRrightsExDividendDate": "1150815", "CashDividend": "0", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                "tpex_exdailyq_20260724_20260821.json": _exdailyq_body([
                    _exdailyq_row(day="115/07/28", code="9998", cash="註3"),
                ]),
            })
            _, _, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
            self.assertEqual(cov["tpex_source"], "TPEx tpex_exright_prepost+ledger_unverified")
            self.assertIs(cov["tpex_covers_window"], False)
            self.assertIn("9998", cov["unverified_stocks"])
            self.assertTrue(any(c["stock_id"] == "9998" and c["raw_value"] == "註3" for c in cov["unreadable_cells"]))

    def test_exdailyq_every_column_rejects_four_corruptions(self) -> None:
        cols = ("cash", "stock_per_k", "sub_shares", "sub_price", "orig_shares", "per_k_sub")
        for col in cols:
            for bad in ("", "--", "註3", None):
                with self.subTest(col=col, bad=bad), tempfile.TemporaryDirectory() as td:
                    row_kwargs = {"day": "115/07/28", "code": "9998", col: bad}
                    fetcher = _FakeFetcher({
                        "twse_exright_20260724_20260821.json": _twse_empty(),
                        "tpex_prepost.json": [{"SecuritiesCompanyCode": "9999", "ExRrightsExDividendDate": "1150727", "CashDividend": "2.5", "StockDividendRatio": "0", "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0"}],
                        "tpex_exdailyq_20260724_20260821.json": _exdailyq_body([
                            _exdailyq_row(day="115/07/27", code="9999", cash="2.5"),
                            _exdailyq_row(**row_kwargs),  # type: ignore[arg-type]
                        ]),
                    })
                    _, tpex, cov = SCAN.fetch_corporate_actions(fetcher, self.ACTION_START, self.WEEK_END, ledger_path=_write_ledger(Path(td)))
                    self.assertEqual(cov["tpex_source"], "TPEx exDailyQ")
                    self.assertIn("9999", tpex)
                    self.assertNotIn("9998", tpex)
                    self.assertIn("9998", cov["unverified_stocks"])
                    self.assertTrue(any(c["stock_id"] == "9998" and c["raw_value"] == bad for c in cov["unreadable_cells"]))

    def test_end_to_end_four_corruptions_reach_output_files(self) -> None:
        # 四種壞法（空白、--、註3、少一格）各跑完整 main() 到 biaotai-raw-scan.json 與 biaotai-scan.md
        twse_fields = [f"f{i}" for i in range(12)]
        for name, row in (
            ("blank", ["9999", "假股甲", "0", "0", "", "0", "0", "0", "0", "0", "1000", "0"]),
            ("dash", ["9999", "假股甲", "0", "0", "--", "0", "0", "0", "0", "0", "1000", "0"]),
            ("note", ["9999", "假股甲", "0", "0", "註3", "0", "0", "0", "0", "0", "1000", "0"]),
            ("short", ["9999", "假股甲", "0", "0", "2000", "0", "0", "0", "0", "1000", "0"]),
        ):
            with self.subTest(corruption=name):
                def run_flow(day, unreadable, _row=row):
                    if day == date(2026, 11, 6):
                        parsed_twse = SCAN.parse_twse_flows(
                            {"fields": twse_fields, "data": [_row]},
                            unreadable=unreadable, source_file="t86_20261106.json", day_iso="2026-11-06",
                        )
                        return {
                            "上市": parsed_twse,
                            "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                        }
                    return {
                        "上市": {"9999": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                        "上櫃": {"9998": {"foreign_lots": 100.0, "trust_lots": 100.0, "flow_verified": True}},
                    }
                rc, out, payload = self._run_synthetic_main(ledger_events={}, flow_day_map=run_flow, app_raw=False)
                self.assertEqual(rc, 0, name)
                self.assertIn("讀不懂的格子：1", out, name)
                self.assertIn("讀不懂的格子：1", self._last_markdown, name)
                by_id = {r["stock_id"]: r for r in payload["evidence"]}
                self.assertEqual(by_id["9999"]["status"]["label"], "資料不全", name)
                self.assertIs(by_id["9999"]["status"]["trigger"], False, name)
                self.assertIsNone(by_id["9999"]["metrics"]["foreign_lots"], name)


if __name__ == "__main__":
    unittest.main()
