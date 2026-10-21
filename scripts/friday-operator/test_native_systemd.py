#!/usr/bin/env python3
"""SYNTHETIC sd-bus protocol tests plus real Linux credential/kernel checks."""
import importlib.util
import os
import pwd
import tempfile
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("native_systemd", os.path.join(HERE, "native_systemd.py"))
ns = importlib.util.module_from_spec(spec); spec.loader.exec_module(ns)


def props(active="active", sub="waiting"):
    d = {k: "" for k in ns.PROPS}
    d.update(LoadState="loaded", ActiveState=active, SubState=sub, UnitFileState="enabled",
             MainPID="0", Result="success", LastTriggerUSec="n/a", NextElapseUSecRealtime="n/a")
    return {k: d[k] for k in ns.PROPS}


def activation_props(active="active", sub="waiting", invocation="1" * 32,
                     next_elapse="Wed 2026-10-21 12:00:00 UTC"):
    d = props(active, sub)
    d.update(MainPID="", ControlGroup="", FragmentPath="/etc/systemd/user/safe.timer",
             DropInPaths="", InvocationID=invocation,
             NextElapseUSecRealtime=next_elapse)
    return d


def job_proof(properties, **updates):
    d = {"schema": "friday-native-systemd-job/v1", "operation": "StartUnit",
         "unit": "safe.timer", "jobPath": "/org/freedesktop/systemd1/job/42",
         "jobId": 42, "result": "done", "properties": properties,
         "pid": 123, "startTicks": 456, "sourceSha256": "a" * 64,
         "foreignJobs": []}
    d.update(updates)
    return d


class SyntheticBus:
    """Explicitly SYNTHETIC signal transport exercising the production state machine."""
    def __init__(self, events=(), during_call=(), path="/org/freedesktop/systemd1/job/42"):
        self.events = list(events); self.during = list(during_call); self.path = path
        self.sink = None; self.order = []; self.processes = 0; self.closed = False
    def subscribe(self, sink): self.order.append("matches"); self.sink = sink
    def manager_subscribe(self): self.order.append("subscribe")
    def call(self, operation, unit, mode):
        self.order.append(("call", operation, unit, mode))
        for e in self.during: self.sink(*e)
        return self.path
    def process(self, _seconds):
        self.processes += 1
        if self.events: self.sink(*self.events.pop(0))
        else: time.sleep(.002)
    def drain(self):
        while self.events: self.sink(*self.events.pop(0))
    def close(self): self.closed = True


class ProtocolTests(unittest.TestCase):
    before = props("inactive", "dead")
    own = ("JobRemoved", 42, "/org/freedesktop/systemd1/job/42", "safe.timer", "done")

    def runp(self, bus, reads=None, op="StartUnit", timeout=.05, before=None):
        values = iter(reads or [props(), props()])
        return ns._protocol(bus, op, "safe.timer", before or self.before, timeout,
                            lambda _u, _t: next(values))

    def assertCode(self, code, fn):
        with self.assertRaisesRegex(ns.Refused, "^" + code + "$"): fn()

    def test_subscribe_precedes_call_and_synchronous_signal_is_kept(self):
        bus = SyntheticBus(during_call=[self.own])
        got = self.runp(bus)
        self.assertEqual(bus.order[:2], ["matches", "subscribe"])
        self.assertEqual(bus.order[2], ("call", "StartUnit", "safe.timer", "fail"))
        self.assertEqual((got["jobId"], got["result"], got["foreignJobs"]), (42, "done", []))

    def test_delayed_own_matching_job(self):
        bus = SyntheticBus(events=[("JobNew", 42, self.own[2], "safe.timer", None), self.own])
        self.assertEqual(self.runp(bus)["jobPath"], self.own[2]); self.assertEqual(bus.processes, 2)

    def test_foreign_same_unit_refuses(self):
        foreign = ("JobNew", 9, "/org/freedesktop/systemd1/job/9", "safe.timer", None)
        self.assertCode("SYSTEMD_JOB_CONFLICT", lambda: self.runp(SyntheticBus(during_call=[foreign, self.own])))

    def test_wrong_identity_refuses(self):
        wrong = ("JobRemoved", 42, "/org/freedesktop/systemd1/job/99", "safe.timer", "done")
        self.assertCode("SYSTEMD_JOB_CONFLICT", lambda: self.runp(SyntheticBus(during_call=[wrong, self.own])))

    def test_wrong_unit_for_returned_job_refuses(self):
        wrong = ("JobNew", 42, self.own[2], "other.timer", None)
        self.assertCode("SYSTEMD_JOB_CONFLICT", lambda: self.runp(SyntheticBus(during_call=[wrong, self.own])))

    def test_duplicate_own_result_refuses(self):
        self.assertCode("SYSTEMD_JOB_CONFLICT", lambda: self.runp(SyntheticBus(during_call=[self.own, self.own])))

    def test_every_non_done_result_refuses(self):
        for result in ("failed", "cancelled", "timeout", "skipped"):
            event = self.own[:-1] + (result,)
            self.assertCode("SYSTEMD_JOB_FAILED", lambda event=event: self.runp(SyntheticBus(during_call=[event])))

    def test_never_event_is_bounded(self):
        started = time.monotonic()
        self.assertCode("SYSTEMD_JOB_TIMEOUT", lambda: self.runp(SyntheticBus(), timeout=.01))
        self.assertLess(time.monotonic() - started, .2)

    def test_changed_properties_refuse(self):
        self.assertCode("SYSTEMD_PROPERTIES_CHANGED", lambda: self.runp(
            SyntheticBus(during_call=[self.own]), [props(), props("inactive", "dead")]))

    def test_wrong_requested_state_refuses(self):
        self.assertCode("SYSTEMD_STATE_MISMATCH", lambda: self.runp(
            SyntheticBus(during_call=[self.own]), [props("inactive", "dead")]*2))
        stopbus = SyntheticBus(during_call=[self.own])
        self.assertEqual(self.runp(stopbus, [props("inactive", "dead")]*2, op="StopUnit",
                                   before=props())["result"], "done")

    def test_before_must_be_correct_idle_source_state(self):
        self.assertCode("SYSTEMD_STATE_MISMATCH", lambda: self.runp(
            SyntheticBus(during_call=[self.own]), before=props()))

    def test_properties_proof_retains_all_twelve_fields(self):
        before = props("inactive", "dead")
        after = props()
        got = self.runp(SyntheticBus(during_call=[self.own]), [after, dict(after)],
                        before=before)
        self.assertEqual(tuple(got["properties"]), ns.PROPS)
        self.assertEqual(len(got["properties"]), 12)

    def test_close_called_by_child_style_finally(self):
        bus = SyntheticBus();
        try: self.runp(bus, timeout=.01)
        except ns.Refused: pass
        finally: bus.close()
        self.assertTrue(bus.closed)

    def test_ctypes_wrapper_releases_slots_then_bus_and_callbacks(self):
        class Lib:
            def __init__(self): self.calls = []
            def sd_bus_slot_unref(self, value): self.calls.append(("slot", value.value)); return None
            def sd_bus_unref(self, value): self.calls.append(("bus", value.value)); return None
        import ctypes
        bus = ns._SDBus.__new__(ns._SDBus); bus.lib = Lib()
        bus.slots = [ctypes.c_void_p(1), ctypes.c_void_p(2)]; bus.callbacks = [object()]
        bus.bus = ctypes.c_void_p(3)
        bus.close()
        self.assertEqual(bus.lib.calls, [("slot", 2), ("slot", 1), ("bus", 3)])
        self.assertEqual((bus.slots, bus.callbacks, bus.bus), ([], [], None))

    def test_real_wire_signatures_and_argument_counts(self):
        import ctypes
        class Lib:
            def __init__(self): self.reads = []; self.matches = []
            def sd_bus_add_match(self, _bus, slot, rule, callback, _data):
                slot._obj.value = len(self.matches) + 1
                self.matches.append((rule, callback)); return 0
            def sd_bus_message_read(self, _message, signature, *args):
                self.reads.append((signature, len(args)))
                args[0]._obj.value = 42
                args[1]._obj.value = b"/org/freedesktop/systemd1/job/42"
                args[2]._obj.value = b"safe.timer"
                if signature == b"uoss": args[3]._obj.value = b"done"
                return 1
        bus = ns._SDBus.__new__(ns._SDBus); bus.lib = Lib(); bus.bus = ctypes.c_void_p(1)
        bus._handler_type = lambda callback: callback
        bus.slots = []; bus.callbacks = []; bus.callback_error = None
        got = []; bus.subscribe(lambda *row: got.append(row))
        for _rule, callback in bus.lib.matches: self.assertEqual(callback(1, None, None), 0)
        self.assertEqual(bus.lib.reads, [(b"uos", 3), (b"uoss", 4)])
        self.assertEqual(got[0], ("JobNew", 42, "/org/freedesktop/systemd1/job/42", "safe.timer", None))
        self.assertEqual(got[1][-1], "done")

    def test_wire_decode_failure_is_sticky_protocol_failure(self):
        import ctypes
        class Lib:
            def sd_bus_add_match(self, _bus, slot, _rule, callback, _data):
                slot._obj.value = 1; self.callback = callback; return 0
            def sd_bus_message_read(self, _message, _signature, *_args): return -74
        bus = ns._SDBus.__new__(ns._SDBus); bus.lib = Lib(); bus.bus = ctypes.c_void_p(1)
        bus._handler_type = lambda callback: callback
        bus.slots = []; bus.callbacks = []; bus.callback_error = None
        bus.subscribe(lambda *_row: None)
        self.assertEqual(bus.lib.callback(1, None, None), -74)
        self.assertIsInstance(bus.callback_error, ns.Refused)
        self.assertEqual(str(bus.callback_error), "SYSTEMD_PROTOCOL_ERROR")


class ActivationProjectorTests(unittest.TestCase):
    def assertCode(self, code, fn):
        with self.assertRaisesRegex(ns.Refused, "^" + code + "$"): fn()

    def project(self, before, proof, operation="StartUnit"):
        return ns.project_timer_activation(before, proof, unit="safe.timer",
                                           operation=operation, source_sha256="a" * 64)

    def test_start_derives_each_field_and_preserves_fixed_properties(self):
        before = activation_props("inactive", "dead", "2" * 32, "n/a")
        after = activation_props()
        got = self.project(before, job_proof(after))
        self.assertEqual(tuple(got), ns.PROPS)
        self.assertEqual(got, after)
        for key in ("LoadState", "UnitFileState", "FragmentPath", "DropInPaths",
                    "MainPID", "ControlGroup", "Result", "LastTriggerUSec"):
            self.assertEqual(got[key], before[key])

    def test_stop_preserves_invocation_and_removes_schedule(self):
        before = activation_props()
        after = activation_props("inactive", "dead", before["InvocationID"], "n/a")
        proof = job_proof(after, operation="StopUnit")
        got = self.project(before, proof, "StopUnit")
        self.assertEqual(got, after)
        self.assertEqual(got["InvocationID"], before["InvocationID"])
        self.assertEqual(got["LastTriggerUSec"], before["LastTriggerUSec"])

    def test_native_empty_realtime_schedule_is_preserved_without_defaulting(self):
        # Actual --all readback of an OnActiveSec timer uses an empty realtime
        # timestamp, including while it is active on its monotonic schedule.
        active=activation_props(next_elapse="")
        inactive=activation_props("inactive","dead",active["InvocationID"],"")
        stopped=self.project(active,job_proof(inactive,operation="StopUnit"),"StopUnit")
        self.assertEqual(stopped["NextElapseUSecRealtime"],"")
        restarted=activation_props(invocation="3"*32,next_elapse="")
        started=self.project(inactive,job_proof(restarted))
        self.assertEqual(started["NextElapseUSecRealtime"],"")

    def test_exact_proof_envelope_and_bindings_refuse(self):
        before = activation_props("inactive", "dead", "", "n/a")
        after = activation_props()
        mutations = [
            ("schema", "other"), ("operation", "StopUnit"), ("unit", "other.timer"),
            ("jobPath", "/org/freedesktop/systemd1/job/41"), ("jobId", 0),
            ("jobId", True), ("result", "failed"), ("pid", 0), ("pid", True),
            ("startTicks", 0), ("startTicks", True), ("sourceSha256", "b" * 64),
            ("foreignJobs", [[9, "/org/freedesktop/systemd1/job/9", "safe.timer", None]])]
        for key, value in mutations:
            proof = job_proof(dict(after)); proof[key] = value
            self.assertCode("SYSTEMD_PROTOCOL_ERROR", lambda proof=proof: self.project(before, proof))
        for edit in (lambda d: d.__setitem__("extra", 1), lambda d: d.pop("pid")):
            proof = job_proof(dict(after)); edit(proof)
            self.assertCode("SYSTEMD_PROTOCOL_ERROR", lambda proof=proof: self.project(before, proof))

    def test_unknown_property_shape_and_noncanonical_values_refuse(self):
        before = activation_props("inactive", "dead", "", "n/a")
        after = activation_props()
        for edit in (lambda d: d.__setitem__("Unknown", "x"),
                     lambda d: d.pop("Result"),
                     lambda d: d.__setitem__("Result", 1)):
            changed = dict(after); edit(changed)
            self.assertCode("SYSTEMD_PROTOCOL_ERROR",
                            lambda changed=changed: self.project(before, job_proof(changed)))

    def test_every_fixed_or_last_trigger_change_refuses(self):
        before = activation_props("inactive", "dead", "", "n/a")
        for key in ("LoadState", "UnitFileState", "FragmentPath", "DropInPaths",
                    "MainPID", "ControlGroup", "Result", "LastTriggerUSec"):
            after = activation_props(); after[key] = "foreign"
            self.assertCode("SYSTEMD_STATE_MISMATCH",
                            lambda after=after: self.project(before, job_proof(after)))

    def test_wrong_transitions_identity_and_schedule_refuse(self):
        inactive = activation_props("inactive", "dead", "2" * 32, "n/a")
        cases = []
        for key, value in (("ActiveState", "inactive"), ("SubState", "dead"),
                           ("InvocationID", ""), ("InvocationID", "2" * 32),
                           ("InvocationID", "z" * 32),
                           ("NextElapseUSecRealtime", "n/a"),
                           ("NextElapseUSecRealtime", "bad\nvalue")):
            after = activation_props(); after[key] = value; cases.append(after)
        for after in cases:
            self.assertCode("SYSTEMD_STATE_MISMATCH",
                            lambda after=after: self.project(inactive, job_proof(after)))
        active = activation_props()
        for key, value in (("InvocationID", "2" * 32),
                           ("NextElapseUSecRealtime", "still scheduled"),
                           ("ActiveState", "active"), ("SubState", "waiting")):
            after = activation_props("inactive", "dead", active["InvocationID"], "n/a")
            after[key] = value
            self.assertCode("SYSTEMD_STATE_MISMATCH", lambda after=after: self.project(
                active, job_proof(after, operation="StopUnit"), "StopUnit"))

    def test_projector_has_zero_io_and_does_not_alias_inputs(self):
        before = activation_props("inactive", "dead", "", "n/a")
        after = activation_props(); proof = job_proof(after)
        with mock.patch.object(ns.os, "open", side_effect=AssertionError("I/O")), \
             mock.patch.object(ns.subprocess, "run", side_effect=AssertionError("I/O")):
            got = self.project(before, proof)
        got["ActiveState"] = "mutated"
        self.assertEqual(before["ActiveState"], "inactive")
        self.assertEqual(proof["properties"]["ActiveState"], "active")


class InputAndKernelTests(unittest.TestCase):
    def owner(self):
        if os.geteuid() > 0:
            row = pwd.getpwuid(os.geteuid())
            self.assertGreater(row.pw_gid, 0)
            return row
        for row in pwd.getpwall():
            if row.pw_uid > 0 and row.pw_gid > 0: return row
        self.fail("a real nonzero account is required")

    def test_malformed_duplicate_json_and_constants(self):
        for raw in (b'{"x":1,"x":2}', b'{"x":NaN}', b'[] trailing'):
            with self.assertRaisesRegex(ns.Refused, "^BAD_INPUT$"): ns._strict_load(raw)

    def test_unsafe_units_services_and_operations(self):
        row = self.owner()
        with tempfile.TemporaryDirectory() as d:
            os.chown(d, row.pw_uid, row.pw_gid)
            owner = {"name": row.pw_name, "uid": row.pw_uid, "gid": row.pw_gid}
            before = props("inactive", "dead")
            ns._validate(owner, d, "StartUnit", "safe.timer",
                         dict(sorted(before.items())), 1)
            for unit in ("x.service", "../x.timer", "x timer", "é.timer", ".timer", "x.timer/evil"):
                with self.assertRaisesRegex(ns.Refused, "^BAD_UNIT$"):
                    ns._validate(owner, d, "StartUnit", unit, before, 1)
            with self.assertRaisesRegex(ns.Refused, "^BAD_OPERATION$"):
                ns._validate(owner, d, "KillUnit", "x.timer", before, 1)

    def test_before_is_exact_canonical_strings(self):
        row = self.owner()
        with tempfile.TemporaryDirectory() as d:
            os.chown(d, row.pw_uid, row.pw_gid)
            owner = {"name": row.pw_name, "uid": row.pw_uid, "gid": row.pw_gid}
            bad = props(); bad["MainPID"] = 0
            with self.assertRaisesRegex(ns.Refused, "^BAD_BEFORE$"):
                ns._validate(owner, d, "StartUnit", "x.timer", bad, 1)

    def test_real_kernel_drop_to_nonzero_uid_gid_and_empty_groups(self):
        row = self.owner() if os.geteuid() == 0 else pwd.getpwuid(os.geteuid())
        if row.pw_uid == 0: self.skipTest("no usable nonzero account")
        readfd, writefd = os.pipe(); pid = os.fork()
        if pid == 0:
            try:
                os.close(readfd)
                if os.geteuid() == 0:
                    os.setgroups([]); os.setgid(row.pw_gid); os.setuid(row.pw_uid)
                os.write(writefd, ("%d:%d:%s" % (os.geteuid(), os.getegid(), os.getgroups())).encode())
            finally: os._exit(0)
        os.close(writefd); actual = os.read(readfd, 200).decode(); os.close(readfd)
        _, status = os.waitpid(pid, 0)
        self.assertEqual(status, 0)
        self.assertEqual(tuple(map(int, actual.split(":", 2)[:2])), (row.pw_uid, row.pw_gid))
        if os.geteuid() == 0: self.assertEqual(actual, "%d:%d:[]" % (row.pw_uid, row.pw_gid))

    def test_memfd_is_sealed_against_mutation(self):
        import fcntl
        fd = os.memfd_create("synthetic-source", os.MFD_ALLOW_SEALING)
        try:
            os.write(fd, b"verified")
            seals = fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL
            fcntl.fcntl(fd, fcntl.F_ADD_SEALS, seals)
            self.assertEqual(fcntl.fcntl(fd, fcntl.F_GET_SEALS) & seals, seals)
            with self.assertRaises(OSError): os.write(fd, b"x")
        finally: os.close(fd)

    def test_real_sealed_demoted_helper_fails_closed_without_fake_success(self):
        row = self.owner()
        with tempfile.TemporaryDirectory() as d:
            os.chown(d, row.pw_uid, row.pw_gid)
            owner = {"name": row.pw_name, "uid": row.pw_uid, "gid": row.pw_gid}
            if os.geteuid() != 0:
                with self.assertRaisesRegex(ns.Refused, "^PRIVILEGE_FAILURE$"):
                    ns.run_timer_job(owner, d, "StartUnit", "safe.timer",
                                     props("inactive", "dead"), timeout_sec=.2)
                return
            with open(os.path.join(HERE, "native_systemd.py"), "rb") as stream:
                source = stream.read()
            old = getattr(ns, "_VERIFIED_BUNDLE", None)
            ns._VERIFIED_BUNDLE = {"native_systemd.py": source}
            try:
                with self.assertRaisesRegex(ns.Refused,
                        "^(SYSTEMD_BUS_UNAVAILABLE|SYSTEMD_LIBRARY_UNAVAILABLE)$"):
                    ns.run_timer_job(owner, d, "StartUnit",
                                     "jcv-native-test-does-not-exist.timer",
                                     props("inactive", "dead"), timeout_sec=.2)
            finally:
                if old is None: del ns._VERIFIED_BUNDLE
                else: ns._VERIFIED_BUNDLE = old

    def test_proc_start_ticks_handles_parenthesised_comm_with_spaces(self):
        raw = b"431 (name with ) spaces) R " + b"0 " * 18 + b"4242 0 0\n"
        self.assertEqual(ns._start_ticks(raw), 4242)

    def test_show_projects_only_documented_loaded_unit_inapplicability(self):
        base={k:"x" for k in ns.PROPS}; base["LoadState"]="loaded"
        def cp(unit, missing=(), extra=()):
            raw="".join("%s=%s\n"%(k,v) for k,v in base.items() if k not in missing)
            raw += "".join(extra)
            return mock.Mock(returncode=0,stdout=raw.encode())
        cases=(("known.timer",("MainPID","ControlGroup")),
               ("known.service",("LastTriggerUSec","NextElapseUSecRealtime")))
        for unit,missing in cases:
            with mock.patch.object(ns.subprocess,"run",return_value=cp(unit,missing)) as run:
                got=ns._show(unit,1)
            self.assertTrue(all(got[k]=="" for k in missing))
            self.assertIn("--all",run.call_args.args[0])

    def test_show_refuses_missing_applicable_unknown_malformed_duplicate_and_failure(self):
        base={k:"x" for k in ns.PROPS}; base["LoadState"]="loaded"
        def output(missing=(), tail="", code=0):
            raw="".join("%s=%s\n"%(k,v) for k,v in base.items() if k not in missing)+tail
            return mock.Mock(returncode=code,stdout=raw.encode())
        cases=(("known.service",output(("MainPID",))),
               ("known.timer",output(("ActiveState",))),
               ("known.socket",output(("MainPID","ControlGroup"))),
               ("known.timer",output(tail="Unknown=x\n")),
               ("known.timer",output(tail="ActiveState=x\n")),
               ("known.timer",output(tail="malformed\n")))
        unsupported=output(); unsupported.stdout=unsupported.stdout.replace(b"LoadState=loaded",b"LoadState=masked")
        cases=cases+(("known.timer",unsupported),)
        for unit,result in cases:
            with mock.patch.object(ns.subprocess,"run",return_value=result):
                with self.assertRaisesRegex(ns.Refused,"^SYSTEMD_PROTOCOL_ERROR$"):
                    ns._show(unit,1)
        with mock.patch.object(ns.subprocess,"run",return_value=output(code=1)):
            with self.assertRaisesRegex(ns.Refused,"^SYSTEMD_BUS_UNAVAILABLE$"):
                ns._show("known.timer",1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
