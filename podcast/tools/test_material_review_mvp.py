"""Frozen independent contract; only Root may execute this suite (14 cases)."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import tempfile
import unittest


TEXT = "前言\n廣度 CASH。\n事件延後。\n廣度 CASH。\n尾聲\n"
RAW = TEXT.encode("utf-8")
FULL_SHA = "b0fa0d5d616b837de997d525305b71e6ea1ef3f03ce90af2bf0ff16290d5b4c4"
AS_OF = "2026-10-28"


def observation(path="notes.txt", *, second=False):
    quote, start, end, line = ("事件延後。", 22, 37, 3) if second else ("廣度 CASH。", 7, 21, 2)
    return {
        "source_path": path, "fullfile_bytes": 60, "fullfile_sha256": FULL_SHA,
        "acquired_range": "segment", "range": {
            "line_start_1_based": line, "line_end_1_based": line,
            "byte_start_0_based": start, "byte_end_exclusive_0_based": end,
            "encoding": "UTF-8"},
        "exact_quote": quote, "quote_bytes": len(quote.encode("utf-8")),
        "quote_sha256": hashlib.sha256(quote.encode("utf-8")).hexdigest(),
    }


def item(ident="M01", *, second=False, status="delivered-review"):
    return dict(observation(second=second), id=ident, title=ident,
                source_date="2026-10-20", artifact_status=status,
                brief_summary={"text": "候選摘要", "generated_by": "AI",
                               "adoption_status": "candidate_not_adopted"},
                suggested_tags=["素材"], tags_status="candidate_not_adopted",
                adoption_status="candidate_not_adopted", confidence=None)


def catalog(items=None, relations=None):
    return {"schema": "podcast-human-ai-mvp-pilot-corpus/v1",
            "adoption_status": "candidate_not_adopted",
            "items": [item()] if items is None else items,
            "relations": [] if relations is None else relations}


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


class MaterialReviewContract(unittest.TestCase):
    def fixture(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.root = self.base / "sources"
        self.root.mkdir()
        (self.root / "notes.txt").write_bytes(RAW)
        return self.root

    def sut(self):
        source = os.environ.get("MATERIAL_REVIEW_SOURCE")
        self.assertTrue(source, "MATERIAL_REVIEW_SOURCE must point to candidate source")
        path = Path(source)
        self.assertTrue(path.is_file(), f"Product source missing: {path}")
        spec = importlib.util.spec_from_file_location("material_review_mvp_under_test", path)
        self.assertIsNotNone(spec.loader)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        for name in ("MaterialReviewError", "build_view", "write_view"):
            self.assertTrue(hasattr(module, name), f"Product ABI missing: {name}")
        return module

    def reject(self, sut, value, **kwargs):
        with self.assertRaises(sut.MaterialReviewError) as caught:
            sut.build_view(self.root, value, as_of=AS_OF, **kwargs)
        self.assertTrue(getattr(caught.exception, "code", None))

    def test_01_fixture_utf8_byte_anchor_golden(self):
        self.assertEqual(len(RAW), 60)
        self.assertEqual(RAW[7:21], "廣度 CASH。".encode("utf-8"))
        self.assertEqual(RAW[22:37], "事件延後。".encode("utf-8"))
        self.assertEqual(RAW[38:52], RAW[7:21])
        self.assertEqual(RAW[:7].count(b"\n"), 1)
        self.assertEqual(TEXT.splitlines()[1], "廣度 CASH。")

    def test_02_fixture_complete_hash_golden(self):
        self.assertEqual(hashlib.sha256(RAW).hexdigest(), FULL_SHA)
        self.assertNotEqual(hashlib.sha256(RAW[:-1]).hexdigest(), FULL_SHA)

    def test_03_normal_same_file_fixed_buckets_and_no_effects(self):
        sut = self.sut()
        self.fixture()
        statuses = ["delivered-review", "research-candidate", "draft", "published-verified"]
        buckets = ["DELIVERED_CONTENT", "RESEARCH_CANDIDATE", "HISTORICAL_DRAFT", "PUBLISHED_REFERENCE"]
        values = [item(f"M{n:02}", second=bool(n % 2), status=s) for n, s in enumerate(statuses, 1)]
        date_quote = observation()
        for key in ("fullfile_bytes", "fullfile_sha256"):
            date_quote.pop(key)
        values[0]["source_date_evidence"] = date_quote
        view = sut.build_view(self.root, catalog(values), as_of=AS_OF)
        self.assertEqual(view["schema"], "podcast-material-review-view/v1")
        self.assertEqual(view["as_of"], AS_OF)
        self.assertEqual(len(view["source_receipts"]), 1)
        self.assertGreaterEqual(len(view["quote_checks"]), 5)
        self.assertIn("true", encoded(view["quote_checks"]))
        self.assertIn(FULL_SHA, encoded(view["source_receipts"]))
        for original, bucket in zip(values, buckets):
            actual = next(row for row in view["items"] if row["id"] == original["id"])
            self.assertEqual(actual["bucket"], bucket)
            self.assertEqual(actual["artifact_status"], original["artifact_status"])
            self.assertEqual(actual["source_path"], "notes.txt")
            self.assertEqual(actual["range"], original["range"])
            self.assertEqual(actual["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertTrue(view["owner_review"])
        self.assertIn("重大裁定沿原對話", encoded(view["owner_review"]))
        self.assertTrue(view["limitations"])
        for effect in ("originals_written", "models", "network", "canonical", "owner_approval"):
            self.assertIn(view["effects"][effect], (0, False))
        self.assertEqual((self.root / "notes.txt").read_bytes(), RAW)
        self.assertEqual(set(self.root.iterdir()), {self.root / "notes.txt"})

    def test_04_fullfile_hash_and_byte_count_drift(self):
        sut = self.sut()
        self.fixture()
        for field, bad in (("fullfile_sha256", "0" * 64), ("fullfile_bytes", 59)):
            with self.subTest(field=field):
                value = catalog()
                value["items"][0][field] = bad
                self.reject(sut, value)
        (self.root / "notes.txt").write_bytes(RAW.replace(b"CASH", b"cash"))
        self.reject(sut, catalog())

    def test_05_false_quote_and_quote_receipt(self):
        sut = self.sut()
        self.fixture()
        for field, bad in (("exact_quote", "原文沒有這句"), ("quote_sha256", "f" * 64), ("quote_bytes", 13)):
            with self.subTest(field=field):
                value = catalog()
                value["items"][0][field] = bad
                self.reject(sut, value)

    def test_06_wrong_byte_or_line_anchor_cannot_use_same_words_elsewhere(self):
        sut = self.sut()
        self.fixture()
        for changes in ({"byte_start_0_based": 38, "byte_end_exclusive_0_based": 52},
                        {"byte_start_0_based": 8}, {"line_start_1_based": 4, "line_end_1_based": 4}):
            with self.subTest(changes=changes):
                value = catalog()
                value["items"][0]["range"].update(changes)
                self.reject(sut, value)

    def test_07_traversal_absolute_leaf_and_ancestor_symlink(self):
        sut = self.sut()
        self.fixture()
        outside = self.base / "escape.txt"
        outside.write_bytes(RAW)
        (self.root / "link.txt").symlink_to(outside)
        (self.root / "parent-link").symlink_to(self.base, target_is_directory=True)
        for path in ("../escape.txt", str(outside), "link.txt", "parent-link/escape.txt"):
            with self.subTest(path=path):
                value = catalog()
                value["items"][0]["source_path"] = path
                self.reject(sut, value)
        self.assertEqual(outside.read_bytes(), RAW)

    def test_08_fifo_rejected_without_blocking(self):
        sut = self.sut()
        self.fixture()
        os.mkfifo(self.root / "pipe")
        value = catalog()
        value["items"][0]["source_path"] = "pipe"
        def timed_out(signum, frame):
            raise AssertionError("FIFO validation blocked for 2 seconds")
        previous = signal.signal(signal.SIGALRM, timed_out)
        try:
            signal.alarm(2)
            self.reject(sut, value)
        finally:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, previous)

    def test_09_url_only_needs_read_and_no_quote_success(self):
        sut = self.sut()
        self.fixture()
        link = item()
        link.update(source_path=None, fullfile_bytes=None, fullfile_sha256=None,
                    exact_quote=None, source_url="https://example.invalid/material")
        for key in ("range", "quote_bytes", "quote_sha256"):
            link.pop(key)
        view = sut.build_view(self.root, catalog([link]), as_of=AS_OF)
        self.assertEqual(view["items"][0]["bucket"], "NEEDS_REVIEW")
        self.assertEqual(view["items"][0]["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertIn("NEEDS_READ", encoded([view["items"], view["limitations"]]))
        self.assertNotIn("true", encoded(view["quote_checks"]).lower())
        self.assertFalse(view["source_receipts"])
        self.assertIn(view["effects"]["network"], (0, False))
        link["source_url"] = "https://user:secret@example.invalid/material"
        self.reject(sut, catalog([link]))

    def test_10_unknown_and_future_dates_keep_identity(self):
        sut = self.sut()
        self.fixture()
        unknown, future = item("UNKNOWN", status="unclassified"), item("FUTURE")
        unknown["source_date"], future["source_date"] = None, "2026-10-29"
        view = sut.build_view(self.root, catalog([unknown, future]), as_of=AS_OF, query_terms=("cash",))
        by_id = {row["id"]: row for row in view["items"]}
        self.assertIsNone(by_id["UNKNOWN"]["source_date"])
        self.assertEqual(by_id["FUTURE"]["source_date"], "2026-10-29")
        self.assertEqual(by_id["FUTURE"]["bucket"], "NEEDS_REVIEW")
        self.assertNotIn("FUTURE", [row["item_id"] for row in view["search_results"]])
        self.assertIn("FUTURE", encoded(view["triad_review"]))

    def test_11_relation_checks_both_sides_and_keeps_candidate(self):
        sut = self.sut()
        self.fixture()
        (self.root / "old.txt").write_bytes(RAW)
        relation = {"id": "REL01", "type": "older_material_context_update", "item_ids": ["M01"],
                    "adoption_status": "candidate_not_adopted", "is_counterevidence": False,
                    "old_claim_date": "2026-10-16", "verification_content_date": "2026-10-20",
                    "temporal_relation": "later_content_comparison_not_prior_known_evidence",
                    "evidence": [dict(observation("old.txt"), artifact_status="draft", source_date="2026-10-16"),
                                 dict(observation(second=True), artifact_status="delivered-review", source_date="2026-10-20")]}
        value = catalog(relations=[relation])
        view = sut.build_view(self.root, value, as_of=AS_OF)
        actual = view["relations"][0]
        self.assertEqual(actual["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertEqual(actual["temporal_relation"], relation["temporal_relation"])
        self.assertFalse(actual["is_counterevidence"])
        self.assertGreaterEqual(len(view["quote_checks"]), 3)
        for evidence in relation["evidence"]:
            self.assertIn(evidence["quote_sha256"], encoded(view["quote_checks"]))
        for side in (0, 1):
            with self.subTest(side=side):
                invalid = copy.deepcopy(value)
                invalid["relations"][0]["evidence"][side]["exact_quote"] = "假的關聯引用"
                self.reject(sut, invalid)

    def test_12_confidence_cannot_authorize_or_promote_adoption(self):
        sut = self.sut()
        self.fixture()
        for confidence in (0, 1, 100, "certain", {"score": 1}):
            with self.subTest(confidence=confidence):
                value = catalog()
                value["items"][0]["confidence"] = confidence
                view = sut.build_view(self.root, value, as_of=AS_OF)
                self.assertEqual(view["items"][0]["status"], "CANDIDATE_NOT_ADOPTED")
                self.assertIn(view["effects"]["owner_approval"], (0, False))
        for promoted in ("approved", "adopted", "core"):
            for location in ("root", "item", "summary"):
                with self.subTest(promoted=promoted, location=location):
                    value = catalog()
                    target = value if location == "root" else value["items"][0]
                    if location == "summary":
                        target = target["brief_summary"]
                    target["adoption_status"] = promoted
                    self.reject(sut, value)

    def test_13_literal_unique_rank_capped_search_preserves_draft(self):
        sut = self.sut()
        self.fixture()
        values = [item(f"M{n:02}", status="draft") for n in range(1, 13)]
        values[1]["brief_summary"]["text"] = "現金 現金"
        values[2]["suggested_tags"] = ["現金"]
        query = ("cash", "現金", "cash")
        view = sut.build_view(self.root, catalog(values), as_of=AS_OF, query_terms=query)
        rows = view["search_results"]
        self.assertEqual([row["item_id"] for row in rows], ["M02", "M03", "M01", "M04", "M05", "M06", "M07", "M08", "M09", "M10"])
        for row in rows:
            self.assertEqual(row["artifact_status"], "draft")
            self.assertEqual(row["source_path"], "notes.txt")
            self.assertEqual(row["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertFalse(sut.build_view(self.root, catalog(), as_of=AS_OF, query_terms=("C.*SH",))["search_results"])
        for bad in (("",), ("x" * 81,), tuple(str(n) for n in range(21))):
            with self.subTest(query=bad):
                self.reject(sut, catalog(), query_terms=bad)

    def test_14_deterministic_exact_noop_and_foreign_output_refusal(self):
        sut = self.sut()
        self.fixture()
        view = sut.build_view(self.root, catalog(), as_of=AS_OF)
        self.assertEqual(view, sut.build_view(self.root, catalog(), as_of=AS_OF))
        output = self.base / "derived"
        self.assertEqual(sut.write_view(output, view)["status"], "CREATED")
        expected = {"review-view.json", "review-view.md"}
        self.assertEqual({path.name for path in output.iterdir()}, expected)
        self.assertEqual(json.loads((output / "review-view.json").read_text(encoding="utf-8")), view)
        self.assertIn("廣度 CASH。", (output / "review-view.md").read_text(encoding="utf-8"))
        def snapshot():
            return {p.name: (p.read_bytes(), p.stat().st_ino, p.stat().st_mtime_ns, p.stat().st_ctime_ns) for p in output.iterdir()}
        before = snapshot()
        result = sut.write_view(output, view)
        self.assertEqual(result["status"], "NOOP")
        self.assertEqual(len(result["files"]), 2)
        self.assertEqual(snapshot(), before)
        (output / "foreign.txt").write_bytes(b"owner bytes")
        before = snapshot()
        with self.assertRaises(sut.MaterialReviewError):
            sut.write_view(output, view)
        self.assertEqual(snapshot(), before)
        foreign = self.base / "foreign-existing"
        foreign.mkdir()
        with self.assertRaises(sut.MaterialReviewError):
            sut.write_view(foreign, view)
        self.assertEqual(list(foreign.iterdir()), [])
        self.assertEqual((self.root / "notes.txt").read_bytes(), RAW)


if __name__ == "__main__":
    unittest.main()
