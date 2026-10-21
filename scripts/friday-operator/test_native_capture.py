"""SYNTHETIC unit tests for native_capture; these are not D1 proof."""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest import mock
import sys

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


capture_mod = load("native_capture_under_test", HERE / "native_capture.py")
collector = load("capture_collector_contract", HERE / "source/friday-r14-collector/native_collector.py")
guard = load("capture_guard_contract", HERE / "source/friday-r15-bridge/capture_guard.py")
contracts = types.SimpleNamespace(Capture=collector.Capture, Refused=collector.Refused,
                                  collector=collector, guard=guard)

H40 = "a" * 40
H64 = "b" * 64
LANES = ("recording-preflight", "postclose", "biaotai-preview", "recording-refresh",
         "recording-deadline", "mainline-deadline", "author", "cards",
         "mainline-preflight", "release", "friday-cards-deadline")


def seal(d):
    d["receipt"]["entries"] = len(d["private_catalog"])
    d["receipt"]["contractGaps"] = copy.deepcopy(d["contract_gaps"])
    d["receipt"]["snapshotSha256"] = guard._digest(d["snapshot"])
    d["receipt"]["catalogSha256"] = guard._digest(
        {"catalog": d["private_catalog"], **d["private_observations"]})


def baseline(policy):
    pins = {"manifest": H64, "config": "c" * 64}
    row = {"type": "file", "mode": 0o600, "uid": 1001, "gid": 1001,
           "dev": 7, "ino": 8, "bytes": 3, "sha256": H64}
    timers = {x: {"enabled": True, "active": False, "lastTrigger": "n/a"} for x in LANES}
    snap = {
        "identity": {"name": "fixture", "project": "fixture", "instanceId": "1"},
        "shared": {"check": "PASS", "revision": "fixture", "stateSha256": H64},
        "repo": {"head": H40, "origin": "fixture", "root": "/fixture", "uid": 1001,
                 "targetIsDescendant": True},
        "source": {"manifest": H64, "pins": 1, "exports": 1,
                   "liveCommittedExact": True, "closureExact": True,
                   "observedIndexLiveExact": True, "sourceDigest": H64},
        "config": "c" * 64, "pins": {"disk": pins, "loaded": {x: pins for x in LANES}},
        "dirty": {"status": {}, "entries": {}, "indexSha": H64,
                  "trackedIndexSha": H64, "untracked": [], "ignoredCollisions": [],
                  "aliases": {}, "stagedDeltaSha": H64, "unstagedDeltaSha": H64},
        "runtime": {"podcast/data": {"type": "directory", "mode": 0o700,
                                      "uid": 1001, "gid": 1001, "dev": 7, "ino": 9}},
        "protected": {"one": H64}, "units": {"unit:/fixture/u": row},
        "timers": timers, "services": {x: {"active": False} for x in LANES},
        "writers": {"proc": [], "cgroup": [], "gaps": [], "locks": [],
                    "excludedOwnLease": None}, "lease": None,
        "coverage": {x: True for x in collector.COVERAGE},
        "freeBytes": 8 * 1024**3, "filesystem": 7,
    }
    d = {"snapshot": snap,
         "private_catalog": {"repo:": {"type": "directory", "mode": 0o700,
                                         "uid": 1001, "gid": 1001, "dev": 7, "ino": 1},
                             "git:index": row},
         "contract_gaps": [],
         "receipt": {"schema": "friday-r14-collector/v1", "evidence": "SYNTHETIC",
                     "at": "fixture", "policySha256": policy, "snapshotSha256": H64,
                     "catalogSha256": H64, "entries": 0, "contractGaps": [],
                     "formal": False, "deployAllowed": False, "rootAuditSamples": 4,
                     "target": H40, "unknownPreserved": {"InvocationID": "fixture"}},
         "private_observations": {"aliases": {},
                                  "unitProperties": {"fixture": {"InvocationID": "i",
                                                                   "NextElapseUSecRealtime": "n/a"}},
                                  "cgroups": {}, "kernelLocks": []}}
    seal(d)
    return d


class Reader:
    def __init__(self): self.change = None; self.calls = 0
    def read(self, phase, approved):
        self.calls += 1
        d = copy.deepcopy(approved)
        d["receipt"]["at"] = "fresh-%d" % self.calls
        if self.change: self.change(d)
        seal(d)
        return d


class NativeCaptureTests(unittest.TestCase):
    def setUp(self):
        self.config = {"schema": "friday-native-host/v1", "repo": "/fixture/repo",
                       "home": "/fixture/home", "owner": {"name": "owner", "uid": 1001,
                                                            "gid": 1001},
                       "releaseRefs": {"mutable-index": {}}, "private": "DO_NOT_PRINT"}
        policy = guard._digest({k: v for k, v in self.config.items() if k != "releaseRefs"})
        self.base = baseline(policy)
        self.release = {"id": "R-fixture", "source": {"head": H40},
                        "baseline": self.base}
        self.subject = capture_mod._subject(contracts, self.base)
        self.cap = capture_mod.NativeCapture(self.config, contracts, self.release)
        self.reader = Reader(); self.cap._reader = self.reader

    def test_initial_phase_is_exact_and_independent_copy(self):
        p = self.cap.initial_phase(); self.assertEqual(set(p), capture_mod._PHASE_KEYS)
        self.assertEqual(p["expectedCaptureSubject"], self.subject)
        p["source"]["head"] = "0" * 40
        self.assertEqual(self.cap.initial_phase()["source"]["head"], H40)

    def test_observe_maps_to_canonical_capture(self):
        got = self.cap(); self.assertIsInstance(got, collector.Capture)
        self.assertEqual(got.receipt["unknownPreserved"]["InvocationID"], "fixture")
        self.assertEqual(got.private_observations["unitProperties"]["fixture"]
                         ["NextElapseUSecRealtime"], "n/a")

    def test_current_source_is_not_release_target_assertion(self):
        phase = self.cap.initial_phase(); phase["source"]["head"] = "d" * 40
        with self.assertRaisesRegex(collector.Refused, "PHASE_OBSERVATION_DRIFT"):
            self.cap.observe(phase)

    def test_expected_subject_is_a_check_not_an_input(self):
        p = self.cap.initial_phase(); p["expectedCaptureSubject"] = "e" * 64
        with self.assertRaisesRegex(collector.Refused, "EXPECTED_CAPTURE_SUBJECT_DRIFT"):
            self.cap.observe(p)

    def test_loaded_pins_can_intentionally_differ_from_disk(self):
        d = copy.deepcopy(self.base); d["snapshot"]["pins"]["disk"] = {
            "manifest": "d" * 64, "config": "e" * 64}
        seal(d); self.release["baseline"] = d
        cap = capture_mod.NativeCapture(self.config, contracts, self.release)
        cap._reader = Reader()
        self.assertNotEqual(cap.initial_phase()["diskPins"], cap.initial_phase()["loadedPins"][LANES[0]])
        cap()

    def test_reader_drift_is_not_replaced_by_phase(self):
        self.reader.change = lambda d: d["snapshot"]["repo"].update(head="f" * 40)
        with self.assertRaisesRegex(collector.Refused, "PHASE_OBSERVATION_DRIFT"):
            self.cap()

    def test_missing_scope_is_an_explicit_gap_not_positive_coverage(self):
        d = copy.deepcopy(self.base)
        d["contract_gaps"] = ["PEER_RECEIPT_MISSING"]
        d["snapshot"]["coverage"]["sharedBothHosts"] = False
        seal(d); self.release["baseline"] = d
        cap = capture_mod.NativeCapture(self.config, contracts, self.release)
        cap._reader = Reader()
        public = cap.inspect()
        self.assertEqual(public["contractGaps"], ["PEER_RECEIPT_MISSING"])
        self.assertFalse(cap().snapshot["coverage"]["sharedBothHosts"])

    def test_inspect_has_no_private_bytes_or_catalog(self):
        public = self.cap.inspect(); raw = json.dumps(public, sort_keys=True)
        self.assertNotIn("DO_NOT_PRINT", raw); self.assertNotIn("private_catalog", raw)
        self.assertEqual(public["formal"], False); self.assertEqual(public["deployAllowed"], False)

    def test_phase_rejects_bool_sequence_before_reader(self):
        p = self.cap.initial_phase(); p["sequence"] = True
        with self.assertRaisesRegex(collector.Refused, "PHASE_SEQUENCE"):
            self.cap.observe(p)
        self.assertEqual(self.reader.calls, 0)

    def test_policy_identity_omits_release_index_and_is_stable(self):
        changed = copy.deepcopy(self.config); changed["releaseRefs"] = {"another": {"secret": 1}}
        other = capture_mod.NativeCapture(changed, contracts, self.release)
        self.assertEqual(other._policy_sha, self.cap._policy_sha)

    def test_baseline_policy_drift_refuses(self):
        bad = copy.deepcopy(self.release); bad["baseline"]["receipt"]["policySha256"] = "0" * 64
        seal(bad["baseline"])
        with self.assertRaisesRegex(collector.Refused, "BASELINE_POLICY_DRIFT"):
            capture_mod.NativeCapture(self.config, contracts, bad)

    def test_real_inventory_preserves_bytes_mode_owner_link_and_empty_directory(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            root = Path(td); (root / "empty").mkdir(); (root / "file").write_bytes(b"abc")
            (root / "file").chmod(0o640); (root / "link").symlink_to("file")
            rows = collector.inventory(root)
            self.assertEqual(rows["file"]["bytes"], 3)
            self.assertEqual(rows["file"]["mode"], 0o640)
            self.assertEqual(rows["file"]["uid"], root.stat().st_uid)
            self.assertEqual(rows["link"]["target"], "file")
            self.assertEqual(rows["empty"]["type"], "directory")

    def test_row_does_not_lie_that_permission_failure_is_absent(self):
        fake = types.SimpleNamespace(inventory=mock.Mock(side_effect=PermissionError()))
        with self.assertRaises(PermissionError):
            capture_mod._row("/private", fake)

    def test_git_preflight_accepts_executable_sample_but_rejects_real_hook(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td); (repo/".git/hooks").mkdir(parents=True)
            (repo/".git/config").write_text("[core]\n\trepositoryformatversion = 0\n")
            sample=repo/".git/hooks/pre-commit.sample"; sample.write_text("#!/bin/sh\n"); sample.chmod(0o755)
            cfg={"repo":str(repo),"home":td,"owner":{"name":"n","uid":1,"gid":1}}
            reader=capture_mod._RealReader(cfg,contracts,{})
            reader._git_preflight()
            hook=repo/".git/hooks/pre-commit"; hook.write_text("#!/bin/sh\n"); hook.chmod(0o755)
            with self.assertRaisesRegex(collector.Refused,"GIT_HOOKS_ACTIVE"):
                reader._git_preflight()

    def test_git_preflight_rejects_filter_before_helper_execution(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td); (repo/".git/hooks").mkdir(parents=True)
            (repo/".git/config").write_text('[filter "bad"]\n\tclean = /tmp/helper\n')
            cfg={"repo":str(repo),"home":td,"owner":{"name":"n","uid":1,"gid":1}}
            reader=capture_mod._RealReader(cfg,contracts,{})
            with self.assertRaisesRegex(collector.Refused,"GIT_HELPER_CONFIGURED"):
                reader._git_preflight()


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(NativeCaptureTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print("SYNTHETIC_ONLY tests=%d failures=%d errors=%d skipped=%d" %
          (result.testsRun, len(result.failures), len(result.errors), len(result.skipped)))
    raise SystemExit(not result.wasSuccessful())

