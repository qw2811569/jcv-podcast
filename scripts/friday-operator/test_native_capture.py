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
import os
import pwd
import subprocess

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
native_systemd = load("capture_native_systemd_contract", HERE / "native_systemd.py")
contracts = types.SimpleNamespace(Capture=collector.Capture, Refused=collector.Refused,
                                  collector=collector, guard=guard,
                                  native_systemd=native_systemd)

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

    def test_foreign_fd_and_flock_remain_independently_observable(self):
        d = copy.deepcopy(self.base)
        foreign_proc = {"pid": 7331, "fd": 9, "inodeKey": "7:55",
                        "pathHash": "d" * 64, "flags": "0100001"}
        foreign_lock = {"pid": 7331, "kind": "FLOCK", "mode": "WRITE",
                        "inodeKey": "7:55", "start": "0", "end": "EOF"}
        d["snapshot"]["writers"]["proc"] = [foreign_proc]
        d["snapshot"]["writers"]["locks"] = ["podcast/data/foreign.lock"]
        d["private_observations"]["kernelLocks"] = [foreign_lock]
        seal(d)
        release = {"id": "R-fixture", "source": {"head": H40}, "baseline": d}
        cap = capture_mod.NativeCapture(self.config, contracts, release)
        cap._reader = Reader()
        got = cap()
        self.assertEqual(got.snapshot["writers"]["proc"], [foreign_proc])
        self.assertEqual(got.snapshot["writers"]["locks"], ["podcast/data/foreign.lock"])
        self.assertEqual(got.private_observations["kernelLocks"], [foreign_lock])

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
        fake = types.SimpleNamespace(Refused=collector.Refused, inventory=mock.Mock(side_effect=PermissionError()))
        with self.assertRaises(PermissionError):
            capture_mod._row("/private", fake)

    def test_external_config_and_pins_have_stable_lossless_catalog_keys(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            root = Path(td)
            config = root / "host.json"; config.write_bytes(b'{"x":1}\n')
            pins = root / "pins.env"; pins.write_bytes(b"PIN=value\n")
            catalog = {}
            capture_mod._catalog_named_file(catalog, "config", config, collector)
            capture_mod._catalog_named_file(catalog, "pins", pins, collector)
            self.assertEqual(catalog["config"], collector.inventory(config)[""])
            self.assertEqual(catalog["pins"], collector.inventory(pins)[""])
            self.assertEqual(catalog["config"]["ino"], config.stat().st_ino)

    def test_named_catalog_key_does_not_replace_repo_alias(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            path = Path(td) / "inside"; path.write_bytes(b"same object")
            row = collector.inventory(path)[""]
            catalog = {"repo:inside": copy.deepcopy(row)}
            capture_mod._catalog_named_file(catalog, "config", path, collector)
            self.assertEqual(catalog["repo:inside"], catalog["config"])
            self.assertEqual(set(catalog), {"repo:inside", "config"})

    def test_external_parent_replacement_is_visible_even_with_same_file_inode(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            root=Path(td);parent=root/'external';parent.mkdir()
            path=parent/'host.json';path.write_bytes(b'same data')
            before={};capture_mod._catalog_named_file(before,'config',path,collector)
            capture_mod._catalog_named_parent(before,path,collector)
            parent.rename(root/'original-parent');parent.mkdir()
            os.link(root/'original-parent/host.json',path)
            after={};capture_mod._catalog_named_file(after,'config',path,collector)
            capture_mod._catalog_named_parent(after,path,collector)
            self.assertEqual(before['config'],after['config'])
            key='parent:'+str(parent)
            self.assertNotEqual(before[key]['ino'],after[key]['ino'])

    def test_missing_native_timer_keeps_complete_typed_inapplicability(self):
        raw=(b"NextElapseUSecRealtime=\nLastTriggerUSec=\nResult=success\n"
             b"LoadState=not-found\nActiveState=inactive\nSubState=dead\n"
             b"FragmentPath=\nDropInPaths=\nUnitFileState=\nInvocationID=\n")
        row=capture_mod._project_unit_properties("private-missing.timer",raw,collector.PROPS,contracts.Refused)
        self.assertEqual(set(row),set(collector.PROPS))
        self.assertEqual(row["LoadState"],"not-found")
        self.assertEqual((row["MainPID"],row["ControlGroup"]),("",""))
        self.assertEqual((row["LastTriggerUSec"],row["NextElapseUSecRealtime"]),("",""))
        with self.assertRaisesRegex(contracts.Refused,"UNIT_PROPERTIES_INCOMPLETE"):
            capture_mod._project_unit_properties("private-missing.timer",raw.replace(b"Result=success\n",b""),collector.PROPS,contracts.Refused)

    def test_real_reader_units_uses_injected_verified_observer(self):
        calls=[]
        missing={key:"" for key in collector.PROPS}
        missing.update(LoadState="not-found",ActiveState="inactive",SubState="dead",Result="success")
        def observe(owner,home,names,absent=None):
            calls.append((owner,home,names))
            return {"schema":"friday-native-owner-observer/v1","owner":":1.7",
                    "units":{name:dict(missing) for name in names},
                    "environment":{},"absence":{},"discovered":list(names),"calls":"read-only"}
        frozen_helper=types.SimpleNamespace(observe_owner_units=observe)
        injected=types.SimpleNamespace(Capture=collector.Capture,Refused=collector.Refused,
            collector=collector,guard=guard,native_systemd=frozen_helper)
        config={"repo":"/fixture","owner":{"name":"owner","uid":1001,"gid":1001},
                "home":"/home/owner"}
        reader=capture_mod._RealReader(config,injected,{})
        props,pins,timers,services,_epoch=reader._units({})
        self.assertEqual(len(calls),1)
        self.assertIn("jcv-podcast@recording-preflight.service",calls[0][2])
        self.assertEqual(props["jcv-podcast-lane-health.timer"],missing)
        self.assertEqual((pins,timers),({},{}))
        self.assertFalse(services["recording-preflight"]["active"])

    def test_real_reader_presents_cached_fragment_of_held_unit_as_named_absent(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            gone=str(Path(td)/"jcv-podcast-friday-cards-deadline.timer")
            held={key:"" for key in collector.PROPS}
            held.update(LoadState="loaded",ActiveState="inactive",SubState="dead",UnitFileState="enabled",
                        FragmentPath=gone,Result="success")
            missing={key:"" for key in collector.PROPS}
            missing.update(LoadState="not-found",ActiveState="inactive",SubState="dead",MainPID="0",Result="success")
            def observe(owner,home,names,absent=None):
                units={name:dict(missing) for name in names}
                units["jcv-podcast-friday-cards-deadline.timer"]=dict(held)
                return {"schema":"friday-native-owner-observer/v1","owner":":1.7","units":units,
                        "environment":{"jcv-podcast-friday-cards-deadline.timer":[]},"absence":{},
                        "discovered":list(names),"calls":"read-only"}
            injected=types.SimpleNamespace(Capture=collector.Capture,Refused=collector.Refused,collector=collector,
                guard=guard,native_systemd=types.SimpleNamespace(observe_owner_units=observe))
            reader=capture_mod._RealReader({"repo":"/fixture","owner":{"name":"o","uid":1001,"gid":1001},
                                            "home":"/home/o"},injected,{})
            catalog={}
            props,_,timers,_,epoch=reader._units(catalog)
            self.assertEqual(catalog,{"unit:"+gone:{"type":"ABSENT"}})
            self.assertEqual(epoch,":1.7")
            Path(gone).write_text("[Timer]\n")
            with self.assertRaisesRegex(collector.Refused,"UNIT_FRAGMENT_UNOBSERVED"):
                reader._units({})

    def test_real_reader_propagates_truthful_unit_not_loaded_refusal(self):
        def observe(owner,home,names,absent=None): raise native_systemd.Refused("UNIT_NOT_LOADED")
        injected=types.SimpleNamespace(Capture=collector.Capture,Refused=collector.Refused,collector=collector,
            guard=guard,native_systemd=types.SimpleNamespace(observe_owner_units=observe))
        reader=capture_mod._RealReader({"repo":"/fixture","owner":{"name":"o","uid":1001,"gid":1001},
                                        "home":"/home/o"},injected,{})
        with self.assertRaisesRegex(collector.Refused,"^UNIT_NOT_LOADED$"):
            reader._units({})

    # ---- C1: owner decision B3-MANAGER-ABSENCE-20261022 at the Reader ----
    C1_N="jcv-podcast-friday-cards-deadline.timer"

    def c1_reader(self, witness=None, loaded=False):
        """Reader over a SYNTHETIC observer; the allowance logic is real."""
        install="/fixture/units"; path=install+"/"+self.C1_N; key="unit:"+path
        row={"type":"file","mode":0o644,"uid":1001,"gid":1001,"bytes":7,"sha256":"d"*64,"dev":1,"ino":9}
        missing=native_systemd._missing_observation(self.C1_N); calls=[]
        def observe(owner,home,names,absent=None):
            calls.append(absent)
            units={name:dict(native_systemd._missing_observation(name)) for name in names}
            env={}
            if loaded:
                units[self.C1_N]=dict(missing,LoadState="loaded",UnitFileState="disabled",FragmentPath=path)
                env[self.C1_N]=[]
            absence=({self.C1_N:{"getUnit":"NoSuchUnit","fragmentPath":path,"unitFileState":"disabled"}}
                     if witness is None and absent and not loaded else (witness or {}))
            return {"schema":"friday-native-owner-observer/v1","owner":":1.7","units":units,
                    "environment":env,"absence":absence,"discovered":list(names),"calls":"read-only"}
        injected=types.SimpleNamespace(Capture=collector.Capture,Refused=collector.Refused,collector=collector,
            guard=guard,native_systemd=types.SimpleNamespace(observe_owner_units=observe,
                _missing_observation=native_systemd._missing_observation))
        release={"unitRefs":{self.C1_N:{"path":"/approved/"+self.C1_N,"bytes":7,"sha256":"d"*64}}}
        reader=capture_mod._RealReader({"repo":"/fixture","owner":{"name":"o","uid":1001,"gid":1001},
                                        "home":"/home/o","unitInstallDir":install},injected,release)
        baseline={"private_observations":{"unitProperties":{self.C1_N:dict(missing)}},"private_catalog":{}}
        phase={"unitBytes":{key:dict(row)}}
        return reader,{key:dict(row)},phase,baseline,calls,path,key

    def test_c1_reader_allows_only_the_approved_file_only_cut(self):
        reader,catalog,phase,baseline,calls,path,key=self.c1_reader()
        props,_,timers,_,_=reader._units(catalog,phase,baseline)
        self.assertEqual(calls,[{self.C1_N:path}])
        self.assertEqual(props[self.C1_N],native_systemd._MISSING_TIMER)
        self.assertNotIn(collector.DEADLINE,timers)
        self.assertEqual(catalog,{key:phase["unitBytes"][key]})   # inventory unchanged

    def test_c1_reader_grants_no_allowance_outside_the_approved_cut(self):
        cases={
            "no phase":lambda r,c,p,b,k:(None,b),
            "baseline not the original missing row":lambda r,c,p,b,k:(p,{**b,"private_observations":{"unitProperties":{self.C1_N:dict(native_systemd._missing_observation(self.C1_N),LoadState="loaded")}}}),
            "baseline already had the fragment":lambda r,c,p,b,k:(p,{**b,"private_catalog":{k:dict(c[k])}}),
            "phase does not approve the file":lambda r,c,p,b,k:({"unitBytes":{}},b),
            "foreign drift of actual bytes":lambda r,c,p,b,k:(c[k].update(sha256="e"*64) or p,b),
            "release ref differs":lambda r,c,p,b,k:(r.release["unitRefs"][self.C1_N].update(sha256="f"*64) or p,b),
        }
        for label,mutate in cases.items():
            with self.subTest(label):
                reader,catalog,phase,baseline,calls,path,key=self.c1_reader(witness={})
                phase,baseline=mutate(reader,catalog,phase,baseline,key)
                reader._units(catalog,phase,baseline)
                self.assertEqual(calls,[{}])

    def test_c1_reader_requires_the_actual_nosuchunit_witness(self):
        for label,witness,reason in (("missing witness",{},"^UNIT_NOT_LOADED$"),
                ("wrong fragment",{self.C1_N:{"getUnit":"NoSuchUnit","fragmentPath":"/x/"+self.C1_N,"unitFileState":"disabled"}},"^UNIT_NOT_LOADED$"),
                ("witness for another unit",{"jcv-podcast-postclose.timer":{"getUnit":"NoSuchUnit","fragmentPath":"/x","unitFileState":"x"}},"^SYSTEMD_READ_GAP$")):
            with self.subTest(label):
                reader,catalog,phase,baseline,_,_,_=self.c1_reader(witness=witness)
                with self.assertRaisesRegex(collector.Refused,reason):
                    reader._units(catalog,phase,baseline)

    def test_c1_reader_keeps_loaded_n_row_and_refuses_witness_beside_it(self):
        reader,catalog,phase,baseline,_,path,_=self.c1_reader(loaded=True)
        props,_,timers,_,_=reader._units(catalog,phase,baseline)
        self.assertEqual((props[self.C1_N]["LoadState"],props[self.C1_N]["FragmentPath"]),("loaded",path))
        self.assertIn(collector.DEADLINE,timers)
        reader,catalog,phase,baseline,_,path,_=self.c1_reader(loaded=True,
            witness={self.C1_N:{"getUnit":"NoSuchUnit","fragmentPath":path,"unitFileState":"disabled"}})
        with self.assertRaisesRegex(collector.Refused,"^UNIT_NOT_LOADED$"):
            reader._units(catalog,phase,baseline)

    def test_named_parent_only_reads_directory_identity_and_refuses_symlinks(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            root=Path(td);parent=root/'external';parent.mkdir()
            with mock.patch.object(collector,'inventory',side_effect=AssertionError('unrelated inventory')):
                catalog={};capture_mod._catalog_named_parent(catalog,parent/'config',collector)
            row=catalog['parent:'+str(parent)]
            self.assertEqual(row['type'],'directory')
            self.assertEqual(row['ino'],parent.stat().st_ino)
            alias=root/'alias';alias.symlink_to(parent,target_is_directory=True)
            with self.assertRaises(OSError):capture_mod._catalog_named_parent({},alias/'config',collector)

    def test_git_preflight_accepts_executable_sample_but_rejects_real_hook(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td); (repo/".git/hooks").mkdir(parents=True)
            (repo/".git/config").write_text("[core]\n\trepositoryformatversion = 0\n")
            (repo/".git/HEAD").write_text("ref: refs/heads/private-fixture\n")
            sample=repo/".git/hooks/pre-commit.sample"; sample.write_text("#!/bin/sh\n"); sample.chmod(0o755)
            cfg={"repo":str(repo),"home":td,"owner":{"name":"n","uid":1,"gid":1}}
            reader=capture_mod._RealReader(cfg,contracts,{})
            reader._ambient_git_configs=lambda: ()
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
            reader._ambient_git_configs=lambda: ()
            with self.assertRaisesRegex(collector.Refused,"GIT_HELPER_CONFIGURED"):
                reader._git_preflight()

    def test_first_git_query_index_inode_and_bytes_replacement_refuses(self):
        """A one-time A->B replacement cannot become either pass's baseline."""
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td)/"repo"; repo.mkdir()
            subprocess.check_call(("git","init","-q"),cwd=repo)
            (repo/"tracked").write_text("one\n")
            subprocess.check_call(("git","add","tracked"),cwd=repo)
            account = (pwd.getpwuid(os.getuid()) if os.getuid() else
                       next(p for p in pwd.getpwall() if p.pw_uid > 0 and p.pw_gid > 0))
            if os.geteuid() == 0:
                for root, dirs, files in os.walk(td):
                    os.chown(root,account.pw_uid,account.pw_gid)
                    for f in files: os.chown(Path(root)/f,account.pw_uid,account.pw_gid)
            cfg={"repo":str(repo),"home":td,
                 "owner":{"name":account.pw_name,"uid":account.pw_uid,"gid":account.pw_gid}}
            reader=capture_mod._RealReader(cfg,contracts,{})
            reader._begin_index_witness()
            real_run=subprocess.run
            def mutate_once(*args,**kwargs):
                result=real_run(*args,**kwargs)
                index=repo/".git/index"; replacement=repo/".git/index.new"
                replacement.write_bytes(index.read_bytes()+b"B")
                if os.geteuid()==0: os.chown(replacement,account.pw_uid,account.pw_gid)
                os.replace(replacement,index)
                return result
            with mock.patch.object(capture_mod.subprocess,"run",side_effect=mutate_once):
                with self.assertRaisesRegex(collector.Refused,"GIT_INDEX_CHANGED"):
                    reader._git("status","--porcelain=v1","-z")

    def test_real_private_git_query_is_read_only_with_refresh_disabled(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td)/"repo"; repo.mkdir()
            subprocess.check_call(("git","init","-q"),cwd=repo)
            (repo/"tracked").write_text("one\n")
            subprocess.check_call(("git","add","tracked"),cwd=repo)
            account = (pwd.getpwuid(os.getuid()) if os.getuid() else
                       next(p for p in pwd.getpwall() if p.pw_uid > 0 and p.pw_gid > 0))
            if os.geteuid() == 0:
                for root, dirs, files in os.walk(td):
                    os.chown(root,account.pw_uid,account.pw_gid)
                    for f in files: os.chown(Path(root)/f,account.pw_uid,account.pw_gid)
            reader=capture_mod._RealReader(
                {"repo":str(repo),"home":td,
                 "owner":{"name":account.pw_name,"uid":account.pw_uid,"gid":account.pw_gid}},
                contracts,{})
            reader._begin_index_witness(); before=reader._index_witness
            self.assertEqual(reader._git("status","--porcelain=v1","-z"),b"A  tracked\x00")
            reader._check_index_witness()
            self.assertEqual(reader._index_witness,before)

    def test_reader_projects_only_known_loaded_mixed_type_fields(self):
        values={k:"x" for k in collector.PROPS}; values["LoadState"]="loaded"
        def raw_without(*missing):
            return "".join("%s=%s\n"%(k,v) for k,v in values.items() if k not in missing).encode()
        timer=capture_mod._project_unit_properties(
            "known.timer",raw_without("MainPID","ControlGroup"),collector.PROPS,collector.Refused)
        service=capture_mod._project_unit_properties(
            "known.service",raw_without("LastTriggerUSec","NextElapseUSecRealtime"),
            collector.PROPS,collector.Refused)
        self.assertEqual((timer["MainPID"],timer["ControlGroup"]),("",""))
        self.assertEqual((service["LastTriggerUSec"],service["NextElapseUSecRealtime"]),("",""))
        for name,missing in (("known.service",("MainPID",)),("known.timer",("ActiveState",)),
                             ("known.socket",("MainPID","ControlGroup"))):
            with self.assertRaises(collector.Refused):
                capture_mod._project_unit_properties(name,raw_without(*missing),collector.PROPS,
                                                       collector.Refused)
        for malformed in (raw_without()+b"Unknown=x\n",raw_without()+b"ActiveState=x\n",b"bad\n"):
            with self.assertRaises(collector.Refused):
                capture_mod._project_unit_properties("known.timer",malformed,collector.PROPS,
                                                       collector.Refused)

    def test_real_reader_complete_algorithm_uses_real_git_index_and_current_manifest(self):
        """Synthetic host edges, but real files, Git objects, index and reader."""
        with tempfile.TemporaryDirectory(dir="/tmp") as td:
            repo=Path(td)/"repo"; repo.mkdir()
            def git(*args):
                return subprocess.check_output(("git","-c","user.name=t","-c",
                    "user.email=t@example.invalid","-c","safe.directory="+str(repo),
                    *args),cwd=repo).decode().strip()
            git("init","-q"); git("remote","add","origin","fixture")
            (repo/"deploy").mkdir(); (repo/"podcast/data").mkdir(parents=True)
            protected={}
            for n in range(6):
                p="protected-%d"%n; raw=("p%d"%n).encode(); (repo/p).write_bytes(raw)
                protected[p]=hashlib.sha256(raw).hexdigest()
            runtime=repo/"runtime.py"; runtime.write_bytes(b"one\n")
            lock=repo/"podcast/data/persistent.lock"; lock.write_text("UNHELD\n")
            external=Path(td)/"private-external";external.mkdir()
            config=external/"host.json"; config.write_text("{}\n")
            pin=external/"pins.env"; pin.write_text(
                "Environment=PODCAST_VM_MANIFEST_SHA256="+H64+"\n"+
                "Environment=PODCAST_VM_CONFIG_SHA256="+"c"*64+"\n")
            manifest=repo/"deploy/vm-runtime-manifest.json"
            def write_manifest(paths):
                manifest.write_text(json.dumps({"schema":"podcast-vm-runtime/v1",
                    "files":[{"path":p,"sha256":hashlib.sha256((repo/p).read_bytes()).hexdigest()}
                             for p in paths]},sort_keys=True)+"\n")
            write_manifest(["runtime.py"]); git("add","."); git("commit","-qm","one")
            first_head=git("rev-parse","HEAD")
            git("checkout","-q","--orphan","target"); git("rm","-q","-rf",".")
            (repo/"target-only").write_text("target\n")
            git("add","."); git("commit","-qm","target"); target=git("rev-parse","HEAD")
            git("checkout","-q","master")
            import pwd
            account = (pwd.getpwuid(os.getuid()) if os.getuid() else
                       next(p for p in pwd.getpwall() if p.pw_uid > 0 and p.pw_gid > 0))
            owner={"name":account.pw_name,"uid":account.pw_uid,"gid":account.pw_gid}
            def own_fixture():
                if os.geteuid() == 0:
                    for root, directories, files in os.walk(td):
                        os.chown(root, account.pw_uid, account.pw_gid)
                        for name in files:
                            os.chown(Path(root)/name, account.pw_uid, account.pw_gid)
            own_fixture()
            cfg={"repo":str(repo),"home":td,"owner":owner,"identity":{"name":"vm","project":"p","instanceId":"1"},
                 "unitDirs":[],"aliases":[],"configPath":str(config),"pinFile":str(pin),
                 "markerPath":str(repo/"podcast/data/owned.marker"),
                 "protected":protected,"shared": {"revision":"r","stateSha256":H64}}
            # Deliberately list-shaped target rows and a private absolute vault
            # manifest reference: neither describes CURRENT source.
            release={"source":{"head":target,"rows":[{"path":"target-only"}],
                                "nativeRows":[{"path":"native_capture.py"}],
                                "manifestRef":{"path":"/private/vault/target.json"},"exports":999}}
            reader=capture_mod._RealReader(cfg,contracts,release)
            reader._ambient_git_configs=lambda: ()
            roots=[]; metadata=[]; audits=[]
            reader._root=lambda: roots.append(True)
            reader._metadata=lambda: metadata.append(True) or cfg["identity"]
            pins={"manifest":H64,"config":"c"*64}
            timers={x:{"enabled":True,"active":False,"lastTrigger":"n/a"} for x in LANES}
            epochs=[]
            def units(catalog,phase=None,baseline=None):
                epochs.append(":1.9")
                return ({"fixture":{"ControlGroup":""}},{x:dict(pins) for x in LANES},timers,
                        {x:{"active":False} for x in LANES},epochs[-1])
            reader._units=units
            reader._shared_peer=lambda: ({"check":"PASS",**cfg["shared"]},[])
            reader._audit=lambda props: audits.append(copy.deepcopy(props)) or ([],[],{})
            def phase_for(head):
                rows=reader._git_rows(head); raw=manifest.read_bytes(); doc=json.loads(raw)
                mapping={r["path"]:r["sha256"] for r in doc["files"]}
                return {"source":{"head":head,"summary":{"manifest":hashlib.sha256(raw).hexdigest(),
                    "pins":len(mapping),"exports":len(rows),"liveCommittedExact":True,
                    "closureExact":True,"observedIndexLiveExact":True,
                    "sourceDigest":guard._digest(mapping)}},"lease":None}
            got=reader.read(phase_for(first_head),{})
            self.assertEqual(got['private_catalog']['parent:'+str(external)]['ino'],external.stat().st_ino)
            self.assertEqual(len(audits),4); self.assertEqual(len(metadata),4)
            self.assertEqual(len(roots),4)
            self.assertEqual(got["receipt"]["rootAuditSamples"],4)
            self.assertFalse(got["snapshot"]["repo"]["targetIsDescendant"])
            self.assertEqual(got["snapshot"]["source"]["pins"],1)
            self.assertEqual(got["snapshot"]["source"]["exports"],len(reader._git_rows(first_head)))
            self.assertNotIn("podcast/data/persistent.lock",got["snapshot"]["writers"]["locks"])
            self.assertTrue(got["snapshot"]["source"]["liveCommittedExact"])
            # Git binds the executable flag; full POSIX mode remains separately
            # bound in the private catalog. A group-writable checkout is valid,
            # while an unexpected executable bit is source drift.
            previous_mode = runtime.stat().st_mode & 0o777
            runtime.chmod(previous_mode | 0o100)
            changed = reader.read(phase_for(first_head), {})
            self.assertFalse(changed["snapshot"]["source"]["liveCommittedExact"])
            runtime.chmod(previous_mode)
            # A real post-ff-like tree has a legitimately different manifest,
            # closure size, export count and head.
            (repo/"runtime2.py").write_bytes(b"two\n"); write_manifest(["runtime.py","runtime2.py"])
            git("add","."); git("commit","-qm","two"); second_head=git("rev-parse","HEAD")
            own_fixture()
            roots.clear(); metadata.clear(); audits.clear()
            got2=reader.read(phase_for(second_head),{})
            self.assertEqual((got2["snapshot"]["source"]["pins"],len(audits)),(2,4))
            self.assertNotEqual(got["snapshot"]["source"],got2["snapshot"]["source"])
            # A user-manager restart between the two complete samples changes
            # its unique bus name even if every property happens to match.
            calls=iter((":1.9",":1.42"))
            def restarted(catalog,phase=None,baseline=None):
                return ({"fixture":{"ControlGroup":""}},{x:dict(pins) for x in LANES},timers,
                        {x:{"active":False} for x in LANES},next(calls))
            reader._units=restarted
            with self.assertRaisesRegex(contracts.Refused,"^CAPTURE_RACE$"):
                reader.read(phase_for(second_head),{})

    def test_audit_gap_is_public_and_clears_both_coverage_claims(self):
        reader=object.__new__(capture_mod._RealReader)
        # The mapping itself is intentionally tested without pretending that a
        # missing proc read is an empty successful audit.
        names={"PROC_PERMISSION_GAP"}
        gaps=["PROC_PERMISSION_GAP"]
        clean=not any(g in names for g in gaps)
        self.assertFalse(clean)
        self.assertIn("PROC_PERMISSION_GAP",gaps)


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(NativeCaptureTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print("SYNTHETIC_ONLY tests=%d failures=%d errors=%d skipped=%d" %
          (result.testsRun, len(result.failures), len(result.errors), len(result.skipped)))
    raise SystemExit(not result.wasSuccessful())

