"""Closed, privilege-separated systemd timer and manager helpers.

libsystemd is a root-owned operating-system dependency.  This module deliberately
uses no Python package, shell, busctl, caller-selected program, or module loader.
"""
import ctypes
import hashlib
import json
import os
import pwd
import re
import signal
import shlex
import stat
import subprocess
import sys
import time

PROPS = ("LoadState", "ActiveState", "SubState", "UnitFileState", "MainPID",
         "ControlGroup", "FragmentPath", "DropInPaths", "InvocationID", "Result",
         "LastTriggerUSec", "NextElapseUSecRealtime")
_UNIT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.@:-]{0,127}\.timer\Z")
_JOB = re.compile(r"/org/freedesktop/systemd1/job/([1-9][0-9]*)\Z")
_SHA256 = re.compile(r"[0-9a-f]{64}\Z")
_INVOCATION = re.compile(r"[0-9a-f]{32}\Z")
_MANAGED_UNIT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.@:-]{0,127}\.(?:timer|service)\Z")
_PIN_KEYS = {"manifest": "PODCAST_VM_MANIFEST_SHA256", "config": "PODCAST_VM_CONFIG_SHA256"}
_MAX_MANAGER_INPUT = 2 * 1048576
_MAX_INPUT = 16384
_ERRORS = {"BAD_INPUT", "BAD_OWNER", "BAD_HOME", "BAD_OPERATION", "BAD_UNIT",
           "BAD_BEFORE", "BAD_TIMEOUT", "PRIVILEGE_FAILURE", "CHILD_FAILURE",
           "CHILD_TIMEOUT", "SYSTEMD_LIBRARY_UNAVAILABLE", "SYSTEMD_BUS_UNAVAILABLE",
           "SYSTEMD_PROTOCOL_ERROR", "SYSTEMD_JOB_CONFLICT", "SYSTEMD_JOB_FAILED",
           "SYSTEMD_JOB_TIMEOUT", "SYSTEMD_PROPERTIES_CHANGED", "SYSTEMD_STATE_MISMATCH"}
_ERRORS.update({"SYSTEMD_FILES_CHANGED", "SYSTEMD_FILES_UNSUPPORTED", "SYSTEMD_CHANGE_MISMATCH",
                "SYSTEMD_MANAGER_CONFLICT", "SYSTEMD_MANAGER_TIMEOUT", "SYSTEMD_RELOAD_UNSUPPORTED",
                "AUTHORITY_EXPIRED"})
_ERRORS.update({"SYSTEMD_OBSERVER_INVALID", "SYSTEMD_OWNER_CHANGED", "UNIT_NOT_LOADED"})


class Refused(RuntimeError):
    pass


def _fail(code):
    if code not in _ERRORS:
        code = "SYSTEMD_PROTOCOL_ERROR"
    raise Refused(code)


def _deadline_check(deadline):
    if deadline is None: return
    if type(deadline) not in (int, float) or not 0 < deadline < 1e100:
        _fail("BAD_TIMEOUT")
    if time.monotonic() >= deadline: _fail("AUTHORITY_EXPIRED")


def _strict_load(raw):
    def hook(pairs):
        out = {}
        for key, value in pairs:
            if key in out:
                _fail("BAD_INPUT")
            out[key] = value
        return out
    try:
        return json.loads(raw, object_pairs_hook=hook,
                          parse_constant=lambda _x: _fail("BAD_INPUT"))
    except Refused:
        raise
    except Exception:
        _fail("BAD_INPUT")


def _validate(owner, home, operation, unit, before, timeout_sec):
    if (type(owner) is not dict or set(owner) != {"name", "uid", "gid"} or
            type(owner["name"]) is not str or not owner["name"] or
            type(owner["uid"]) is not int or type(owner["gid"]) is not int or
            owner["uid"] <= 0 or owner["gid"] <= 0):
        _fail("BAD_OWNER")
    try:
        pw = pwd.getpwnam(owner["name"])
    except (KeyError, OSError):
        _fail("BAD_OWNER")
    if pw.pw_uid != owner["uid"] or pw.pw_gid != owner["gid"]:
        _fail("BAD_OWNER")
    if type(home) is not str or not home.startswith("/") or os.path.realpath(home) != home:
        _fail("BAD_HOME")
    try:
        st = os.stat(home, follow_symlinks=False)
    except OSError:
        _fail("BAD_HOME")
    if not os.path.isdir(home) or st.st_uid != owner["uid"]:
        _fail("BAD_HOME")
    if operation not in ("StartUnit", "StopUnit"):
        _fail("BAD_OPERATION")
    if type(unit) is not str or not _UNIT.fullmatch(unit) or not unit.isascii():
        _fail("BAD_UNIT")
    if type(before) is not dict or set(before) != set(PROPS) or any(type(v) is not str for v in before.values()):
        _fail("BAD_BEFORE")
    if type(timeout_sec) not in (int, float) or isinstance(timeout_sec, bool) or not (0.05 <= timeout_sec <= 120):
        _fail("BAD_TIMEOUT")


def project_timer_activation(before, proof, *, unit, operation, source_sha256):
    """Verify one sealed helper proof and project its twelve properties.

    This deliberately has no collector or I/O seam.  The helper observation is
    evidence for only the closed activation transition below, not authority to
    replace an expected properties mapping wholesale.
    """
    proof_keys = {"schema", "operation", "unit", "jobPath", "jobId", "result",
                  "properties", "pid", "startTicks", "sourceSha256", "foreignJobs"}
    if (type(before) is not dict or set(before) != set(PROPS) or
            any(type(value) is not str for value in before.values())):
        _fail("BAD_BEFORE")
    if operation not in ("StartUnit", "StopUnit"):
        _fail("BAD_OPERATION")
    if type(unit) is not str or not unit.isascii() or not _UNIT.fullmatch(unit):
        _fail("BAD_UNIT")
    if type(source_sha256) is not str or not _SHA256.fullmatch(source_sha256):
        _fail("SYSTEMD_PROTOCOL_ERROR")
    if type(proof) is not dict or set(proof) != proof_keys:
        _fail("SYSTEMD_PROTOCOL_ERROR")
    path_match = _JOB.fullmatch(proof["jobPath"]) if type(proof["jobPath"]) is str else None
    if (proof["schema"] != "friday-native-systemd-job/v1" or
            proof["operation"] != operation or proof["unit"] != unit or
            proof["sourceSha256"] != source_sha256 or proof["result"] != "done" or
            type(proof["jobId"]) is not int or isinstance(proof["jobId"], bool) or
            proof["jobId"] <= 0 or path_match is None or
            int(path_match.group(1)) != proof["jobId"] or
            type(proof["pid"]) is not int or isinstance(proof["pid"], bool) or proof["pid"] <= 0 or
            type(proof["startTicks"]) is not int or isinstance(proof["startTicks"], bool) or
            proof["startTicks"] <= 0 or type(proof["foreignJobs"]) is not list or
            proof["foreignJobs"]):
        _fail("SYSTEMD_PROTOCOL_ERROR")
    observed = proof["properties"]
    if (type(observed) is not dict or set(observed) != set(PROPS) or
            any(type(value) is not str for value in observed.values())):
        _fail("SYSTEMD_PROTOCOL_ERROR")

    # A loaded timer has no process/cgroup properties.  All configuration and
    # non-causal result/trigger properties are immutable across this job.
    if (before["LoadState"] != "loaded" or observed["LoadState"] != "loaded" or
            before["MainPID"] != "" or observed["MainPID"] != "" or
            before["ControlGroup"] != "" or observed["ControlGroup"] != ""):
        _fail("SYSTEMD_STATE_MISMATCH")
    for key in ("LoadState", "UnitFileState", "FragmentPath", "DropInPaths",
                "MainPID", "ControlGroup", "Result", "LastTriggerUSec"):
        if observed[key] != before[key]:
            _fail("SYSTEMD_STATE_MISMATCH")

    projected = {key: before[key] for key in PROPS}
    if operation == "StartUnit":
        if (before["ActiveState"], before["SubState"]) != ("inactive", "dead"):
            _fail("SYSTEMD_STATE_MISMATCH")
        if (observed["ActiveState"], observed["SubState"]) != ("active", "waiting"):
            _fail("SYSTEMD_STATE_MISMATCH")
        if (not _INVOCATION.fullmatch(observed["InvocationID"]) or
                observed["InvocationID"] == before["InvocationID"]):
            _fail("SYSTEMD_STATE_MISMATCH")
        if (before["NextElapseUSecRealtime"] not in ("", "n/a") or
                observed["NextElapseUSecRealtime"] == "n/a" or
                any(ord(char) < 32 or ord(char) == 127
                    for char in observed["NextElapseUSecRealtime"])):
            _fail("SYSTEMD_STATE_MISMATCH")
    else:
        if (before["ActiveState"], before["SubState"]) != ("active", "waiting"):
            _fail("SYSTEMD_STATE_MISMATCH")
        if (observed["ActiveState"], observed["SubState"]) != ("inactive", "dead"):
            _fail("SYSTEMD_STATE_MISMATCH")
        if (not _INVOCATION.fullmatch(before["InvocationID"]) or
                observed["InvocationID"] != before["InvocationID"] or
                observed["NextElapseUSecRealtime"] not in ("", "n/a")):
            _fail("SYSTEMD_STATE_MISMATCH")
    for key in ("ActiveState", "SubState", "InvocationID", "NextElapseUSecRealtime"):
        projected[key] = observed[key]
    return {key: projected[key] for key in PROPS}


def _copy_json(value):
    return _strict_load(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                   ensure_ascii=True, allow_nan=False))


def _properties(value, error="BAD_BEFORE"):
    if (type(value) is not dict or set(value) != set(PROPS) or
            any(type(v) is not str or any(ord(c) < 32 or ord(c) == 127 for c in v)
                for v in value.values())):
        _fail(error)
    return {key: value[key] for key in PROPS}


def _absolute(value):
    if (type(value) is not str or not value.startswith("/") or
            value != os.path.normpath(value) or "//" in value or
            any(ord(c) < 32 or ord(c) == 127 for c in value)):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    return value


def _file_row(row, kind=None):
    common = {"type", "mode", "uid", "gid", "dev", "ino"}
    if type(row) is not dict:
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    typ = row.get("type")
    if row == {"type": "ABSENT"}:
        if kind not in (None, "ABSENT"): _fail("SYSTEMD_FILES_UNSUPPORTED")
        return
    extra = {"file": {"bytes", "sha256"}, "symlink": {"target"}, "directory": set()}.get(typ) if type(typ) is str else None
    if (extra is None or set(row) != common | extra or (kind is not None and typ != kind) or
            any(type(row.get(k)) is not int or row[k] < 0 for k in common - {"type"}) or
            row["mode"] > 0o7777 or row["ino"] <= 0):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if typ == "file" and (type(row["bytes"]) is not int or not 0 <= row["bytes"] <= 65536 or
                          type(row["sha256"]) is not str or not _SHA256.fullmatch(row["sha256"])):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if typ == "symlink" and (type(row["target"]) is not str or not row["target"] or
                             any(ord(c) < 32 or ord(c) == 127 for c in row["target"])):
        _fail("SYSTEMD_FILES_UNSUPPORTED")


def _file_ref(ref):
    if type(ref) is not dict or set(ref) != {"row", "text"} or type(ref["text"]) is not str:
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    _file_row(ref["row"], "file")
    try: raw = ref["text"].encode("utf-8", "strict")
    except UnicodeError: _fail("SYSTEMD_FILES_UNSUPPORTED")
    if (b"\0" in raw or len(raw) != ref["row"]["bytes"] or
            hashlib.sha256(raw).hexdigest() != ref["row"]["sha256"]):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    return raw


def _unit_sections(text, error):
    sections = {}; current = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", ";")): continue
        if any(ord(c) < 32 or ord(c) == 127 for c in line) or line.endswith("\\"):
            _fail(error)
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            if current not in ("Unit", "Timer", "Service", "Install") or current in sections:
                _fail(error)
            sections[current] = []
        else:
            key, sep, value = line.partition("=")
            if not sep or current is None or not key or key != key.strip(): _fail(error)
            sections[current].append((key, value))
    return sections


def _dropin_directories(name):
    stem, suffix = name.rsplit(".", 1)
    names = {name + ".d", suffix + ".d"}
    if "@" in stem: names.add(stem.split("@", 1)[0] + "@." + suffix + ".d")
    names.update(stem[:i + 1] + "." + suffix + ".d" for i, char in enumerate(stem) if char == "-")
    return names


def _unit_file_policy(before, *, unit, operation, unit_install_dir, unit_file, file_state):
    before = _properties(before)
    if operation not in ("EnableUnitFiles", "DisableUnitFiles"): _fail("BAD_OPERATION")
    if type(unit) is not str or not unit.isascii() or not _UNIT.fullmatch(unit) or "@" in unit:
        _fail("BAD_UNIT")
    directory = _absolute(unit_install_dir); target = directory + "/" + unit
    link = "timers.target.wants/" + unit
    if (before["LoadState"] != "loaded" or before["FragmentPath"] != target or
            before["DropInPaths"] != "" or before["MainPID"] != "" or before["ControlGroup"] != "" or
            (before["ActiveState"], before["SubState"]) not in (("inactive", "dead"), ("active", "waiting")) or
            before["UnitFileState"] not in ("disabled", "enabled")):
        _fail("SYSTEMD_STATE_MISMATCH")
    _file_ref(unit_file)
    sections = _unit_sections(unit_file["text"], "SYSTEMD_FILES_UNSUPPORTED")
    if sections.get("Install") != [("WantedBy", "timers.target")]:
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if type(file_state) is not dict or not 3 <= len(file_state) <= 1024:
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    for rel, row in file_state.items():
        if (type(rel) is not str or (rel and (rel.startswith("/") or
                any(p in ("", ".", "..") for p in rel.split("/"))))):
            _fail("SYSTEMD_FILES_UNSUPPORTED")
        _file_row(row)
        if row["type"] == "ABSENT": _fail("SYSTEMD_FILES_UNSUPPORTED")
        if rel and "/" in rel and file_state.get(rel.rsplit("/", 1)[0], {}).get("type") != "directory":
            _fail("SYSTEMD_FILES_UNSUPPORTED")
    _file_row(file_state.get(""), "directory")
    _file_row(file_state.get("timers.target.wants"), "directory")
    if file_state.get(unit) != unit_file["row"]:
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if any(name in file_state for name in _dropin_directories(unit)):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    # Approved owner/group modes are immutable catalog data. Group write does
    # not grant the child a new identity; world-writable install roots refuse.
    owner = file_state[""]
    if (owner["uid"] <= 0 or owner["gid"] <= 0 or owner["mode"] & 0o002 or
            any(file_state[k]["uid"] != owner["uid"] or file_state[k]["gid"] != owner["gid"]
                or file_state[k]["mode"] & 0o002 for k in (unit, "timers.target.wants"))):
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if not any(k.startswith("timers.target.wants/") and k != link for k in file_state):
        # DisableUnitFiles prunes empty parents; original directory inode custody
        # cannot be recreated by a subsequent EnableUnitFiles call.
        _fail("SYSTEMD_FILES_UNSUPPORTED")
    if operation == "EnableUnitFiles":
        if link in file_state: _fail("SYSTEMD_FILES_UNSUPPORTED")
    else:
        _file_row(file_state.get(link), "symlink")
        if (file_state[link]["target"] != target or file_state[link]["mode"] != 0o777 or
                file_state[link]["uid"] != owner["uid"] or file_state[link]["gid"] != owner["gid"] or
                file_state[link]["dev"] != file_state["timers.target.wants"]["dev"]):
            _fail("SYSTEMD_FILES_UNSUPPORTED")
    # Disable scans the WHOLE persistent config tree and follows target chains.
    # Require each link chain to terminate in this approved inventory.  This
    # rejects outside/unknown targets before an API able to delete them runs.
    for rel, row in file_state.items():
        if row["type"] != "symlink": continue
        seen = set(); current = rel
        while file_state.get(current, {}).get("type") == "symlink":
            if current in seen: _fail("SYSTEMD_FILES_UNSUPPORTED")
            seen.add(current)
            dest = file_state[current]["target"]
            absolute = os.path.normpath(dest if dest.startswith("/") else directory + "/" + os.path.dirname(current) + "/" + dest)
            if not absolute.startswith(directory + "/"): _fail("SYSTEMD_FILES_UNSUPPORTED")
            current = absolute[len(directory) + 1:]
            if current not in file_state: _fail("SYSTEMD_FILES_UNSUPPORTED")
        if file_state[current]["type"] != "file": _fail("SYSTEMD_FILES_UNSUPPORTED")
        if (rel.rsplit("/", 1)[-1] == unit or current.rsplit("/", 1)[-1] == unit) and rel != link:
            _fail("SYSTEMD_FILES_UNSUPPORTED")
    return directory, target, link


def _manager_envelope(proof, keys, *, schema, operation, source_sha256):
    if (type(source_sha256) is not str or not _SHA256.fullmatch(source_sha256) or
            type(proof) is not dict or set(proof) != keys or proof.get("schema") != schema or
            proof.get("operation") != operation or proof.get("sourceSha256") != source_sha256 or
            proof.get("result") != "done" or proof.get("foreignJobs") != [] or
            type(proof.get("foreignJobs")) is not list or
            any(type(proof.get(k)) is not int or proof[k] <= 0 for k in ("pid", "startTicks"))):
        _fail("SYSTEMD_PROTOCOL_ERROR")


def project_unit_file_change(before, proof, *, unit, operation, source_sha256,
                             unit_install_dir, unit_file, file_state):
    """PURE singleton install transition; all filesystem siblings stay exact."""
    directory, target, link = _unit_file_policy(before, unit=unit, operation=operation,
        unit_install_dir=unit_install_dir, unit_file=unit_file, file_state=file_state)
    keys = {"schema", "operation", "unit", "result", "properties", "changes", "fileState",
            "fileChanges", "carriesInstallInfo", "signals", "pid", "startTicks", "sourceSha256", "foreignJobs"}
    _manager_envelope(proof, keys, schema="friday-native-unit-files/v1", operation=operation,
                      source_sha256=source_sha256)
    # EnableUnitFiles/DisableUnitFiles alter disk links without invalidating the
    # already loaded unit's cached UnitFileState.  A proved Reload refreshes it.
    expected = {key: before[key] for key in PROPS}
    if proof["unit"] != unit or _properties(proof["properties"], "SYSTEMD_PROTOCOL_ERROR") != expected:
        _fail("SYSTEMD_STATE_MISMATCH")
    changes = [["symlink", directory + "/" + link, target]] if operation == "EnableUnitFiles" else [["unlink", directory + "/" + link, ""]]
    if (proof["changes"] != changes or proof["signals"] != ["UnitFilesChanged"] or
            proof["carriesInstallInfo"] is not (True if operation == "EnableUnitFiles" else None)):
        _fail("SYSTEMD_CHANGE_MISMATCH")
    after = proof["fileState"]
    if type(after) is not dict: _fail("SYSTEMD_CHANGE_MISMATCH")
    for row in after.values(): _file_row(row)
    expected_files = _copy_json(file_state)
    old = file_state.get(link, {"type": "ABSENT"})
    if operation == "EnableUnitFiles":
        row = after.get(link); _file_row(row, "symlink")
        if (row["target"] != target or row["mode"] != 0o777 or
                row["uid"] != file_state[""]["uid"] or row["gid"] != file_state[""]["gid"] or
                row["dev"] != file_state["timers.target.wants"]["dev"] or
                any((row["dev"], row["ino"]) == (r["dev"], r["ino"]) for r in file_state.values())):
            _fail("SYSTEMD_CHANGE_MISMATCH")
        expected_files[link] = _copy_json(row)
    else:
        del expected_files[link]
    if after != expected_files: _fail("SYSTEMD_FILES_CHANGED")
    delta = [{"path": directory + "/" + link, "before": _copy_json(old),
              "after": _copy_json(expected_files.get(link, {"type": "ABSENT"}))}]
    if type(proof["fileChanges"]) is not list: _fail("SYSTEMD_CHANGE_MISMATCH")
    for item in proof["fileChanges"]:
        if type(item) is not dict or set(item) != {"path", "before", "after"}: _fail("SYSTEMD_CHANGE_MISMATCH")
        _file_row(item["before"]); _file_row(item["after"])
    if proof["fileChanges"] != delta: _fail("SYSTEMD_CHANGE_MISMATCH")
    return {"properties": expected, "fileChanges": delta}


def _pins(value):
    if (type(value) is not dict or set(value) != set(_PIN_KEYS) or
            any(type(v) is not str or not _SHA256.fullmatch(v) for v in value.values())):
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")


def _reload_disk_properties(before, directory, unit_files, file_state):
    """Derive only closed install states; cached properties are never disk truth."""
    projected = _copy_json(before)
    if file_state is None: return projected
    if type(file_state) is not dict or not 1 <= len(file_state) <= 1024:
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    for rel, row in file_state.items():
        if (type(rel) is not str or (rel and (rel.startswith("/") or
                any(part in ("", ".", "..") for part in rel.split("/"))))):
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        _file_row(row)
        if row["type"] == "ABSENT" or (rel and "/" in rel and
                file_state.get(rel.rsplit("/", 1)[0], {}).get("type") != "directory"):
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _file_row(file_state.get(""), "directory")
    owner = file_state[""]
    if owner["uid"] <= 0 or owner["gid"] <= 0 or owner["mode"] & 0o002:
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    for path, ref in unit_files.items():
        if not path.startswith(directory + "/") or file_state.get(path[len(directory) + 1:]) != ref["row"]:
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    targets = {}
    for rel, row in file_state.items():
        if row["type"] != "symlink": continue
        current = rel; seen = set()
        while file_state.get(current, {}).get("type") == "symlink":
            if current in seen: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            seen.add(current)
            target = file_state[current]["target"]
            absolute = os.path.normpath(target if target.startswith("/") else
                directory + "/" + os.path.dirname(current) + "/" + target)
            if not absolute.startswith(directory + "/"): _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            current = absolute[len(directory) + 1:]
            if current not in file_state: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        if file_state[current]["type"] != "file": _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        targets[rel] = current
    for name, props in before.items():
        fragment = props["FragmentPath"]
        sections = _unit_sections(unit_files[fragment]["text"], "SYSTEMD_RELOAD_UNSUPPORTED")
        aliases = [rel for rel, target in targets.items() if
            rel.rsplit("/", 1)[-1] == name or target.rsplit("/", 1)[-1] in
            (name, fragment.rsplit("/", 1)[-1])]
        if name.endswith(".timer"):
            link = "timers.target.wants/" + name
            if sections.get("Install") != [("WantedBy", "timers.target")] or any(rel != link for rel in aliases):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            if link in file_state:
                row = file_state[link]; _file_row(row, "symlink")
                parent = file_state.get("timers.target.wants"); _file_row(parent, "directory")
                if (row["target"] != fragment or row["mode"] != 0o777 or
                        row["uid"] != owner["uid"] or row["gid"] != owner["gid"] or
                        parent["uid"] != owner["uid"] or parent["gid"] != owner["gid"] or parent["mode"] & 0o002 or
                        row["dev"] != parent["dev"]):
                    _fail("SYSTEMD_RELOAD_UNSUPPORTED")
                projected[name]["UnitFileState"] = "enabled"
            else:
                projected[name]["UnitFileState"] = "disabled"
        elif "Install" not in sections and not aliases:
            projected[name]["UnitFileState"] = "static"
        else:
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    return projected


def _held_reload_stub(props):
    """Modelled manager state of the one transaction-held unit whose fragment
    the restore removed: daemon-reload keeps the held object as a not-found
    stub.  Native validation (A2) observed LoadState/FragmentPath/UnitFileState
    and own Refs; every other field is checked by the helper's typed reads."""
    stub = _copy_json(props)
    stub.update(LoadState="not-found", FragmentPath="", UnitFileState="", DropInPaths="",
                NextElapseUSecRealtime="")
    return stub


def _held_reload_policy(held, directory, file_state):
    if held is None: return {}
    if type(held) is not dict or len(held) != 1 or file_state is None:
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    for name, props in held.items():
        if type(name) is not str or not _LOAD_UNIT.fullmatch(name): _fail("BAD_UNIT")
        props = _properties(props)
        if (props["LoadState"] != "loaded" or (props["ActiveState"], props["SubState"]) != ("inactive", "dead") or
                props["FragmentPath"] != directory + "/" + name or props["DropInPaths"] != "" or
                props["MainPID"] != "" or props["ControlGroup"] != "" or
                name in file_state or "timers.target.wants/" + name in file_state):
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    return {name: _held_reload_stub(props) for name, props in held.items()}


def _reload_policy(before, *, unit_install_dir, unit_files, pin_file, loaded_pins, disk_pins, file_state=None, held=None):
    directory = _absolute(unit_install_dir); pin_file = _absolute(pin_file)
    if (not pin_file.startswith(directory + "/") or type(before) is not dict or not before or
            len(before) > 64 or type(unit_files) is not dict or not unit_files or len(unit_files) > 128 or
            type(loaded_pins) is not dict):
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _pins(disk_pins); required = set(); services = set()
    for name, props in before.items():
        if type(name) is not str or not name.isascii() or not _MANAGED_UNIT.fullmatch(name): _fail("BAD_UNIT")
        _properties(props)
        if (props["LoadState"] != "loaded" or (props["ActiveState"], props["SubState"]) != ("inactive", "dead") or
                props["InvocationID"] != "" and not _INVOCATION.fullmatch(props["InvocationID"]) or
                not props["FragmentPath"].startswith(directory + "/") or
                props["UnitFileState"] not in ("enabled", "disabled", "static")):
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        fragment = _absolute(props["FragmentPath"]); required.add(fragment)
        allowed_fragments = {directory + "/" + name}
        if "@" in name:
            allowed_fragments.add(directory + "/" + name.split("@", 1)[0] + "@." + name.rsplit(".", 1)[1])
        if fragment not in allowed_fragments: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        try: dropins = shlex.split(props["DropInPaths"])
        except ValueError: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        if name.endswith(".timer"):
            if (dropins or props["MainPID"] != "" or props["ControlGroup"] != "" or
                    props["NextElapseUSecRealtime"] not in ("", "n/a")):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            ref = unit_files.get(fragment)
            if type(ref) is not dict or type(ref.get("text")) is not str: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            sections = _unit_sections(ref["text"], "SYSTEMD_RELOAD_UNSUPPORTED")
            targets = [value for key, value in sections.get("Timer", []) if key == "Unit"]
            target = targets[0] if len(targets) == 1 else name[:-6] + ".service" if not targets else None
            if (target not in before or not target.endswith(".service") or
                    sections.get("Install") != [("WantedBy", "timers.target")]):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        else:
            if (dropins != [pin_file] or props["MainPID"] != "0" or props["ControlGroup"] != "" or
                    props["LastTriggerUSec"] != "" or props["NextElapseUSecRealtime"] != ""):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            services.add(name); required.add(pin_file)
    if not services or set(loaded_pins) != services or set(unit_files) != required:
        _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    for pins in loaded_pins.values(): _pins(pins)
    for path, ref in unit_files.items():
        _absolute(path); _file_ref(ref)
        sections = _unit_sections(ref["text"], "SYSTEMD_RELOAD_UNSUPPORTED")
        if path == pin_file:
            desired = [("Environment", _PIN_KEYS[k] + "=" + disk_pins[k]) for k in _PIN_KEYS]
            if set(sections) != {"Service"} or sections["Service"] != desired:
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            continue
        # No reset/override, specifier-based include, dependency or persistence
        # directive is allowed to add an unmodelled manager transition.
        allowed = {"Unit": {"Description"}, "Install": {"WantedBy"},
                   "Timer": {"Unit", "AccuracySec", "Persistent", "OnActiveSec", "OnUnitActiveSec", "OnCalendar"},
                   "Service": {"Type", "WorkingDirectory", "ExecStartPre", "ExecStart", "ExecStopPost", "Environment",
                               "UMask", "TimeoutStartSec", "TimeoutStopSec", "KillMode", "MemoryHigh", "CPUQuota",
                               "TasksMax", "Nice", "StandardOutput", "StandardError"}}
        for section, pairs in sections.items():
            if any(key not in allowed[section] or not value for key, value in pairs):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            if section == "Timer" and any(key == "Persistent" and value != "false" for key, value in pairs):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
            if section == "Service":
                if ([(k, v) for k, v in pairs if k == "Type"] != [("Type", "oneshot")] or
                        any(key == "Environment" and any(p in value for p in _PIN_KEYS.values()) for key, value in pairs)):
                    _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        if path.endswith(".timer") and set(sections) != {"Unit", "Timer", "Install"}:
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
        if path.endswith(".service") and set(sections) != {"Unit", "Service"}:
            _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _reload_disk_properties(before, directory, unit_files, file_state)
    if held is not None and set(held) & set(before): _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _held_reload_policy(held, directory, file_state)
    return {name: _copy_json(disk_pins) for name in sorted(services)}


def project_manager_reload(before, proof, *, source_sha256, unit_install_dir,
                           unit_files, pin_file, loaded_pins, disk_pins, file_state=None, held=None):
    """PURE fixed-pin reload with optional disk-proved install-state refresh."""
    desired = _reload_policy(before, unit_install_dir=unit_install_dir, unit_files=unit_files,
                             pin_file=pin_file, loaded_pins=loaded_pins, disk_pins=disk_pins, file_state=file_state,
                             held=held)
    expected = _reload_disk_properties(before, unit_install_dir, unit_files, file_state)
    expected.update(_held_reload_policy(held, _absolute(unit_install_dir), file_state))
    keys = {"schema", "operation", "result", "properties", "loadedPins", "files", "fileChanges",
            "signals", "pid", "startTicks", "sourceSha256", "foreignJobs"}
    if file_state is not None: keys.add("fileState")
    _manager_envelope(proof, keys, schema="friday-native-manager-reload/v1", operation="Reload",
                      source_sha256=source_sha256)
    if proof["signals"] != [True, False] or any(type(x) is not bool for x in proof["signals"]):
        _fail("SYSTEMD_MANAGER_CONFLICT")
    if proof["properties"] != expected or proof["loadedPins"] != desired:
        _fail("SYSTEMD_STATE_MISMATCH")
    if type(proof["files"]) is not dict: _fail("SYSTEMD_FILES_CHANGED")
    for row in proof["files"].values(): _file_row(row, "file")
    if proof["files"] != {path: ref["row"] for path, ref in unit_files.items()} or proof["fileChanges"] != []:
        _fail("SYSTEMD_FILES_CHANGED")
    if file_state is not None:
        if type(proof["fileState"]) is not dict: _fail("SYSTEMD_FILES_CHANGED")
        for row in proof["fileState"].values(): _file_row(row)
        if proof["fileState"] != file_state: _fail("SYSTEMD_FILES_CHANGED")
    return {"properties": expected, "loadedPins": desired, "fileChanges": []}


class _State:
    def __init__(self, unit):
        self.unit = unit
        self.returned = None
        self.new = []
        self.removed = []

    def signal(self, member, job_id, path, unit, result=None):
        if type(job_id) is not int or job_id <= 0 or not isinstance(path, str) or not isinstance(unit, str):
            _fail("SYSTEMD_PROTOCOL_ERROR")
        row = (job_id, path, unit, result)
        (self.new if member == "JobNew" else self.removed).append(row)

    def finish(self, path):
        match = _JOB.fullmatch(path or "")
        if not match:
            _fail("SYSTEMD_PROTOCOL_ERROR")
        self.returned = (int(match.group(1)), path)

    def outcome(self):
        if self.returned is None:
            return None
        jid, path = self.returned
        foreign = [list(x) for x in self.new + self.removed
                   if x[2] == self.unit and (x[0], x[1]) != (jid, path)]
        if foreign:
            _fail("SYSTEMD_JOB_CONFLICT")
        own = [x for x in self.removed if (x[0], x[1], x[2]) == (jid, path, self.unit)]
        wrong = [x for x in self.removed if x[0] == jid or x[1] == path]
        wrong += [x for x in self.new if (x[0] == jid or x[1] == path) and x[2] != self.unit]
        if any((x[0], x[1], x[2]) != (jid, path, self.unit) for x in wrong):
            _fail("SYSTEMD_JOB_CONFLICT")
        if len(own) > 1 or (own and len(wrong) != 1):
            _fail("SYSTEMD_JOB_CONFLICT")
        if not own:
            return None
        if own[0][3] != "done":
            _fail("SYSTEMD_JOB_FAILED")
        return {"jobPath": path, "jobId": jid, "result": "done", "foreignJobs": []}


def _protocol(bus, operation, unit, before, timeout_sec, show, *, deadline_monotonic=None):
    """Causal protocol; ``bus`` is real sd-bus or an explicitly synthetic test bus."""
    prior = ("inactive", "dead") if operation == "StartUnit" else ("active", "waiting")
    if before["ActiveState"] != prior[0] or before["SubState"] != prior[1]:
        _fail("SYSTEMD_STATE_MISMATCH")
    state = _State(unit)
    deadline = time.monotonic() + timeout_sec
    bus.subscribe(state.signal)                 # both matches are installed synchronously
    bus.manager_subscribe()                     # before the mutating call
    _deadline_check(deadline_monotonic)
    state.finish(bus.call(operation, unit, "fail"))
    while state.outcome() is None:
        left = deadline - time.monotonic()
        if left <= 0:
            _fail("SYSTEMD_JOB_TIMEOUT")
        bus.process(left)
    result = state.outcome()
    reads = []
    for _ in range(2):
        bus.drain()
        if state.outcome() is None:
            _fail("SYSTEMD_PROTOCOL_ERROR")
        reads.append(show(unit, max(0.01, deadline - time.monotonic())))
    bus.drain()
    state.outcome()
    if reads[0] != reads[1]:
        _fail("SYSTEMD_PROPERTIES_CHANGED")
    props = reads[0]
    if type(props) is not dict or set(props) != set(PROPS) or any(type(x) is not str for x in props.values()):
        _fail("SYSTEMD_PROTOCOL_ERROR")
    wanted = ("active", "waiting") if operation == "StartUnit" else ("inactive", "dead")
    if props["ActiveState"] != wanted[0] or props["SubState"] != wanted[1]:
        _fail("SYSTEMD_STATE_MISMATCH")
    result["properties"] = props
    return result


class _SDBus:
    DEST = b"org.freedesktop.systemd1"
    PATH = b"/org/freedesktop/systemd1"
    IFACE = b"org.freedesktop.systemd1.Manager"

    def __init__(self):
        try:
            self.lib = ctypes.CDLL("libsystemd.so.0", use_errno=True)
        except OSError:
            _fail("SYSTEMD_LIBRARY_UNAVAILABLE")
        L = self.lib
        self._handler_type = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)
        L.sd_bus_open_user.argtypes = [ctypes.POINTER(ctypes.c_void_p)]; L.sd_bus_open_user.restype = ctypes.c_int
        L.sd_bus_add_match.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p), ctypes.c_char_p, self._handler_type, ctypes.c_void_p]; L.sd_bus_add_match.restype = ctypes.c_int
        # sd_bus_call_method and sd_bus_message_read are C variadic; fixed arguments are declared.
        L.sd_bus_call_method.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p), ctypes.c_char_p]; L.sd_bus_call_method.restype = ctypes.c_int
        L.sd_bus_message_read.argtypes = [ctypes.c_void_p, ctypes.c_char_p]; L.sd_bus_message_read.restype = ctypes.c_int
        L.sd_bus_process.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]; L.sd_bus_process.restype = ctypes.c_int
        L.sd_bus_wait.argtypes = [ctypes.c_void_p, ctypes.c_uint64]; L.sd_bus_wait.restype = ctypes.c_int
        L.sd_bus_message_unref.argtypes = [ctypes.c_void_p]; L.sd_bus_message_unref.restype = ctypes.c_void_p
        L.sd_bus_slot_unref.argtypes = [ctypes.c_void_p]; L.sd_bus_slot_unref.restype = ctypes.c_void_p
        L.sd_bus_unref.argtypes = [ctypes.c_void_p]; L.sd_bus_unref.restype = ctypes.c_void_p
        # Typed read-only getters live on the base connection so a helper reads
        # its target on the SAME owner connection that performs its mutation.
        L.sd_bus_message_enter_container.argtypes = [ctypes.c_void_p, ctypes.c_char, ctypes.c_char_p]
        L.sd_bus_message_enter_container.restype = ctypes.c_int
        L.sd_bus_message_exit_container.argtypes = [ctypes.c_void_p]; L.sd_bus_message_exit_container.restype = ctypes.c_int
        L.sd_bus_message_at_end.argtypes = [ctypes.c_void_p, ctypes.c_int]; L.sd_bus_message_at_end.restype = ctypes.c_int
        L.sd_bus_message_read_basic.argtypes = [ctypes.c_void_p, ctypes.c_char, ctypes.c_void_p]
        L.sd_bus_message_read_basic.restype = ctypes.c_int
        L.sd_bus_error_free.argtypes = [ctypes.c_void_p]; L.sd_bus_error_free.restype = ctypes.c_void_p
        L.sd_bus_get_unique_name.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]
        L.sd_bus_get_unique_name.restype = ctypes.c_int
        L.sd_bus_get_fd.argtypes = [ctypes.c_void_p]; L.sd_bus_get_fd.restype = ctypes.c_int
        L.sd_bus_message_get_sender.argtypes = [ctypes.c_void_p]; L.sd_bus_message_get_sender.restype = ctypes.c_char_p
        L.sd_bus_message_get_path.argtypes = [ctypes.c_void_p]; L.sd_bus_message_get_path.restype = ctypes.c_char_p
        L.sd_bus_message_get_cookie.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint64)]
        L.sd_bus_message_get_cookie.restype = ctypes.c_int
        self.bus = ctypes.c_void_p(); self.slots = []; self.callbacks = []
        self.callback_error = None
        if L.sd_bus_open_user(ctypes.byref(self.bus)) < 0:
            _fail("SYSTEMD_BUS_UNAVAILABLE")

    def _call(self, member, signature=None, *args):
        reply = ctypes.c_void_p()
        encoded = [x.encode() if isinstance(x, str) else x for x in args]
        rc = self.lib.sd_bus_call_method(self.bus, self.DEST, self.PATH, self.IFACE,
                                         member.encode(), None, ctypes.byref(reply),
                                         signature.encode() if signature else None, *encoded)
        if rc < 0:
            _fail("SYSTEMD_BUS_UNAVAILABLE")
        return reply

    def manager_subscribe(self):
        reply = self._call("Subscribe")
        self.lib.sd_bus_message_unref(reply)

    def subscribe(self, sink):
        for member, signature in (("JobNew", b"uos"), ("JobRemoved", b"uoss")):
            def callback(message, _userdata, _error, member=member, signature=signature):
                jid = ctypes.c_uint32(); path = ctypes.c_char_p(); unit = ctypes.c_char_p(); result = ctypes.c_char_p()
                args = (ctypes.byref(jid), ctypes.byref(path), ctypes.byref(unit))
                if member == "JobRemoved":
                    args += (ctypes.byref(result),)
                rc = self.lib.sd_bus_message_read(message, signature, *args)
                if rc < 0:
                    self.callback_error = Refused("SYSTEMD_PROTOCOL_ERROR")
                    return rc
                try:
                    sink(member, int(jid.value), path.value.decode("utf-8"), unit.value.decode("utf-8"),
                         result.value.decode("utf-8") if member == "JobRemoved" else None)
                except Refused as exc:
                    self.callback_error = exc
                    return -74
                except Exception:
                    self.callback_error = Refused("SYSTEMD_PROTOCOL_ERROR")
                    return -74
                return 0
            cb = self._handler_type(callback); self.callbacks.append(cb)
            slot = ctypes.c_void_p()
            rule = ("type='signal',sender='org.freedesktop.systemd1',"
                    "path='/org/freedesktop/systemd1',interface='org.freedesktop.systemd1.Manager',"
                    "member='%s'" % member).encode()
            if self.lib.sd_bus_add_match(self.bus, ctypes.byref(slot), rule, cb, None) < 0:
                _fail("SYSTEMD_BUS_UNAVAILABLE")
            self.slots.append(slot)

    def call(self, operation, unit, mode):
        reply = self._call(operation, "ss", unit, mode)
        if self.callback_error is not None:
            self.lib.sd_bus_message_unref(reply)
            raise self.callback_error
        path = ctypes.c_char_p()
        try:
            if self.lib.sd_bus_message_read(reply, b"o", ctypes.byref(path)) < 0 or not path.value:
                _fail("SYSTEMD_PROTOCOL_ERROR")
            return path.value.decode("utf-8")
        finally:
            self.lib.sd_bus_message_unref(reply)

    def process(self, seconds):
        rc = self.lib.sd_bus_process(self.bus, None)
        if self.callback_error is not None: raise self.callback_error
        if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        if rc == 0:
            rc = self.lib.sd_bus_wait(self.bus, int(min(seconds, 0.25) * 1_000_000))
            if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")

    def drain(self):
        for _ in range(1024):
            rc = self.lib.sd_bus_process(self.bus, None)
            if self.callback_error is not None: raise self.callback_error
            if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
            if rc == 0: return
        _fail("SYSTEMD_JOB_CONFLICT")

    def close(self):
        for slot in reversed(self.slots): self.lib.sd_bus_slot_unref(slot)
        self.slots.clear(); self.callbacks.clear()
        if self.bus: self.lib.sd_bus_unref(self.bus); self.bus = None

    def unique_name(self):
        value = ctypes.c_char_p()
        if self.lib.sd_bus_get_unique_name(self.bus, ctypes.byref(value)) < 0 or not value.value:
            _fail("SYSTEMD_BUS_UNAVAILABLE")
        return value.value.decode("ascii", "strict")

    def bus_fd(self):
        fd = self.lib.sd_bus_get_fd(self.bus)
        if fd < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        return fd

    def manager_owner(self):
        reply = ctypes.c_void_p()
        rc = self.lib.sd_bus_call_method(self.bus, b"org.freedesktop.DBus", b"/org/freedesktop/DBus",
            b"org.freedesktop.DBus", b"GetNameOwner", None, ctypes.byref(reply), b"s", self.DEST)
        if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        value = ctypes.c_char_p()
        try:
            if self.lib.sd_bus_message_read(reply, b"s", ctypes.byref(value)) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
            return value.value.decode("utf-8", "strict")
        finally: self.lib.sd_bus_message_unref(reply)

    def manager_uid(self, owner):
        reply = ctypes.c_void_p()
        rc = self.lib.sd_bus_call_method(self.bus, b"org.freedesktop.DBus", b"/org/freedesktop/DBus",
            b"org.freedesktop.DBus", b"GetConnectionUnixUser", None, ctypes.byref(reply), b"s", owner.encode())
        if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        value = ctypes.c_uint32()
        try:
            if self.lib.sd_bus_message_read(reply, b"u", ctypes.byref(value)) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
            return int(value.value)
        finally: self.lib.sd_bus_message_unref(reply)

    def get_unit(self, name):
        class BusError(ctypes.Structure):
            _fields_ = [("name", ctypes.c_char_p), ("message", ctypes.c_char_p), ("need_free", ctypes.c_int)]
        reply = ctypes.c_void_p(); error = BusError()
        rc = self.lib.sd_bus_call_method(self.bus, self.DEST, self.PATH, self.IFACE, b"GetUnit", ctypes.byref(error),
                                         ctypes.byref(reply), b"s", name.encode())
        if rc < 0:
            try:
                # ENOENT alone is ambiguous; accept only the exact D-Bus error.
                if error.name == b"org.freedesktop.systemd1.NoSuchUnit": return None
                _fail("SYSTEMD_BUS_UNAVAILABLE")
            finally: self.lib.sd_bus_error_free(ctypes.byref(error))
        value = ctypes.c_char_p()
        try:
            if self.lib.sd_bus_message_read(reply, b"o", ctypes.byref(value)) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
            return value.value.decode("utf-8", "strict")
        finally: self.lib.sd_bus_message_unref(reply)

    def get_property(self, path, interface, prop, signature):
        reply = ctypes.c_void_p()
        rc = self.lib.sd_bus_call_method(self.bus, self.DEST, path.encode(), b"org.freedesktop.DBus.Properties",
                                         b"Get", None, ctypes.byref(reply), b"ss", interface.encode(), prop.encode())
        if rc < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        L = self.lib
        try:
            if L.sd_bus_message_enter_container(reply, b"v", signature.encode()) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
            if signature in ("s", "o"):
                value = ctypes.c_char_p()
                if L.sd_bus_message_read_basic(reply, b"s" if signature == "s" else b"o", ctypes.byref(value)) <= 0:
                    _fail("SYSTEMD_OBSERVER_INVALID")
                result = value.value.decode("utf-8", "strict")
            elif signature in ("u", "t"):
                value = ctypes.c_uint32() if signature == "u" else ctypes.c_uint64()
                if L.sd_bus_message_read_basic(reply, signature.encode(), ctypes.byref(value)) <= 0:
                    _fail("SYSTEMD_OBSERVER_INVALID")
                result = int(value.value)
            elif signature in ("as", "ay"):
                subtype = b"s" if signature == "as" else b"y"; result = []
                if L.sd_bus_message_enter_container(reply, b"a", subtype) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
                while L.sd_bus_message_at_end(reply, 0) == 0:
                    value = ctypes.c_char_p() if subtype == b"s" else ctypes.c_uint8()
                    if L.sd_bus_message_read_basic(reply, subtype, ctypes.byref(value)) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
                    result.append(value.value.decode("utf-8", "strict") if subtype == b"s" else int(value.value))
                if L.sd_bus_message_exit_container(reply) < 0: _fail("SYSTEMD_OBSERVER_INVALID")
                if signature == "ay": result = bytes(result)
            else: _fail("SYSTEMD_OBSERVER_INVALID")
            if L.sd_bus_message_exit_container(reply) < 0 or L.sd_bus_message_at_end(reply, 1) <= 0:
                _fail("SYSTEMD_OBSERVER_INVALID")
            return result
        finally: L.sd_bus_message_unref(reply)


class _ManagerBus(_SDBus):
    """The same fixed user bus, with only install/reload/list-job methods added."""
    def __init__(self, timeout_sec):
        super().__init__()
        L = self.lib
        L.sd_bus_set_method_call_timeout.argtypes = [ctypes.c_void_p, ctypes.c_uint64]
        L.sd_bus_set_method_call_timeout.restype = ctypes.c_int
        L.sd_bus_message_enter_container.argtypes = [ctypes.c_void_p, ctypes.c_char, ctypes.c_char_p]
        L.sd_bus_message_enter_container.restype = ctypes.c_int
        L.sd_bus_message_exit_container.argtypes = [ctypes.c_void_p]
        L.sd_bus_message_exit_container.restype = ctypes.c_int
        L.sd_bus_message_at_end.argtypes = [ctypes.c_void_p, ctypes.c_int]
        L.sd_bus_message_at_end.restype = ctypes.c_int
        if L.sd_bus_set_method_call_timeout(self.bus, int(timeout_sec * 1000000)) < 0:
            self.close(); _fail("SYSTEMD_BUS_UNAVAILABLE")

    def _array(self, reply, signature):
        if self.lib.sd_bus_message_enter_container(reply, b"a", b"(" + signature + b")") <= 0:
            _fail("SYSTEMD_PROTOCOL_ERROR")
        rows = []
        while True:
            rc = self.lib.sd_bus_message_enter_container(reply, b"r", signature)
            if rc < 0: _fail("SYSTEMD_PROTOCOL_ERROR")
            if rc == 0: break
            values = [ctypes.c_uint32() if typ == ord("u") else ctypes.c_char_p() for typ in signature]
            if self.lib.sd_bus_message_read(reply, signature, *(ctypes.byref(x) for x in values)) <= 0:
                _fail("SYSTEMD_PROTOCOL_ERROR")
            try: row = [int(x.value) if isinstance(x, ctypes.c_uint32) else x.value.decode("utf-8", "strict") for x in values]
            except (AttributeError, UnicodeError): _fail("SYSTEMD_PROTOCOL_ERROR")
            rows.append(row)
            if len(rows) > 1024 or self.lib.sd_bus_message_exit_container(reply) < 0:
                _fail("SYSTEMD_PROTOCOL_ERROR")
        if (self.lib.sd_bus_message_exit_container(reply) < 0 or
                self.lib.sd_bus_message_at_end(reply, 1) <= 0):
            _fail("SYSTEMD_PROTOCOL_ERROR")
        return rows

    def unit_files(self, operation, unit):
        if operation == "EnableUnitFiles":
            reply = self._call(operation, "asbb", ctypes.c_uint32(1), unit, ctypes.c_int(0), ctypes.c_int(0))
        elif operation == "DisableUnitFiles":
            reply = self._call(operation, "asb", ctypes.c_uint32(1), unit, ctypes.c_int(0))
        else: _fail("BAD_OPERATION")
        try:
            carries = None
            if operation == "EnableUnitFiles":
                value = ctypes.c_int()
                if self.lib.sd_bus_message_read(reply, b"b", ctypes.byref(value)) <= 0 or value.value not in (0, 1):
                    _fail("SYSTEMD_PROTOCOL_ERROR")
                carries = bool(value.value)
            changes = self._array(reply, b"sss")
            if self.callback_error is not None: raise self.callback_error
            return carries, changes
        finally: self.lib.sd_bus_message_unref(reply)

    def jobs(self):
        reply = self._call("ListJobs")
        try: return self._array(reply, b"usssoo")
        finally: self.lib.sd_bus_message_unref(reply)

    def reload(self):
        reply = self._call("Reload")
        try:
            if self.lib.sd_bus_message_at_end(reply, 1) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
            if self.callback_error is not None: raise self.callback_error
        finally: self.lib.sd_bus_message_unref(reply)

    def subscribe_manager(self, sink):
        for member in ("Reloading", "UnitFilesChanged"):
            def callback(message, _userdata, _error, member=member):
                try:
                    value = None
                    if member == "Reloading":
                        flag = ctypes.c_int()
                        if self.lib.sd_bus_message_read(message, b"b", ctypes.byref(flag)) <= 0 or flag.value not in (0, 1):
                            _fail("SYSTEMD_PROTOCOL_ERROR")
                        value = bool(flag.value)
                    if self.lib.sd_bus_message_at_end(message, 1) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                    sink(member, value)
                except Refused as exc:
                    self.callback_error = exc; return -74
                except Exception:
                    self.callback_error = Refused("SYSTEMD_PROTOCOL_ERROR"); return -74
                return 0
            cb = self._handler_type(callback); self.callbacks.append(cb)
            slot = ctypes.c_void_p()
            rule = ("type='signal',sender='org.freedesktop.systemd1',"
                    "path='/org/freedesktop/systemd1',interface='org.freedesktop.systemd1.Manager',"
                    "member='%s'" % member).encode()
            if self.lib.sd_bus_add_match(self.bus, ctypes.byref(slot), rule, cb, None) < 0:
                _fail("SYSTEMD_BUS_UNAVAILABLE")
            self.slots.append(slot)


class _ManagerState:
    def __init__(self, names, operation):
        self.names = frozenset(names); self.operation = operation
        self.started = False; self.events = []

    def job(self, member, job_id, path, unit, result=None):
        match = _JOB.fullmatch(path) if type(path) is str else None
        if (member not in ("JobNew", "JobRemoved") or type(job_id) is not int or job_id <= 0 or
                match is None or int(match.group(1)) != job_id or type(unit) is not str or
                (member == "JobRemoved" and type(result) is not str) or
                (member == "JobNew" and result is not None)):
            _fail("SYSTEMD_PROTOCOL_ERROR")
        if unit in self.names: _fail("SYSTEMD_JOB_CONFLICT")

    def manager(self, member, active):
        if not self.started: _fail("SYSTEMD_MANAGER_CONFLICT")
        if self.operation == "Reload":
            if member != "Reloading" or type(active) is not bool: _fail("SYSTEMD_MANAGER_CONFLICT")
            self.events.append(active)
            if self.events not in ([True], [True, False]): _fail("SYSTEMD_MANAGER_CONFLICT")
        else:
            if member != "UnitFilesChanged" or active is not None: _fail("SYSTEMD_MANAGER_CONFLICT")
            self.events.append(member)
            if self.events != ["UnitFilesChanged"]: _fail("SYSTEMD_MANAGER_CONFLICT")

    def check_jobs(self, rows):
        if type(rows) is not list: _fail("SYSTEMD_PROTOCOL_ERROR")
        for row in rows:
            if (type(row) is not list or len(row) != 6 or type(row[0]) is not int or row[0] <= 0 or
                    any(type(x) is not str for x in row[1:])):
                _fail("SYSTEMD_PROTOCOL_ERROR")
            match = _JOB.fullmatch(row[4])
            if match is None or int(match.group(1)) != row[0] or not row[5].startswith("/org/freedesktop/systemd1/unit/"):
                _fail("SYSTEMD_PROTOCOL_ERROR")
            if row[1] in self.names: _fail("SYSTEMD_JOB_CONFLICT")


def _manager_begin(bus, state):
    bus.subscribe(state.job); bus.subscribe_manager(state.manager); bus.manager_subscribe()
    bus.drain(); state.check_jobs(bus.jobs()); bus.drain()


def _manager_wait(bus, state, deadline):
    wanted = [True, False] if state.operation == "Reload" else ["UnitFilesChanged"]
    while state.events != wanted:
        remaining = deadline - time.monotonic()
        if remaining <= 0: _fail("SYSTEMD_MANAGER_TIMEOUT")
        bus.process(remaining)
    bus.drain(); state.check_jobs(bus.jobs()); bus.drain()


def _remaining(deadline):
    remaining = deadline - time.monotonic()
    if remaining <= 0: _fail("SYSTEMD_MANAGER_TIMEOUT")
    return remaining


def _unit_files_protocol(bus, operation, unit, before, policy, timeout_sec, show, inventory, *, deadline_monotonic=None):
    """SYNTHETIC test seams are private; the sealed child supplies fixed readers."""
    directory, target, link = _unit_file_policy(before, unit=unit, operation=operation, **policy)
    state = _ManagerState([unit], operation); deadline = time.monotonic() + timeout_sec
    _manager_begin(bus, state)
    for _ in range(2):
        if show(unit, _remaining(deadline)) != before or inventory(directory) != policy["file_state"]:
            _fail("SYSTEMD_FILES_CHANGED")
        bus.drain(); state.check_jobs(bus.jobs())
    state.started = True
    _deadline_check(deadline_monotonic)
    carries, changes = bus.unit_files(operation, unit)
    _manager_wait(bus, state, deadline)
    reads = []
    for _ in range(2):
        reads.append((show(unit, _remaining(deadline)), inventory(directory)))
        bus.drain(); state.check_jobs(bus.jobs()); bus.drain()
    if reads[0] != reads[1]: _fail("SYSTEMD_PROPERTIES_CHANGED")
    old = policy["file_state"].get(link, {"type": "ABSENT"})
    new = reads[0][1].get(link, {"type": "ABSENT"})
    return {"unit": unit, "result": "done", "properties": reads[0][0], "changes": changes,
            "fileState": reads[0][1], "fileChanges": [{"path": directory + "/" + link, "before": old, "after": new}],
            "carriesInstallInfo": carries, "signals": list(state.events), "foreignJobs": []}


def _reload_protocol(bus, before, policy, timeout_sec, show, environment, files, *,
                     deadline_monotonic=None, inventory=None, held_show=None):
    _reload_policy(before, **policy)
    held = policy.get("held") or {}
    if held and held_show is None: _fail("BAD_INPUT")
    _held_reload_policy(policy.get("held"), _absolute(policy["unit_install_dir"]), policy.get("file_state"))
    approved_files = policy.get("file_state")
    if approved_files is not None and inventory is None: _fail("BAD_INPUT")
    state = _ManagerState(before, "Reload"); deadline = time.monotonic() + timeout_sec
    _manager_begin(bus, state)
    expected_files = {path: ref["row"] for path, ref in policy["unit_files"].items()}
    def sample():
        props = {unit: show(unit, _remaining(deadline)) for unit in sorted(before)}
        props.update({unit: held_show(unit, _remaining(deadline)) for unit in sorted(held)})
        return (props,
                {unit: environment(unit, _remaining(deadline)) for unit in sorted(policy["loaded_pins"])},
                files(policy["unit_files"]), inventory(policy["unit_install_dir"]) if approved_files is not None else None)
    for _ in range(2):
        props, pins, rows, complete = sample()
        if props != {**before, **held} or pins != policy["loaded_pins"] or rows != expected_files or complete != approved_files:
            _fail("SYSTEMD_FILES_CHANGED")
        bus.drain(); state.check_jobs(bus.jobs())
    state.started = True; _deadline_check(deadline_monotonic)
    bus.reload(); _manager_wait(bus, state, deadline)
    reads = []
    for _ in range(2):
        reads.append(sample()); bus.drain(); state.check_jobs(bus.jobs()); bus.drain()
    if reads[0] != reads[1]: _fail("SYSTEMD_PROPERTIES_CHANGED")
    props, pins, rows, complete = reads[0]
    proof = {"result": "done", "properties": props, "loadedPins": pins, "files": rows,
             "fileChanges": [], "signals": list(state.events), "foreignJobs": []}
    if approved_files is not None: proof["fileState"] = complete
    return proof


def _show(unit, timeout, bus=None):
    proof = _local_observation(unit, timeout) if bus is None else _local_observation(unit, timeout, bus)
    row = proof["units"][unit]
    if row["LoadState"] != "loaded": _fail("SYSTEMD_PROTOCOL_ERROR")
    return row


def _environment(unit, timeout, bus=None):
    proof = _local_observation(unit, timeout) if bus is None else _local_observation(unit, timeout, bus)
    if proof["units"][unit]["LoadState"] != "loaded": _fail("SYSTEMD_PROTOCOL_ERROR")
    values = proof["environment"].get(unit)
    if type(values) is not list: _fail("SYSTEMD_PROTOCOL_ERROR")
    pins = {}
    for label, key in _PIN_KEYS.items():
        found = [v[len(key) + 1:] for v in values if v.startswith(key + "=")]
        if len(found) != 1 or not _SHA256.fullmatch(found[0]): _fail("SYSTEMD_PROTOCOL_ERROR")
        pins[label] = found[0]
    return pins


def _open_manager_dir(path):
    path = _absolute(path); fd = os.open("/", os.O_RDONLY | os.O_CLOEXEC | os.O_DIRECTORY)
    try:
        for part in path.split("/")[1:]:
            new = os.open(part, os.O_RDONLY | os.O_CLOEXEC | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd); fd = new
        return fd
    except BaseException:
        os.close(fd); raise


def _stat_signature(st):
    return (st.st_mode, st.st_uid, st.st_gid, st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)


def _manager_inventory(path):
    """Bounded fd-relative collector-compatible inventory; no symlink traversal."""
    rows = {}; root = _open_manager_dir(path)
    def visit(parent, name, rel, depth):
        if depth > 12 or len(rows) >= 1024: _fail("SYSTEMD_FILES_UNSUPPORTED")
        before = os.stat(name, dir_fd=parent, follow_symlinks=False)
        row = {"mode": stat.S_IMODE(before.st_mode), "uid": before.st_uid, "gid": before.st_gid,
               "dev": before.st_dev, "ino": before.st_ino}
        rows[rel] = row
        if stat.S_ISLNK(before.st_mode):
            row.update(type="symlink", target=os.readlink(name, dir_fd=parent))
        elif stat.S_ISDIR(before.st_mode):
            fd = os.open(name, os.O_RDONLY | os.O_CLOEXEC | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
            try:
                if _stat_signature(os.fstat(fd)) != _stat_signature(before): _fail("SYSTEMD_FILES_CHANGED")
                row["type"] = "directory"
                for child in sorted(os.listdir(fd)): visit(fd, child, rel + "/" + child if rel else child, depth + 1)
                if _stat_signature(os.fstat(fd)) != _stat_signature(before): _fail("SYSTEMD_FILES_CHANGED")
            finally: os.close(fd)
        elif stat.S_ISREG(before.st_mode):
            fd = os.open(name, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
            try:
                if _stat_signature(os.fstat(fd)) != _stat_signature(before) or before.st_size > 65536:
                    _fail("SYSTEMD_FILES_CHANGED")
                raw = b""
                while True:
                    part = os.read(fd, 65537 - len(raw))
                    if not part: break
                    raw += part
                    if len(raw) > 65536: _fail("SYSTEMD_FILES_UNSUPPORTED")
                if _stat_signature(os.fstat(fd)) != _stat_signature(before): _fail("SYSTEMD_FILES_CHANGED")
                row.update(type="file", bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            finally: os.close(fd)
        else: _fail("SYSTEMD_FILES_UNSUPPORTED")
        if _stat_signature(os.stat(name, dir_fd=parent, follow_symlinks=False)) != _stat_signature(before):
            _fail("SYSTEMD_FILES_CHANGED")
    try:
        visit(root, ".", "", 0)
        fresh = _open_manager_dir(path)
        try:
            if _stat_signature(os.fstat(root)) != _stat_signature(os.fstat(fresh)): _fail("SYSTEMD_FILES_CHANGED")
        finally: os.close(fresh)
        return rows
    except OSError: _fail("SYSTEMD_FILES_CHANGED")
    finally: os.close(root)


def _manager_file_rows(refs):
    rows = {}
    for path, ref in refs.items():
        parent = _open_manager_dir(os.path.dirname(path))
        try:
            name = os.path.basename(path)
            before = os.stat(name, dir_fd=parent, follow_symlinks=False)
            if not stat.S_ISREG(before.st_mode): _fail("SYSTEMD_FILES_UNSUPPORTED")
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC | os.O_NONBLOCK, dir_fd=parent)
            try:
                if _stat_signature(before) != _stat_signature(os.fstat(fd)): _fail("SYSTEMD_FILES_CHANGED")
                raw = b""
                while True:
                    part = os.read(fd, 65537 - len(raw))
                    if not part: break
                    raw += part
                    if len(raw) > 65536: _fail("SYSTEMD_FILES_UNSUPPORTED")
                after = os.fstat(fd)
            finally: os.close(fd)
            if (raw != _file_ref(ref) or _stat_signature(before) != _stat_signature(after) or
                    _stat_signature(after) != _stat_signature(os.stat(name, dir_fd=parent, follow_symlinks=False))):
                _fail("SYSTEMD_FILES_CHANGED")
            rows[path] = {"type": "file", "mode": stat.S_IMODE(after.st_mode), "uid": after.st_uid,
                          "gid": after.st_gid, "dev": after.st_dev, "ino": after.st_ino,
                          "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
            if rows[path] != ref["row"]: _fail("SYSTEMD_FILES_CHANGED")
        except OSError: _fail("SYSTEMD_FILES_CHANGED")
        finally: os.close(parent)
    return rows


def _verify_unit_files(before, policy, timeout):
    paths = sorted({p["FragmentPath"] for p in before.values()})
    inventory = _manager_inventory(policy["unit_install_dir"])
    if policy.get("file_state") is not None and inventory != policy["file_state"]:
        _fail("SYSTEMD_FILES_CHANGED")
    for name in before:
        for relative, row in inventory.items():
            first = relative.split("/", 1)[0]
            if first not in _dropin_directories(name): continue
            if row["type"] == "directory": continue
            if (row["type"] != "file" or policy["unit_install_dir"] + "/" + relative not in policy["unit_files"]):
                _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _manager_file_rows(policy["unit_files"])
    try:
        result = subprocess.run(["/usr/bin/systemd-analyze", "--user", "--generators=no", "--man=no", "verify", *paths],
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                close_fds=True, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired): _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    if result.returncode: _fail("SYSTEMD_RELOAD_UNSUPPORTED")
    _manager_file_rows(policy["unit_files"])


def _start_ticks(raw):
    # /proc/PID/stat's parenthesised comm may contain spaces and ')'.
    return int(raw.rsplit(b")", 1)[1].split()[19])


def _child(payload, source_sha):
    if os.getuid() == 0 or os.geteuid() == 0 or os.getuid() != payload["owner"]["uid"] or os.getgid() != payload["owner"]["gid"]:
        _fail("PRIVILEGE_FAILURE")
    if os.getgroups():
        _fail("PRIVILEGE_FAILURE")
    bus = _SDBus()
    try:
        proof = _protocol(bus, payload["operation"], payload["unit"], payload["before"], payload["timeout"],
                          lambda unit, timeout: _show(unit, timeout, bus),
                          deadline_monotonic=payload.get("deadline"))
    finally:
        bus.close()
    stat_fd = os.open("/proc/self/stat", os.O_RDONLY | os.O_CLOEXEC)
    try: start_ticks = _start_ticks(os.read(stat_fd, 4096))
    finally: os.close(stat_fd)
    proof.update(schema="friday-native-systemd-job/v1", operation=payload["operation"], unit=payload["unit"],
                 pid=os.getpid(), startTicks=start_ticks, sourceSha256=source_sha)
    return {k: proof[k] for k in ("schema", "operation", "unit", "jobPath", "jobId", "result",
                                  "properties", "pid", "startTicks", "sourceSha256", "foreignJobs")}


def _source_bytes():
    bundle = globals().get("_VERIFIED_BUNDLE")
    if bundle is not None:
        injected = bundle.get("native_systemd.py")
        if isinstance(injected, bytes): return injected
        _fail("CHILD_FAILURE")
    # This fallback is solely for an unprivileged source-tree test import.  The
    # production root entry must provide its already verified immutable bundle.
    if os.geteuid() == 0:
        _fail("CHILD_FAILURE")
    fd = os.open(__file__, os.O_RDONLY | os.O_CLOEXEC | getattr(os, "O_NOFOLLOW", 0))
    try:
        data = b""
        while True:
            part = os.read(fd, 1048576)
            if not part: return data
            data += part
            if len(data) > 1048576: _fail("CHILD_FAILURE")
    finally: os.close(fd)


def run_timer_job(owner, home, operation, unit, before, *, timeout_sec=30, deadline_monotonic=None):
    _validate(owner, home, operation, unit, before, timeout_sec)
    _deadline_check(deadline_monotonic)
    if os.getuid() != 0 or os.geteuid() != 0:
        _fail("PRIVILEGE_FAILURE")
    source = _source_bytes(); sha = hashlib.sha256(source).hexdigest()
    payload = json.dumps({"owner": owner, "home": home, "operation": operation, "unit": unit,
                          "before": before, "timeout": timeout_sec, "deadline": deadline_monotonic},
                         separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode()
    fd = os.memfd_create("jcv-native-systemd", os.MFD_CLOEXEC | getattr(os, "MFD_ALLOW_SEALING", 0))
    os.write(fd, source); os.lseek(fd, 0, os.SEEK_SET)
    try:
        import fcntl
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL)
        os.set_inheritable(fd, True)
        def demote():
            os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"]); os.chdir(home)
        env = {"HOME": home, "USER": owner["name"], "LOGNAME": owner["name"],
               "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "XDG_RUNTIME_DIR": "/run/user/%d" % owner["uid"]}
        proc = subprocess.Popen(["/usr/bin/python3", "-I", "-B", "/proc/self/fd/%d" % fd, "--sealed-child", sha],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                env=env, pass_fds=(fd,), preexec_fn=demote, start_new_session=True)
        try:
            stat_fd = os.open("/proc/%d/stat" % proc.pid, os.O_RDONLY | os.O_CLOEXEC)
            try: parent_start_ticks = _start_ticks(os.read(stat_fd, 4096))
            finally: os.close(stat_fd)
        except (OSError, ValueError, IndexError):
            os.killpg(proc.pid, signal.SIGKILL); proc.wait(); _fail("CHILD_FAILURE")
        try: out, _ = proc.communicate(payload, timeout=timeout_sec + 2)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL); proc.wait(); _fail("CHILD_TIMEOUT")
    except Refused: raise
    except Exception: _fail("PRIVILEGE_FAILURE")
    finally: os.close(fd)
    if proc.returncode:
        try:
            error = _strict_load(out).get("error")
        except Exception:
            error = None
        _fail(error if error in _ERRORS else "CHILD_FAILURE")
    if len(out) > 131072: _fail("CHILD_FAILURE")
    result = _strict_load(out)
    if type(result) is not dict or set(result) != {"schema","operation","unit","jobPath","jobId","result","properties","pid","startTicks","sourceSha256","foreignJobs"}:
        _fail("CHILD_FAILURE")
    if (result["sourceSha256"] != sha or result["pid"] != proc.pid or
            result["startTicks"] != parent_start_ticks):
        _fail("CHILD_FAILURE")
    return result


def _validate_manager_payload(payload):
    required = {"owner", "home", "operation", "unit", "before", "timeout", "policy"}
    if type(payload) is not dict or set(payload) not in (required, required | {"deadline"}):
        _fail("BAD_INPUT")
    _deadline_check(payload.get("deadline"))
    p = payload; policy = p["policy"]
    if type(policy) is not dict: _fail("BAD_INPUT")
    if p["operation"] in ("EnableUnitFiles", "DisableUnitFiles"):
        if set(policy) != {"unit_install_dir", "unit_file", "file_state"}: _fail("BAD_INPUT")
        _validate(p["owner"], p["home"], "StartUnit", p["unit"], p["before"], p["timeout"])
        _unit_file_policy(p["before"], unit=p["unit"], operation=p["operation"], **policy)
        if policy["file_state"][""]["uid"] != p["owner"]["uid"] or policy["file_state"][""]["gid"] != p["owner"]["gid"]:
            _fail("BAD_OWNER")
    elif p["operation"] == "Reload":
        keys = {"unit_install_dir", "unit_files", "pin_file", "loaded_pins", "disk_pins"}
        if (p["unit"] is not None or set(policy) not in (keys, keys | {"file_state"}, keys | {"file_state", "held"}) or
                type(p["before"]) is not dict or not p["before"]):
            _fail("BAD_INPUT")
        _validate(p["owner"], p["home"], "StartUnit", "manager-validation.timer", next(iter(p["before"].values())), p["timeout"])
        _reload_policy(p["before"], **policy)
        if any(ref["row"]["uid"] != p["owner"]["uid"] or ref["row"]["gid"] != p["owner"]["gid"] or
               ref["row"]["mode"] & 0o002 for ref in policy["unit_files"].values()):
            _fail("BAD_OWNER")
        if policy.get("file_state") is not None and any(
                policy["file_state"][""][key] != p["owner"][key] for key in ("uid", "gid")):
            _fail("BAD_OWNER")
    else: _fail("BAD_OPERATION")
    if p["home"] != pwd.getpwnam(p["owner"]["name"]).pw_dir:
        _fail("BAD_HOME")
    if policy["unit_install_dir"] != p["home"] + "/.config/systemd/user":
        _fail("SYSTEMD_FILES_UNSUPPORTED")


def _manager_child(payload, source_sha):
    owner = payload["owner"]
    if (os.getuid() != owner["uid"] or os.geteuid() != owner["uid"] or
            os.getgid() != owner["gid"] or os.getegid() != owner["gid"] or os.getgroups()):
        _fail("PRIVILEGE_FAILURE")
    policy = payload["policy"]
    if os.environ.get("DBUS_SESSION_BUS_ADDRESS") != "unix:path=/run/user/%d/bus" % owner["uid"]:
        _fail("PRIVILEGE_FAILURE")
    bus = _ManagerBus(payload["timeout"])
    try:
        if payload["operation"] == "Reload":
            _verify_unit_files(payload["before"], policy, payload["timeout"])
            proof = _reload_protocol(bus, payload["before"], policy, payload["timeout"],
                                     lambda unit, timeout: _show(unit, timeout, bus),
                                     lambda unit, timeout: _environment(unit, timeout, bus), _manager_file_rows,
                                     deadline_monotonic=payload.get("deadline"), inventory=_manager_inventory,
                                     held_show=lambda unit, timeout: _unit_load_show(unit, timeout, bus))
            schema = "friday-native-manager-reload/v1"
        else:
            proof = _unit_files_protocol(bus, payload["operation"], payload["unit"], payload["before"], policy,
                                         payload["timeout"], lambda unit, timeout: _show(unit, timeout, bus), _manager_inventory,
                                         deadline_monotonic=payload.get("deadline"))
            schema = "friday-native-unit-files/v1"
    except OSError: _fail("SYSTEMD_FILES_CHANGED")
    finally: bus.close()
    fd = os.open("/proc/self/stat", os.O_RDONLY | os.O_CLOEXEC)
    try: ticks = _start_ticks(os.read(fd, 4096))
    finally: os.close(fd)
    proof.update(schema=schema, operation=payload["operation"], pid=os.getpid(), startTicks=ticks, sourceSha256=source_sha)
    _project_manager(payload, proof, source_sha)
    return proof


def _project_manager(payload, proof, sha):
    if payload["operation"] == "Reload":
        return project_manager_reload(payload["before"], proof, source_sha256=sha, **payload["policy"])
    return project_unit_file_change(payload["before"], proof, unit=payload["unit"], operation=payload["operation"],
                                    source_sha256=sha, **payload["policy"])


def _kill_manager_group(proc):
    try: os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError: pass
    proc.wait()


def _run_manager(payload):
    _validate_manager_payload(payload)
    if os.getuid() != 0 or os.geteuid() != 0: _fail("PRIVILEGE_FAILURE")
    source = _source_bytes(); sha = hashlib.sha256(source).hexdigest()
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode()
    if len(raw) > _MAX_MANAGER_INPUT: _fail("BAD_INPUT")
    fd = os.memfd_create("jcv-native-systemd-manager", os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    proc = None
    try:
        offset = 0
        while offset < len(source):
            written = os.write(fd, source[offset:])
            if written <= 0: _fail("CHILD_FAILURE")
            offset += written
        os.lseek(fd, 0, os.SEEK_SET)
        import fcntl
        seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, seals)
        if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & seals != seals: _fail("CHILD_FAILURE")
        os.set_inheritable(fd, True)
        owner = payload["owner"]; home = payload["home"]
        def demote():
            os.setgroups([]); os.setgid(owner["gid"]); os.setuid(owner["uid"]); os.chdir(home)
        env = {"HOME": home, "USER": owner["name"], "LOGNAME": owner["name"], "PATH": "/usr/bin:/bin",
               "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "XDG_RUNTIME_DIR": "/run/user/%d" % owner["uid"],
               "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/%d/bus" % owner["uid"]}
        proc = subprocess.Popen(["/usr/bin/python3", "-I", "-B", "/proc/self/fd/%d" % fd, "--sealed-manager-child", sha],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                env=env, pass_fds=(fd,), preexec_fn=demote, start_new_session=True)
        stat_fd = os.open("/proc/%d/stat" % proc.pid, os.O_RDONLY | os.O_CLOEXEC)
        try: ticks = _start_ticks(os.read(stat_fd, 4096))
        finally: os.close(stat_fd)
        try: out, _ = proc.communicate(raw, timeout=payload["timeout"] + 2)
        except subprocess.TimeoutExpired: _kill_manager_group(proc); _fail("CHILD_TIMEOUT")
        if proc.returncode:
            _kill_manager_group(proc)
            try: error = _strict_load(out).get("error")
            except Exception: error = None
            _fail(error if error in _ERRORS else "CHILD_FAILURE")
        if len(out) > _MAX_MANAGER_INPUT: _fail("CHILD_FAILURE")
        result = _strict_load(out)
        if (type(result) is not dict or result.get("sourceSha256") != sha or
                type(result.get("pid")) is not int or result["pid"] != proc.pid or
                type(result.get("startTicks")) is not int or result["startTicks"] != ticks):
            _fail("CHILD_FAILURE")
        _project_manager(payload, result, sha)
        return result
    except Refused:
        if proc is not None: _kill_manager_group(proc)
        raise
    except Exception:
        if proc is not None: _kill_manager_group(proc)
        _fail("CHILD_FAILURE")
    finally: os.close(fd)


def run_unit_file_change(owner, home, operation, unit, before, *, unit_install_dir,
                          unit_file, file_state, timeout_sec=30, deadline_monotonic=None):
    """Root-only fixed owner-bus EnableUnitFiles/DisableUnitFiles byte helper."""
    return _run_manager({"owner": owner, "home": home, "operation": operation, "unit": unit,
        "before": before, "timeout": timeout_sec, "deadline": deadline_monotonic, "policy": {"unit_install_dir": unit_install_dir,
        "unit_file": unit_file, "file_state": file_state}})


def run_manager_reload(owner, home, before, *, unit_install_dir, unit_files,
                       pin_file, loaded_pins, disk_pins, file_state=None, held=None, timeout_sec=30, deadline_monotonic=None):
    """Root-only quiescent fixed-pin reload; unsupported shapes refuse first."""
    policy = {"unit_install_dir": unit_install_dir, "unit_files": unit_files, "pin_file": pin_file,
              "loaded_pins": loaded_pins, "disk_pins": disk_pins, "file_state": file_state}
    if held is not None: policy["held"] = held
    return _run_manager({"owner": owner, "home": home, "operation": "Reload", "unit": None,
        "before": before, "timeout": timeout_sec, "deadline": deadline_monotonic, "policy": policy})


_ERRORS.update({"SYSTEMD_LOAD_UNSUPPORTED", "SYSTEMD_LOAD_CAUSALITY", "SYSTEMD_RETIRE_REQUIRES_RELOAD"})
_LOAD_UNIT = re.compile(r"(?:jcv-podcast-friday-cards-deadline|jcv-private-load-[a-f0-9]{32})\.timer\Z")
_MISSING_TIMER = dict(zip(PROPS, ("not-found", "inactive", "dead", "", "", "", "", "", "", "success", "", "")))


def _load_object_path(unit):
    return "/org/freedesktop/systemd1/unit/" + "".join(
        chr(value) if 65 <= value <= 90 or 97 <= value <= 122 or 48 <= value <= 57
        else "_%02x" % value for value in unit.encode("ascii"))


def _retire_activation_before(activation, *, unit, target):
    if type(activation) is not dict or set(activation) != {"startBefore", "startProof", "stopProof"}:
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    start_before = _properties(activation["startBefore"])
    initial = dict(_MISSING_TIMER)
    initial.update(LoadState="loaded", FragmentPath=target, UnitFileState=start_before["UnitFileState"])
    if start_before != initial or start_before["UnitFileState"] not in ("enabled", "disabled"):
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    start, stop = activation["startProof"], activation["stopProof"]
    if (type(start) is not dict or type(stop) is not dict or
            type(start.get("sourceSha256")) is not str or not _SHA256.fullmatch(start["sourceSha256"]) or
            start["sourceSha256"] != stop.get("sourceSha256")):
        _fail("SYSTEMD_PROTOCOL_ERROR")
    # Root binds this pair to its verified transaction history.  JSON alone
    # proves only the closed algebra below, never transaction ownership.
    active = project_timer_activation(start_before, start, unit=unit, operation="StartUnit",
                                      source_sha256=start["sourceSha256"])
    return project_timer_activation(active, stop, unit=unit, operation="StopUnit",
                                    source_sha256=start["sourceSha256"])


def _retire_activation_sha256(activation):
    if activation is None: return None
    return hashlib.sha256(json.dumps(activation, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=True, allow_nan=False).encode()).hexdigest()


def _unit_load_policy(before, *, unit, operation, unit_install_dir, unit_file, file_state, retire_activation=None):
    before = _properties(before)
    if operation not in ("LoadUnit", "RetireUnit"): _fail("BAD_OPERATION")
    if type(unit) is not str or not _LOAD_UNIT.fullmatch(unit): _fail("BAD_UNIT")
    if retire_activation is not None and operation != "RetireUnit": _fail("SYSTEMD_LOAD_UNSUPPORTED")
    directory = _absolute(unit_install_dir); target = directory + "/" + unit
    _file_ref(unit_file)
    sections = _unit_sections(unit_file["text"], "SYSTEMD_LOAD_UNSUPPORTED")
    service = ("jcv-podcast@friday-cards-deadline.service" if unit == "jcv-podcast-friday-cards-deadline.timer"
               else unit[:-6] + ".service")
    services = [value for key,value in sections.get("Timer", []) if key == "Unit"]
    if (not sections.get("Timer") or sections.get("Install") != [("WantedBy", "timers.target")] or
            services not in ([], [service]) or
            unit == "jcv-podcast-friday-cards-deadline.timer" and services != [service]):
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    if type(file_state) is not dict or not 1 <= len(file_state) <= 1024:
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    for relative,row in file_state.items():
        if (type(relative) is not str or relative and (relative.startswith("/") or
                any(part in ("", ".", "..") for part in relative.split("/")))):
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
        _file_row(row)
        if row["type"] == "ABSENT": _fail("SYSTEMD_LOAD_UNSUPPORTED")
        if relative and "/" in relative and file_state.get(relative.rsplit("/",1)[0],{}).get("type") != "directory":
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
    _file_row(file_state.get(""), "directory")
    owner = file_state[""]
    if owner["uid"] <= 0 or owner["gid"] <= 0 or owner["mode"] & 2:
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    if any(name in file_state for name in _dropin_directories(unit)):
        _fail("SYSTEMD_LOAD_UNSUPPORTED")
    link = "timers.target.wants/" + unit
    for relative,row in file_state.items():
        if row["type"] != "symlink": continue
        dest = row["target"]
        absolute = os.path.normpath(dest if dest.startswith("/") else directory + "/" + os.path.dirname(relative) + "/" + dest)
        if (relative.rsplit("/",1)[-1] == unit or absolute == target) and relative != link:
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
    if operation == "LoadUnit":
        if before != _MISSING_TIMER or file_state.get(unit) != unit_file["row"]:
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
        if (unit_file["row"]["uid"],unit_file["row"]["gid"]) != (owner["uid"],owner["gid"]) or unit_file["row"]["mode"] & 2:
            _fail("BAD_OWNER")
        enabled = link in file_state
        if enabled:
            _file_row(file_state.get("timers.target.wants"), "directory")
            _file_row(file_state[link], "symlink")
            if (file_state[link]["target"] != target or
                    (file_state[link]["uid"],file_state[link]["gid"]) != (owner["uid"],owner["gid"])):
                _fail("SYSTEMD_LOAD_UNSUPPORTED")
        projected = dict(before)
        projected.update(LoadState="loaded", FragmentPath=target, UnitFileState="enabled" if enabled else "disabled")
    else:
        if unit in file_state or link in file_state:
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
        old = dict(_MISSING_TIMER)
        old.update(LoadState="loaded", FragmentPath=target, UnitFileState=before["UnitFileState"])
        if retire_activation is not None:
            old = _retire_activation_before(retire_activation, unit=unit, target=target)
        if before != old or before["UnitFileState"] not in ("enabled", "disabled"):
            _fail("SYSTEMD_LOAD_UNSUPPORTED")
        projected = dict(_MISSING_TIMER)
    return {key:projected[key] for key in PROPS}


def project_unit_load(before, proof, *, unit, operation, source_sha256, unit_install_dir, unit_file, file_state, retire_activation=None):
    """Pure exact not-found/loaded transition; observations never become policy."""
    projected = _unit_load_policy(before, unit=unit, operation=operation, unit_install_dir=unit_install_dir,
                                  unit_file=unit_file, file_state=file_state, retire_activation=retire_activation)
    keys = {"schema","operation","unit","objectPath","result","properties","calls","signals",
            "foreignJobs","fileState","pid","startTicks","sourceSha256"}
    if retire_activation is not None: keys.add("retireActivationSha256")
    _manager_envelope(proof, keys, schema="friday-native-unit-load/v1", operation=operation, source_sha256=source_sha256)
    if retire_activation is not None and proof["retireActivationSha256"] != _retire_activation_sha256(retire_activation):
        _fail("SYSTEMD_LOAD_CAUSALITY")
    path = _load_object_path(unit)
    if (proof["unit"] != unit or proof["objectPath"] != path or proof["properties"] != projected or
            proof["fileState"] != file_state):
        _fail("SYSTEMD_STATE_MISMATCH")
    methods = ["LoadUnit", "RefUnit", "UnrefUnit"] if operation == "LoadUnit" else ["LoadUnit"]
    if proof["calls"] != [{"method":method,"unit":unit,"path":path} for method in methods]:
        _fail("SYSTEMD_LOAD_CAUSALITY")
    signals = proof["signals"]
    if type(signals) is not list or not 1 <= len(signals) <= 64:
        _fail("SYSTEMD_LOAD_CAUSALITY")
    causal = False
    for event in signals:
        if (type(event) is not dict or set(event) != {"stage","member","unit","path","interface"} or
                event["stage"] not in ("load","ref","read","unref") or event["unit"] != unit or event["path"] != path or
                event["member"] not in ("UnitNew","UnitRemoved","PropertiesChanged") or
                event["interface"] not in ("","org.freedesktop.systemd1.Unit","org.freedesktop.systemd1.Timer")):
            _fail("SYSTEMD_LOAD_CAUSALITY")
        if (event["member"] == "PropertiesChanged") != bool(event["interface"]):
            _fail("SYSTEMD_LOAD_CAUSALITY")
        if event["stage"] == "load" and event["member"] in ("UnitNew","PropertiesChanged"):
            causal = True
        if operation == "RetireUnit" and event["stage"] not in ("load","read"):
            _fail("SYSTEMD_LOAD_CAUSALITY")
        if operation == "LoadUnit" and event["stage"] == "read" and event["member"] in ("UnitNew","UnitRemoved"):
            _fail("SYSTEMD_LOAD_CAUSALITY")
    if not causal: _fail("SYSTEMD_LOAD_CAUSALITY")
    return projected


class _LoadBus(_ManagerBus):
    def load_unit(self, unit):
        reply = self._call("LoadUnit", "s", unit)
        try:
            path = ctypes.c_char_p()
            if self.lib.sd_bus_message_read(reply,b"o",ctypes.byref(path)) <= 0 or not path.value:
                _fail("SYSTEMD_PROTOCOL_ERROR")
            return path.value.decode("ascii","strict")
        finally: self.lib.sd_bus_message_unref(reply)

    def reference(self, unit, acquire):
        reply = self._call("RefUnit" if acquire else "UnrefUnit", "s", unit)
        try:
            if self.lib.sd_bus_message_at_end(reply,1) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
        finally: self.lib.sd_bus_message_unref(reply)

    def subscribe_load(self, unit, sink):
        self.lib.sd_bus_message_skip.argtypes = [ctypes.c_void_p,ctypes.c_char_p]
        self.lib.sd_bus_message_skip.restype = ctypes.c_int
        self.lib.sd_bus_message_get_path.argtypes = [ctypes.c_void_p]
        self.lib.sd_bus_message_get_path.restype = ctypes.c_char_p
        for member in ("UnitNew", "UnitRemoved", "PropertiesChanged"):
            def callback(message,_userdata,_error,member=member):
                try:
                    if member == "PropertiesChanged":
                        interface = ctypes.c_char_p()
                        if self.lib.sd_bus_message_read(message,b"s",ctypes.byref(interface)) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                        if self.lib.sd_bus_message_skip(message,b"a{sv}as") < 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                        name = unit; path = self.lib.sd_bus_message_get_path(message).decode("ascii")
                        iface = interface.value.decode("ascii")
                    else:
                        name = ctypes.c_char_p(); path = ctypes.c_char_p()
                        if self.lib.sd_bus_message_read(message,b"so",ctypes.byref(name),ctypes.byref(path)) <= 0:
                            _fail("SYSTEMD_PROTOCOL_ERROR")
                        name,path,iface = name.value.decode("ascii"),path.value.decode("ascii"),""
                    if self.lib.sd_bus_message_at_end(message,1) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                    if name == unit: sink(member,name,path,iface)
                except Refused as exc: self.callback_error=exc;return -74
                except Exception: self.callback_error=Refused("SYSTEMD_PROTOCOL_ERROR");return -74
                return 0
            cb=self._handler_type(callback);self.callbacks.append(cb);slot=ctypes.c_void_p()
            if member == "PropertiesChanged":
                rule=("type='signal',sender='org.freedesktop.systemd1',path='%s',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged'"%_load_object_path(unit)).encode()
            else:
                rule=("type='signal',sender='org.freedesktop.systemd1',path='/org/freedesktop/systemd1',interface='org.freedesktop.systemd1.Manager',member='%s'"%member).encode()
            if self.lib.sd_bus_add_match(self.bus,ctypes.byref(slot),rule,cb,None)<0: _fail("SYSTEMD_BUS_UNAVAILABLE")
            self.slots.append(slot)


def _unit_load_show(unit, timeout, bus=None):
    props = (_local_observation(unit, timeout) if bus is None else _local_observation(unit, timeout, bus))["units"][unit]
    if props["LoadState"] not in ("loaded", "not-found"):
        _fail("SYSTEMD_STATE_MISMATCH")
    return _properties(props, "SYSTEMD_PROTOCOL_ERROR")


def _unit_load_protocol(bus, operation, unit, before, policy, timeout_sec, show, inventory, files, *, deadline_monotonic):
    expected=_unit_load_policy(before,unit=unit,operation=operation,**policy)
    deadline=min(time.monotonic()+timeout_sec,deadline_monotonic)
    jobs=_ManagerState([unit],operation);events=[];stage="before";calls=[]
    def event(member,name,path,interface):
        if stage=="before": _fail("SYSTEMD_LOAD_CAUSALITY")
        events.append({"stage":stage,"member":member,"unit":name,"path":path,"interface":interface})
        if len(events)>64: _fail("SYSTEMD_LOAD_CAUSALITY")
    def foreign_manager(_member,_value): _fail("SYSTEMD_MANAGER_CONFLICT")
    bus.subscribe(jobs.job);bus.subscribe_load(unit,event);bus.subscribe_manager(foreign_manager);bus.manager_subscribe()
    bus.drain();jobs.check_jobs(bus.jobs());bus.drain()
    target=policy["unit_install_dir"]+"/"+unit
    def check_files():
        if inventory(policy["unit_install_dir"]) != policy["file_state"]: _fail("SYSTEMD_FILES_CHANGED")
        if operation=="LoadUnit" and files({target:policy["unit_file"]}) != {target:policy["unit_file"]["row"]}:
            _fail("SYSTEMD_FILES_CHANGED")
    check_files();jobs.check_jobs(bus.jobs());bus.drain()
    stage="load";_deadline_check(deadline_monotonic)
    path=bus.load_unit(unit);calls.append({"method":"LoadUnit","unit":unit,"path":path})
    while not any(e["stage"]=="load" and e["member"] in ("UnitNew","PropertiesChanged") for e in events):
        bus.drain()
        if any(e["stage"]=="load" and e["member"] in ("UnitNew","PropertiesChanged") for e in events): break
        remaining=deadline-time.monotonic()
        if remaining<=0:
            _fail("SYSTEMD_RETIRE_REQUIRES_RELOAD" if operation=="RetireUnit" else "SYSTEMD_MANAGER_TIMEOUT")
        bus.process(remaining)
    bus.drain();owned_ref=False
    try:
        if operation=="LoadUnit":
            stage="ref";_deadline_check(deadline_monotonic);bus.reference(unit,True);owned_ref=True
            calls.append({"method":"RefUnit","unit":unit,"path":path});bus.drain()
            # RefUnit can recreate an inactive object that LoadUnit's first
            # epoch already GC'd. Fence its queued UnitNew before readback;
            # never relabel a later read signal as the LoadUnit cause.
            for _ in range(2):
                jobs.check_jobs(bus.jobs());bus.process(min(0.05,_remaining(deadline)));bus.drain()
        stage="read";reads=[]
        for _ in range(2):
            reads.append(show(unit,_remaining(deadline)));check_files();bus.drain();jobs.check_jobs(bus.jobs());bus.drain()
        if reads[0]!=reads[1]: _fail("SYSTEMD_PROPERTIES_CHANGED")
        if reads[0]!=expected:
            _fail("SYSTEMD_RETIRE_REQUIRES_RELOAD" if operation=="RetireUnit" else "SYSTEMD_STATE_MISMATCH")
        if owned_ref:
            stage="unref"
            _deadline_check(deadline_monotonic);bus.reference(unit,False);owned_ref=False
            calls.append({"method":"UnrefUnit","unit":unit,"path":path});bus.drain()
        check_files();jobs.check_jobs(bus.jobs());bus.drain();_deadline_check(deadline_monotonic)
        proof = {"unit":unit,"objectPath":path,"result":"done","properties":reads[0],"calls":calls,
                 "signals":events,"foreignJobs":[],"fileState":policy["file_state"]}
        if policy.get("retire_activation") is not None:
            proof["retireActivationSha256"] = _retire_activation_sha256(policy["retire_activation"])
        return proof
    finally:
        # Only this connection's proved single RefUnit is balanced; no foreign
        # reference is released and no global reload is attempted on failure.
        if owned_ref: bus.close()


def _validate_load_payload(payload):
    if type(payload) is not dict or set(payload)!={"owner","home","operation","unit","before","timeout","deadline","policy"}:
        _fail("BAD_INPUT")
    p=payload;policy=p["policy"]
    keys = {"unit_install_dir","unit_file","file_state"}
    if type(policy) is not dict or set(policy) not in (keys, keys | {"retire_activation"}): _fail("BAD_INPUT")
    _validate(p["owner"],p["home"],"StartUnit",p["unit"],p["before"],p["timeout"])
    if (type(p["deadline"]) not in (int,float) or isinstance(p["deadline"],bool) or
            not time.monotonic()<p["deadline"]<1e100): _fail("AUTHORITY_EXPIRED")
    account=pwd.getpwnam(p["owner"]["name"])
    if p["home"]!=account.pw_dir or policy["unit_install_dir"]!=p["home"]+"/.config/systemd/user": _fail("BAD_HOME")
    _unit_load_policy(p["before"],unit=p["unit"],operation=p["operation"],**policy)
    if (policy["file_state"][""]["uid"],policy["file_state"][""]["gid"])!=(p["owner"]["uid"],p["owner"]["gid"]): _fail("BAD_OWNER")


def _unit_load_child(payload, source_sha):
    owner=payload["owner"]
    if (os.getuid()!=owner["uid"] or os.geteuid()!=owner["uid"] or os.getgid()!=owner["gid"] or
            os.getegid()!=owner["gid"] or os.getgroups() or
            os.environ.get("DBUS_SESSION_BUS_ADDRESS")!="unix:path=/run/user/%d/bus"%owner["uid"]): _fail("PRIVILEGE_FAILURE")
    bus=_LoadBus(payload["timeout"])
    try:
        proof=_unit_load_protocol(bus,payload["operation"],payload["unit"],payload["before"],payload["policy"],payload["timeout"],
                                  lambda unit,timeout:_unit_load_show(unit,timeout,bus),_manager_inventory,_manager_file_rows,deadline_monotonic=payload["deadline"])
    finally:bus.close()
    with open("/proc/self/stat","rb") as stream:ticks=_start_ticks(stream.read())
    proof.update(schema="friday-native-unit-load/v1",operation=payload["operation"],pid=os.getpid(),
                 startTicks=ticks,sourceSha256=source_sha)
    project_unit_load(payload["before"],proof,unit=payload["unit"],operation=payload["operation"],source_sha256=source_sha,**payload["policy"])
    return proof


def run_unit_load(owner, home, operation, unit, before, *, unit_install_dir, unit_file, file_state, retire_activation=None, timeout_sec=30, deadline_monotonic=None):
    """Root-only fixed LoadUnit/owned-ref helper; Retire never reloads globally."""
    payload={"owner":owner,"home":home,"operation":operation,"unit":unit,"before":before,"timeout":timeout_sec,
             "deadline":deadline_monotonic,"policy":{"unit_install_dir":unit_install_dir,"unit_file":unit_file,"file_state":file_state}}
    if retire_activation is not None: payload["policy"]["retire_activation"] = retire_activation
    _validate_load_payload(payload)
    if os.getuid()!=0 or os.geteuid()!=0:_fail("PRIVILEGE_FAILURE")
    source=_source_bytes();sha=hashlib.sha256(source).hexdigest()
    raw=json.dumps(payload,sort_keys=True,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
    if len(raw)>_MAX_MANAGER_INPUT:_fail("BAD_INPUT")
    fd=os.memfd_create("jcv-native-unit-load",os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING);proc=None
    try:
        offset=0
        while offset<len(source):
            n=os.write(fd,source[offset:])
            if n<=0:_fail("CHILD_FAILURE")
            offset+=n
        os.lseek(fd,0,os.SEEK_SET)
        import fcntl
        seals=fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd,fcntl.F_ADD_SEALS,seals)
        if fcntl.fcntl(fd,fcntl.F_GET_SEALS)&seals!=seals:_fail("CHILD_FAILURE")
        def demote():os.setgroups([]);os.setgid(owner["gid"]);os.setuid(owner["uid"]);os.chdir(home)
        env={"HOME":home,"USER":owner["name"],"LOGNAME":owner["name"],"PATH":"/usr/bin:/bin","LANG":"C.UTF-8","LC_ALL":"C.UTF-8",
             "XDG_RUNTIME_DIR":"/run/user/%d"%owner["uid"],"DBUS_SESSION_BUS_ADDRESS":"unix:path=/run/user/%d/bus"%owner["uid"]}
        proc=subprocess.Popen(["/usr/bin/python3","-I","-B","/proc/self/fd/%d"%fd,"--sealed-load-child",sha],stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,env=env,pass_fds=(fd,),preexec_fn=demote,start_new_session=True)
        with open("/proc/%d/stat"%proc.pid,"rb") as stream:ticks=_start_ticks(stream.read())
        try:out,_=proc.communicate(raw,timeout=timeout_sec+2)
        except subprocess.TimeoutExpired:_kill_manager_group(proc);_fail("CHILD_TIMEOUT")
        if proc.returncode:
            try:error=_strict_load(out).get("error")
            except Exception:error=None
            _fail(error if error in _ERRORS else "CHILD_FAILURE")
        if len(out)>_MAX_MANAGER_INPUT:_fail("CHILD_FAILURE")
        proof=_strict_load(out)
        if (type(proof) is not dict or type(proof.get("pid")) is not int or proof["pid"]!=proc.pid or
                type(proof.get("startTicks")) is not int or proof["startTicks"]!=ticks or proof.get("sourceSha256")!=sha):_fail("CHILD_FAILURE")
        project_unit_load(before,proof,unit=unit,operation=operation,source_sha256=sha,unit_install_dir=unit_install_dir,
                          unit_file=unit_file,file_state=file_state,retire_activation=retire_activation)
        return proof
    except Refused:
        if proc is not None:_kill_manager_group(proc)
        raise
    except Exception:
        if proc is not None:_kill_manager_group(proc)
        _fail("CHILD_FAILURE")
    finally:os.close(fd)


# Persistent, transaction-owned references. No activation or reload capability.
_ERRORS.update({'REFERENCE_PROTOCOL', 'REFERENCE_IDENTITY', 'REFERENCE_HELD', 'REFERENCE_CLOSED'})
_REFERENCE_LANES = ('recording-preflight', 'postclose', 'biaotai-preview', 'recording-refresh',
                    'recording-deadline', 'mainline-deadline', 'author', 'cards',
                    'mainline-preflight', 'release', 'friday-cards-deadline')
_REFERENCE_UNITS = frozenset('jcv-podcast-' + lane + '.timer' for lane in _REFERENCE_LANES)
_REFERENCE_PRIVATE = re.compile(r'jcv-private-(?:load|reference)-[a-f0-9]{32}\.timer\Z')
_REFERENCE_LIMIT = 32768


_ERRORS.update({'REFERENCE_GC_UNOBSERVED', 'REFERENCE_NOT_OWNED'})
_MANAGER_PATH = '/org/freedesktop/systemd1'
_REFERENCE_READY = {'schema','operation','sequence','status','branch','before','properties','pid','startTicks',
                    'sourceSha256','unit','uid','gid','groups','calls','foreignJobs','objectPath','sender',
                    'managerEpoch','managerUid','bus','refs'}
_REFERENCE_CHECK = {'schema','sequence','status','properties','refs','sender','managerEpoch','objectPath',
                    'pid','startTicks','sourceSha256','unit','uid','gid','groups'}
_REFERENCE_RELEASE = {'schema','operation','sequence','status','expected','gc','removed','noSuchUnit','after',
                      'refsAfter','sender','managerEpoch','objectPath','calls','connectionClosed',
                      'pid','startTicks','sourceSha256','unit','uid','gid','groups'}


def _reference_payload(payload):
    """Validate one RefUnit leg; returns the exact after-Ref properties.

    ``policy`` is None for an already-loaded unit.  For the single approved
    missing timer it carries the file-only CAS result, and the one RefUnit
    itself loads and holds the unit (no LoadUnit, no name-show).
    """
    keys = {'owner','home','unit','before','timeout','deadline','controlFd','parentPid','policy'}
    if type(payload) is not dict or set(payload) != keys: _fail('BAD_INPUT')
    p = payload
    _validate(p['owner'],p['home'],'StartUnit',p['unit'],p['before'],p['timeout'])
    if p['home'] != pwd.getpwnam(p['owner']['name']).pw_dir: _fail('BAD_HOME')
    if p['unit'] not in _REFERENCE_UNITS and not _REFERENCE_PRIVATE.fullmatch(p['unit']): _fail('BAD_UNIT')
    before = _properties(p['before'])
    directory = p['home']+'/.config/systemd/user'
    if p['policy'] is None:
        if (before['LoadState'] != 'loaded' or
                (before['ActiveState'],before['SubState']) not in (('inactive','dead'),('active','waiting')) or
                before['MainPID'] != '' or before['ControlGroup'] != '' or
                before['FragmentPath'] != directory+'/'+p['unit'] or
                before['DropInPaths'] != '' or before['UnitFileState'] not in ('enabled','disabled')):
            _fail('SYSTEMD_STATE_MISMATCH')
        expected = before
    else:
        policy = p['policy']
        if (type(policy) is not dict or set(policy) != {'unit_install_dir','unit_file','file_state'} or
                policy['unit_install_dir'] != directory): _fail('BAD_INPUT')
        if not _LOAD_UNIT.fullmatch(p['unit']) or before != _MISSING_TIMER: _fail('SYSTEMD_STATE_MISMATCH')
        expected = _unit_load_policy(before, unit=p['unit'], operation='LoadUnit', **policy)
        if (policy['file_state']['']['uid'],policy['file_state']['']['gid']) != (p['owner']['uid'],p['owner']['gid']):
            _fail('BAD_OWNER')
    if (type(p['controlFd']) is not int or p['controlFd'] < 3 or
            type(p['parentPid']) is not int or p['parentPid'] <= 0): _fail('BAD_INPUT')
    if p['deadline'] is None: _fail('BAD_TIMEOUT')
    _deadline_check(p['deadline'])
    return expected


def _reference_send(channel, value):
    raw = json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()
    if len(raw) > _REFERENCE_LIMIT or channel.send(raw) != len(raw): _fail('REFERENCE_PROTOCOL')


def _reference_receive(channel, timeout):
    import socket
    channel.settimeout(timeout)
    try: raw,_,flags,_ = channel.recvmsg(_REFERENCE_LIMIT)
    except (OSError,TimeoutError): _fail('REFERENCE_HELD')
    if not raw or flags & socket.MSG_TRUNC: _fail('REFERENCE_PROTOCOL')
    value = _strict_load(raw)
    if type(value) is not dict: _fail('REFERENCE_PROTOCOL')
    return value


def _reference_command(value, sequence):
    if type(value) is not dict or value.get('op') not in ('check','close'): _fail('REFERENCE_PROTOCOL')
    required = {'op','sequence','expected'} | ({'deadline','gc'} if value['op']=='close' else set())
    if (set(value)!=required or type(value['sequence']) is not int or value['sequence']!=sequence):
        _fail('REFERENCE_PROTOCOL')
    _properties(value['expected'], 'REFERENCE_PROTOCOL')
    if value['op']=='close':
        if value['deadline'] is None: _fail('BAD_TIMEOUT')
        if type(value['gc']) is not bool: _fail('REFERENCE_PROTOCOL')
        _deadline_check(value['deadline'])
    return value['op']


def _reference_acquire(bus, unit, before, expected, policy, timeout, deadline, owner_uid):
    # Install matches before the RefUnit call. Job/manager sinks are audited
    # only during acquisition; the UnitRemoved sink stays live for release.
    state = _ManagerState([unit],'reference')
    def reject_manager(_member,_active): _fail('SYSTEMD_MANAGER_CONFLICT')
    bus.subscribe(state.job);bus.subscribe_manager(reject_manager);bus.subscribe_removed(unit);bus.manager_subscribe()
    bus.drain();state.check_jobs(bus.jobs());bus.drain()
    epoch = bus.manager_owner()
    if type(epoch) is not str or not epoch.startswith(':') or bus.manager_uid(epoch) != owner_uid:
        _fail('REFERENCE_IDENTITY')
    sender = bus.unique_name(); path = _load_object_path(unit)
    def files_unchanged():
        if policy is None: return
        if _manager_inventory(policy['unit_install_dir']) != policy['file_state']: _fail('SYSTEMD_FILES_CHANGED')
        target = policy['unit_install_dir']+'/'+unit
        if _manager_file_rows({target:policy['unit_file']}) != {target:policy['unit_file']['row']}:
            _fail('SYSTEMD_FILES_CHANGED')
    if policy is None:
        found,row,_ = _typed_unit_row(bus,unit)
        if found != path or row != before: _fail('SYSTEMD_STATE_MISMATCH')
    else:
        # Non-loading precondition: the manager does not hold the unit yet.
        if bus.get_unit(unit) is not None: _fail('SYSTEMD_STATE_MISMATCH')
        files_unchanged()
    _deadline_check(deadline)
    bus.reference(unit,True)
    reads = []
    for _ in range(2):
        found,row,_ = _typed_unit_row(bus,unit); files_unchanged()
        reads.append([found,row]); bus.drain();state.check_jobs(bus.jobs());bus.drain()
    if reads != [[path,expected],[path,expected]]: _fail('SYSTEMD_PROPERTIES_CHANGED')
    refs = _unit_refs(bus,path)
    if refs.count(sender) != 1: _fail('REFERENCE_IDENTITY')
    if bus.manager_owner() != epoch: _fail('SYSTEMD_OWNER_CHANGED')
    fd = bus.bus_fd(); st = os.fstat(fd)
    return {'calls':[{'method':'RefUnit','unit':unit}], 'properties':dict(expected), 'foreignJobs':[],
            'branch':'loaded' if policy is None else 'missing', 'objectPath':path, 'sender':sender,
            'managerEpoch':epoch, 'managerUid':owner_uid, 'bus':{'fd':fd,'dev':st.st_dev,'ino':st.st_ino},
            'refs':refs}


class _ReferenceBus(_LoadBus):
    def __init__(self, timeout):
        super().__init__(timeout);self.reference_audit=True;self.removed=[]
    def subscribe(self, sink):
        super().subscribe(lambda *args: sink(*args) if self.reference_audit else None)
    def subscribe_manager(self, sink):
        super().subscribe_manager(lambda *args: sink(*args) if self.reference_audit else None)
    def subscribe_removed(self, unit):
        def callback(message,_userdata,_error):
            try:
                name=ctypes.c_char_p();path=ctypes.c_char_p();cookie=ctypes.c_uint64()
                if self.lib.sd_bus_message_read(message,b"so",ctypes.byref(name),ctypes.byref(path)) <= 0:
                    _fail("SYSTEMD_PROTOCOL_ERROR")
                if self.lib.sd_bus_message_at_end(message,1) <= 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                if self.lib.sd_bus_message_get_cookie(message,ctypes.byref(cookie)) < 0: _fail("SYSTEMD_PROTOCOL_ERROR")
                sender=self.lib.sd_bus_message_get_sender(message);header=self.lib.sd_bus_message_get_path(message)
                if name.value.decode("ascii")==unit:
                    self.removed.append({'sender':(sender or b'').decode('ascii'),'headerPath':(header or b'').decode('ascii'),
                        'name':name.value.decode('ascii'),'objectPath':path.value.decode('ascii'),'cookie':int(cookie.value)})
                    if len(self.removed)>256: _fail("SYSTEMD_PROTOCOL_ERROR")
            except Refused as exc: self.callback_error=exc;return -74
            except Exception: self.callback_error=Refused("SYSTEMD_PROTOCOL_ERROR");return -74
            return 0
        cb=self._handler_type(callback);self.callbacks.append(cb);slot=ctypes.c_void_p()
        rule=("type='signal',sender='org.freedesktop.systemd1',path='/org/freedesktop/systemd1',"
              "interface='org.freedesktop.systemd1.Manager',member='UnitRemoved'").encode()
        if self.lib.sd_bus_add_match(self.bus,ctypes.byref(slot),rule,cb,None)<0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        self.slots.append(slot)
    def unref(self, unit):
        """Single own UnrefUnit; returns the manager reply's own serial."""
        reply=self._call("UnrefUnit","s",unit)
        try:
            cookie=ctypes.c_uint64()
            if self.lib.sd_bus_message_at_end(reply,1) <= 0 or self.lib.sd_bus_message_get_cookie(reply,ctypes.byref(cookie)) < 0:
                _fail("SYSTEMD_PROTOCOL_ERROR")
            return int(cookie.value)
        finally: self.lib.sd_bus_message_unref(reply)


def _reference_verify(bus, ready, unit, expected):
    """Read-only holder check on the ORIGINAL connection; never Ref/Unref.

    A pending job for this unit (ListJobs) is a foreign manager transition:
    refuse rather than read past it.
    """
    jobs = _ManagerState([unit],'reference')
    bus.drain();jobs.check_jobs(bus.jobs());bus.drain()
    if bus.manager_owner() != ready['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
    if bus.unique_name() != ready['sender'] or bus.bus_fd() != ready['bus']['fd']: _fail('REFERENCE_IDENTITY')
    st=os.fstat(ready['bus']['fd'])
    if (st.st_dev,st.st_ino) != (ready['bus']['dev'],ready['bus']['ino']): _fail('REFERENCE_IDENTITY')
    found,row,_ = _typed_unit_row(bus,unit)
    if found != ready['objectPath'] or row != expected: _fail('SYSTEMD_PROPERTIES_CHANGED')
    refs = _unit_refs(bus,found)
    if refs.count(ready['sender']) != 1: _fail('REFERENCE_NOT_OWNED')
    jobs.check_jobs(bus.jobs());bus.drain()
    return row, refs


def _reference_release(bus, ready, unit, value, timeout):
    """One own UnrefUnit on the original connection.

    For a GC release, earlier UnitRemoved events (for example the ones a held
    daemon-reload emits) are invalidated, and only an exact UnitRemoved that
    the same manager epoch sent AFTER its Unref reply (higher sender serial)
    is accepted, followed by two non-loading NoSuchUnit reads.  This bounds
    ordering on the original connection; it is not a proof of unique cause
    and cannot exclude an unobservable foreign ref add/remove (ABA).
    """
    _deadline_check(value['deadline'])
    # Re-arm the acquisition-time job/manager sinks for the whole release
    # window: any JobNew/JobRemoved for this unit or a Reloading /
    # UnitFilesChanged signal now fails closed (before Unref when queued
    # earlier, otherwise as an unknown partial after it).
    bus.reference_audit=True
    jobs=_ManagerState([unit],'reference')
    bus.drain();jobs.check_jobs(bus.jobs());bus.drain()
    if value['gc']:
        bus.removed.clear()
    # The synchronous manager reads above can outlast the authority: re-check
    # immediately before the single own Unref (mirrors the acquire path).
    _deadline_check(value['deadline'])
    cookie=bus.unref(unit)
    removed=None;gone=0;after=None;refs_after=None
    if value['gc']:
        limit=time.monotonic()+timeout
        exact={'sender':ready['managerEpoch'],'headerPath':_MANAGER_PATH,'name':unit,'objectPath':ready['objectPath']}
        while True:
            later=[e for e in bus.removed if e['cookie']>cookie]
            if any(any(e.get(k)!=v for k,v in exact.items()) for e in later): _fail('REFERENCE_GC_UNOBSERVED')
            if later: removed=dict(later[0]);break
            if time.monotonic()>=limit: _fail('REFERENCE_GC_UNOBSERVED')
            bus.process(limit-time.monotonic())
        for _ in range(2):
            bus.drain();jobs.check_jobs(bus.jobs())
            if bus.get_unit(unit) is not None: _fail('REFERENCE_GC_UNOBSERVED')
            gone+=1
    else:
        bus.drain();jobs.check_jobs(bus.jobs())
        found,after,_=_typed_unit_row(bus,unit)
        if found!=ready['objectPath'] or after!=value['expected']: _fail('SYSTEMD_PROPERTIES_CHANGED')
        refs_after=_unit_refs(bus,found)
        if ready['sender'] in refs_after: _fail('REFERENCE_PROTOCOL')
    bus.drain();jobs.check_jobs(bus.jobs());bus.drain()
    if bus.manager_owner()!=ready['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
    return removed,gone,after,refs_after


def _reference_child(payload, source_sha, source_fd):
    import socket,struct
    owner=payload['owner']
    if (os.getuid()!=owner['uid'] or os.geteuid()!=owner['uid'] or os.getgid()!=owner['gid'] or
            os.getegid()!=owner['gid'] or os.getgroups() or
            os.environ.get('DBUS_SESSION_BUS_ADDRESS')!='unix:path=/run/user/%d/bus'%owner['uid']):
        _fail('PRIVILEGE_FAILURE')
    expected=_reference_payload(payload)
    channel=socket.socket(fileno=payload['controlFd'])
    if channel.family!=socket.AF_UNIX or channel.type!=socket.SOCK_SEQPACKET: _fail('REFERENCE_PROTOCOL')
    peer=struct.unpack('3i',channel.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
    if peer!=(payload['parentPid'],0,0) or os.getppid()!=payload['parentPid']: _fail('REFERENCE_IDENTITY')
    with open('/proc/self/stat','rb') as stream:ticks=_start_ticks(stream.read())
    unit=payload['unit']
    identity={'pid':os.getpid(),'startTicks':ticks,'sourceSha256':source_sha,'unit':unit,
              'uid':os.getuid(),'gid':os.getgid(),'groups':[]}
    bus=None
    try:
        bus=_ReferenceBus(payload['timeout'])
        ready=_reference_acquire(bus,unit,payload['before'],expected,payload['policy'],payload['timeout'],
                                 payload['deadline'],owner['uid'])
        bus.reference_audit=False
        _reference_send(channel,{'schema':'friday-native-unit-reference/v2','operation':'RefUnit',
            'sequence':0,'status':'HELD','before':payload['before'],**identity,**ready})
        sequence=1
        while True:
            # An established hold has no authority-expiry auto-release. Parent
            # death/EOF disconnects only this own bus; it never claims success.
            value=_reference_receive(channel,None)
            try:
                op=_reference_command(value,sequence)
                os.fstat(source_fd)
                row,refs=_reference_verify(bus,ready,unit,value['expected'])
            except Refused as exc:
                _reference_send(channel,{'error':str(exc),'sequence':sequence});continue
            if op=='check':
                _reference_send(channel,{'schema':'friday-native-unit-reference-check/v2','sequence':sequence,
                    'status':'HELD','properties':row,'refs':refs,'sender':ready['sender'],
                    'managerEpoch':ready['managerEpoch'],'objectPath':ready['objectPath'],**identity})
                sequence+=1;continue
            # One own UnrefUnit on the original connection. For a GC release,
            # earlier UnitRemoved events (e.g. during a held reload) are
            # invalidated and only an exact signal the manager sent AFTER its
            # Unref reply (higher manager serial) is accepted, followed by two
            # non-loading NoSuchUnit reads. This bounds ordering, not cause.
            try:
                removed,gone,after,refs_after=_reference_release(bus,ready,unit,value,payload['timeout'])
            except Refused as exc:
                # The own Unref may already have happened: report, never retry.
                _reference_send(channel,{'error':str(exc),'sequence':sequence});return 70
            bus.close();bus=None
            _reference_send(channel,{'schema':'friday-native-unit-reference-release/v2',
                'operation':'UnrefUnit','sequence':sequence,'status':'RELEASED','expected':value['expected'],
                'gc':value['gc'],'removed':removed,'noSuchUnit':gone,'after':after,'refsAfter':refs_after,
                'sender':ready['sender'],'managerEpoch':ready['managerEpoch'],'objectPath':ready['objectPath'],
                **identity,'calls':[{'method':'UnrefUnit','unit':unit}],'connectionClosed':True})
            return 0
    finally:
        if bus is not None:bus.close()
        channel.close()


class UnitReference:
    """Parent-owned descriptor; never reacquires or releases another holder."""
    def __init__(self,proc,channel,source_fd,child_fd,owner,sha,ticks,timeout):
        self._proc,self._channel,self._source_fd=proc,channel,source_fd
        self._child_fd,self._owner,self._sha,self._ticks=child_fd,dict(owner),sha,ticks
        self._timeout=timeout;self._sequence=1;self._closed=False;self._held=False;self._proof=None
        self._control_identity=self._fd_identity(channel.fileno())
        self._source_identity=self._fd_identity(source_fd)
        self._child_control=os.stat('/proc/%d/fd/%d'%(proc.pid,child_fd))
    @staticmethod
    def _fd_identity(fd):
        st=os.fstat(fd);return (st.st_dev,st.st_ino,st.st_mode)
    @property
    def proof(self):return _copy_json(self._proof)
    def _identity(self):
        import fcntl
        if self._closed:_fail('REFERENCE_CLOSED')
        if (self._proc.poll() is not None or self._fd_identity(self._channel.fileno())!=self._control_identity or
                self._fd_identity(self._source_fd)!=self._source_identity):_fail('REFERENCE_IDENTITY')
        pid=self._proc.pid
        try:
            with open('/proc/%d/stat'%pid,'rb') as stream:ticks=_start_ticks(stream.read())
            with open('/proc/%d/status'%pid) as stream:
                fields=dict(line.split(':',1) for line in stream if ':' in line)
            with open('/proc/%d/cmdline'%pid,'rb') as stream:cmd=stream.read().split(b'\0')[:-1]
            child=os.stat('/proc/%d/fd/%d'%(pid,self._child_fd))
            source=os.stat('/proc/%d/fd/%d'%(pid,self._source_fd))
            bus=None
            if self._proof is not None:
                bus=os.stat('/proc/%d/fd/%d'%(pid,self._proof['bus']['fd']))
        except (OSError,ValueError,KeyError):_fail('REFERENCE_IDENTITY')
        expected=[b'/usr/bin/python3',b'-I',b'-B',('/proc/self/fd/%d'%self._source_fd).encode(),
                  b'--sealed-reference-child',self._sha.encode()]
        if (ticks!=self._ticks or [int(x) for x in fields['Uid'].split()]!=[self._owner['uid']]*4 or
                [int(x) for x in fields['Gid'].split()]!=[self._owner['gid']]*4 or fields['Groups'].split() or
                cmd!=expected or os.getsid(pid)!=pid or
                (child.st_dev,child.st_ino)!=(self._child_control.st_dev,self._child_control.st_ino) or
                (source.st_dev,source.st_ino,source.st_mode)!=self._source_identity):_fail('REFERENCE_IDENTITY')
        if bus is not None and (bus.st_dev,bus.st_ino)!=(self._proof['bus']['dev'],self._proof['bus']['ino']):
            _fail('REFERENCE_IDENTITY')
        seals=fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL
        if fcntl.fcntl(self._source_fd,fcntl.F_GET_SEALS)&seals!=seals:_fail('REFERENCE_IDENTITY')
        st=os.fstat(self._source_fd)
        if hashlib.sha256(os.pread(self._source_fd,st.st_size+1,0)).hexdigest()!=self._sha:_fail('REFERENCE_IDENTITY')
    def _binding(self,value):
        wanted={'pid':self._proc.pid,'startTicks':self._ticks,'sourceSha256':self._sha,'unit':self._proof['unit'],
                'uid':self._owner['uid'],'gid':self._owner['gid'],'groups':[]}
        for key in ('sender','managerEpoch','objectPath'):
            if key in value:wanted[key]=self._proof[key]
        return all(value.get(k)==v for k,v in wanted.items())
    def _request(self,value):
        try:
            self._identity();_reference_send(self._channel,value)
            result=_reference_receive(self._channel,self._timeout)
            if result.get('sequence')!=self._sequence:_fail('REFERENCE_PROTOCOL')
            if 'error' in result:_fail(result['error'] if result['error'] in _ERRORS else 'REFERENCE_PROTOCOL')
            if not self._binding(result):_fail('REFERENCE_IDENTITY')
            self._sequence+=1;return result
        except Exception:
            self._held=True
            raise
    def check(self,expected):
        """Read-only proof against the CURRENT sealed properties."""
        expected=_properties(expected,'REFERENCE_PROTOCOL')
        value=self._request({'op':'check','sequence':self._sequence,'expected':expected})
        if (set(value)!=_REFERENCE_CHECK or value['schema']!='friday-native-unit-reference-check/v2' or
                value['status']!='HELD' or value['properties']!=expected or value['refs'].count(self._proof['sender'])!=1):
            self._held=True;_fail('REFERENCE_PROTOCOL')
        self._identity();return value
    def close(self,*,deadline_monotonic,expected,gc):
        if deadline_monotonic is None:_fail('BAD_TIMEOUT')
        _deadline_check(deadline_monotonic)
        expected=_properties(expected,'REFERENCE_PROTOCOL')
        if type(gc) is not bool:_fail('REFERENCE_PROTOCOL')
        value=self._request({'op':'close','sequence':self._sequence,'deadline':deadline_monotonic,
                             'expected':expected,'gc':gc})
        unit=self._proof['unit'];path=self._proof['objectPath']
        exact={'sender':self._proof['managerEpoch'],'headerPath':_MANAGER_PATH,'name':unit,'objectPath':path}
        if (set(value)!=_REFERENCE_RELEASE or value['schema']!='friday-native-unit-reference-release/v2' or
                value['status']!='RELEASED' or value['operation']!='UnrefUnit' or value['connectionClosed'] is not True or
                value['calls']!=[{'method':'UnrefUnit','unit':unit}] or value['expected']!=expected or value['gc'] is not gc or
                (gc and (type(value['removed']) is not dict or set(value['removed'])!=set(exact)|{'cookie'} or
                         any(value['removed'][k]!=v for k,v in exact.items()) or value['noSuchUnit']!=2 or
                         value['after'] is not None or value['refsAfter'] is not None)) or
                (not gc and (value['removed'] is not None or value['noSuchUnit']!=0 or value['after']!=expected or
                             type(value['refsAfter']) is not list or self._proof['sender'] in value['refsAfter']))):
            self._held=True;_fail('REFERENCE_PROTOCOL')
        try:code=self._proc.wait(timeout=self._timeout)
        except subprocess.TimeoutExpired:self._held=True;_fail('REFERENCE_HELD')
        if code!=0:self._held=True;_fail('REFERENCE_HELD')
        self._channel.close();os.close(self._source_fd);self._closed=True
        return value


def run_unit_reference(owner,home,unit,before,*,deadline_monotonic,timeout_sec=30,policy=None):
    """Acquire one persistent reference with sealed source and closed control.

    ``policy`` (file-only CAS state) selects the single missing-unit branch in
    which this one RefUnit loads and holds the unit.
    """
    import socket,fcntl
    if os.getuid()!=0 or os.geteuid()!=0:_fail('PRIVILEGE_FAILURE')
    # Validate all caller input before descriptors or child creation.
    payload={'owner':owner,'home':home,'unit':unit,'before':before,'timeout':timeout_sec,
             'deadline':deadline_monotonic,'controlFd':3,'parentPid':os.getpid(),'policy':policy}
    expected=_reference_payload(payload)
    source=_source_bytes();sha=hashlib.sha256(source).hexdigest()
    fd=os.memfd_create('jcv-native-reference',os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING)
    parent=None;child=None;proc=None
    try:
        offset=0
        while offset<len(source):
            written=os.write(fd,source[offset:])
            if written<=0:_fail('CHILD_FAILURE')
            offset+=written
        seals=fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd,fcntl.F_ADD_SEALS,seals)
        if fcntl.fcntl(fd,fcntl.F_GET_SEALS)&seals!=seals:_fail('CHILD_FAILURE')
        parent,child=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET|socket.SOCK_CLOEXEC)
        payload['controlFd']=child.fileno();child_number=child.fileno()
        raw=json.dumps(payload,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()
        if len(raw)>_REFERENCE_LIMIT:_fail('BAD_INPUT')
        def demote():os.setgroups([]);os.setgid(owner['gid']);os.setuid(owner['uid']);os.chdir(home)
        env={'HOME':home,'USER':owner['name'],'LOGNAME':owner['name'],'PATH':'/usr/bin:/bin','LANG':'C.UTF-8',
             'LC_ALL':'C.UTF-8','XDG_RUNTIME_DIR':'/run/user/%d'%owner['uid'],
             'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/%d/bus'%owner['uid']}
        proc=subprocess.Popen(['/usr/bin/python3','-I','-B','/proc/self/fd/%d'%fd,'--sealed-reference-child',sha],
            stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,env=env,pass_fds=(fd,child_number),
            preexec_fn=demote,start_new_session=True)
        child.close();child=None
        with open('/proc/%d/stat'%proc.pid,'rb') as stream:ticks=_start_ticks(stream.read())
        proc.stdin.write(raw);proc.stdin.close()
        proof=_reference_receive(parent,min(timeout_sec+2,_remaining(deadline_monotonic)))
        if (set(proof)!=_REFERENCE_READY or proof['schema']!='friday-native-unit-reference/v2' or
                proof['operation']!='RefUnit' or proof['sequence']!=0 or proof['status']!='HELD' or
                proof['before']!=before or proof['properties']!=expected or
                proof['branch']!=('loaded' if policy is None else 'missing') or
                proof['calls']!=[{'method':'RefUnit','unit':unit}] or proof['foreignJobs']!=[] or
                proof['objectPath']!=_load_object_path(unit) or proof['managerUid']!=owner['uid'] or
                type(proof['refs']) is not list or proof['refs'].count(proof['sender'])!=1 or
                type(proof['bus']) is not dict or set(proof['bus'])!={'fd','dev','ino'}):_fail('REFERENCE_PROTOCOL')
        holder=UnitReference(proc,parent,fd,child_number,owner,sha,ticks,timeout_sec);holder._proof=_copy_json(proof)
        if not holder._binding(proof):_fail('REFERENCE_IDENTITY')
        holder._identity();return holder
    except Exception:
        if proc is not None:_kill_manager_group(proc)
        if parent is not None:parent.close()
        if child is not None:child.close()
        os.close(fd)
        raise


_OBSERVED_PREFIX = "jcv-podcast"
_OBJECT_PATH = re.compile(r"/org/freedesktop/systemd1/unit/[A-Za-z0-9_]+\Z")
_PROPERTY_TYPES = {
    "LoadState": ("org.freedesktop.systemd1.Unit", "s"),
    "ActiveState": ("org.freedesktop.systemd1.Unit", "s"),
    "SubState": ("org.freedesktop.systemd1.Unit", "s"),
    "UnitFileState": ("org.freedesktop.systemd1.Unit", "s"),
    "FragmentPath": ("org.freedesktop.systemd1.Unit", "s"),
    "DropInPaths": ("org.freedesktop.systemd1.Unit", "as"),
    "InvocationID": ("org.freedesktop.systemd1.Unit", "ay"),
}
_UINT64_MAX = (1 << 64) - 1


def _timestamp(value):
    """Render systemd's USEC properties like systemctl does in the C locale."""
    if type(value) is not int or isinstance(value, bool) or not 0 <= value <= _UINT64_MAX:
        _fail("SYSTEMD_OBSERVER_INVALID")
    if value in (0, _UINT64_MAX):
        return ""
    try:
        return time.strftime("%a %Y-%m-%d %H:%M:%S %Z", time.localtime(value // 1000000))
    except (OverflowError, OSError, ValueError):
        _fail("SYSTEMD_OBSERVER_INVALID")


def _missing_observation(name):
    # NoSuchUnit projection for a name WITHOUT an on-disk fragment.  The timer
    # row is the pre-existing _MISSING_TIMER constant.  The service row follows
    # the original reader's applicable fields for a private absent service
    # (MainPID=0, Result=success, inactive/dead); that native evidence omits
    # the two inapplicable timer fields, so it is NOT an approved 12-property
    # original baseline row.  A failed GetUnit never permits LoadUnit.
    if name.endswith(".timer"):
        return dict(_MISSING_TIMER)
    row = {key: "" for key in PROPS}
    row.update(LoadState="not-found", ActiveState="inactive", SubState="dead",
               MainPID="0", Result="success")
    return row


_TEMPLATE_UNIT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]*@\.(?:timer|service)\Z")


def _typed_unit_row(bus, name):
    """GetUnit then typed Properties.Get on that object path, on ``bus`` only.

    Returns ``(None, None, None)`` for the exact NoSuchUnit error; never loads.
    """
    path = bus.get_unit(name)
    if path is None: return None, None, None
    if (not isinstance(path, str) or not _OBJECT_PATH.fullmatch(path) or
            path != _load_object_path(name)):
        _fail("SYSTEMD_OBSERVER_INVALID")
    kind = "Service" if name.endswith(".service") else "Timer"
    specs = dict(_PROPERTY_TYPES)
    if kind == "Service":
        specs.update(MainPID=("org.freedesktop.systemd1.Service", "u"),
                     ControlGroup=("org.freedesktop.systemd1.Service", "s"),
                     Result=("org.freedesktop.systemd1.Service", "s"))
    else:
        specs.update(Result=("org.freedesktop.systemd1.Timer", "s"),
                     LastTriggerUSec=("org.freedesktop.systemd1.Timer", "t"),
                     NextElapseUSecRealtime=("org.freedesktop.systemd1.Timer", "t"))
    row = {k: "" for k in PROPS}
    for prop, (interface, signature) in specs.items():
        value = bus.get_property(path, interface, prop, signature)
        if signature == "s":
            if type(value) is not str: _fail("SYSTEMD_OBSERVER_INVALID")
            row[prop] = value
        elif signature in ("u", "t"):
            if type(value) is not int or isinstance(value, bool) or value < 0:
                _fail("SYSTEMD_OBSERVER_INVALID")
            row[prop] = _timestamp(value) if signature == "t" else str(value)
        elif signature == "as":
            if type(value) is not list or any(type(x) is not str for x in value):
                _fail("SYSTEMD_OBSERVER_INVALID")
            row[prop] = " ".join(shlex.quote(x) for x in value)
        elif signature == "ay":
            if type(value) is not bytes or len(value) not in (0, 16):
                _fail("SYSTEMD_OBSERVER_INVALID")
            row[prop] = value.hex()
    env = bus.get_property(path, "org.freedesktop.systemd1.Service", "Environment", "as") if kind == "Service" else []
    if type(env) is not list or any(type(x) is not str for x in env):
        _fail("SYSTEMD_OBSERVER_INVALID")
    return path, row, env


def _unit_refs(bus, path):
    refs = bus.get_property(path, "org.freedesktop.systemd1.Unit", "Refs", "as")
    if type(refs) is not list or len(refs) > 256 or any(type(x) is not str or not x.startswith(":") for x in refs):
        _fail("SYSTEMD_OBSERVER_INVALID")
    return refs


def _absent_allowance(absent, configured):
    """Validate the reader's narrow manager-absence allowance: at most one
    configured, non-template timer name mapped to its exact install path."""
    absent = {} if absent is None else absent
    if (type(absent) is not dict or len(absent) > 1 or
            any(type(n) is not str or n not in configured or not n.endswith(".timer") or
                _TEMPLATE_UNIT.fullmatch(n) or type(p) is not str or not p.startswith("/") or
                p != os.path.normpath(p) or os.path.basename(p) != n or
                any(ord(c) < 32 or ord(c) == 127 for c in p) for n, p in absent.items())):
        _fail("SYSTEMD_OBSERVER_INVALID")
    return dict(absent)


def _canonical_observation(bus, configured, absent=None):
    """Observe an owner manager without causing a unit to be loaded.

    ``bus`` deliberately exposes only ListUnits, ListUnitFiles, GetUnit and
    Properties.Get.  Keeping this protocol independent from ctypes makes the
    refusal rules directly testable without weakening the real implementation.

    ``absent`` (owner decision B3-MANAGER-ABSENCE-20261022) names the one unit
    whose exact on-disk fragment may be listed while GetUnit answers
    NoSuchUnit.  Its row is then the canonical missing row (manager object
    absence), never a Properties.Get reading, and the raw NoSuchUnit plus the
    listed fragment are returned separately as the ``absence`` witness.
    """
    if (type(configured) is not list or len(configured) > 256 or len(set(configured)) != len(configured) or
            any(type(n) is not str or not _MANAGED_UNIT.fullmatch(n) for n in configured)):
        _fail("SYSTEMD_OBSERVER_INVALID")
    absent = _absent_allowance(absent, configured)
    owner = bus.manager_owner()
    if type(owner) is not str or not owner.startswith(":"):
        _fail("SYSTEMD_OBSERVER_INVALID")
    loaded = bus.list_units()
    files = bus.list_unit_files()
    if (type(loaded) is not list or type(files) is not list or len(loaded) > 4096 or len(files) > 4096 or
            any(type(x) is not tuple or len(x) != 2 or type(x[0]) is not str or
                type(x[1]) is not str for x in loaded + files)):
        _fail("SYSTEMD_OBSERVER_INVALID")
    discovered = set(configured)
    loaded_paths = {}
    for name, path in loaded:
        if name.startswith(_OBSERVED_PREFIX):
            if (not _MANAGED_UNIT.fullmatch(name) or not _OBJECT_PATH.fullmatch(path) or
                    path != _load_object_path(name) or name in loaded_paths):
                _fail("SYSTEMD_OBSERVER_INVALID")
            loaded_paths[name] = path; discovered.add(name)
    file_records = {}
    for file_path, state in files:
        if (not file_path.startswith("/") or file_path != os.path.normpath(file_path) or
                "//" in file_path or any(ord(c) < 32 or ord(c) == 127 for c in file_path)):
            _fail("SYSTEMD_OBSERVER_INVALID")
        name = os.path.basename(file_path)
        if name.startswith(_OBSERVED_PREFIX):
            if not _MANAGED_UNIT.fullmatch(name) or not state or any(ord(c) < 32 or ord(c) == 127 for c in state):
                _fail("SYSTEMD_OBSERVER_INVALID")
            previous = file_records.get(name)
            if previous is not None and previous != (file_path, state):
                _fail("SYSTEMD_OBSERVER_INVALID")
            file_records[name] = (file_path, state)
            discovered.add(name)
    rows = {}; environments = {}; absence = {}
    for name in sorted(discovered):
        path, row, env = _typed_unit_row(bus, name)
        if path is None:
            if name in loaded_paths: _fail("SYSTEMD_OBSERVER_INVALID")
            # NoSuchUnit is "not in manager memory", not LoadState=not-found.
            # When a fragment for this exact (non-template) name is on disk,
            # the truthful answer is a refusal rather than a fabricated row.
            if name in file_records and not _TEMPLATE_UNIT.fullmatch(name):
                if absent.get(name) != file_records[name][0]: _fail("UNIT_NOT_LOADED")
                absence[name] = {"getUnit": "NoSuchUnit", "fragmentPath": file_records[name][0],
                                 "unitFileState": file_records[name][1]}
            rows[name] = _missing_observation(name)
            continue
        if name in loaded_paths and loaded_paths[name] != path:
            _fail("SYSTEMD_OBSERVER_INVALID")
        rows[name] = row
        # A held not-found stub keeps its typed row; only an actually-read
        # loaded object contributes Environment (the validator's contract).
        if row["LoadState"] == "loaded": environments[name] = env
    if bus.manager_owner() != owner: _fail("SYSTEMD_OWNER_CHANGED")
    return {"schema": "friday-native-owner-observer/v1", "owner": owner,
            "units": rows, "environment": environments, "absence": absence,
            "discovered": sorted(discovered), "calls": "read-only"}


def _validate_observer_proof(proof, names, owner, source_sha, pid, start_ticks, absent=None):
    keys={"schema","owner","units","environment","absence","discovered","calls",
          "pid","startTicks","sourceSha256","uid","gid","groups"}
    if (type(proof) is not dict or set(proof) != keys or
            proof["schema"] != "friday-native-owner-observer/v1" or
            type(proof["owner"]) is not str or not proof["owner"].startswith(":") or
            proof["calls"] != "read-only" or proof["pid"] != pid or
            proof["startTicks"] != start_ticks or proof["sourceSha256"] != source_sha or
            proof["uid"] != owner["uid"] or proof["gid"] != owner["gid"] or proof["groups"] != [] or
            type(proof["discovered"]) is not list or
            any(type(name) is not str for name in proof["discovered"]) or
            proof["discovered"] != sorted(set(proof["discovered"])) or
            not set(names).issubset(proof["discovered"]) or len(proof["discovered"]) > 4352 or
            type(proof["units"]) is not dict or set(proof["units"]) != set(proof["discovered"]) or
            type(proof["environment"]) is not dict or not set(proof["environment"]).issubset(proof["units"])):
        _fail("CHILD_FAILURE")
    for name,row in proof["units"].items():
        if (type(name) is not str or not _MANAGED_UNIT.fullmatch(name) or
                type(row) is not dict or set(row) != set(PROPS) or
                any(type(value) is not str or any(ord(c)<32 or ord(c)==127 for c in value)
                    for value in row.values())):
            _fail("CHILD_FAILURE")
    for name,values in proof["environment"].items():
        if (proof["units"][name]["LoadState"] != "loaded" or type(values) is not list or
                any(type(value) is not str or any(ord(c)<32 or ord(c)==127 for c in value)
                    for value in values) or (name.endswith(".timer") and values)):
            _fail("CHILD_FAILURE")
    absent=_absent_allowance(absent,list(names))
    if type(proof["absence"]) is not dict or not set(proof["absence"]).issubset(absent):
        _fail("CHILD_FAILURE")
    for name,witness in proof["absence"].items():
        if (witness != {"getUnit":"NoSuchUnit","fragmentPath":absent[name],
                        "unitFileState":witness.get("unitFileState")} or
                type(witness["unitFileState"]) is not str or not witness["unitFileState"] or
                any(ord(c)<32 or ord(c)==127 for c in witness["unitFileState"]) or
                proof["units"][name] != _missing_observation(name) or name in proof["environment"]):
            _fail("CHILD_FAILURE")
    return proof


class _ObserverBus(_SDBus):
    """Narrow libsystemd adapter used only by the non-loading observer."""
    def __init__(self, timeout_sec):
        super().__init__()
        L = self.lib
        L.sd_bus_set_method_call_timeout.argtypes = [ctypes.c_void_p, ctypes.c_uint64]
        L.sd_bus_set_method_call_timeout.restype = ctypes.c_int
        L.sd_bus_message_enter_container.argtypes = [ctypes.c_void_p, ctypes.c_char, ctypes.c_char_p]
        L.sd_bus_message_enter_container.restype = ctypes.c_int
        L.sd_bus_message_exit_container.argtypes = [ctypes.c_void_p]; L.sd_bus_message_exit_container.restype = ctypes.c_int
        L.sd_bus_message_at_end.argtypes = [ctypes.c_void_p, ctypes.c_int]; L.sd_bus_message_at_end.restype = ctypes.c_int
        L.sd_bus_message_read_basic.argtypes = [ctypes.c_void_p, ctypes.c_char, ctypes.c_void_p]
        L.sd_bus_message_read_basic.restype = ctypes.c_int
        L.sd_bus_error_free.argtypes = [ctypes.c_void_p]; L.sd_bus_error_free.restype = ctypes.c_void_p
        if L.sd_bus_set_method_call_timeout(self.bus, int(timeout_sec * 1e6)) < 0:
            self.close(); _fail("SYSTEMD_BUS_UNAVAILABLE")

    def _strings(self, reply, struct_sig):
        if self.lib.sd_bus_message_enter_container(reply, b"a", (b"(" + struct_sig + b")")) <= 0: _fail("SYSTEMD_OBSERVER_INVALID")
        out=[]
        while self.lib.sd_bus_message_enter_container(reply,b"r",struct_sig)>0:
            vals=[ctypes.c_uint32() if c == ord("u") else ctypes.c_char_p() for c in struct_sig]
            if self.lib.sd_bus_message_read(reply,struct_sig,*(ctypes.byref(v) for v in vals))<=0: _fail("SYSTEMD_OBSERVER_INVALID")
            decoded=[int(v.value) if isinstance(v,ctypes.c_uint32) else v.value.decode("utf-8","strict") for v in vals]
            out.append(decoded)
            if self.lib.sd_bus_message_exit_container(reply)<0:_fail("SYSTEMD_OBSERVER_INVALID")
        if self.lib.sd_bus_message_exit_container(reply)<0:_fail("SYSTEMD_OBSERVER_INVALID")
        return out

    def list_units(self):
        reply=self._call("ListUnits")
        try:return [(r[0],r[6]) for r in self._strings(reply,b"ssssssouso")]
        finally:self.lib.sd_bus_message_unref(reply)

    def list_unit_files(self):
        reply=self._call("ListUnitFiles")
        try:return [tuple(r) for r in self._strings(reply,b"ss")]
        finally:self.lib.sd_bus_message_unref(reply)


def _local_observation(unit, timeout, bus=None):
    """One non-loading typed read of exactly ``unit``.

    Helper children pass their own already-open owner connection so the read
    shares the mutation's sender and manager epoch.  No discovery is done.
    """
    if (type(unit) is not str or not _MANAGED_UNIT.fullmatch(unit) or
            type(timeout) not in (int, float) or isinstance(timeout, bool) or not 0 < timeout <= 120):
        _fail("SYSTEMD_PROTOCOL_ERROR")
    own = bus is None
    if own: bus = _ObserverBus(timeout)
    try:
        owner = bus.manager_owner()
        if type(owner) is not str or not owner.startswith(":"): _fail("SYSTEMD_OBSERVER_INVALID")
        path, row, env = _typed_unit_row(bus, unit)
        if path is None: row, env = _missing_observation(unit), None
        if bus.manager_owner() != owner: _fail("SYSTEMD_OWNER_CHANGED")
        return {"owner": owner, "units": {unit: row},
                "environment": {} if env is None else {unit: env}}
    finally:
        if own: bus.close()

def _observer_child(payload, source_sha):
    owner=payload["owner"]
    expected={"HOME":payload["home"],"USER":owner["name"],"LOGNAME":owner["name"],"PATH":"/usr/bin:/bin",
              "LANG":"C.UTF-8","LC_ALL":"C.UTF-8","XDG_RUNTIME_DIR":"/run/user/%d"%owner["uid"],
              "DBUS_SESSION_BUS_ADDRESS":"unix:path=/run/user/%d/bus"%owner["uid"]}
    if (os.getuid(),os.geteuid(),os.getgid(),os.getegid())!=(owner["uid"],owner["uid"],owner["gid"],owner["gid"]) or os.getgroups() or dict(os.environ)!=expected:
        _fail("PRIVILEGE_FAILURE")
    bus=_ObserverBus(payload["timeout"])
    try:proof=_canonical_observation(bus,payload["names"],payload["absent"])
    finally:bus.close()
    with open("/proc/self/stat","rb") as stream:ticks=_start_ticks(stream.read())
    proof.update(pid=os.getpid(),startTicks=ticks,sourceSha256=source_sha,uid=owner["uid"],gid=owner["gid"],groups=[])
    return proof


def observe_owner_units(owner, home, names, *, absent=None, timeout_sec=30):
    """Run the fixed read-only observer as the configured non-root owner."""
    if os.getuid()!=0 or os.geteuid()!=0:_fail("PRIVILEGE_FAILURE")
    if type(timeout_sec) not in (int,float) or isinstance(timeout_sec,bool) or not .05<=timeout_sec<=120:_fail("BAD_TIMEOUT")
    # Reuse the strict account/home validation without broadening an operation.
    dummy={k:"" for k in PROPS};_validate(owner,home,"StartUnit","observer.timer",dummy,timeout_sec)
    if home!=pwd.getpwnam(owner["name"]).pw_dir:_fail("BAD_HOME")
    if type(names) is not list or any(type(n) is not str or not _MANAGED_UNIT.fullmatch(n) for n in names):_fail("BAD_INPUT")
    absent=_absent_allowance(absent,names)
    source=_source_bytes();sha=hashlib.sha256(source).hexdigest();payload={"owner":owner,"home":home,"names":names,"absent":absent,"timeout":timeout_sec}
    raw=json.dumps(payload,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
    if len(raw)>_MAX_INPUT:_fail("BAD_INPUT")
    import fcntl
    fd=os.memfd_create("jcv-native-observer",os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING);proc=None
    try:
        offset=0
        while offset<len(source):
            written=os.write(fd,source[offset:])
            if written<=0:_fail("CHILD_FAILURE")
            offset+=written
        os.lseek(fd,0,os.SEEK_SET);seals=fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd,fcntl.F_ADD_SEALS,seals)
        if fcntl.fcntl(fd,fcntl.F_GET_SEALS)&seals!=seals:_fail("CHILD_FAILURE")
        def demote():os.setgroups([]);os.setgid(owner["gid"]);os.setuid(owner["uid"]);os.chdir(home)
        env={"HOME":home,"USER":owner["name"],"LOGNAME":owner["name"],"PATH":"/usr/bin:/bin","LANG":"C.UTF-8","LC_ALL":"C.UTF-8",
             "XDG_RUNTIME_DIR":"/run/user/%d"%owner["uid"],"DBUS_SESSION_BUS_ADDRESS":"unix:path=/run/user/%d/bus"%owner["uid"]}
        proc=subprocess.Popen(["/usr/bin/python3","-I","-B","/proc/self/fd/%d"%fd,"--sealed-observer-child",sha],stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,env=env,pass_fds=(fd,),preexec_fn=demote,start_new_session=True)
        with open("/proc/%d/stat"%proc.pid,"rb") as stream:ticks=_start_ticks(stream.read())
        try:out,_=proc.communicate(raw,timeout=timeout_sec+2)
        except subprocess.TimeoutExpired:_kill_manager_group(proc);_fail("CHILD_TIMEOUT")
        if proc.returncode or len(out)>_MAX_MANAGER_INPUT:
            try:error=_strict_load(out).get("error")
            except Exception:error=None
            _fail(error if error in _ERRORS else "CHILD_FAILURE")
        proof=_strict_load(out)
        return _validate_observer_proof(proof,names,owner,sha,proc.pid,ticks,absent)
    finally:
        if proc is not None and proc.poll() is None:_kill_manager_group(proc)
        os.close(fd)


def _main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("--sealed-child", "--sealed-manager-child", "--sealed-load-child", "--sealed-reference-child", "--sealed-observer-child") or not re.fullmatch(r"[0-9a-f]{64}", sys.argv[2]):
        return 64
    manager = sys.argv[1] == "--sealed-manager-child"
    load = sys.argv[1] == "--sealed-load-child"
    reference = sys.argv[1] == "--sealed-reference-child"
    observer = sys.argv[1] == "--sealed-observer-child"
    limit = _MAX_MANAGER_INPUT if manager or load or reference or observer else _MAX_INPUT
    raw = sys.stdin.buffer.read(limit + 1)
    try:
        fd_match = re.fullmatch(r"/proc/self/fd/([0-9]+)", sys.argv[0])
        if not fd_match:
            _fail("CHILD_FAILURE")
        source_fd = int(fd_match.group(1))
        actual = b""
        offset = 0
        while True:
            part = os.pread(source_fd, 1048576, offset)
            if not part: break
            actual += part; offset += len(part)
            if len(actual) > 1048576: _fail("CHILD_FAILURE")
        if hashlib.sha256(actual).hexdigest() != sys.argv[2]:
            _fail("CHILD_FAILURE")
        if len(raw) > limit: _fail("BAD_INPUT")
        p = _strict_load(raw)
        if reference:
            _reference_payload(p)
            return _reference_child(p, sys.argv[2], source_fd)
        if observer:
            if type(p) is not dict or set(p)!={"owner","home","names","absent","timeout"}:_fail("BAD_INPUT")
            dummy={k:"" for k in PROPS};_validate(p["owner"],p["home"],"StartUnit","observer.timer",dummy,p["timeout"])
            if p["home"]!=pwd.getpwnam(p["owner"]["name"]).pw_dir:_fail("BAD_HOME")
            if type(p["names"]) is not list or any(type(n) is not str or not _MANAGED_UNIT.fullmatch(n) for n in p["names"]):_fail("BAD_INPUT")
            _absent_allowance(p["absent"],p["names"])
            data=_observer_child(p,sys.argv[2])
        elif load:
            _validate_load_payload(p)
            data = _unit_load_child(p, sys.argv[2])
        elif manager:
            _validate_manager_payload(p)
            data = _manager_child(p, sys.argv[2])
        else:
            required = {"owner","home","operation","unit","before","timeout"}
            if type(p) is not dict or set(p) not in (required, required | {"deadline"}): _fail("BAD_INPUT")
            _validate(p["owner"], p["home"], p["operation"], p["unit"], p["before"], p["timeout"])
            _deadline_check(p.get("deadline"))
            data = _child(p, sys.argv[2])
        sys.stdout.write(json.dumps(data, separators=(",", ":"), ensure_ascii=True))
        return 0
    except Refused as exc:
        sys.stdout.write(json.dumps({"error": str(exc)}, separators=(",", ":")))
        return 70


if __name__ == "__main__":
    raise SystemExit(_main())
