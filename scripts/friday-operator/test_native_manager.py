#!/usr/bin/env python3
"""SYNTHETIC manager buses; private real FS/kernel checks, never live units."""
import copy
import ctypes
import hashlib
import importlib.util
import os
import pwd
import subprocess
from pathlib import Path
import tempfile
import time
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("native_systemd_manager_tests", HERE / "native_systemd.py")
ns = importlib.util.module_from_spec(spec); spec.loader.exec_module(ns)
DIRECTORY = "/fixture/.config/systemd/user"
UNIT = "safe.timer"
LINK = "timers.target.wants/" + UNIT
PIN = DIRECTORY + "/safe.service.d/20-pins.conf"
SOURCE = "e" * 64


def row(kind, inode, **values):
    result = {"type": kind, "mode": 0o755 if kind == "directory" else 0o777 if kind == "symlink" else 0o644,
              "uid": 1001, "gid": 1001, "dev": 17, "ino": inode}
    result.update(values)
    return result


def ref(text, inode):
    raw = text.encode()
    return {"row": row("file", inode, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest()), "text": text}


def properties(name, enabled="disabled"):
    result = {key: "" for key in ns.PROPS}
    result.update(LoadState="loaded", ActiveState="inactive", SubState="dead", UnitFileState=enabled,
                  FragmentPath=DIRECTORY + "/" + name, InvocationID="1" * 32, Result="success")
    if name.endswith(".service"):
        result.update(MainPID="0", DropInPaths=PIN)
    return result


class UnitFilesFixture:
    def __init__(self, operation="EnableUnitFiles"):
        self.operation = operation
        self.unit_file = ref("[Unit]\nDescription=Private timer\n[Timer]\nUnit=safe.service\nOnActiveSec=600s\nPersistent=false\n[Install]\nWantedBy=timers.target\n", 11)
        other = ref("[Unit]\nDescription=Private other\n", 12)
        self.files = {"": row("directory", 1), UNIT: self.unit_file["row"],
                      "other.timer": other["row"], "timers.target.wants": row("directory", 2),
                      "timers.target.wants/other.timer": row("symlink", 3, target=DIRECTORY + "/other.timer")}
        if operation == "DisableUnitFiles": self.files[LINK] = row("symlink", 4, target=DIRECTORY + "/" + UNIT)
        self.before = properties(UNIT, "disabled" if operation == "EnableUnitFiles" else "enabled")
        # SYNTHETIC fixture follows the native manager receipt: the disk API
        # does not invalidate a loaded unit's cached UnitFileState.
        self.after = copy.deepcopy(self.before)
        self.afterfiles = copy.deepcopy(self.files)
        if operation == "EnableUnitFiles": self.afterfiles[LINK] = row("symlink", 999, target=DIRECTORY + "/" + UNIT)
        else: del self.afterfiles[LINK]
        self.policy = {"unit_install_dir": DIRECTORY, "unit_file": self.unit_file, "file_state": self.files}

    def proof(self):
        return {"schema": "friday-native-unit-files/v1", "operation": self.operation, "unit": UNIT,
                "result": "done", "properties": copy.deepcopy(self.after), "fileState": copy.deepcopy(self.afterfiles),
                "changes": [["symlink", DIRECTORY + "/" + LINK, DIRECTORY + "/" + UNIT]] if self.operation == "EnableUnitFiles"
                           else [["unlink", DIRECTORY + "/" + LINK, ""]],
                "fileChanges": [{"path": DIRECTORY + "/" + LINK,
                                 "before": copy.deepcopy(self.files.get(LINK, {"type": "ABSENT"})),
                                 "after": copy.deepcopy(self.afterfiles.get(LINK, {"type": "ABSENT"}))}],
                "carriesInstallInfo": True if self.operation == "EnableUnitFiles" else None,
                "signals": ["UnitFilesChanged"], "foreignJobs": [], "pid": 71, "startTicks": 81, "sourceSha256": SOURCE}

    def project(self, proof=None):
        return ns.project_unit_file_change(self.before, proof or self.proof(), unit=UNIT,
            operation=self.operation, source_sha256=SOURCE, **self.policy)


class ReloadFixture:
    def __init__(self):
        self.before = {UNIT: properties(UNIT), "safe.service": properties("safe.service", "static")}
        self.before[UNIT]["LastTriggerUSec"] = "Wed 2026-10-21 00:00:00 UTC"
        self.disk = {"manifest": "c" * 64, "config": "d" * 64}
        self.loaded = {"safe.service": {"manifest": "a" * 64, "config": "b" * 64}}
        unit = UnitFilesFixture().unit_file
        service = ref("[Unit]\nDescription=Private service\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n", 21)
        pins = ref("[Service]\n" + "".join("Environment=" + ns._PIN_KEYS[k] + "=" + self.disk[k] + "\n" for k in ns._PIN_KEYS), 22)
        self.unit_files = {DIRECTORY + "/" + UNIT: unit, DIRECTORY + "/safe.service": service, PIN: pins}
        self.policy = {"unit_install_dir": DIRECTORY, "unit_files": self.unit_files,
                       "pin_file": PIN, "loaded_pins": self.loaded, "disk_pins": self.disk}

    def disk_state(self, enabled):
        files = {"": row("directory", 1), "timers.target.wants": row("directory", 2),
                 "safe.service.d": row("directory", 23)}
        files.update({path[len(DIRECTORY) + 1:]: copy.deepcopy(ref["row"]) for path, ref in self.unit_files.items()})
        if enabled: files[LINK] = row("symlink", 999, target=DIRECTORY + "/" + UNIT)
        self.policy["file_state"] = files
        return self

    def after_properties(self):
        props = copy.deepcopy(self.before)
        if self.policy.get("file_state") is not None:
            props[UNIT]["UnitFileState"] = "enabled" if LINK in self.policy["file_state"] else "disabled"
            props["safe.service"]["UnitFileState"] = "static"
        return props

    def proof(self):
        proof = {"schema": "friday-native-manager-reload/v1", "operation": "Reload", "result": "done",
                "properties": self.after_properties(), "loadedPins": {"safe.service": copy.deepcopy(self.disk)},
                "files": {path: copy.deepcopy(item["row"]) for path, item in self.unit_files.items()},
                "fileChanges": [], "signals": [True, False], "foreignJobs": [],
                "pid": 71, "startTicks": 81, "sourceSha256": SOURCE}
        if self.policy.get("file_state") is not None: proof["fileState"] = copy.deepcopy(self.policy["file_state"])
        return proof

    def project(self, proof=None):
        return ns.project_manager_reload(self.before, proof or self.proof(), source_sha256=SOURCE, **self.policy)


class SyntheticManagerBus:
    """Explicit SYNTHETIC signals/state; no sd-bus connection or systemctl."""
    def __init__(self, fixture, *, signals=None, pre_events=(), jobs=(), delayed=False):
        self.fixture = fixture; self.signals = signals; self.pre_events = list(pre_events)
        self.job_rows = list(jobs); self.delayed = delayed
        self.order = []; self.pending = []; self.changed = False
    def subscribe(self, callback): self.job_sink = callback; self.order.append("jobs-match")
    def subscribe_manager(self, callback): self.manager_sink = callback; self.order.append("manager-match")
    def manager_subscribe(self): self.order.append("subscribe")
    def jobs(self): self.order.append("list-jobs"); return self.job_rows
    def _events(self, defaults):
        events = defaults if self.signals is None else self.signals
        if self.delayed: self.pending.extend(events)
        else:
            for member, value in events: self.manager_sink(member, value)
    def unit_files(self, operation, unit):
        self.order.append((operation, unit)); self.changed = True
        self._events([("UnitFilesChanged", None)])
        proof = self.fixture.proof(); return proof["carriesInstallInfo"], proof["changes"]
    def reload(self):
        self.order.append("Reload"); self.changed = True
        self._events([("Reloading", True), ("Reloading", False)])
    def drain(self):
        while self.pre_events:
            kind, event = self.pre_events.pop(0)
            (self.job_sink if kind == "job" else self.manager_sink)(*event)
    def process(self, _timeout):
        if self.pending:
            self.manager_sink(*self.pending.pop(0))
        else: time.sleep(.001)


class UnitFilesProjectorTests(unittest.TestCase):
    def test_approved_owner_group_modes_remain_exact_and_world_write_refuses(self):
        fixture=UnitFilesFixture()
        for rel,mode in [("",0o775),("timers.target.wants",0o775),(UNIT,0o664)]:
            fixture.files[rel]["mode"]=mode;fixture.afterfiles[rel]["mode"]=mode
        fixture.unit_file["row"]=fixture.files[UNIT]
        result=fixture.project()
        self.assertEqual(result["properties"]["UnitFileState"],fixture.before["UnitFileState"])
        forged=fixture.proof();forged["fileState"][""]["mode"]=0o755
        with self.assertRaises(ns.Refused):fixture.project(forged)
        fixture.files[""]["mode"]=0o777
        with self.assertRaises(ns.Refused):fixture.project()

    def test_enable_and_disable_are_exact_single_symlink_transitions(self):
        for operation in ("EnableUnitFiles", "DisableUnitFiles"):
            f = UnitFilesFixture(operation); got = f.project()
            self.assertEqual(got["properties"], f.after)
            self.assertEqual(tuple(got["properties"]), ns.PROPS)
            self.assertEqual(got["fileChanges"], f.proof()["fileChanges"])

    def test_all_twelve_cached_properties_including_install_state_cannot_change(self):
        f = UnitFilesFixture()
        for key in ns.PROPS:
            proof = f.proof(); proof["properties"][key] += "foreign"
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)

    def test_disk_api_accepts_stale_cache_but_requires_physical_link_transition(self):
        for operation in ("EnableUnitFiles", "DisableUnitFiles"):
            for cached in ("enabled", "disabled"):
                f = UnitFilesFixture(operation); f.before["UnitFileState"] = cached; f.after["UnitFileState"] = cached
                result = f.project()
                self.assertEqual(result["properties"], f.before)
                self.assertEqual(result["fileChanges"][0]["after"]["type"],
                                 "symlink" if operation == "EnableUnitFiles" else "ABSENT")
        f = UnitFilesFixture(); f.files[LINK] = row("symlink", 999, target=DIRECTORY + "/" + UNIT)
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_UNSUPPORTED$"): f.project()

    def test_native_cached_disabled_after_successful_enable_is_not_a_failure(self):
        f = UnitFilesFixture(); proof = f.proof()
        self.assertEqual(proof["properties"]["UnitFileState"], "disabled")
        self.assertEqual(proof["fileState"][LINK]["target"], DIRECTORY + "/" + UNIT)
        self.assertEqual(f.project(proof)["properties"], f.before)
        proof["properties"]["UnitFileState"] = "enabled"
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)

    def test_envelope_identity_and_extra_keys_refuse(self):
        f = UnitFilesFixture()
        for key, value in (("schema", "bad"), ("sourceSha256", "f" * 64), ("pid", True),
                           ("startTicks", 0), ("operation", "Reload"), ("result", "failed"),
                           ("foreignJobs", [[1]]), ("extra", 1)):
            proof = f.proof(); proof[key] = value
            with self.assertRaises(ns.Refused): f.project(proof)

    def test_native_changes_must_be_single_exact_path_and_target(self):
        f = UnitFilesFixture()
        for changes in ([], [["unlink", DIRECTORY + "/" + LINK, ""]],
                        [["symlink", "/foreign", DIRECTORY + "/" + UNIT]],
                        [["symlink", DIRECTORY + "/" + LINK, "/foreign"]], f.proof()["changes"] * 2):
            proof = f.proof(); proof["changes"] = changes
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_CHANGE_MISMATCH$"): f.project(proof)

    def test_foreign_added_deleted_or_changed_inventory_rows_refuse(self):
        f = UnitFilesFixture()
        for edit in (lambda rows: rows.update({"foreign": row("directory", 19)}),
                     lambda rows: rows.pop("other.timer"),
                     lambda rows: rows["timers.target.wants"].update(ino=999),
                     lambda rows: rows[""].update(mode=0o700),
                     lambda rows: rows["other.timer"].update(uid=0)):
            proof = f.proof(); edit(proof["fileState"])
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"): f.project(proof)

    def test_new_link_metadata_must_have_owned_unique_identity(self):
        f = UnitFilesFixture()
        for key, value in (("uid", 0), ("gid", 0), ("mode", 0o755), ("dev", 99),
                           ("ino", 1), ("ino", True), ("target", "../safe.timer")):
            proof = f.proof(); proof["fileState"][LINK][key] = value
            with self.assertRaises(ns.Refused): f.project(proof)

    def test_unbound_or_unreceipted_filesystem_delta_refuses(self):
        f = UnitFilesFixture()
        for key, value in (("fileChanges", []), ("signals", []),
                           ("signals", ["UnitFilesChanged"] * 2), ("carriesInstallInfo", False)):
            proof = f.proof(); proof[key] = value
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_CHANGE_MISMATCH$"): f.project(proof)

    def test_unsupported_install_alias_or_also_refuses_before_any_bus_call(self):
        for suffix in ("Also=foreign.timer\n", "Alias=alias.timer\n", "RequiredBy=other.target\n"):
            f = UnitFilesFixture(); f.unit_file.update(ref(f.unit_file["text"] + suffix, 11))
            f.files[UNIT] = f.unit_file["row"]
            bus = SyntheticManagerBus(f)
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_UNSUPPORTED$"):
                ns._unit_files_protocol(bus, f.operation, UNIT, f.before, f.policy, .02, None, None)
            self.assertEqual(bus.order, [])

    def test_empty_parent_new_parent_and_unknown_link_chains_refuse_early(self):
        for edit in (lambda f: f.files.pop("timers.target.wants"),
                     lambda f: f.files.pop("timers.target.wants/other.timer"),
                     lambda f: f.files.update({"other.target.wants": row("directory", 31),
                         "other.target.wants/" + UNIT: row("symlink", 32, target=DIRECTORY + "/" + UNIT)}),
                     lambda f: f.files.update({"alias.timer": row("symlink", 33, target=DIRECTORY + "/" + LINK)}),
                     lambda f: f.files.update({"unknown.timer": row("symlink", 34, target="/outside/unknown.timer")})):
            f = UnitFilesFixture(); edit(f); bus = SyntheticManagerBus(f)
            with self.assertRaises(ns.Refused):
                ns._unit_files_protocol(bus, f.operation, UNIT, f.before, f.policy, .02, None, None)
            self.assertFalse(bus.changed)

    def test_current_install_dropin_cannot_hide_behind_old_loaded_properties(self):
        for name in (UNIT + ".d", "timer.d"):
            f = UnitFilesFixture(); f.files[name] = row("directory", 39)
            bus = SyntheticManagerBus(f)
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_UNSUPPORTED$"):
                ns._unit_files_protocol(bus, f.operation, UNIT, f.before, f.policy, .02, None, None)
            self.assertFalse(bus.changed)

    def test_pure_projector_has_no_io_and_returns_independent_copy(self):
        f = UnitFilesFixture(); proof = f.proof()
        with mock.patch.object(ns.os, "open", side_effect=AssertionError("I/O")), \
             mock.patch.object(ns.subprocess, "run", side_effect=AssertionError("I/O")):
            result = f.project(proof)
        result["properties"]["LastTriggerUSec"] = "mutated"
        result["fileChanges"][0]["after"]["ino"] = 1
        self.assertNotEqual(proof["fileChanges"][0]["after"]["ino"], 1)
        self.assertEqual(f.before["LastTriggerUSec"], "")


class ReloadProjectorTests(unittest.TestCase):
    def test_only_pins_are_derived_from_approved_bytes_properties_are_preserved(self):
        f = ReloadFixture(); result = f.project()
        self.assertEqual(result["properties"], f.before)
        self.assertEqual(result["loadedPins"], {"safe.service": f.disk})
        self.assertNotEqual(result["loadedPins"], f.loaded)
        self.assertEqual(result["fileChanges"], [])

    def test_nonempty_stopped_activation_and_last_trigger_are_preserved(self):
        f = ReloadFixture(); self.assertEqual(f.project()["properties"][UNIT]["InvocationID"], "1" * 32)
        self.assertEqual(f.project()["properties"][UNIT]["LastTriggerUSec"], f.before[UNIT]["LastTriggerUSec"])

    def test_reload_refreshes_cached_install_state_from_approved_full_disk_image(self):
        for enabled in (True, False):
            f = ReloadFixture().disk_state(enabled)
            f.before[UNIT]["UnitFileState"] = "disabled" if enabled else "enabled"
            f.before["safe.service"]["UnitFileState"] = "disabled"
            projected = f.project()["properties"]
            self.assertEqual(projected[UNIT]["UnitFileState"], "enabled" if enabled else "disabled")
            self.assertEqual(projected["safe.service"]["UnitFileState"], "static")
            for name in f.before:
                for key in ns.PROPS:
                    if key != "UnitFileState": self.assertEqual(projected[name][key], f.before[name][key])

    def test_legacy_reload_without_disk_inventory_cannot_adopt_install_refresh(self):
        f = ReloadFixture(); proof = f.proof(); proof["properties"][UNIT]["UnitFileState"] = "enabled"
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)
        f.policy["file_state"] = None
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)

    def test_reload_disk_inventory_is_required_in_proof_and_stays_exact(self):
        f = ReloadFixture().disk_state(True)
        proof = f.proof(); proof.pop("fileState")
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROTOCOL_ERROR$"): f.project(proof)
        for edit in (lambda rows: rows.update({"foreign": row("directory", 41)}),
                     lambda rows: rows.pop(LINK),
                     lambda rows: rows[""].update(mode=0o700),
                     lambda rows: rows[LINK].update(ino=42),
                     lambda rows: rows[LINK].update(target="/foreign")):
            proof = f.proof(); edit(proof["fileState"])
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"): f.project(proof)

    def test_unsupported_reload_disk_alias_or_missing_reference_refuses_before_call(self):
        for edit in (lambda rows: rows.pop("safe.service"),
                     lambda rows: rows[LINK].update(target="../safe.timer"),
                     lambda rows: rows.update({"other.target.wants": row("directory", 41),
                         "other.target.wants/" + UNIT: row("symlink", 42, target=DIRECTORY + "/" + UNIT)}),
                     lambda rows: rows.update({"alias.service": row("symlink", 42, target=DIRECTORY + "/safe.service")}),
                     lambda rows: rows.update({"outside.timer": row("symlink", 43, target="/foreign/other.timer")})):
            f = ReloadFixture().disk_state(True); edit(f.policy["file_state"])
            bus = SyntheticManagerBus(f)
            with self.assertRaises(ns.Refused):
                ns._reload_protocol(bus, f.before, f.policy, .02, None, None, None,
                                    inventory=lambda _d: copy.deepcopy(f.policy["file_state"]))
            self.assertFalse(bus.changed)

    def test_reload_disk_projector_does_not_adopt_unrelated_property_changes(self):
        f = ReloadFixture().disk_state(True)
        for key in ns.PROPS:
            if key == "UnitFileState": continue
            proof = f.proof(); proof["properties"][UNIT][key] += "foreign"
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)

    def test_reload_disk_snapshot_keeps_approved_group_modes(self):
        f = ReloadFixture().disk_state(True)
        f.policy["file_state"][""]["mode"] = 0o775
        f.policy["file_state"]["timers.target.wants"]["mode"] = 0o775
        for path, item in f.unit_files.items():
            item["row"]["mode"] = 0o664
            f.policy["file_state"][path[len(DIRECTORY) + 1:]]["mode"] = 0o664
        self.assertEqual(f.project()["properties"][UNIT]["UnitFileState"], "enabled")

    def test_every_unexplained_property_change_refuses(self):
        f = ReloadFixture()
        for name in f.before:
            for key in ns.PROPS:
                proof = f.proof(); proof["properties"][name][key] += "foreign"
                with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_STATE_MISMATCH$"): f.project(proof)

    def test_wrong_pins_metadata_or_extra_source_refuses(self):
        f = ReloadFixture()
        proof = f.proof(); proof["loadedPins"]["safe.service"]["config"] = "f" * 64
        with self.assertRaises(ns.Refused): f.project(proof)
        proof = f.proof(); proof["files"][PIN]["ino"] += 1
        with self.assertRaises(ns.Refused): f.project(proof)
        f.unit_files[DIRECTORY + "/unapproved"] = ref("bad", 33)
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"): f.project()

    def test_active_missing_new_or_scheduled_unit_refuses_before_reload(self):
        for key, value in (("ActiveState", "active"), ("LoadState", "not-found"),
                           ("NextElapseUSecRealtime", "scheduled"), ("DropInPaths", PIN), ("InvocationID", "bad")):
            f = ReloadFixture(); f.before[UNIT][key] = value
            bus = SyntheticManagerBus(f)
            with self.assertRaises(ns.Refused): ns._reload_protocol(bus, f.before, f.policy, .02, None, None, None)
            self.assertFalse(bus.changed)

    def test_unknown_directives_persistence_and_pin_overrides_refuse_before_reload(self):
        for text in ("[Unit]\nDescription=private\nRequires=foreign.service\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n",
                     "[Unit]\nDescription=private\n[Service]\nType=simple\nExecStart=/usr/bin/true\n",
                     "[Unit]\nDescription=private\n[Service]\nType=oneshot\nEnvironment=PODCAST_VM_CONFIG_SHA256=" + "a" * 64 + "\nExecStart=/usr/bin/true\n"):
            f = ReloadFixture(); f.unit_files[DIRECTORY + "/safe.service"] = ref(text, 21)
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"): f.project()
        f = ReloadFixture(); f.unit_files[DIRECTORY + "/" + UNIT] = ref(
            f.unit_files[DIRECTORY + "/" + UNIT]["text"].replace("Persistent=false", "Persistent=true"), 11)
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"): f.project()

    def test_reload_cannot_add_unknown_timer_target_or_load_unapproved_fragment(self):
        f = ReloadFixture(); f.unit_files[DIRECTORY + "/" + UNIT] = ref(
            f.unit_files[DIRECTORY + "/" + UNIT]["text"].replace("Unit=safe.service", "Unit=foreign.service"), 11)
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"): f.project()
        f = ReloadFixture(); f.before[UNIT]["FragmentPath"] = DIRECTORY + "/foreign.timer"
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"): f.project()

    def test_signal_order_duplicates_nonbooleans_and_job_failure_refuse(self):
        f = ReloadFixture()
        for value in ([], [False], [True], [False, True], [True, False, True], [1, 0]):
            proof = f.proof(); proof["signals"] = value
            with self.assertRaises(ns.Refused): f.project(proof)

    def test_pure_reload_has_no_io_and_cannot_alias_before_or_pins(self):
        f = ReloadFixture(); proof = f.proof()
        with mock.patch.object(ns.os, "open", side_effect=AssertionError("I/O")), \
             mock.patch.object(ns.subprocess, "run", side_effect=AssertionError("I/O")):
            result = f.project(proof)
        result["properties"][UNIT]["LastTriggerUSec"] = "mutated"
        result["loadedPins"]["safe.service"]["manifest"] = "f" * 64
        self.assertEqual(proof["properties"], f.before)
        self.assertEqual(f.disk["manifest"], "c" * 64)


class ManagerProtocolTests(unittest.TestCase):
    def unit_protocol(self, bus, show=None, files=None, timeout=.02):
        f = bus.fixture
        return ns._unit_files_protocol(bus, f.operation, UNIT, f.before, f.policy, timeout,
            show or (lambda *_a: copy.deepcopy(f.after if bus.changed else f.before)),
            files or (lambda *_a: copy.deepcopy(f.afterfiles if bus.changed else f.files)))

    def reload_protocol(self, bus, show=None, environment=None, files=None, timeout=.02, inventory=None):
        f = bus.fixture
        return ns._reload_protocol(bus, f.before, f.policy, timeout,
            show or (lambda name, _t: copy.deepcopy(f.after_properties()[name] if bus.changed else f.before[name])),
            environment or (lambda name, _t: copy.deepcopy(f.disk if bus.changed else f.loaded[name])),
            files or (lambda *_a: {p: copy.deepcopy(r["row"]) for p, r in f.unit_files.items()}),
            inventory=inventory or (lambda _d: copy.deepcopy(f.policy.get("file_state"))))

    def test_unit_subscription_precedes_single_fixed_call(self):
        for operation in ("EnableUnitFiles", "DisableUnitFiles"):
            bus = SyntheticManagerBus(UnitFilesFixture(operation))
            proof = self.unit_protocol(bus)
            self.assertEqual(bus.order[:3], ["jobs-match", "manager-match", "subscribe"])
            self.assertEqual(sum(x == (operation, UNIT) for x in bus.order), 1)
            self.assertEqual(proof["signals"], ["UnitFilesChanged"])

    def test_reload_pairs_can_arrive_during_call_or_later(self):
        for delayed in (False, True):
            bus = SyntheticManagerBus(ReloadFixture(), delayed=delayed)
            result = self.reload_protocol(bus)
            self.assertEqual(result["signals"], [True, False])
            self.assertEqual(bus.order.count("Reload"), 1)

    def test_reload_protocol_binds_complete_inventory_and_refreshes_only_after_reload(self):
        for enabled in (False, True):
            f = ReloadFixture().disk_state(enabled)
            f.before[UNIT]["UnitFileState"] = "disabled" if enabled else "enabled"
            bus = SyntheticManagerBus(f); result = self.reload_protocol(bus)
            self.assertEqual(result["properties"], f.after_properties())
            self.assertEqual(result["fileState"], f.policy["file_state"])
            result.update(schema="friday-native-manager-reload/v1", operation="Reload", pid=71, startTicks=81, sourceSha256=SOURCE)
            self.assertEqual(f.project(result)["properties"], f.after_properties())

    def test_reload_inventory_drift_is_not_adopted_during_preflight_or_after_call(self):
        f = ReloadFixture().disk_state(True); bus = SyntheticManagerBus(f)
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"):
            self.reload_protocol(bus, inventory=lambda _d: {})
        self.assertFalse(bus.changed)
        f = ReloadFixture().disk_state(True); bus = SyntheticManagerBus(f); samples = [0]
        def inventory(_d):
            rows = copy.deepcopy(f.policy["file_state"])
            if bus.changed:
                samples[0] += 1
                if samples[0] == 2: rows["foreign"] = row("directory", 49)
            return rows
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROPERTIES_CHANGED$"):
            self.reload_protocol(bus, inventory=inventory)

    def test_preexisting_job_or_reload_signal_refuses_before_mutation(self):
        job = [9, UNIT, "start", "running", "/org/freedesktop/systemd1/job/9", "/org/freedesktop/systemd1/unit/safe_2etimer"]
        for bus in (SyntheticManagerBus(UnitFilesFixture(), jobs=[job]),
                    SyntheticManagerBus(UnitFilesFixture(), pre_events=[("manager", ("Reloading", True))]),
                    SyntheticManagerBus(UnitFilesFixture(), pre_events=[("job", ("JobNew", 9, job[4], UNIT, None))])):
            with self.assertRaises(ns.Refused): self.unit_protocol(bus)
            self.assertFalse(bus.changed)

    def test_no_completion_has_bounded_timeout(self):
        for fixture, protocol in ((UnitFilesFixture(), self.unit_protocol), (ReloadFixture(), self.reload_protocol)):
            bus = SyntheticManagerBus(fixture, signals=[])
            started = time.monotonic()
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_MANAGER_TIMEOUT$"): protocol(bus, timeout=.005)
            self.assertLess(time.monotonic() - started, .1)

    def test_foreign_manager_events_refuse(self):
        for events in ([('Reloading', True)], [('UnitFilesChanged', None)] * 2):
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_MANAGER_CONFLICT$"):
                self.unit_protocol(SyntheticManagerBus(UnitFilesFixture(), signals=events))
        for events in ([('Reloading', False)], [('Reloading', True)] * 2,
                       [('Reloading', True), ('UnitFilesChanged', None), ('Reloading', False)]):
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_MANAGER_CONFLICT$"):
                self.reload_protocol(SyntheticManagerBus(ReloadFixture(), signals=events))

    def test_before_drift_refuses_without_mutation(self):
        bus = SyntheticManagerBus(UnitFilesFixture())
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"):
            self.unit_protocol(bus, files=lambda _p: {})
        self.assertFalse(bus.changed)
        bus = SyntheticManagerBus(ReloadFixture())
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"):
            self.reload_protocol(bus, environment=lambda *_a: {"manifest": "f" * 64, "config": "b" * 64})
        self.assertFalse(bus.changed)

    def test_post_property_or_metadata_instability_refuses(self):
        bus = SyntheticManagerBus(UnitFilesFixture()); calls = [0]
        def files(_p):
            if not bus.changed: return copy.deepcopy(bus.fixture.files)
            calls[0] += 1; rows = copy.deepcopy(bus.fixture.afterfiles)
            if calls[0] > 1: rows["other.timer"]["ino"] += 1
            return rows
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROPERTIES_CHANGED$"): self.unit_protocol(bus, files=files)

    def test_foreign_same_unit_job_after_call_refuses_without_cleanup(self):
        bus = SyntheticManagerBus(UnitFilesFixture())
        original = bus.unit_files
        def call(op, unit):
            result = original(op, unit)
            bus.job_sink("JobNew", 99, "/org/freedesktop/systemd1/job/99", UNIT, None)
            return result
        bus.unit_files = call
        with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_JOB_CONFLICT$"): self.unit_protocol(bus)
        self.assertTrue(bus.changed)


class NativeFilesystemAndWireTests(unittest.TestCase):
    def test_real_private_inventory_is_fd_relative_and_preserves_symlink_rows(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root); (path / "timers.target.wants").mkdir()
            (path / "safe.timer").write_text("private bytes\n")
            os.symlink(str(path / "safe.timer"), path / "timers.target.wants/safe.timer")
            got = ns._manager_inventory(root)
            self.assertEqual(got[""]["ino"], path.stat().st_ino)
            self.assertEqual(got["safe.timer"]["sha256"], hashlib.sha256(b"private bytes\n").hexdigest())
            self.assertEqual(got[LINK]["target"], str(path / "safe.timer"))
            self.assertEqual(got[LINK]["mode"], 0o777)

    def test_private_file_descriptor_reads_exact_bytes_and_full_identity(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "private.conf"; path.write_text("private\n")
            item = {"row": ns._manager_inventory(root)["private.conf"], "text": "private\n"}
            self.assertEqual(ns._manager_file_rows({str(path): item}), {str(path): item["row"]})
            path.write_text("foreign\n")
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_FILES_CHANGED$"):
                ns._manager_file_rows({str(path): item})

    def test_private_parent_symlink_is_never_followed(self):
        with tempfile.TemporaryDirectory() as root:
            real = Path(root) / "real"; real.mkdir()
            os.symlink(str(real), Path(root) / "alias")
            with self.assertRaises(OSError): ns._manager_inventory(str(Path(root) / "alias"))

    def test_wire_calls_use_singleton_array_runtime_false_force_false(self):
        bus = ns._ManagerBus.__new__(ns._ManagerBus); calls = []
        class Lib:
            def sd_bus_message_read(self, _reply, signature, pointer):
                self.signature = signature; pointer._obj.value = 1; return 1
            def sd_bus_message_unref(self, _reply): return None
        bus.lib = Lib(); bus.callback_error = None
        def call(*args): calls.append(args); return ctypes.c_void_p(1)
        bus._call = call; bus._array = lambda _reply, signature: [signature]
        self.assertEqual(bus.unit_files("EnableUnitFiles", UNIT), (True, [b"sss"]))
        self.assertEqual(calls[0][:2], ("EnableUnitFiles", "asbb"))
        self.assertEqual([x.value if hasattr(x, "value") else x for x in calls[0][2:]], [1, UNIT, 0, 0])
        self.assertEqual(bus.unit_files("DisableUnitFiles", UNIT), (None, [b"sss"]))
        self.assertEqual(calls[1][:2], ("DisableUnitFiles", "asb"))
        self.assertEqual([x.value if hasattr(x, "value") else x for x in calls[1][2:]], [1, UNIT, 0])
        with self.assertRaisesRegex(ns.Refused, "^BAD_OPERATION$"): bus.unit_files("Arbitrary", UNIT)

    def test_wire_native_changes_and_job_arrays_decode_exact_structures(self):
        for signature, values in ((b"sss", [["symlink", DIRECTORY + "/" + LINK, DIRECTORY + "/" + UNIT]]),
                                  (b"usssoo", [[9, UNIT, "start", "running", "/org/freedesktop/systemd1/job/9", "/org/freedesktop/systemd1/unit/safe_2etimer"]])):
            class Lib:
                def __init__(self): self.index = 0; self.containers = []
                def sd_bus_message_enter_container(self, _reply, kind, contents):
                    self.containers.append((kind, contents))
                    return 1 if kind == b"a" or self.index < len(values) else 0
                def sd_bus_message_read(self, _reply, sig, *pointers):
                    self.assert_signature = sig
                    for pointer, value in zip(pointers, values[self.index]):
                        pointer._obj.value = value if type(value) is int else value.encode()
                    self.index += 1; return 1
                def sd_bus_message_exit_container(self, _reply): return 0
                def sd_bus_message_at_end(self, _reply, complete): return 1
            bus = ns._ManagerBus.__new__(ns._ManagerBus); bus.lib = Lib()
            self.assertEqual(bus._array(ctypes.c_void_p(1), signature), values)
            self.assertEqual(bus.lib.containers[0], (b"a", b"(" + signature + b")"))
            self.assertEqual(bus.lib.assert_signature, signature)

    def test_wire_reload_and_unit_file_signal_signatures_are_fixed(self):
        class Lib:
            def __init__(self): self.matches = []; self.reads = []
            def sd_bus_add_match(self, _bus, slot, rule, callback, _data):
                slot._obj.value = len(self.matches) + 1; self.matches.append((rule, callback)); return 0
            def sd_bus_message_read(self, _message, signature, *pointers):
                self.reads.append(signature); pointers[0]._obj.value = 1; return 1
            def sd_bus_message_at_end(self, _message, complete): return 1
        bus = ns._ManagerBus.__new__(ns._ManagerBus); bus.lib = Lib(); bus.bus = ctypes.c_void_p(1)
        bus._handler_type = lambda callback: callback
        bus.slots = []; bus.callbacks = []; bus.callback_error = None
        seen = []; bus.subscribe_manager(lambda *event: seen.append(event))
        for rule, callback in bus.lib.matches:
            self.assertIn(b"sender='org.freedesktop.systemd1'", rule)
            self.assertEqual(callback(1, None, None), 0)
        self.assertEqual(bus.lib.reads, [b"b"])
        self.assertEqual(seen, [("Reloading", True), ("UnitFilesChanged", None)])

    def test_unit_validation_uses_fixed_readonly_analyzer_without_generators(self):
        f = ReloadFixture()
        class Reply: returncode = 0
        with mock.patch.object(ns, "_manager_file_rows") as files, \
             mock.patch.object(ns, "_manager_inventory", return_value={}), \
             mock.patch.object(ns.subprocess, "run", return_value=Reply()) as run:
            ns._verify_unit_files(f.before, f.policy, 2)
            self.assertEqual(files.call_count, 2)
            self.assertEqual(run.call_args.args[0], ["/usr/bin/systemd-analyze", "--user", "--generators=no", "--man=no", "verify",
                                                  DIRECTORY + "/safe.service", DIRECTORY + "/safe.timer"])

    def test_disk_only_new_dropin_refuses_before_reload_validation_command(self):
        f = ReloadFixture()
        inventory = {"timer.d": row("directory", 41), "timer.d/hidden.conf": ref("[Install]\nAlso=foreign.service\n", 42)["row"]}
        with mock.patch.object(ns, "_manager_inventory", return_value=inventory), \
             mock.patch.object(ns.subprocess, "run", side_effect=AssertionError("command")):
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"):
                ns._verify_unit_files(f.before, f.policy, 2)

    def test_environment_requires_one_native_value_for_each_pin(self):
        values = ["PODCAST_VM_MANIFEST_SHA256=" + "a" * 64,
                  "PODCAST_VM_CONFIG_SHA256=" + "b" * 64]
        calls = []
        class Bus:
            def manager_owner(self): return ":1.9"
            def list_units(self): return []
            def list_unit_files(self): return []
            def get_unit(self, name): return ns._load_object_path(name)
            def get_property(self, path, interface, prop, signature):
                calls.append((path, interface, prop, signature))
                native = {**properties("safe.service"), "MainPID": 0,
                          "DropInPaths": [], "InvocationID": b"", "Environment": values}
                return native[prop]
            def close(self): pass
        with mock.patch.object(ns, "_ObserverBus", side_effect=lambda _timeout: Bus()), \
             mock.patch.object(ns.subprocess, "run", side_effect=AssertionError("external reader")):
            self.assertEqual(ns._environment("safe.service", 1), {"manifest": "a" * 64, "config": "b" * 64})
            self.assertIn((ns._load_object_path("safe.service"),
                           "org.freedesktop.systemd1.Service", "Environment", "as"), calls)
            values.append("PODCAST_VM_CONFIG_SHA256=" + "b" * 64)
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROTOCOL_ERROR$"): ns._environment("safe.service", 1)
            values[:] = ["PODCAST_VM_MANIFEST_SHA256=" + "a" * 64]
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROTOCOL_ERROR$"): ns._environment("safe.service", 1)
            values.append("PODCAST_VM_CONFIG_SHA256=not-a-sha")
            with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_PROTOCOL_ERROR$"): ns._environment("safe.service", 1)

    def test_invalid_reload_policy_is_rejected_before_process_spawn(self):
        account = pwd.getpwuid(os.geteuid())
        if account.pw_uid == 0: account = next(p for p in pwd.getpwall() if p.pw_uid > 0 and p.pw_gid > 0)
        with tempfile.TemporaryDirectory() as home:
            os.chown(home, account.pw_uid, account.pw_gid)
            fixture = ReloadFixture(); fixture.before[UNIT]["LoadState"] = "not-found"
            owner = {"name": account.pw_name, "uid": account.pw_uid, "gid": account.pw_gid}
            with mock.patch.object(ns.subprocess, "Popen", side_effect=AssertionError("spawn")):
                with self.assertRaisesRegex(ns.Refused, "^SYSTEMD_RELOAD_UNSUPPORTED$"):
                    ns.run_manager_reload(owner, home, fixture.before, **fixture.policy)


class DeadlineAndSealedParentTests(unittest.TestCase):
    def test_deadline_must_be_finite_number_and_expired_authority_refuses(self):
        for value in (True, "deadline", float("nan"), float("inf"), 0, -1):
            with self.assertRaisesRegex(ns.Refused, "^BAD_TIMEOUT$"): ns._deadline_check(value)
        with self.assertRaisesRegex(ns.Refused, "^AUTHORITY_EXPIRED$"):
            ns._deadline_check(time.monotonic() - 1)

    def test_timer_checks_deadline_after_subscription_before_native_call(self):
        class Bus:
            def subscribe(self, _sink): self.subscribed = True
            def manager_subscribe(self): self.manager_subscribed = True
            def call(self, *_args): raise AssertionError("mutation")
        bus = Bus(); before = properties(UNIT)
        with self.assertRaisesRegex(ns.Refused, "^AUTHORITY_EXPIRED$"):
            ns._protocol(bus, "StartUnit", UNIT, before, 1, None, deadline_monotonic=time.monotonic() - 1)
        self.assertTrue(bus.subscribed and bus.manager_subscribed)

    def test_manager_expiration_during_preflight_never_calls_mutation(self):
        for f in (UnitFilesFixture(), ReloadFixture()):
            bus = SyntheticManagerBus(f); now = [10.0]; calls = [0]
            def files(_value):
                calls[0] += 1
                if calls[0] == 2: now[0] = 20.0
                if isinstance(f, UnitFilesFixture): return copy.deepcopy(f.files)
                return {p: copy.deepcopy(r["row"]) for p, r in f.unit_files.items()}
            with mock.patch.object(ns.time, "monotonic", side_effect=lambda: now[0]):
                with self.assertRaisesRegex(ns.Refused, "^AUTHORITY_EXPIRED$"):
                    if isinstance(f, UnitFilesFixture):
                        ns._unit_files_protocol(bus, f.operation, UNIT, f.before, f.policy, 30,
                            lambda *_a: copy.deepcopy(f.before), files, deadline_monotonic=15.0)
                    else:
                        ns._reload_protocol(bus, f.before, f.policy, 30, lambda u, _t: copy.deepcopy(f.before[u]),
                            lambda u, _t: copy.deepcopy(f.loaded[u]), files, deadline_monotonic=15.0)
            self.assertFalse(bus.changed)

    def synthetic_parent(self, mutate=None, timeout=False):
        """SYNTHETIC Popen only; real memfd seals and /proc ticks, no live bus."""
        f = UnitFilesFixture(); raw_source = (HERE / "native_systemd.py").read_bytes()
        source_sha = hashlib.sha256(raw_source).hexdigest()
        payload = {"owner": {"name": "synthetic", "uid": 1001, "gid": 1001}, "home": "/fixture",
                   "operation": f.operation, "unit": UNIT, "before": f.before, "timeout": .05,
                   "deadline": None, "policy": f.policy}
        proof = f.proof(); proof.update(pid=os.getpid(), sourceSha256=source_sha)
        proof["startTicks"] = ns._start_ticks(Path("/proc/self/stat").read_bytes())
        if mutate is not None: mutate(proof)
        captures = {}
        class Process:
            pid = os.getpid(); returncode = 0
            def communicate(self, incoming, timeout=None):
                captures["payload"] = ns._strict_load(incoming)
                if timeout is not None and timeout < .05: raise AssertionError("unbounded timeout")
                if captures.get("timeout"): raise subprocess.TimeoutExpired("synthetic", timeout)
                return ns.json.dumps(proof).encode(), None
            def wait(self): return self.returncode
        def spawn(argv, **kwargs):
            import fcntl
            fd = kwargs["pass_fds"][0]
            mask = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
            self.assertEqual(fcntl.fcntl(fd, fcntl.F_GET_SEALS) & mask, mask)
            self.assertEqual(os.pread(fd, len(raw_source), 0), raw_source)
            self.assertEqual(argv, ["/usr/bin/python3", "-I", "-B", "/proc/self/fd/%d" % fd, "--sealed-manager-child", source_sha])
            self.assertEqual(kwargs["env"]["DBUS_SESSION_BUS_ADDRESS"], "unix:path=/run/user/1001/bus")
            self.assertNotIn("PYTHONPATH", kwargs["env"])
            self.assertTrue(kwargs["start_new_session"])
            captures["timeout"] = timeout
            return Process()
        with mock.patch.object(ns, "_validate_manager_payload"), \
             mock.patch.object(ns, "_source_bytes", return_value=raw_source), \
             mock.patch.object(ns.os, "getuid", return_value=0), \
             mock.patch.object(ns.os, "geteuid", return_value=0), \
             mock.patch.object(ns.subprocess, "Popen", side_effect=spawn), \
             mock.patch.object(ns, "_kill_manager_group") as kill:
            if mutate or timeout:
                with self.assertRaises(ns.Refused): ns._run_manager(payload)
                self.assertGreaterEqual(kill.call_count, 1)
            else:
                self.assertEqual(ns._run_manager(payload), proof)
                kill.assert_not_called()
        self.assertEqual(captures["payload"], payload)

    def test_sealed_parent_binds_source_real_proc_ticks_minimal_environment(self):
        self.synthetic_parent()

    def test_parent_rejects_spoofed_child_identity_and_kills_failed_process_group(self):
        for mutate in (lambda proof: proof.update(pid=os.getpid() + 1),
                       lambda proof: proof.update(startTicks=proof["startTicks"] + 1),
                       lambda proof: proof.update(sourceSha256="f" * 64),
                       lambda proof: proof["properties"].update(LastTriggerUSec="foreign")):
            self.synthetic_parent(mutate=mutate)

    def test_parent_timeout_kills_its_process_group(self):
        self.synthetic_parent(timeout=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
