#!/usr/bin/env python3
"""Offline regression for pre-publication institutional-flow cache poisoning."""
from datetime import date
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

MODULE_PATH = Path(__file__).resolve().parents[1] / "tools" / "scan_biaotai.py"
SPEC = importlib.util.spec_from_file_location("scan_biaotai_flow_cache", MODULE_PATH)
SCAN = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SCAN)
DAY = date(2026, 10, 16)
NAMES = {"twse": "t86_20261016.json", "tpex": "tpexinsti_20261016.json"}


def ready(market):
    row = ["2330" if market == "twse" else "5483", "fixture"] + ["1000"] * 12
    if market == "twse":
        return {"stat": "OK", "date": "20261016", "data": [row]}
    return {"stat": "ok", "date": "20261016", "tables": [{
        "title": "三大法人買賣明細", "data": [row],
    }]}


def invalid(market, kind):
    if kind == "missing":
        return {"stat": "很抱歉，沒有符合條件的資料!"}
    payload = ready(market)
    if kind == "wrong":
        payload["date"] = "20261015"
    elif market == "twse":
        payload["data"] = []
    else:
        payload["tables"][0]["data"] = []
    return payload


class FlowCacheTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.cache = Path(self.temporary.name)

    def write(self, market, payload):
        dest = self.cache / NAMES[market]
        dest.write_text(json.dumps(payload), encoding="utf-8")
        return dest.read_bytes()

    @staticmethod
    def official(payloads):
        def response(request, timeout):
            market = "twse" if "twse.com.tw" in request.full_url else "tpex"
            return io.BytesIO(json.dumps(payloads[market]).encode())
        return response

    def test_legacy_invalid_cache_refetches_only_bad_market(self):
        for market in NAMES:
            for kind in ("missing", "wrong", "empty"):
                with self.subTest(market=market, kind=kind):
                    for side in NAMES:
                        self.write(side, invalid(side, kind) if side == market else ready(side))
                    fetcher = SCAN.OfficialFetcher(self.cache)
                    with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official({side: ready(side) for side in NAMES})) as network:
                        result = SCAN.fetch_flow_day(fetcher, DAY)
                    self.assertEqual(network.call_count, 1)
                    self.assertIn("twse.com.tw" if market == "twse" else "tpex.org.tw", network.call_args.args[0].full_url)
                    self.assertEqual(result["上市"]["2330"]["foreign_lots"], 1)
                    self.assertIn("5483", result["上櫃"])
                    self.assertFalse(fetcher.sources[NAMES[market]]["cache_hit"])
                    self.assertEqual(json.loads((self.cache / NAMES[market]).read_text()), ready(market))

    def test_unpublished_live_is_not_cached_then_next_tick_recovers(self):
        payloads = {"twse": invalid("twse", "missing"), "tpex": ready("tpex")}
        fetcher = SCAN.OfficialFetcher(self.cache)
        with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official(payloads)), mock.patch.object(SCAN.time, "sleep"):
            with self.assertRaisesRegex(SCAN.DataAbort, "回傳 missing"):
                SCAN.fetch_flow_day(fetcher, DAY)
            self.assertFalse((self.cache / NAMES["twse"]).exists())
            payloads["twse"] = ready("twse")
            result = SCAN.fetch_flow_day(fetcher, DAY)
        self.assertIn("2330", result["上市"])
        self.assertIn("5483", result["上櫃"])

    def test_invalid_refresh_preserves_previous_good_cache_bytes(self):
        for market in NAMES:
            for kind in ("missing", "wrong", "empty"):
                with self.subTest(market=market, kind=kind):
                    originals = {side: self.write(side, ready(side)) for side in NAMES}
                    payloads = {side: invalid(side, kind) if side == market else ready(side) for side in NAMES}
                    with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official(payloads)), mock.patch.object(SCAN.time, "sleep"):
                        with self.assertRaises(SCAN.DataAbort):
                            SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache, refresh=True), DAY)
                    self.assertEqual((self.cache / NAMES[market]).read_bytes(), originals[market])

    def test_wrong_date_live_fails_without_creating_cache(self):
        with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official({side: invalid(side, "wrong") for side in NAMES})), mock.patch.object(SCAN.time, "sleep"):
            with self.assertRaisesRegex(SCAN.DataAbort, "回傳 20261015"):
                SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache), DAY)
        self.assertFalse((self.cache / NAMES["twse"]).exists())

    def test_one_market_empty_stays_blocked_without_poisoning_its_cache(self):
        with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official({"twse": ready("twse"), "tpex": invalid("tpex", "empty")})), mock.patch.object(SCAN.time, "sleep"):
            with self.assertRaises(SCAN.DataAbort):
                SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache), DAY)
        self.assertTrue((self.cache / NAMES["twse"]).exists())
        self.assertFalse((self.cache / NAMES["tpex"]).exists())

    def test_valid_dual_market_cache_needs_no_network(self):
        for side in NAMES:
            self.write(side, ready(side))
        with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=AssertionError("unexpected network")) as network:
            result = SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache), DAY)
        network.assert_not_called()
        self.assertEqual(set(result), {"上市", "上櫃"})

    def test_corrupt_flow_cache_refetches_without_poisoning_other_market(self):
        for market in NAMES:
            for broken in (b'{"date":', b'\xff\xfe', b'null', b'[]'):
                with self.subTest(market=market, broken=broken):
                    originals = {side: self.write(side, ready(side)) for side in NAMES}
                    (self.cache / NAMES[market]).write_bytes(broken)
                    fetcher = SCAN.OfficialFetcher(self.cache)
                    with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official({side: ready(side) for side in NAMES})) as network:
                        result = SCAN.fetch_flow_day(fetcher, DAY)
                    self.assertEqual(network.call_count, 1)
                    self.assertEqual(set(result), {"上市", "上櫃"})
                    self.assertFalse(fetcher.sources[NAMES[market]]["cache_hit"])
                    other = "tpex" if market == "twse" else "twse"
                    self.assertEqual((self.cache / NAMES[other]).read_bytes(), originals[other])

    def test_matching_date_but_broken_parser_shape_refetches(self):
        for market in NAMES:
            for broken in ([None], None, [["2330"]]):
                with self.subTest(market=market, broken=broken):
                    for side in NAMES:
                        self.write(side, ready(side))
                    payload = ready(market)
                    payload["data" if market == "twse" else "tables"] = broken
                    self.write(market, payload)
                    with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official({side: ready(side) for side in NAMES})) as network:
                        result = SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache), DAY)
                    self.assertEqual(network.call_count, 1)
                    self.assertIn("5483", result["上櫃"])

    def test_corrupt_frozen_profile_cache_revalidates_before_replacement(self):
        dest = self.cache / "profile.json"
        dest.write_bytes(b'{"date":')
        original = dest.read_bytes()
        validator = lambda payload: SCAN.validate_exact_date(payload, DAY, "profile")
        for payload in ({"date": "20251016"}, {"date": "20261016"}):
            with mock.patch.object(SCAN.urllib.request, "urlopen", return_value=io.BytesIO(json.dumps(payload).encode())), mock.patch.object(SCAN.time, "sleep"):
                fetcher = SCAN.OfficialFetcher(self.cache)
                if payload["date"] != "20261016":
                    with self.assertRaises(SCAN.DataAbort):
                        fetcher.json("profile", "https://example.invalid", dest.name, validator=validator, frozen_as_of_cache=True)
                    self.assertEqual(dest.read_bytes(), original)
                else:
                    self.assertEqual(fetcher.json("profile", "https://example.invalid", dest.name, validator=validator, frozen_as_of_cache=True), payload)
                    self.assertFalse(fetcher.sources[dest.name]["cache_hit"])

    def test_previous_year_same_month_day_is_not_cached(self):
        for market in NAMES:
            with self.subTest(market=market):
                for side in NAMES:
                    self.write(side, ready(side))
                payload = ready(market)
                payload["date"] = "20251016"
                originals = {side: (self.cache / NAMES[side]).read_bytes() for side in NAMES}
                live = {side: payload if side == market else ready(side) for side in NAMES}
                with mock.patch.object(SCAN.urllib.request, "urlopen", side_effect=self.official(live)), mock.patch.object(SCAN.time, "sleep"):
                    with self.assertRaisesRegex(SCAN.DataAbort, "20251016"):
                        SCAN.fetch_flow_day(SCAN.OfficialFetcher(self.cache, refresh=True), DAY)
                self.assertEqual((self.cache / NAMES[market]).read_bytes(), originals[market])

    def test_unrelated_cache_validator_failure_keeps_existing_behavior(self):
        dest = self.cache / "other.json"
        dest.write_text('{"date":"20261015"}')
        with mock.patch.object(SCAN.urllib.request, "urlopen") as network:
            with self.assertRaises(SCAN.DataAbort):
                SCAN.OfficialFetcher(self.cache).json("other", "https://example.invalid", dest.name, validator=lambda payload: SCAN.validate_exact_date(payload, DAY, "other"))
        network.assert_not_called()


if __name__ == "__main__":
    unittest.main()
