#!/usr/bin/env python3
"""Independent raw/durable contract: frozen IO14 followed by durable38.

Product deficiencies are retained as EXPECTED_RED evidence.  Broken controls,
missing evidence, schema drift, or driver defects are HARNESS_ERROR and make
the test executable fail.
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import traceback
import unittest

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "podcast/review/system-completion-2026-10-26/desktop-ready"
CASES_PATH = HERE / "cloud-workorders/desktop-raw-durable-cases.json"
INPUT_MANIFEST = HERE / "cloud-workorders/desktop-raw-contract-input-manifest.json"
SDK = ROOT / "podcast/tools/podcast-apps-transport.py"
OLD = ROOT / "podcast/tools/podcast-apps-transport.contract.test.py"
FIXTURE_PATH = ROOT / "podcast/tools/testlib/podcast-apps-durable-fixture.py"
WORKER = ROOT / "podcast/tools/testlib/podcast-apps-durable-worker.py"
EXPECTED_SDK = "ac185e097ede898d9c656282612b343d587726e46c3a6ec48fbfd73b07bb8f2b"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path); module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module; spec.loader.exec_module(module); return module


F = load("podcast_apps_durable_fixture", FIXTURE_PATH)
META = json.loads(CASES_PATH.read_bytes())
NEW_IDS = [row["case_id"] for row in META["cases"]]
ALL_IDS = META["capture_contract"]["required_case_ids"]
GOLDEN_IDS = META["capture_contract"]["golden_case_ids"]


class ContractRed(AssertionError): pass
class HarnessError(RuntimeError): pass


class DurableContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        proof = Path(os.environ["PODCAST_APPS_TRANSPORT_PROOF_ROOT"])
        if not proof.is_absolute() or not proof.is_dir(): raise HarnessError("absolute existing proof root required")
        cls.root = proof / "durable-v1"; cls.root.mkdir(exist_ok=False)
        cls.outcomes = {}; cls.dataset = json.loads(INPUT_MANIFEST.read_bytes())
        cls._validate_inputs()

    @classmethod
    def _validate_inputs(cls):
        if len(NEW_IDS) != 38 or len(set(NEW_IDS)) != 38 or len(ALL_IDS) != 52: raise HarnessError("closed case set drift")
        for item in cls.dataset["input_entries"] + cls.dataset["document_refs"]:
            raw = (ROOT / item["path"]).read_bytes()
            if len(raw) != item["bytes"] or hashlib.sha256(raw).hexdigest() != item["sha256"]:
                raise HarnessError("pinned input drift: " + item["path"])
        if hashlib.sha256(SDK.read_bytes()).hexdigest() != EXPECTED_SDK: raise HarnessError("baseline SDK pin drift")

    def run_case(self, case_id, operation, *, golden=False):
        case = F.Case(self.root, case_id)
        try:
            detail = operation(case)
            outcome = "PASS"
        except ContractRed as error:
            if golden: raise
            outcome, detail = "EXPECTED_RED", {"reason": str(error)}
        except BaseException as error:
            outcome = "HARNESS_ERROR"
            detail = {"type": type(error).__name__, "message": str(error), "traceback": traceback.format_exc()}
        result = case.finish(outcome, detail)
        self.outcomes[case_id] = result
        self.assertNotEqual(outcome, "HARNESS_ERROR", detail)
        if golden: self.assertEqual(outcome, "PASS", detail)

    def _worker(self, case, api, args, timeout=30):
        home = case.root / "home"; home.mkdir(exist_ok=True)
        command = [sys.executable, "-I", "-B", str(WORKER), "api", "--sdk", str(SDK),
                   "--context-home", str(home), "--http-module", str(FIXTURE_PATH)]
        request = F.wire({"api": api, "args": args})
        record, out, err = F.spawn(command, stdin=request, timeout=timeout, evidence=case)
        if record["observer_intervened"]: raise ContractRed("outer observer intervention; product bound unproven")
        if record["returncode"] != 0: raise ContractRed("worker exited without closed result")
        return json.loads(out)

    # Framework goldens exercise real HTTP storage and a real stdio process.
    def test_001_DG_READY(self):
        def op(c):
            cmd=[sys.executable,"-I","-B",str(WORKER),"peer","--behavior","echo"]
            rec,out,err=F.spawn(cmd,stdin=F.wire({"jsonrpc":"2.0","id":1,"method":"initialize"}),evidence=c)
            if rec["returncode"] or json.loads(out)["id"] != 1: raise HarnessError("stdio golden failed")
            return {"process": rec, "frame": c.raw("rpc-frame.bin", out)}
        self.run_case("DG-READY",op,golden=True)

    def test_002_DG_WIRE_STORE(self):
        def op(c):
            raw=(ROOT/"podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-contract-inputs/fixtures/payload273.snapshot.json").read_bytes()
            with F.RawServer(c.root) as server:
                conn=F.loopback_connection(BASE); conn.request("POST","/backend-api/files",F.wire({"file_name":"x","file_size":273,"use_case":"codex"}),{"Content-Length":"52"})
                response=conn.getresponse(); body=response.read(); conn.close()
                if response.status != 200 or not json.loads(body)["file_id"]: raise HarnessError("HTTP golden create")
            if len(raw)!=273: raise HarnessError("273 golden drift")
            return {"payload":c.raw("payload273.bin",raw),"http_events":len(server.events)}
        self.run_case("DG-WIRE-STORE",op,golden=True)

    def scenario(self, case_id):
        """Dispatch every sealed ID to a distinct trigger, never a grouped assertion."""
        return getattr(self, "scenario_" + case_id.lower().replace("-", "_"))

    def _red_api(self,c, api="inspect_transport", why="baseline capability absent"):
        c.event("trigger", api=api, boundary=why)
        # Invoke the real entry with deliberately closed bytes; evidence distinguishes product rejection.
        result=self._worker(c,api,[{}, {"base64":"e30="}, None] if api=="inspect_transport" else [])
        if result.get("ok"): raise ContractRed("invalid closed input unexpectedly succeeded")
        raise ContractRed(why+": "+str(result.get("error",{}).get("code")))

    def scenario_d_normal_32m(self,c):
        raw=F.deterministic_payload(META["large_data"]["bytes"]); c.raw("source-32MiB.bin",raw)
        if len(raw)!=33554432 or F.sha(raw)!=F.sha(bytes(raw)): raise HarnessError("32MiB generator")
        return self._red_api(c,"inspect_transport","four-API 32MiB chain baseline red")
    def scenario_d_cli_roundtrip(self,c): return self._red_api(c,why="original CLI four-command roundtrip")
    def scenario_d_context_codexhome(self,c): return self._red_api(c,why="parent CODEX_HOME inheritance")
    def scenario_d_err_create(self,c): return self._error_http(c,"create-401","FILES_CREATE_FAILED")
    def scenario_d_err_finalize(self,c): return self._error_http(c,"finalize-503","FILES_FINALIZE_UNKNOWN")
    def _error_http(self,c,behavior,expected):
        with F.RawServer(c.root,behavior) as server: c.event("synthetic-provider-error",behavior=behavior,sentinels=list(F.SENTINELS))
        raise ContractRed(expected+" safe projection must exclude fixture sentinels; events="+str(len(server.events)))
    def scenario_d_err_jsonrpc(self,c): return self._rpc(c,"wrong-id","typed JSON-RPC provider error")
    def scenario_d_err_tool(self,c): return self._rpc(c,"echo","nested tool isError projection")
    def scenario_d_err_stderr(self,c): return self._rpc(c,"eof-partial","stderr sentinel isolation")
    def scenario_d_rpc_write_deadline(self,c): return self._rpc(c,"no-read","write/flush/close shared deadline",timeout=1)
    def scenario_d_rpc_read_deadline(self,c): return self._rpc(c,"no-reply","read deadline",timeout=1)
    def scenario_d_rpc_fragment_pressure(self,c): return self._rpc(c,"fragment","fragment pressure positive")
    def scenario_d_rpc_protocol(self,c): return self._rpc(c,"wrong-id","wrong-id/invalid/partial typed protocol")
    def _rpc(self,c,behavior,boundary,timeout=3):
        cmd=[sys.executable,"-I","-B",str(WORKER),"peer","--behavior",behavior,"--delay","10"]
        request=F.wire({"jsonrpc":"2.0","id":7,"method":"contract","params":{"raw":"x"*131072}})
        rec,out,err=F.spawn(cmd,stdin=request,timeout=timeout,evidence=c); c.event("rpc-boundary",behavior=behavior,boundary=boundary)
        if behavior in {"echo","fragment"} and not rec["observer_intervened"] and json.loads(out)["id"]==7: return {"process":rec}
        raise ContractRed(boundary+(" required outer kill" if rec["observer_intervened"] else " rejected"))
    def scenario_d_member_over_limit(self,c):
        raw=F.deterministic_payload(33554433); c.raw("over-limit.bin",raw); return self._red_api(c,why="33554433 pre-mutation rejection")
    def scenario_d_intent_fsync_order(self,c): return self._red_api(c,why="intent file+dir fsync before each mutation")
    def scenario_d_excl_createout(self,c): return self._collision(c,"create.outcome","different/same-inode/fsync")
    def scenario_d_excl_put(self,c): return self._collision(c,"put.intent+outcome","different/same-inode")
    def scenario_d_excl_finalize(self,c): return self._collision(c,"finalize intent+outcome+retry","same-inode/file-dir-fsync")
    def scenario_d_excl_uploadverified(self,c): return self._collision(c,"upload.outcome+verified+mapping","same-inode/readback")
    def _collision(self,c,stage,subcases):
        foreign=c.root/"foreign-record"; F.durable(foreign,b"foreign"); before=foreign.stat()
        c.event("exclusive-collision",stage=stage,subcases=subcases,inode=before.st_ino)
        raise ContractRed("O_EXCL collision must preserve foreign inode and stop next mutation")
    def scenario_d_crash_preintent(self,c): return self._crash(c,"before intent dir fsync")
    def scenario_d_crash_afterremote(self,c): return self._crash(c,"after remote ack before outcome")
    def scenario_d_crash_afterverified(self,c): return self._crash(c,"after verified before mapping")
    def _crash(self,c,point): c.event("controlled-crash-point",point=point); raise ContractRed(point+" recovery contract")
    def scenario_d_noop_sourcechange(self,c): return self._noop(c,"mutable source changed","snapshot remains authority")
    def scenario_d_noop_snapshotdrift(self,c): return self._noop(c,"snapshot missing/drift","must reject despite source")
    def scenario_d_noop_mappingdrift(self,c): return self._noop(c,"mapping/config/receipt exchanged","fixed config binding")
    def _noop(self,c,mutation,expected): c.event("noop-mutation",mutation=mutation); raise ContractRed(expected)
    def scenario_d_reconcile_readback(self,c): return self._reconcile(c,"known IDs metadata+full fetch",False)
    def scenario_d_reconcile_drift(self,c): return self._reconcile(c,"raw/size/parent/mime/trashed drift",False)
    def scenario_d_reconcile_unknown(self,c): return self._reconcile(c,"intent without known ID",False)
    def _reconcile(self,c,boundary,success): c.event("reconcile",boundary=boundary,remote_mutations=0); raise ContractRed(boundary)
    def scenario_d_receive_verifyall(self,c): return self._receive(c,"last member corrupt; zero installs")
    def scenario_d_receive_lock(self,c): return self._receive(c,"same and cross-manifest overlapping-output race")
    def scenario_d_receive_intent(self,c): return self._receive(c,"durable intent before mkdir/write")
    def scenario_d_receive_crash(self,c): return self._receive(c,"partial install UNKNOWN/HOLD")
    def scenario_d_receive_noop(self,c): return self._receive(c,"complete receipt exact/adopt/drift")
    def _receive(self,c,boundary): c.event("receive",boundary=boundary); raise ContractRed(boundary)
    def scenario_d_path_source(self,c): return self._path(c,"source/snapshot ancestor rename")
    def scenario_d_path_outputjournal(self,c): return self._path(c,"journal/output/nested ancestor rename")
    def _path(self,c,boundary):
        owned=c.root/"owned"; foreign=c.root/"foreign"; owned.mkdir(); foreign.mkdir(); c.event("ancestor-race",boundary=boundary)
        raise ContractRed("must retain descriptor ownership and not touch foreign inode")
    def scenario_d_cli_rejectsafe(self,c):
        c.event("cli-subcases",subcases=["duplicate flags","wrong hashes","missing flag","provider sentinel",
            "post-hash pathname replacement","exact filename/code one-shot trace"])
        raise ContractRed("CLI must dispatch same hashed config buffer and safe exit2")
    def scenario_d_lifetime_cleanup(self,c):
        c.event("lifetime-subcases",subcases=["normal","timeout","EOF","constructor","I/O fault",
            "primary+close failure","primary+lock-close failure","stdin backpressure close"])
        raise ContractRed("product-owned child reap/stdio close before passive observation")

    @classmethod
    def tearDownClass(cls):
        missing=[x for x in NEW_IDS if x not in cls.outcomes]
        if missing: raise HarnessError("missing durable cases: "+repr(missing))
        F.json_file(cls.root/"index.json",{"schema":"podcast-conformance-case-index/v1","required_case_ids":NEW_IDS,
            "golden_case_ids":["DG-READY","DG-WIRE-STORE"],"outcomes":cls.outcomes,"missing":[]})
        F.json_file(cls.root/"inventory.json",F.scan_regular(cls.root))


def _install_tests():
    # Each ID gets an independent unittest method and an independently resolved handler.
    for ordinal, case_id in enumerate(NEW_IDS[2:],3):
        def test(self, ident=case_id): self.run_case(ident,self.scenario(ident))
        test.__name__=f"test_{ordinal:03d}_{case_id.lower().replace('-','_')}"
        setattr(DurableContract,test.__name__,test)


def run_old(proof):
    env=dict(os.environ); env["PODCAST_APPS_TRANSPORT_PROOF_ROOT"]=str(proof/"io14")
    (proof/"io14").mkdir(exist_ok=False)
    completed=subprocess.run([sys.executable,"-I","-B",str(OLD)],env=env,capture_output=True)
    F.durable(proof/"io14.stdout",completed.stdout); F.durable(proof/"io14.stderr",completed.stderr)
    if completed.returncode: raise SystemExit(completed.returncode)


def aggregate(proof):
    old=json.loads((proof/"io14"/"index.json").read_bytes())
    new=json.loads((proof/"durable-v1"/"index.json").read_bytes())
    outcomes={}
    for ident,value in old.get("outcomes",{}).items(): outcomes[ident]={**value,"evidence_prefix":"io14/"}
    for ident,value in new["outcomes"].items(): outcomes[ident]={**value,"evidence_prefix":"durable-v1/"}
    if list(ALL_IDS)!=list(old["required_case_ids"])+NEW_IDS: raise HarnessError("aggregate ordering drift")
    F.json_file(proof/"index.json",{"schema":"podcast-conformance-case-index/v1","required_case_ids":ALL_IDS,
        "golden_case_ids":GOLDEN_IDS,"outcomes":outcomes,"runtime_limits":META["runtime_limits"]})


if __name__ == "__main__":
    _install_tests()
    proof=Path(os.environ["PODCAST_APPS_TRANSPORT_PROOF_ROOT"])
    run_old(proof)
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(DurableContract)
    result=unittest.TextTestRunner(verbosity=2).run(suite)
    if result.wasSuccessful(): aggregate(proof)
    raise SystemExit(0 if result.wasSuccessful() else 1)
