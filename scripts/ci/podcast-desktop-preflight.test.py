#!/usr/bin/env python3
"""Focused synthetic and static contracts for podcast-desktop-preflight.py."""

from __future__ import annotations

import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

REPO = Path(__file__).resolve().parents[2]
SOURCE = REPO / "scripts/ci/podcast-desktop-preflight.py"
SPEC = importlib.util.spec_from_file_location("podcast_desktop_preflight", SOURCE)
assert SPEC and SPEC.loader
SUP = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SUP)


def py(code: str) -> list[str]:
    return [sys.executable, "-I", "-B", "-c", code]


def reconstruct(record: dict) -> bytes:
    data = bytearray()
    for chunk in record["chunks"]:
        if chunk["offset"] != len(data):
            raise AssertionError({"actual_offset": chunk["offset"], "expected_offset": len(data)})
        decoded = base64.b64decode(chunk["base64"], validate=True)
        if len(decoded) != chunk["bytes"]:
            raise AssertionError({"declared": chunk["bytes"], "actual": len(decoded)})
        data.extend(decoded)
    if len(data) != record["bytes"] or hashlib.sha256(data).hexdigest() != record["sha256"]:
        raise AssertionError({"bytes": len(data), "record": record})
    return bytes(data)


def parse_frames(log: str) -> dict[tuple[str, str], bytes]:
    frames, active = {}, {}
    for line in log.splitlines():
        head, _, tail = line.partition(" ")
        if not head.startswith("JCV_FRAME_"):
            continue
        fields = dict(part.split("=", 1) for part in tail.split())
        key = (fields["kind"], fields["name"])
        if head == "JCV_FRAME_BEGIN":
            if key in active or key in frames:
                raise AssertionError(f"duplicate frame {key}")
            active[key] = {"bytes": int(fields["bytes"]), "sha256": fields["sha256"], "data": bytearray()}
        elif head == "JCV_FRAME_CHUNK":
            if key not in active or int(fields["offset"]) != len(active[key]["data"]):
                raise AssertionError(f"missing/out-of-order frame {key}")
            chunk = base64.b64decode(fields["base64"], validate=True)
            if len(chunk) != int(fields["bytes"]):
                raise AssertionError(f"bad chunk length {key}")
            active[key]["data"].extend(chunk)
        elif head == "JCV_FRAME_END":
            item = active.pop(key)
            data = bytes(item["data"])
            if len(data) != item["bytes"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
                raise AssertionError(f"bad frame closure {key}")
            if int(fields["bytes"]) != item["bytes"] or fields["sha256"] != item["sha256"]:
                raise AssertionError(f"bad END {key}")
            frames[key] = data
    if active:
        raise AssertionError(f"truncated frames {set(active)}")
    return frames


class TempCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = Path(tempfile.mkdtemp(prefix="desktop-preflight-focused-"))

    def tearDown(self) -> None:
        shutil.rmtree(self.temp, ignore_errors=True)

    def run_sup(self, specs, deadline=5, **kwargs):
        output = self.temp / f"run-{time.monotonic_ns()}"
        capture = io.StringIO()
        with contextlib.redirect_stdout(capture):
            status, receipt = SUP.run_supervisor(REPO, output, deadline, specs, **kwargs)
        return status, receipt, capture.getvalue()


class SupervisorContracts(TempCase):
    def test_finalizer_real_normal_and_monitor_fault(self) -> None:
        evidence_root = Path(os.environ.get(
            "PODCAST_CI_NATIVE_PROOF_ROOT", str(self.temp / "proof")))
        evidence_root.mkdir(parents=True, exist_ok=True)
        run_root = evidence_root / f"run-{time.time_ns()}-{os.getpid()}"
        run_root.mkdir()
        for mode in ("setpgrp", "setsid"):
            for monitor_fault in (False, True):
                with self.subTest(mode=mode, monitor_fault=monitor_fault):
                    fixture = self.temp / f"fixture-{mode}-{monitor_fault}"
                    fixture.mkdir()
                    allow_escape = fixture / "allow_escape"
                    allow_parent_exit = fixture / "allow_parent_exit"
                    child_code = f'''import os,pathlib,sys,time
p=pathlib.Path(sys.argv[1]); pid=os.getpid()
def ticks(): return int(pathlib.Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()[19])
p.joinpath('grandchild').write_text(__import__('json').dumps({{'pid':pid,'start_ticks':ticks()}}))
while not p.joinpath('allow_escape').exists(): time.sleep(.005)
os.{mode}()
p.joinpath('escape_ack').write_text(__import__('json').dumps({{'pid':pid,'start_ticks':ticks(),'pgid':os.getpgrp(),'sid':os.getsid(0),'mode':'{mode}'}}))
time.sleep(30)
'''
                    parent_code = r'''import pathlib,subprocess,sys,time
p=pathlib.Path(sys.argv[1]); code=sys.argv[2]
subprocess.Popen([sys.executable,'-I','-B','-c',code,str(p)])
p.joinpath('tree').write_text(str(__import__('os').getpid()))
while not p.joinpath('allow_parent_exit').exists(): time.sleep(.005)
'''
                    barrier_code = r'''import pathlib,sys,time
p=pathlib.Path(sys.argv[1]); name=sys.argv[2]; p.joinpath(name).write_text(str(__import__('os').getpid()))
while not p.joinpath('allow_parent_exit').exists(): time.sleep(.005)
'''
                    specs = [{"name": "tree", "argv": py(parent_code) + [str(fixture), child_code]}]
                    specs += [{"name": name, "argv": py(barrier_code) + [str(fixture), name]} for name in ("peer1", "peer2")]
                    foreign_ready = fixture / "foreign-ready.json"
                    foreign_code = r'''import json,os,pathlib,sys,time
p=pathlib.Path(sys.argv[1]); pid=os.getpid()
def ticks(): return int(pathlib.Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()[19])
ready={'pid':pid,'start_ticks':ticks(),'pgid':os.getpgrp(),'sid':os.getsid(0)}
temporary=p.with_name(p.name+'.tmp-'+str(pid))
with temporary.open('x') as stream:
    json.dump(ready,stream); stream.flush(); os.fsync(stream.fileno())
os.replace(temporary,p)
time.sleep(30)
'''
                    foreign_argv = py(foreign_code) + [str(foreign_ready)]
                    case_root = run_root / f"{mode}-{'fault' if monitor_fault else 'normal'}"
                    case_root.mkdir()
                    observed: dict[str, object] = {
                        "mode": mode, "monitor_fault": monitor_fault,
                        "foreign_spawn_argv": foreign_argv, "events": [],
                    }
                    escaped = parent_released = fault_armed = injected = False
                    original_discover = SUP.discover_owned

                    def observed_discover(runs):
                        nonlocal escaped, parent_released, fault_armed
                        table = original_discover(runs)
                        ready = all((fixture / name).exists() for name in ("tree", "peer1", "peer2", "grandchild"))
                        if ready:
                            grand = json.loads((fixture / "grandchild").read_text())
                            tree = next(run for run in runs if run["name"] == "tree")
                            identity = tree["owned"].get(grand["pid"])
                            edge = next((edge for edge in tree["provenance"]
                                         if edge["child"]["pid"] == grand["pid"]), None)
                            direct = {run["name"]: SUP.proc_identity(run["pid"]) for run in runs}
                            if (not escaped and identity and edge
                                    and identity["start_ticks"] == grand["start_ticks"]
                                    and edge["child"]["start_ticks"] == grand["start_ticks"]
                                    and edge["parent"]["pid"] == tree["pid"]
                                    and edge["parent"]["start_ticks"] == tree["identity"]["start_ticks"]
                                    and all(direct.values())):
                                observed["discover_before_escape"] = {"grandchild": grand, "identity": identity,
                                                                       "edge": edge, "direct": direct}
                                observed["events"].append("original_discover_proved_edge_before_allow_escape")
                                allow_escape.write_text("go")
                                escaped = True
                        if escaped and (fixture / "escape_ack").exists() and not fault_armed:
                            ack = json.loads((fixture / "escape_ack").read_text())
                            live = SUP.proc_identity(ack["pid"])
                            tree = next(run for run in runs if run["name"] == "tree")
                            direct = {run["name"]: SUP.proc_identity(run["pid"]) for run in runs}
                            old_sid = tree["identity"]["session"]
                            group_ok = (ack["pgid"] == ack["pid"] and
                                        (ack["sid"] == ack["pid"] if mode == "setsid" else ack["sid"] == old_sid))
                            if (live and live["start_ticks"] == ack["start_ticks"]
                                    and live["pgrp"] == ack["pgid"] and live["session"] == ack["sid"]
                                    and group_ok and all(direct.values())):
                                observed["escape_ack"] = ack
                                observed["escape_proc_readback"] = live
                                observed["direct_alive_after_escape"] = direct
                                observed["events"].append("escape_ack_and_proc_identity_verified")
                                fault_armed = True
                                if not monitor_fault:
                                    allow_parent_exit.write_text("go")
                                    parent_released = True
                                    observed["events"].append("allow_parent_exit_released_after_escape_ack")
                        return table

                    def fault(point):
                        nonlocal injected
                        if point == "monitor" and monitor_fault and fault_armed and not injected:
                            injected = True
                            observed["events"].append("next_monitor_fault_injected_while_parents_held")
                            raise OSError("narrow monitor fault after provenance handshake")
                    status = receipt = log = None
                    output = None
                    primary_error: BaseException | None = None
                    cleanup_error: BaseException | None = None
                    foreign = subprocess.Popen(foreign_argv, start_new_session=True)
                    try:
                        deadline = time.monotonic() + 3
                        ready = None
                        while time.monotonic() < deadline:
                            if foreign.poll() is not None:
                                self.fail(f"foreign child exited before ready: {foreign.returncode}")
                            try:
                                ready = json.loads(foreign_ready.read_text())
                                break
                            except FileNotFoundError:
                                pass
                            time.sleep(.005)
                        self.assertIsNotNone(ready, "foreign child did not publish ready within 3 seconds")
                        observed["foreign_ready"] = ready

                        def foreign_identity() -> dict[str, object] | None:
                            try:
                                raw = Path(f"/proc/{foreign.pid}/stat").read_text()
                                fields = raw[raw.rfind(")") + 2:].split()
                                cmdline = Path(f"/proc/{foreign.pid}/cmdline").read_bytes()
                                argv = [part.decode("utf-8", "replace")
                                        for part in cmdline.split(b"\0") if part]
                                return {"pid": foreign.pid, "state": fields[0],
                                        "ppid": int(fields[1]), "pgrp": int(fields[2]),
                                        "session": int(fields[3]), "start_ticks": int(fields[19]),
                                        "argv": argv}
                            except (FileNotFoundError, ProcessLookupError, PermissionError,
                                    ValueError, IndexError):
                                return None

                        foreign_before = foreign_identity()
                        self.assertIsNotNone(foreign_before)
                        self.assertEqual(ready["pid"], foreign.pid)
                        self.assertEqual(ready["start_ticks"], foreign_before["start_ticks"])
                        self.assertEqual(ready["pgid"], foreign.pid)
                        self.assertEqual(ready["sid"], foreign.pid)
                        self.assertEqual(foreign_before["ppid"], os.getpid())
                        self.assertEqual(foreign_before["pgrp"], foreign.pid)
                        self.assertEqual(foreign_before["session"], foreign.pid)
                        self.assertNotIn(foreign_before["state"], ("Z", "X", "x"))
                        self.assertTrue(foreign_before["argv"])
                        self.assertEqual(foreign_before["argv"], foreign_argv)
                        observed["foreign_before"] = foreign_before
                        observed["events"].append("foreign_ready_and_proc_identity_verified")
                        SUP.discover_owned = observed_discover
                        status, receipt, log = self.run_sup(specs, require_overlap=True,
                                                            term_grace_seconds=.05, fault=fault)
                        output = Path(receipt["output"])
                        observed["foreign_after"] = foreign_identity()
                        observed["foreign_alive_after_supervisor"] = foreign.poll() is None
                        observed["status"] = status
                        observed["receipt"] = receipt
                        observed["log_sha256"] = hashlib.sha256(log.encode()).hexdigest()
                        for group in receipt["groups"]:
                            for stream in ("stdout", "stderr"):
                                data = reconstruct(group[stream])
                                (case_root / f"{group['name']}.{stream}.bin").write_bytes(data)
                                self.assertEqual(parse_frames(log)[("stream", f"{group['name']}.{stream}")], data)
                        (case_root / "receipt.json").write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n")
                        self.assertTrue(escaped and fault_armed, receipt)
                        self.assertEqual(set(observed["discover_before_escape"]["direct"]), {"tree", "peer1", "peer2"})
                        grand = observed["discover_before_escape"]["grandchild"]
                        reaps = [item for item in receipt["finalizer"]["adopted_reaps"]
                                 if item["identity"]["pid"] == grand["pid"]]
                        self.assertEqual(len(reaps), 1, receipt)
                        self.assertEqual(reaps[0].get("waited"), grand["pid"], reaps)
                        self.assertTrue(receipt["finalizer"]["complete"], receipt)
                        self.assertEqual(receipt["finalizer"]["residual"], [], receipt)
                        self.assertEqual(receipt["finalizer"]["unknown_adopted"], [], receipt)
                        self.assertTrue(all(item["waited"] for item in receipt["finalizer"]["direct_results"]), receipt)
                        self.assertIsNone(foreign.poll(), receipt)
                        identity_keys = ("pid", "start_ticks", "ppid", "pgrp", "session", "argv")
                        self.assertIsNotNone(observed["foreign_before"])
                        self.assertIsNotNone(observed["foreign_after"])
                        self.assertEqual(
                            {k: observed["foreign_before"][k] for k in identity_keys},
                            {k: observed["foreign_after"][k] for k in identity_keys})
                        self.assertNotIn(observed["foreign_after"]["state"], ("Z", "X", "x"))
                        self.assertEqual(json.loads(parse_frames(log)[("receipt", "supervisor")]), receipt)
                        if monitor_fault:
                            self.assertFalse(parent_released)
                            self.assertTrue(injected)
                            self.assertNotEqual(status, 0, receipt)
                            self.assertEqual(receipt["primary_failure"]["kind"], "exception", receipt)
                        else:
                            self.assertTrue(parent_released)
                            self.assertEqual(status, 0, receipt)
                            self.assertEqual({item["exit"] for item in receipt["finalizer"]["direct_results"]}, {0})
                    except BaseException as error:
                        primary_error = error
                        observed["primary_error"] = {"type": type(error).__name__, "message": str(error)}
                    finally:
                        SUP.discover_owned = original_discover
                        try:
                            if foreign.poll() is None:
                                os.killpg(foreign.pid, signal.SIGKILL)
                            observed["foreign_cleanup_returncode"] = foreign.wait(timeout=3)
                        except BaseException as error:
                            cleanup_error = error
                            observed["cleanup_error"] = {"type": type(error).__name__, "message": str(error)}
                        proof_error = None
                        try:
                            if foreign_ready.exists():
                                (case_root / "foreign-ready.json").write_bytes(foreign_ready.read_bytes())
                            if log is not None:
                                (case_root / "capture.log").write_text(log)
                            if receipt is not None:
                                (case_root / "receipt.json").write_text(
                                    json.dumps(receipt, indent=2, sort_keys=True) + "\n")
                            (case_root / "observer.json").write_text(
                                json.dumps(observed, indent=2, sort_keys=True) + "\n")
                        except BaseException as error:
                            proof_error = error
                    if primary_error is not None:
                        raise primary_error
                    if cleanup_error is not None:
                        raise cleanup_error
                    if proof_error is not None:
                        raise proof_error

    def test_parent_edge_identity_pin(self) -> None:
        parent = {"pid": 41001, "ppid": 1, "pgrp": 41001, "session": 41001,
                  "state": "S", "start_ticks": 111, "argv": "parent"}
        child = {"pid": 41002, "ppid": 41001, "pgrp": 41001, "session": 41001,
                 "state": "S", "start_ticks": 222, "argv": "child"}
        run = {"owned": {parent["pid"]: dict(parent)}, "provenance": []}
        original = SUP.process_table
        try:
            SUP.process_table = lambda: {41001: {**parent, "start_ticks": 999}, 41002: child}
            SUP.discover_owned([run])
            self.assertNotIn(41002, run["owned"])
            self.assertEqual(run["provenance"], [])
            SUP.process_table = lambda: {41001: parent, 41002: child}
            SUP.discover_owned([run])
            self.assertEqual(run["owned"][41002]["start_ticks"], 222)
            self.assertEqual(run["provenance"][0]["parent"]["start_ticks"], 111)
        finally:
            SUP.process_table = original

    def test_three_child_barrier_overlap_isolation_and_binary_roundtrip(self) -> None:
        barrier = self.temp / "barrier"
        barrier.mkdir()
        code = r'''import os,pathlib,sys,time
p=pathlib.Path(sys.argv[1]); n=sys.argv[2]
(p/n).write_text('ready')
end=time.monotonic()+3
while len(list(p.iterdir())) < 3 and time.monotonic() < end: time.sleep(.01)
pathlib.Path(os.environ['TMPDIR'],'owned').write_text(n)
pathlib.Path(os.environ['JCV_PREFLIGHT_OUTPUT'],'owned').write_text(n)
sys.stdout.buffer.write((b'\x00\xff' + n.encode()) * 13000)
sys.stderr.buffer.write(b'' if n == 'two' else b'err\x00'+n.encode())
'''
        specs = [{"name": name, "argv": py(code) + [str(barrier), name]} for name in ("one", "two", "three")]
        status, receipt, log = self.run_sup(specs)
        self.assertEqual(status, 0, {"receipt": receipt, "log": log[-2000:]})
        self.assertTrue(receipt["overlap_proven"], receipt["snapshots"])
        self.assertEqual({Path(g["tmp"]).parent for g in receipt["groups"]}.__len__(), 3)
        for group in receipt["groups"]:
            out, err = reconstruct(group["stdout"]), reconstruct(group["stderr"])
            self.assertEqual(hashlib.sha256(out).hexdigest(), group["stdout"]["sha256"])
            self.assertEqual(len(err), group["stderr"]["bytes"])
        empty = next(g for g in receipt["groups"] if g["name"] == "two")["stderr"]
        self.assertEqual(empty["bytes"], 0, empty)
        self.assertEqual(empty["chunks"], [], empty)
        frames = parse_frames(log)
        self.assertEqual(json.loads(frames[("receipt", "supervisor")]), receipt)
        for group in receipt["groups"]:
            self.assertEqual(frames[("stream", group["name"] + ".stdout")], reconstruct(group["stdout"]))
            self.assertEqual(frames[("stream", group["name"] + ".stderr")], reconstruct(group["stderr"]))

    def test_log_frames_reject_corruption(self) -> None:
        record = SUP.bytes_record(b"binary\x00\xff" * 5000)
        capture = io.StringIO()
        with contextlib.redirect_stdout(capture):
            SUP.emit_record("stream", "x.stdout", record)
        log = capture.getvalue()
        self.assertEqual(parse_frames(log)[("stream", "x.stdout")], b"binary\x00\xff" * 5000)
        mutations = [
            log.replace("offset=0", "offset=1", 1),
            log.replace(" bytes=", " bytes=999", 1),
            log.replace("JCV_FRAME_END", "JCV_FRAME_NOEND", 1),
            log + log,
        ]
        for bad in mutations:
            with self.subTest(bad=bad[:80]):
                with self.assertRaises((AssertionError, KeyError)):
                    parse_frames(bad)

    def test_primary_exit_seven_preserved_and_all_raw_collected(self) -> None:
        specs = [
            {"name": "bad", "argv": py("import sys,time;print('bad');time.sleep(.15);sys.exit(7)")},
            {"name": "ok1", "argv": py("import time;print('ok1');time.sleep(.2)")},
            {"name": "ok2", "argv": py("import time;print('ok2');time.sleep(.2)")},
        ]
        status, receipt, _ = self.run_sup(specs)
        self.assertEqual(status, 7, receipt)
        self.assertEqual(receipt["primary_failure"], {"kind": "group", "name": "bad", "exit": 7})
        self.assertEqual({g["name"]: g["exit"] for g in receipt["groups"]}, {"bad": 7, "ok1": 0, "ok2": 0})
        self.assertTrue(all("sha256" in g[s] for g in receipt["groups"] for s in ("stdout", "stderr")))
        faults = {"raw:ok1", "receipt_write"}
        def fault(point):
            if point in faults:
                faults.remove(point)
                raise OSError("later " + point)
        status, receipt, _ = self.run_sup(specs, fault=fault)
        self.assertEqual(status, 7, receipt)
        self.assertEqual(receipt["primary_failure"], {"kind": "group", "name": "bad", "exit": 7})
        self.assertEqual({item.get("phase") for item in receipt["secondary_failures"]}, {"raw", "receipt_write"})

    def test_early_spawn_failure_cleans_started_group(self) -> None:
        specs = [
            {"name": "started", "argv": py("import time;time.sleep(30)")},
            {"name": "missing", "argv": [str(self.temp / "not-an-executable")]},
            {"name": "never", "argv": py("raise SystemExit(0)")},
        ]
        status, receipt, _ = self.run_sup(specs, require_overlap=False)
        self.assertNotEqual(status, 0, receipt)
        self.assertEqual(receipt["primary_failure"]["kind"], "spawn", receipt)
        self.assertEqual(len(receipt["groups"]), 1, receipt)
        self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)

    def test_timeout_kills_ignoring_child_and_grandchild_but_not_foreign_group(self) -> None:
        foreign = subprocess.Popen(py("import time;time.sleep(30)"), start_new_session=True)
        code = r'''import os,signal,subprocess,sys,time
signal.signal(signal.SIGTERM, signal.SIG_IGN)
subprocess.Popen([sys.executable,'-I','-B','-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'])
print('ready', flush=True)
time.sleep(30)
'''
        try:
            specs = [{"name": "tree", "argv": py(code)}]
            status, receipt, _ = self.run_sup(specs, deadline=.15, term_grace_seconds=.08, require_overlap=False)
            self.assertEqual(status, 124, receipt)
            self.assertTrue(receipt["timed_out"], receipt)
            self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)
            self.assertIsNone(foreign.poll(), {"foreign_returncode": foreign.returncode, "receipt": receipt})
        finally:
            if foreign.poll() is None:
                os.killpg(foreign.pid, signal.SIGKILL)
            foreign.wait()

    def test_successful_direct_child_cannot_leave_daemonized_descendant(self) -> None:
        code = r'''import subprocess,sys
subprocess.Popen([sys.executable,'-I','-B','-c','import signal,time;signal.signal(signal.SIGTERM,signal.SIG_IGN);time.sleep(30)'])
'''
        status, receipt, _ = self.run_sup([{"name": "daemon", "argv": py(code)}], require_overlap=False, term_grace_seconds=.08)
        # Scheduling may expose the parent edge (then it is proven and cleaned)
        # or orphan first (then it is unknown and must fail closed, untouched).
        if receipt["unknown_adopted"]:
            self.assertNotEqual(status, 0, receipt)
        else:
            self.assertEqual(status, 0, receipt)
            self.assertTrue(receipt["groups"][0]["provenance"], receipt)
            self.assertTrue(any(item.get("reason") == "post_direct_wait" for item in receipt["cleanup"]), receipt)
        for item in receipt["unknown_adopted"]:
            try:
                os.kill(item["pid"], signal.SIGKILL)
                os.waitpid(item["pid"], 0)
            except (ProcessLookupError, ChildProcessError):
                pass

    def test_owned_descendants_cross_pgid_and_sid_are_cleaned(self) -> None:
        for mode in ("setpgrp", "setsid"):
            code = f'''import os,subprocess,sys,time
child="import os,time;os.{mode}();time.sleep(30)"
subprocess.Popen([sys.executable,'-I','-B','-c',child])
time.sleep(.25)
'''
            status, receipt, _ = self.run_sup([{"name": mode, "argv": py(code)}], require_overlap=False, term_grace_seconds=.05)
            self.assertEqual(status, 0, receipt)
            self.assertTrue(receipt["groups"][0]["provenance"], receipt)

    def test_post_launch_io_fault_preserves_primary_and_cleans_child(self) -> None:
        calls = 0
        def fault(point):
            nonlocal calls
            if point.startswith("mkdir:"):
                calls += 1
                if calls == 5:  # second group after the first real child exists
                    raise OSError("injected mkdir fault")
        specs = [{"name": "one", "argv": py("import time;time.sleep(30)")}, {"name": "two", "argv": py("pass")}]
        status, receipt, log = self.run_sup(specs, require_overlap=False, term_grace_seconds=.05, fault=fault)
        self.assertNotEqual(status, 0, receipt)
        self.assertEqual(receipt["primary_failure"]["kind"], "exception", receipt)
        self.assertIn("injected mkdir fault", receipt["primary_failure"]["error"])
        self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]) if receipt.get("groups") else [], [])
        self.assertEqual(json.loads(parse_frames(log)[("receipt", "supervisor")])["primary_failure"], receipt["primary_failure"])

    def test_monitor_raw_pins_and_receipt_faults_are_nonzero_with_log_receipt(self) -> None:
        for point in ("monitor", "raw:one", "pins_after", "receipt_write"):
            with self.subTest(point=point):
                fired = False
                def fault(actual):
                    nonlocal fired
                    if not fired and actual == point:
                        fired = True
                        raise OSError("injected " + point)
                status, receipt, log = self.run_sup(
                    [{"name": "one", "argv": py("import time;time.sleep(.12)")}],
                    require_overlap=False, term_grace_seconds=.03, fault=fault,
                )
                self.assertNotEqual(status, 0, receipt)
                self.assertTrue(fired)
                self.assertEqual(receipt["primary_failure"]["kind"], "exception", receipt)
                logged = json.loads(parse_frames(log)[("receipt", "supervisor")])
                self.assertEqual(logged["primary_failure"], receipt["primary_failure"])

    def test_cleanup_signal_error_is_secondary_and_cannot_raise_green(self) -> None:
        fired = False
        def fault(point):
            nonlocal fired
            if point == "cleanup_signal" and not fired:
                fired = True
                raise OSError("injected cleanup failure")
        code = r'''import subprocess,sys,time
subprocess.Popen([sys.executable,'-I','-B','-c','import time;time.sleep(30)'])
time.sleep(.2)
'''
        status, receipt, _ = self.run_sup(
            [{"name": "cleanup", "argv": py(code)}], require_overlap=False,
            term_grace_seconds=.03, fault=fault,
        )
        self.assertNotEqual(status, 0, receipt)
        self.assertIsNone(receipt["primary_failure"], receipt)
        self.assertTrue(any(item["kind"] == "cleanup_signal_error" for item in receipt["cleanup_failures"]), receipt)

    def test_term_and_int_preserve_signal_exit_and_reap(self) -> None:
        driver = r'''import importlib.util,pathlib,sys
source,repo,out,sig=sys.argv[1:]
spec=importlib.util.spec_from_file_location('s',source);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
code='import os,signal,time;os.kill(os.getppid(),int(%s));time.sleep(30)' % sig
status,_=m.run_supervisor(pathlib.Path(repo),pathlib.Path(out),5,[{'name':'sender','argv':[sys.executable,'-I','-B','-c',code]}],require_overlap=False,term_grace_seconds=.05)
raise SystemExit(status)
'''
        for sig in (signal.SIGTERM, signal.SIGINT):
            with self.subTest(signal=sig):
                out = self.temp / f"signal-{sig}"
                child = subprocess.run(py(driver) + [str(SOURCE), str(REPO), str(out), str(sig)], capture_output=True)
                self.assertEqual(child.returncode, 128 + sig, {"stdout": child.stdout, "stderr": child.stderr})
                receipt = json.loads((out / "receipt.json").read_text())
                self.assertEqual(receipt["requested_signal"], signal.Signals(sig).name, receipt)
                self.assertEqual(SUP.group_members(receipt["groups"][0]["pgid"]), [], receipt)

    def test_incomplete_evidence_and_cleanup_never_raise_green(self) -> None:
        valid_raw = {"bytes": 0, "sha256": hashlib.sha256(b"").hexdigest(), "chunks": []}
        groups = [{"name": "a", "exit": None, "stdout": valid_raw}, {"name": "zombie", "exit": 0, "stdout": valid_raw, "stderr": valid_raw}]
        failures = SUP.integrity_failures(groups, 3, False, [{"kind": "residual_processes", "name": "a"}])
        kinds = {failure["kind"] for failure in failures}
        self.assertTrue({"residual_processes", "not_all_groups_spawned", "overlap_not_proven", "missing_exit", "missing_raw"} <= kinds, failures)


class StaticContracts(unittest.TestCase):
    def test_python_compiles_without_pyc(self) -> None:
        compile(SOURCE.read_bytes(), str(SOURCE), "exec")
        compile(Path(__file__).read_bytes(), __file__, "exec")
        self.assertFalse(any((REPO / "scripts/ci").glob("__pycache__/podcast-desktop-preflight*")))

    def test_fixed_groups_and_cli_are_closed(self) -> None:
        expected = {"calendar": 3, "desktop": 5, "receipts": 4}
        self.assertEqual({name: len(files) for name, files in SUP.GROUPS.items()}, expected)
        flattened = [path for files in SUP.GROUPS.values() for path in files]
        self.assertEqual(len(flattened), 12)
        self.assertTrue(all((REPO / path).is_file() for path in flattened), flattened)
        text = SOURCE.read_text()
        self.assertNotIn("shell=True", text)
        self.assertNotIn("kill(0", text)
        self.assertNotIn("waitpid(-1", text)

    def test_workflow_single_native_job_and_exact_commands(self) -> None:
        workflow = (REPO / ".github/workflows/podcast-desktop-preflight-native.yml").read_text()
        self.assertEqual(workflow.count("runs-on:"), 1, workflow)
        self.assertIn("runs-on: [self-hosted, jcv-ci-1, jcv-podcast]", workflow)
        self.assertIn("timeout-minutes: 40", workflow)
        self.assertEqual(workflow.count("npm ci --ignore-scripts --no-audit --no-fund"), 1)
        self.assertIn("python3 -I -B scripts/ci/podcast-desktop-preflight.test.py", workflow)
        self.assertIn("--deadline-seconds 900", workflow)
        self.assertNotIn("matrix:", workflow)
        self.assertNotIn("continue-on-error", workflow)
        self.assertNotIn("needs:", workflow)

    def test_retired_hosted_and_protected_pins(self) -> None:
        def digest(relative): return hashlib.sha256((REPO / relative).read_bytes()).hexdigest()
        hosted = REPO / ".github/workflows/podcast-desktop-preflight.yml"
        self.assertEqual(hosted.stat().st_size, 2472)
        self.assertEqual(digest(".github/workflows/podcast-desktop-preflight.yml"), "7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7")
        self.assertEqual(hosted.read_text().split("concurrency:", 1)[0], "name: podcast-desktop-preflight\n\n'on':\n  workflow_dispatch:\n\n")
        pins = {
            ".github/workflows/podcast-ci.yml": "fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5",
            ".github/workflows/friday-operator-ci.yml": "311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94",
            "scripts/ci/p3-wake.py": "a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101",
            "scripts/ci/p3-guest.py": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb",
            "scripts/ci/jcv-p3-ci-runner.service": "f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e",
            "scripts/ci/p3-runner-readback.py": "ce88ce65fec74cffc2364ae0cc4590bc1b9a7184cc958b3303acb859ee153679",
            "podcast/tools/friday-ci-contract.test.mjs": "471df5f447347c482c9593e09490d22e754065640e0cae63bff360b84a274c65",
        }
        self.assertEqual({path: digest(path) for path in pins}, pins)

    def test_product_diff_allowlist(self) -> None:
        allowed = {
            ".github/workflows/podcast-desktop-preflight-native.yml",
            ".github/workflows/podcast-desktop-preflight.yml",
            "scripts/ci/podcast-desktop-preflight.py",
            "scripts/ci/podcast-desktop-preflight.test.py",
            "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/ci-native-parallel.md",
        }
        fixture = Path(tempfile.mkdtemp(prefix="desktop-preflight-git-"))
        self.addCleanup(shutil.rmtree, fixture, True)
        subprocess.run(["git", "init", "-q"], cwd=fixture, check=True)
        subprocess.run(["git", "config", "user.name", "fixture"], cwd=fixture, check=True)
        subprocess.run(["git", "config", "user.email", "fixture@example.invalid"], cwd=fixture, check=True)
        for path in allowed:
            target = fixture / path; target.parent.mkdir(parents=True, exist_ok=True); target.write_text("base\n")
        subprocess.run(["git", "add", "."], cwd=fixture, check=True)
        subprocess.run(["git", "commit", "-qm", "base"], cwd=fixture, check=True)
        base = subprocess.run(["git", "rev-parse", "HEAD"], cwd=fixture, text=True, capture_output=True, check=True).stdout.strip()
        # Preserve the original exact changed-set assertion with both tracked and
        # untracked members, independent of checkout depth or author workspace.
        untracked_path = sorted(allowed)[0]
        (fixture / untracked_path).unlink()
        subprocess.run(["git", "rm", "--cached", "-q", untracked_path], cwd=fixture, check=True)
        (fixture / untracked_path).write_text("untracked\n")
        for path in allowed - {untracked_path}:
            (fixture / path).write_text("changed\n")

        def changed_set(ref: str) -> set[str]:
            diff = subprocess.run(["git", "diff", "--name-only", ref, "--"], cwd=fixture, text=True, capture_output=True, check=True).stdout.splitlines()
            status = subprocess.run(["git", "status", "--porcelain", "--untracked-files=all"], cwd=fixture, text=True, capture_output=True, check=True).stdout.splitlines()
            return set(diff + [line[3:] for line in status if line.startswith("?? ")])

        self.assertEqual(changed_set(base), allowed)
        foreign = fixture / "foreign.txt"; foreign.write_text("no\n")
        self.assertNotEqual(changed_set(base), allowed)
        foreign.unlink(); (fixture / sorted(allowed)[1]).write_text("base\n")
        self.assertNotEqual(changed_set(base), allowed)
        bad = subprocess.run(["git", "diff", "--name-only", "0" * 40, "--"], cwd=fixture, text=True, capture_output=True)
        self.assertNotEqual(bad.returncode, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
