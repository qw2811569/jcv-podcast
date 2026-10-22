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


# Staging deadline service prep (Pi ACCEPT_DESIGN 8cc8d0b2…, F5).  One fixed
# root LIBRARY fixture -- no CLI action, flag, driver, wrapper or factory -- that
# takes exactly one own RefUnit on the fixed staging service and holds it in the
# existing sealed reference child until one own GC UnrefUnit.  The timer
# reference contract above (_reference_payload, allowlists, before, missing
# branch) is unchanged; the new sealed payload is reachable only through its
# exact schema discriminator inside --sealed-reference-child.
_ERRORS.update({'PREP_NOT_VERIFIED', 'PREP_RECEIVER_REQUIRED', 'PREP_IDENTITY', 'PREP_METADATA',
                'PREP_POLICY_DRIFT', 'PREP_BUSY', 'PREP_FILES_UNSUPPORTED', 'PREP_JOURNAL',
                'PREP_HELD', 'PREP_LOST', 'PREP_UNKNOWN_PARTIAL', 'PREP_CLOSED'})
_PREP_PAYLOAD_SCHEMA = 'friday-native-staging-service-prep-payload/v1'
_PREP_CHILD_SCHEMA = 'friday-native-staging-service-prep-child/v1'
_PREP_SCHEMA = 'friday-native-staging-service-prep/v1'
_PREP_IDENTITY = {'name': 'jcv-staging', 'project': 'jcv-code-dev-20261005', 'instanceId': '3948745368206475401'}
_PREP_SERVICE = 'jcv-podcast@friday-cards-deadline.service'
_PREP_TEMPLATE = 'jcv-podcast@.service'
_PREP_TIMER = 'jcv-podcast-friday-cards-deadline.timer'
_PREP_WINDOW = 3600
_PREP_DIR = 'staging-service-prep'
_PREP_NAMESPACE_OWNER = 0     # root custody; only SYNTHETIC tests rebind it
_PREP_MANIFEST = 'deploy/vm-runtime-manifest.json'
_PREP_ID = re.compile(r'prep-[0-9a-f]{32}\Z')
_PREP_REASON = re.compile(r'[A-Z][A-Z0-9_]{0,63}\Z')
_PREP_ENV = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)=([^\s"\'\\%$;`]*)\Z')
_PREP_ALLOWED = {'Unit': {'Description'},
                 'Service': {'Type', 'WorkingDirectory', 'ExecStartPre', 'ExecStart', 'ExecStopPost', 'Environment',
                             'UMask', 'TimeoutStartSec', 'TimeoutStopSec', 'KillMode', 'MemoryHigh', 'CPUQuota',
                             'TasksMax', 'Nice', 'StandardOutput', 'StandardError'}}
# Closed v1 specifier rule for the EXISTING template bytes: only the instance
# specifier %i, and only in the directives the template actually uses it in;
# CPUQuota's literal percent (not specifier-expanded) only as N%.  Every other
# '%' (another or ambiguous specifier, %%, a trailing '%') and any '%' in
# Environment stays unsupported.
_PREP_SPECIFIER_KEYS = frozenset(('Description', 'ExecStartPre', 'ExecStart', 'ExecStopPost',
                                  'StandardOutput', 'StandardError'))
_PREP_CPU_QUOTA = re.compile(r'[1-9][0-9]{0,4}%\Z')
_PREP_STATUS = {'INTENT': 'INTENT', 'REF_ATTEMPTED': 'REF_ATTEMPTED', 'REFUSED': 'REFUSED', 'READY': 'HELD',
                'CHECK': 'HELD', 'INDEX_ADVANCE': 'HELD', 'CLOSE_INTENT': 'HELD', 'UNREF_SENT': 'UNREF_SENT',
                'RELEASED': 'RELEASED',
                'HELD': 'HELD_REQUIRES_OWNER', 'LOST': ('LOST', 'UNKNOWN_PARTIAL')}
_PREP_RECORD_KEYS = frozenset((
    'schema', 'prepId', 'stage', 'sequence', 'priorRecordSha256', 'identity', 'owner', 'bootstrapWitness',
    'closureSha256', 'policyWitness', 'deadlineMonotonic', 'parentIdentity', 'childIdentity', 'sourceMemfd',
    'controlIdentity', 'managerEpoch', 'managerUid', 'sender', 'bus', 'unit', 'objectPath', 'before',
    'expected', 'observed', 'inventoryWitness', 'jobs', 'events', 'calls', 'refs', 'status', 'reason',
    'formal', 'deployAllowed'))
_PREP_CHILD_IDENTITY = ('pid', 'startTicks', 'sourceSha256', 'unit', 'uid', 'gid', 'groups', 'prepId')
_PREP_CONN = ('managerEpoch', 'managerUid', 'sender', 'bus', 'objectPath')
_PREP_MESSAGES = {'BEFORE': {'before', *_PREP_CONN},
                  'READY': {'observed', 'calls', 'events', *_PREP_CONN},
                  'CHECK': {'observed', 'events', *_PREP_CONN},
                  'FENCE': {'observed', 'events', *_PREP_CONN},
                  'WATCH_READY': {'watchMapSha256', 'events', *_PREP_CONN},
                  'TAIL': {'observed', 'events', *_PREP_CONN},
                  'EVENTS': {'events', *_PREP_CONN},
                  'UNREF_SENT': {'cookie', 'calls', *_PREP_CONN},
                  'RELEASED': {'removed', 'noSuchUnit', 'jobs', 'calls', 'events', 'connectionClosed', *_PREP_CONN},
                  'ERROR': {'error', 'refSent', 'unrefSent', 'events'}}
# Process-lifetime references to fixtures whose connection must stay
# physically held after a refusal (HELD_REQUIRES_OWNER); never released here.
_PREP_HELD = []


def _prep_dropin_names():
    """Every drop-in directory name systemd searches for the fixed instance:
    instance and template ``.d``, each dash-truncated prefix, ``service.d``."""
    names = {'service.d'}
    for name in (_PREP_SERVICE, _PREP_TEMPLATE):
        names.add(name + '.d'); stem = name[:-len('.service')]
        names.update(stem[:i + 1] + '.service.d' for i, c in enumerate(stem) if c == '-')
    return frozenset(names)


def _prep_pin(directory, pin):
    pin = _absolute(pin); parent, _, leaf = pin.rpartition('/')
    if (parent.rpartition('/')[0] != directory or parent.rpartition('/')[2] not in _prep_dropin_names() or
            not leaf.endswith('.conf') or len(leaf) <= 5):
        _fail('PREP_FILES_UNSUPPORTED')
    return pin


def _prep_paths(policy):
    """The fixed prep file set, derived only from the verified host policy."""
    home = _absolute(policy['home']); directory = _absolute(policy['unitInstallDir'])
    if directory != home + '/.config/systemd/user' or directory not in policy['unitDirs']:
        _fail('PREP_FILES_UNSUPPORTED')
    return {'directory': directory, 'template': directory + '/' + _PREP_TEMPLATE,
            'pin': _prep_pin(directory, policy['pinFile']), 'config': _absolute(policy['configPath']),
            'manifest': _absolute(policy['repo']) + '/' + _PREP_MANIFEST}


def _prep_expected_properties(template, pin):
    """The service-applicable twelve fields after the one RefUnit (v1)."""
    return {'LoadState': 'loaded', 'ActiveState': 'inactive', 'SubState': 'dead', 'UnitFileState': 'static',
            'MainPID': '0', 'ControlGroup': '', 'FragmentPath': template, 'DropInPaths': shlex.quote(pin),
            'InvocationID': '', 'Result': 'success', 'LastTriggerUSec': '', 'NextElapseUSecRealtime': ''}


def _prep_expected(template_text, pin_text, template, pin, digests):
    """Closed v1 parse of the approved template and pin bytes.

    The result is the EXPECTED projection only; it never stands in for an
    observed manager value.  EnvironmentFile, specifiers, reset/override,
    quoting, [Install] or any unmodelled directive is unsupported."""
    if (type(digests) is not dict or set(digests) != set(_PIN_KEYS) or
            any(type(v) is not str or not _SHA256.fullmatch(v) for v in digests.values())):
        _fail('PREP_FILES_UNSUPPORTED')
    sections = _unit_sections(template_text, 'PREP_FILES_UNSUPPORTED')
    if set(sections) != {'Unit', 'Service'}: _fail('PREP_FILES_UNSUPPORTED')
    environment = []; names = set()
    for section, pairs in sections.items():
        for key, value in pairs:
            if key not in _PREP_ALLOWED[section] or not value: _fail('PREP_FILES_UNSUPPORTED')
            if key == 'CPUQuota':
                if '%' in value and not _PREP_CPU_QUOTA.fullmatch(value): _fail('PREP_FILES_UNSUPPORTED')
            elif '%' in value and (key not in _PREP_SPECIFIER_KEYS or
                                   re.search(r'%(?!i)', value) or value.count('%') != value.count('%i')):
                _fail('PREP_FILES_UNSUPPORTED')
            if key == 'Environment':
                match = _PREP_ENV.fullmatch(value)
                if match is None or match.group(1) in names or match.group(1) in _PIN_KEYS.values():
                    _fail('PREP_FILES_UNSUPPORTED')
                names.add(match.group(1)); environment.append(value)
    if [(k, v) for k, v in sections['Service'] if k == 'Type'] != [('Type', 'oneshot')]:
        _fail('PREP_FILES_UNSUPPORTED')
    desired = [('Environment', _PIN_KEYS[k] + '=' + digests[k]) for k in _PIN_KEYS]
    pins = _unit_sections(pin_text, 'PREP_FILES_UNSUPPORTED')
    if set(pins) != {'Service'} or pins['Service'] != desired: _fail('PREP_FILES_UNSUPPORTED')
    return {'properties': _prep_expected_properties(template, pin),
            'environment': environment + [value for _key, value in desired]}


def _prep_expected_shape(expected, template, pin):
    if (type(expected) is not dict or set(expected) != {'properties', 'environment'} or
            expected['properties'] != _prep_expected_properties(template, pin) or
            type(expected['environment']) is not list or not 2 <= len(expected['environment']) <= 128):
        _fail('BAD_INPUT')
    names = []
    for value in expected['environment']:
        match = _PREP_ENV.fullmatch(value) if type(value) is str else None
        if match is None: _fail('BAD_INPUT')
        names.append(match.group(1))
    if (len(set(names)) != len(names) or names[-2:] != list(_PIN_KEYS.values()) or
            any(not _SHA256.fullmatch(v.split('=', 1)[1]) for v in expected['environment'][-2:])):
        _fail('BAD_INPUT')


def _prep_deadline(deadline):
    if type(deadline) not in (int, float): _fail('BAD_TIMEOUT')
    _deadline_check(deadline)
    if deadline - time.monotonic() > _PREP_WINDOW + 1: _fail('BAD_TIMEOUT')


def _prep_payload(payload):
    """Exact sealed prep payload (selected by its schema discriminator only)."""
    keys = {'schema', 'prepId', 'owner', 'home', 'unit', 'template', 'pinFile', 'expected', 'deadline',
            'timeout', 'controlFd', 'parentPid'}
    if type(payload) is not dict or set(payload) != keys or payload['schema'] != _PREP_PAYLOAD_SCHEMA:
        _fail('BAD_INPUT')
    p = payload
    _validate(p['owner'], p['home'], 'StartUnit', _PREP_TIMER, {k: '' for k in PROPS}, p['timeout'])
    if p['home'] != pwd.getpwnam(p['owner']['name']).pw_dir: _fail('BAD_HOME')
    if p['unit'] != _PREP_SERVICE: _fail('BAD_UNIT')
    if type(p['prepId']) is not str or not _PREP_ID.fullmatch(p['prepId']): _fail('BAD_INPUT')
    directory = p['home'] + '/.config/systemd/user'
    if p['template'] != directory + '/' + _PREP_TEMPLATE: _fail('BAD_INPUT')
    if _prep_pin(directory, p['pinFile']) != p['pinFile']: _fail('BAD_INPUT')
    _prep_expected_shape(p['expected'], p['template'], p['pinFile'])
    if (type(p['controlFd']) is not int or p['controlFd'] < 3 or
            type(p['parentPid']) is not int or p['parentPid'] <= 0): _fail('BAD_INPUT')
    _prep_deadline(p['deadline'])
    return p['expected']


def _prep_zero_jobs(rows):
    """The prep window requires the COMPLETE ListJobs to be empty: any job of
    any unit refuses (not the target-only foreignJobs=[] of _ManagerState)."""
    _ManagerState((), 'reference').check_jobs(rows)
    if rows: _fail('SYSTEMD_JOB_CONFLICT')
    return []


class _PrepWatch:
    """Signal ledger installed before the RefUnit.  Until READY, and again
    from the start of close, any job or manager signal refuses.  While held,
    the legal B3 history (reload, N timer Start/Stop jobs) is recorded and
    never dropped; a job naming the SERVICE (it would execute) fails closed
    and stays failed (the bus keeps the callback error)."""
    def __init__(self):
        # strict: jobs/manager refuse (acquisition and close window).
        # closing: the pre-Unref strict window -- an already received service
        # invalidation (PropertiesChanged/UnitNew/UnitRemoved) refuses too.
        # gc: after the own Unref, the own GC signals are expected history.
        self.events = []; self.strict = True; self.closing = False; self.gc = False; self.cursor = 0
        self.ordinary = 0; self.gaps = 0
    def _add(self, event):
        if self.ordinary >= _PREP_LEDGER_LIMIT: _fail('SYSTEMD_JOB_CONFLICT')
        self.events.append(event); self.ordinary += 1
    def room(self):
        """Ordinary lifetime capacity left (history included; never reset)."""
        return _PREP_LEDGER_LIMIT - self.ordinary
    def _gap(self, marker):
        """A watch source-gap marker uses its own bounded reserve, never the
        ordinary capacity (a full ledger can still name its gap)."""
        if self.gaps >= _PREP_GAP_RESERVE: _fail('PREP_WATCH_GAP')
        self.events.append(marker); self.gaps += 1
    def job(self, member, job_id, path, unit, result=None):
        _ManagerState((), 'reference').job(member, job_id, path, unit, result)
        self._add({'signal': member, 'job': job_id, 'unit': unit, 'result': result})
        if self.strict or unit == _PREP_SERVICE: _fail('SYSTEMD_JOB_CONFLICT')
    def manager(self, member, value):
        self._add({'signal': member, 'value': value})
        if self.strict: _fail('SYSTEMD_MANAGER_CONFLICT')
    def owner(self, name, old, new):
        self._add({'signal': 'NameOwnerChanged', 'name': name, 'old': old, 'new': new})
        if self.closing and not self.gc: _fail('SYSTEMD_OWNER_CHANGED')
    def load(self, member, name, path, interface):
        self._add({'signal': member, 'unit': name, 'path': path, 'interface': interface})
        if self.closing and not self.gc: _fail('SYSTEMD_PROPERTIES_CHANGED')
    def take(self):
        """Every event not yet sent (the caller chunks it); none is left behind."""
        new = self.events[self.cursor:]; self.cursor = len(self.events)
        return _copy_json(new)


def _prep_absent(bus):
    """Manager absence on the holder connection: two exact non-loading
    NoSuchUnit reads of the service and of N, the complete ListJobs empty
    around them.  No Properties are read for an absent object."""
    absent = {'service': [], 'timer': [], 'jobs': []}
    for _ in range(2):
        bus.drain(); absent['jobs'].append(_prep_zero_jobs(bus.jobs()))
        for key, name in (('service', _PREP_SERVICE), ('timer', _PREP_TIMER)):
            if bus.get_unit(name) is not None: _fail('SYSTEMD_STATE_MISMATCH')
            absent[key].append('NoSuchUnit')
    bus.drain(); absent['jobs'].append(_prep_zero_jobs(bus.jobs())); bus.drain()
    return {'managerAbsent': absent}


def _prep_verify(bus, conn, expected):
    """Read-only holder proof on the ORIGINAL connection; never Ref/Unref."""
    bus.drain(); _prep_zero_jobs(bus.jobs()); bus.drain()
    if bus.manager_owner() != conn['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
    if bus.unique_name() != conn['sender'] or bus.bus_fd() != conn['bus']['fd']: _fail('REFERENCE_IDENTITY')
    st = os.fstat(conn['bus']['fd'])
    if (st.st_dev, st.st_ino) != (conn['bus']['dev'], conn['bus']['ino']): _fail('REFERENCE_IDENTITY')
    found, row, env = _typed_unit_row(bus, _PREP_SERVICE)
    if found != conn['objectPath'] or row != expected['properties'] or env != expected['environment']:
        _fail('SYSTEMD_PROPERTIES_CHANGED')
    refs = _unit_refs(bus, found)
    if refs != [conn['sender']]: _fail('REFERENCE_NOT_OWNED')
    _prep_zero_jobs(bus.jobs()); bus.drain()
    if bus.manager_owner() != conn['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
    return {'properties': row, 'environment': env, 'refs': refs}


# ---- F5-C1 v3 close watch (Pi ACCEPT_DESIGN 7feb1860…, Root v3, Pi §2-5) ----
# One parent-armed inotify queue over FIXED sources derived from the original
# holds, the last durable accepted policy and the verified bootstrap closure;
# handed to the sealed child (its single reader) with a four-seal RO map over
# the same SEQPACKET.  The map is data only: never opened, executed or used to
# add watches or select authority.  Limits: map <= 1 MiB, watches <= 512.
_ERRORS.update({'PREP_WATCH_GAP', 'PREP_SINK_GAP'})
_PREP_WATCH_SCHEMA = 'friday-native-staging-service-prep-watch/v1'
_PREP_WATCH_MAP_SCHEMA = 'friday-native-staging-service-prep-watch-map/v1'
_PREP_WATCH_LIMIT = 512
_PREP_WATCH_MAP_LIMIT = 1048576
_PREP_WATCH_EVENTS_LIMIT = 4096
# Child signal ledger: ordinary lifetime capacity + a separate bounded reserve
# for watch source-gap markers (a drain emits at most two: its first cause and
# a capacity/parse tail -- and a gapped drain always ends the close).
_PREP_LEDGER_LIMIT, _PREP_GAP_RESERVE = 4096, 2
_IN_MODIFY, _IN_ATTRIB, _IN_CLOSE_WRITE = 0x2, 0x4, 0x8
_IN_MOVED_FROM, _IN_MOVED_TO, _IN_CREATE, _IN_DELETE = 0x40, 0x80, 0x100, 0x200
_IN_DELETE_SELF, _IN_MOVE_SELF, _IN_UNMOUNT, _IN_Q_OVERFLOW, _IN_IGNORED = 0x400, 0x800, 0x2000, 0x4000, 0x8000
_IN_ONLYDIR, _IN_MASK_ADD = 0x1000000, 0x20000000
_PREP_FILE_MASK = _IN_MODIFY | _IN_ATTRIB | _IN_CLOSE_WRITE | _IN_DELETE_SELF | _IN_MOVE_SELF
_PREP_DIR_MASK = (_IN_CREATE | _IN_DELETE | _IN_MOVED_FROM | _IN_MOVED_TO | _IN_ATTRIB |
                  _IN_DELETE_SELF | _IN_MOVE_SELF)
_PREP_GAP_BITS = _IN_UNMOUNT | _IN_Q_OVERFLOW | _IN_IGNORED
_PREP_FILE_ROLES = frozenset(('held-file', 'policy-file', 'bootstrap-file', 'closure-file'))
_PREP_ROLES = _PREP_FILE_ROLES | {'namespace'}


def _prep_libc():
    lib = ctypes.CDLL(None, use_errno=True)
    lib.inotify_init1.argtypes = [ctypes.c_int]; lib.inotify_init1.restype = ctypes.c_int
    lib.inotify_add_watch.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
    lib.inotify_add_watch.restype = ctypes.c_int
    return lib


def _prep_inotify_read(fd):
    """One non-blocking read; b'' is EAGAIN (the queue is empty)."""
    try: return os.read(fd, 65536)
    except BlockingIOError: return b''


def _prep_inotify_events(raw):
    """Decode one raw batch -> (events, parse gap).  Every COMPLETE record
    before an undecodable tail (short header, length past the end, bad name)
    is returned in order; the tail itself is only an explicit gap marker
    (offset, bytes), never guessed into an event."""
    import struct
    out = []; i = 0
    while i < len(raw):
        start = i
        if len(raw) - i < 16: return out, _prep_gap_marker('parse', offset=start, tailBytes=len(raw) - start)
        wd, mask, cookie, size = struct.unpack_from('iIII', raw, i); i += 16
        if size > len(raw) - i: return out, _prep_gap_marker('parse', offset=start, tailBytes=len(raw) - start)
        try: name = raw[i:i + size].split(b'\0', 1)[0].decode('utf-8', 'strict')
        except UnicodeError: return out, _prep_gap_marker('parse', offset=start, tailBytes=len(raw) - start)
        i += size
        out.append({'signal': 'inotify', 'wd': wd, 'mask': mask, 'cookie': cookie, 'name': name})
    return out, None


def _prep_gap_marker(kind, **detail):
    """An explicit watch SOURCE gap in the ledger (parse / overflow / unmount /
    ignored / unknown-wd / limit): the ledger is not a complete drain."""
    return {'signal': 'inotify-gap', 'gap': kind, **detail}


def _prep_watch_gap(event, index):
    if event['wd'] == -1 or event['mask'] & _IN_Q_OVERFLOW: return 'overflow'
    if event['mask'] & _IN_UNMOUNT: return 'unmount'
    if event['mask'] & _IN_IGNORED: return 'ignored'
    if event['wd'] not in index: return 'unknown-wd'
    return None


def _prep_inotify_fdinfo(fd):
    """Kernel fdinfo of an inotify queue: wd, ino, kernel-encoded sdev, mask (hex)."""
    rows = {}
    try:
        with open('/proc/self/fdinfo/%d' % fd) as stream: text = stream.read(1048576)
        for line in text.splitlines():
            if not line.startswith('inotify '): continue
            fields = dict(part.split(':', 1) for part in line.split()[1:] if ':' in part)
            wd = int(fields['wd'], 16)
            if wd in rows: _fail('PREP_WATCH_GAP')
            rows[wd] = {'ino': int(fields['ino'], 16), 'sdev': int(fields['sdev'], 16), 'mask': int(fields['mask'], 16)}
    except (OSError, KeyError, ValueError): _fail('PREP_WATCH_GAP')
    return rows


def _prep_watch_verify(fd, watches):
    """The kernel's watch set equals the sealed map exactly: wd set, inode,
    device (kernel sdev = major<<20|minor, compared by major/minor) and the
    persistent event mask (operation flags such as ONLYDIR are not kept)."""
    rows = _prep_inotify_fdinfo(fd)
    if set(rows) != {w['wd'] for w in watches}: _fail('PREP_WATCH_GAP')
    for w in watches:
        row = rows[w['wd']]
        if (row['ino'] != w['ino'] or row['mask'] != w['mask'] or
                (row['sdev'] >> 20, row['sdev'] & 0xfffff) != (os.major(w['dev']), os.minor(w['dev']))):
            _fail('PREP_WATCH_GAP')


def _prep_watch_relevant(event, index):
    """Gap bits and unknown wds refuse; an inode watch counts every event; a
    namespace watch counts events on itself or naming a fixed next component
    (whole-directory bindings use ['*'])."""
    if _prep_watch_gap(event, index) is not None: _fail('PREP_WATCH_GAP')
    watch = index[event['wd']]
    return any(b['role'] != 'namespace' or b['names'] == ['*'] or not event['name'] or event['name'] in b['names']
               for b in watch['bindings'])


def _prep_watch_drain(fd, index, add, gap=None, room=None):
    """Bounded complete drain to EAGAIN by the single reader.  Every decoded
    event enters the ledger (``add``) in order before it is judged; any
    relevant one refuses; nothing received is dropped or used to reset a
    baseline.  A source gap (overflow / unmount / ignored / unknown wd / a
    parse tail / the drain limit / the consumer's actual remaining ``room``)
    still accounts every decoded event of that batch it has room for, adds an
    explicit marker (``gap``: at most two per drain -- the first cause and a
    capacity/parse tail) and stops reading: PREP_WATCH_GAP, never a claimed
    complete drain.  Events past the capacity are only counted."""
    gap = add if gap is None else gap
    relevant = False; count = 0; gapped = False
    while not gapped:
        raw = _prep_inotify_read(fd)
        if not raw: break
        events, parse = _prep_inotify_events(raw)
        for position, event in enumerate(events):
            full = 'limit' if count >= _PREP_WATCH_EVENTS_LIMIT else 'capacity' if room is not None and room() <= 0 else None
            if full is not None:
                gap(_prep_gap_marker(full, unaccountedEvents=len(events) - position,
                                     tailBytes=0 if parse is None else parse['tailBytes']))
                gapped = True; parse = None; break
            count += 1; add(event)
            kind = _prep_watch_gap(event, index)
            if kind is not None:
                if not gapped: gap(_prep_gap_marker(kind, wd=event['wd'], mask=event['mask']))
                gapped = True
            elif _prep_watch_relevant(event, index): relevant = True
        if parse is not None: gap(parse); gapped = True
    if gapped: _fail('PREP_WATCH_GAP')
    if relevant: _fail('SYSTEMD_FILES_CHANGED')


def _prep_entry_witness(st):
    """native_entry._signature: the full bootstrap/closure custody witness
    (ctime included -- no prep-private relaxation for these files)."""
    return [st.st_dev, st.st_ino, st.st_mode, st.st_uid, st.st_gid, st.st_size, st.st_mtime_ns, st.st_ctime_ns]


def _prep_fd_sha(fd, limit):
    st = os.fstat(fd)
    if not stat.S_ISREG(st.st_mode) or st.st_size > limit: _fail('PREP_FILES_UNSUPPORTED')
    digest = hashlib.sha256(); offset = 0
    while True:
        part = os.pread(fd, 1048576, offset)
        if not part: break
        digest.update(part); offset += len(part)
        if offset > limit: _fail('PREP_FILES_UNSUPPORTED')
    if offset != st.st_size: _fail('SYSTEMD_FILES_CHANGED')
    return digest.hexdigest()


class _PrepHostWatch:
    """Parent-held close watch: the inotify queue, the RO no-follow CLOEXEC
    data FDs it was armed through (kept until the close ends) and the sealed
    RO map.  Before the handoff the parent is the only reader; after it, the
    child.  The parent keeps a non-reading duplicate of the queue."""
    def __init__(self):
        self.lib = _prep_libc(); fd = self.lib.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
        if fd < 0: _fail('PREP_WATCH_GAP')
        self.fd = fd; self.watches = {}; self.owned = []; self.dirs = {}; self.files = {}
        self.map_fd = None; self.map_sha = None; self.map_bytes = None

    def add(self, fd, role, path, names):
        if role not in _PREP_ROLES: _fail('PREP_WATCH_GAP')
        st = os.fstat(fd); directory = stat.S_ISDIR(st.st_mode)
        if (role == 'namespace') != directory or (not directory and not stat.S_ISREG(st.st_mode)): _fail('PREP_WATCH_GAP')
        mask = _PREP_DIR_MASK if directory else _PREP_FILE_MASK
        wd = self.lib.inotify_add_watch(self.fd, ('/proc/self/fd/%d' % fd).encode(),
                                        mask | _IN_MASK_ADD | (_IN_ONLYDIR if directory else 0))
        if wd <= 0: _fail('PREP_WATCH_GAP')
        watch = self.watches.setdefault(wd, {'wd': wd, 'dev': st.st_dev, 'ino': st.st_ino, 'mask': 0, 'bindings': []})
        if (watch['dev'], watch['ino']) != (st.st_dev, st.st_ino): _fail('PREP_WATCH_GAP')
        watch['mask'] |= mask
        binding = {'role': role, 'path': path, 'names': sorted(set(names))}
        if binding not in watch['bindings']: watch['bindings'].append(binding)
        if len(self.watches) > _PREP_WATCH_LIMIT: _fail('PREP_WATCH_GAP')

    def directory(self, path):
        """No-follow open of one directory through its held parent; kept."""
        if path in self.dirs: return self.dirs[path]
        try:
            if path == '/': fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
            else:
                fd = os.open(os.path.basename(path), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC,
                             dir_fd=self.directory(os.path.dirname(path)))
        except OSError: _fail('PREP_FILES_UNSUPPORTED')
        self.dirs[path] = fd; self.owned.append(fd); return fd

    def open_file(self, path):
        if path in self.files: return self.files[path]
        try:
            fd = os.open(os.path.basename(path), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                         dir_fd=self.directory(os.path.dirname(path)))
        except OSError: _fail('PREP_FILES_UNSUPPORTED')
        self.files[path] = fd; self.owned.append(fd); return fd

    def ancestry(self, path):
        """Namespace watches on every existing ancestor of ``path``, filtered
        by the fixed next component; a missing component ends the walk at the
        nearest existing ancestor (the missing suffix stays a fixed name)."""
        path = _absolute(path); parts = [p for p in path.split('/') if p]; current = '/'
        for part in parts:
            fd = self.directory(current); self.add(fd, 'namespace', current, [part])
            try: st = os.stat(part, dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError: return False
            except OSError: _fail('PREP_FILES_UNSUPPORTED')
            if stat.S_ISLNK(st.st_mode): _fail('PREP_FILES_UNSUPPORTED')
            if not stat.S_ISDIR(st.st_mode): return True
            current = (current.rstrip('/') + '/' + part)
        return True

    def fresh(self):
        """Every held directory/file FD still IS the fresh no-follow path."""
        try:
            for path, fd in self.dirs.items():
                fresh = _open_manager_dir(path) if path != '/' else os.open('/', os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
                try:
                    a, b = os.fstat(fd), os.fstat(fresh)
                    if (a.st_dev, a.st_ino) != (b.st_dev, b.st_ino): _fail('SYSTEMD_FILES_CHANGED')
                finally: os.close(fresh)
            for path, fd in self.files.items():
                st = os.stat(os.path.basename(path), dir_fd=self.dirs[os.path.dirname(path)], follow_symlinks=False)
                held = os.fstat(fd)
                if (st.st_dev, st.st_ino) != (held.st_dev, held.st_ino): _fail('SYSTEMD_FILES_CHANGED')
        except OSError: _fail('SYSTEMD_FILES_CHANGED')

    def seal(self, prep_id, sequence):
        """The canonical watch map in a four-seal memfd, reopened O_RDONLY."""
        import fcntl
        watches = [{'wd': w['wd'], 'dev': w['dev'], 'ino': w['ino'], 'mask': w['mask'],
                    'bindings': sorted(w['bindings'], key=lambda b: (b['role'], b['path'], b['names']))}
                   for _wd, w in sorted(self.watches.items())]
        raw = _prep_encode({'schema': _PREP_WATCH_MAP_SCHEMA, 'prepId': prep_id, 'sequence': sequence, 'watches': watches})
        if len(raw) > _PREP_WATCH_MAP_LIMIT: _fail('PREP_WATCH_GAP')
        rw = os.memfd_create('jcv-prep-watch-map', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
        try:
            view = memoryview(raw)
            while view: view = view[os.write(rw, view):]
            seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
            fcntl.fcntl(rw, fcntl.F_ADD_SEALS, seals)
            ro = os.open('/proc/self/fd/%d' % rw, os.O_RDONLY | os.O_CLOEXEC)
        finally: os.close(rw)
        self.map_fd = ro
        if (fcntl.fcntl(ro, fcntl.F_GETFL) & os.O_ACCMODE != os.O_RDONLY or
                fcntl.fcntl(ro, fcntl.F_GET_SEALS) & seals != seals or os.pread(ro, len(raw) + 1, 0) != raw):
            _fail('PREP_WATCH_GAP')
        self.map_sha = hashlib.sha256(raw).hexdigest(); self.map_bytes = len(raw)
        return {'schema': _PREP_WATCH_SCHEMA, 'op': 'watch', 'prepId': prep_id, 'sequence': sequence,
                'mapBytes': self.map_bytes, 'mapSha256': self.map_sha}

    def send(self, channel, packet):
        """Exactly two SCM_RIGHTS FDs on the original control socket: the
        live queue, then the sealed RO map."""
        import socket, array
        raw = _prep_encode(packet)
        if channel.sendmsg([raw], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [self.fd, self.map_fd]))]) != len(raw):
            _fail('REFERENCE_PROTOCOL')

    def close(self):
        for fd in [self.fd, self.map_fd, *self.owned]:
            if fd is None: continue
            try: os.close(fd)
            except OSError: pass
        self.fd = self.map_fd = None; self.owned = []; self.dirs = {}; self.files = {}


def _prep_arm_watch(ctx, host):
    """Arm the FIXED close watch set (Pi §2): the four held files through
    their original FDs, the policy inode bound to the last durable accepted
    ``ctx['seen']``, the bootstrap and EVERY verified closure member, the full
    namespace ancestry of all of them, every unit search layer (missing ones
    through their nearest existing ancestor) and every inventoried drop-in /
    dependency directory.  Then re-verify FDs, fresh paths and inventory; the
    caller drains once (parent = only reader before the handoff)."""
    from pathlib import Path
    trust = ctx['trust']; seen = ctx['seen']; boot = ctx['provenance']; watch = _PrepHostWatch()
    try:
        for item in host['held'].values():
            watch.ancestry(item['path']); watch.add(item['fd'], 'held-file', item['path'], [])
        policy = trust.HOST_CONFIG_PATH; watch.ancestry(policy); fd = watch.open_file(policy); st = os.fstat(fd)
        if (_prep_fd_sha(fd, trust.MAX_DOCUMENT) != seen['rawSha256'] or
                [st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_mode, st.st_uid, st.st_gid] != list(seen['witness'])):
            _fail('PREP_POLICY_DRIFT')
        watch.add(fd, 'policy-file', policy, [])
        rows = [('bootstrap-file', boot['bootstrap']['path'], boot['bootstrap']['rawSha256'], boot['bootstrap']['witness'])]
        rows += [('closure-file', str(Path(boot['artifactRoot']) / name), row['sha256'], row['witness'])
                 for name, row in sorted(boot['files'].items())]
        for role, path, sha, witness in rows:
            watch.ancestry(path); fd = watch.open_file(path)
            if _prep_fd_sha(fd, trust.MAX_DOCUMENT) != sha or _prep_entry_witness(os.fstat(fd)) != list(witness):
                _fail('PREP_NOT_VERIFIED')
            watch.add(fd, role, path, [])
        for directory in host['unitDirs']:
            if watch.ancestry(directory): watch.add(watch.directory(directory), 'namespace', directory, ['*'])
        for path, row in sorted(host['inventory'].items()):
            if row['type'] == 'directory' and path not in host['unitDirs']:
                watch.ancestry(path); watch.add(watch.directory(path), 'namespace', path, ['*'])
        for item in host['held'].values(): _prep_held_check(item)
        if _prep_inventory(host['unitDirs']) != host['inventory']: _fail('SYSTEMD_FILES_CHANGED')
        watch.fresh()
        return watch
    except BaseException:
        watch.close(); raise


def _prep_receive_fds(channel, timeout):
    """recvmsg with MSG_CMSG_CLOEXEC; every received ancillary FD is
    registered first and closed again on ANY refusal (TRUNC/CTRUNC, a foreign
    cmsg, bad JSON)."""
    import socket, array
    channel.settimeout(timeout); fds = []
    try: raw, ancdata, flags, _ = channel.recvmsg(_REFERENCE_LIMIT, socket.CMSG_SPACE(16 * 4), socket.MSG_CMSG_CLOEXEC)
    except (OSError, TimeoutError): _fail('REFERENCE_HELD')
    try:
        for level, kind, data in ancdata:
            if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS:
                numbers = array.array('i'); numbers.frombytes(data[:len(data) - len(data) % numbers.itemsize])
                fds.extend(numbers)
        if (not raw or flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC) or
                any((level, kind) != (socket.SOL_SOCKET, socket.SCM_RIGHTS) for level, kind, _d in ancdata)):
            _fail('PREP_WATCH_GAP')
        value = _strict_load(raw)
        if type(value) is not dict: _fail('REFERENCE_PROTOCOL')
        return value, fds
    except BaseException:
        for fd in fds:
            try: os.close(fd)
            except OSError: pass
        raise


def _prep_expect(channel, timeout, op, sequence):
    value, fds = _prep_receive_fds(channel, timeout)
    if fds:
        for fd in fds: os.close(fd)
        _fail('PREP_WATCH_GAP')
    if value == {'op': op, 'sequence': sequence}: return
    _fail('PREP_HELD' if value == {'op': 'abort', 'sequence': sequence} else 'REFERENCE_PROTOCOL')


def _prep_accept_watch(value, fds, prep_id, sequence):
    """Child side: the exact watch packet with exactly two FDs -- a NONBLOCK
    CLOEXEC inotify queue and a four-seal O_RDONLY memfd map whose bytes,
    hash and canonical schema match, and whose watch set equals the kernel's
    fdinfo of that queue.  Returns (queue, map fd, wd index)."""
    import fcntl
    keys = {'schema', 'op', 'prepId', 'sequence', 'mapBytes', 'mapSha256'}
    if (type(value) is not dict or set(value) != keys or value['schema'] != _PREP_WATCH_SCHEMA or value['op'] != 'watch' or
            value['prepId'] != prep_id or value['sequence'] != sequence or type(value['mapBytes']) is not int or
            not 0 < value['mapBytes'] <= _PREP_WATCH_MAP_LIMIT or type(value['mapSha256']) is not str or
            not _SHA256.fullmatch(value['mapSha256']) or len(fds) != 2):
        _fail('PREP_WATCH_GAP')
    queue, mapfd = fds
    seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
    try:
        if (os.readlink('/proc/self/fd/%d' % queue) != 'anon_inode:inotify' or
                not fcntl.fcntl(queue, fcntl.F_GETFL) & os.O_NONBLOCK or not fcntl.fcntl(queue, fcntl.F_GETFD) & fcntl.FD_CLOEXEC or
                not os.readlink('/proc/self/fd/%d' % mapfd).startswith('/memfd:') or
                fcntl.fcntl(mapfd, fcntl.F_GETFL) & os.O_ACCMODE != os.O_RDONLY or
                not fcntl.fcntl(mapfd, fcntl.F_GETFD) & fcntl.FD_CLOEXEC or
                fcntl.fcntl(mapfd, fcntl.F_GET_SEALS) & seals != seals or os.fstat(mapfd).st_size != value['mapBytes']):
            _fail('PREP_WATCH_GAP')
        raw = os.pread(mapfd, value['mapBytes'] + 1, 0)
    except OSError: _fail('PREP_WATCH_GAP')
    if len(raw) != value['mapBytes'] or hashlib.sha256(raw).hexdigest() != value['mapSha256']: _fail('PREP_WATCH_GAP')
    doc = _strict_load(raw)
    if (type(doc) is not dict or set(doc) != {'schema', 'prepId', 'sequence', 'watches'} or
            doc['schema'] != _PREP_WATCH_MAP_SCHEMA or doc['prepId'] != prep_id or doc['sequence'] != sequence or
            type(doc['watches']) is not list or not 0 < len(doc['watches']) <= _PREP_WATCH_LIMIT or _prep_encode(doc) != raw):
        _fail('PREP_WATCH_GAP')
    index = {}
    for w in doc['watches']:
        ints = ('wd', 'dev', 'ino', 'mask')
        if (type(w) is not dict or set(w) != {*ints, 'bindings'} or any(type(w[k]) is not int for k in ints) or
                w['wd'] <= 0 or w['dev'] < 0 or w['ino'] <= 0 or w['mask'] & ~0xfff or not w['mask'] or
                w['wd'] in index or type(w['bindings']) is not list or not w['bindings']):
            _fail('PREP_WATCH_GAP')
        for b in w['bindings']:
            if (type(b) is not dict or set(b) != {'role', 'path', 'names'} or b['role'] not in _PREP_ROLES or
                    type(b['path']) is not str or type(b['names']) is not list or
                    any(type(n) is not str for n in b['names']) or b['names'] != sorted(set(b['names'])) or
                    (b['role'] != 'namespace' and b['names']) or (b['role'] == 'namespace' and not b['names'])):
                _fail('PREP_WATCH_GAP')
        index[w['wd']] = w
    if [w['wd'] for w in doc['watches']] != sorted(index): _fail('PREP_WATCH_GAP')
    _prep_watch_verify(queue, doc['watches'])
    return queue, mapfd, index


def _prep_final_local(channel, source_fd, source_sha, parent_alive, bus, queue, index, watch, deadline):
    """After commit: fixed NON-BLOCKING checks only -- no method call, HTTP or
    parent round trip.  Source seals/bytes, parent, control (no EOF/HUP or
    packet), bus drain + stored callback refusal (epoch/property/job), the
    watch queue completely to EAGAIN, watch membership, control again, the
    frozen deadline."""
    import fcntl, select
    seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
    if (fcntl.fcntl(source_fd, fcntl.F_GET_SEALS) & seals != seals or
            hashlib.sha256(os.pread(source_fd, os.fstat(source_fd).st_size + 1, 0)).hexdigest() != source_sha or
            not parent_alive()):
        _fail('REFERENCE_IDENTITY')
    poller = select.poll(); poller.register(channel.fileno(), select.POLLIN | select.POLLHUP | select.POLLERR)
    if poller.poll(0): _fail('REFERENCE_PROTOCOL')
    bus.drain()
    if getattr(bus, 'callback_error', None) is not None: raise bus.callback_error
    _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)
    _prep_watch_verify(queue, list(index.values()))
    if poller.poll(0): _fail('REFERENCE_PROTOCOL')
    _deadline_check(deadline)


def _prep_gc(bus, conn, cookie, timeout):
    """Unchanged GC proof: an exact UnitRemoved of the same epoch AFTER the
    Unref reply serial, then two non-loading NoSuchUnit reads, zero jobs."""
    limit = time.monotonic() + timeout
    exact = {'sender': conn['managerEpoch'], 'headerPath': _MANAGER_PATH, 'name': _PREP_SERVICE,
             'objectPath': conn['objectPath']}
    while True:
        later = [e for e in bus.removed if e['cookie'] > cookie]
        if any(any(e.get(k) != v for k, v in exact.items()) for e in later): _fail('REFERENCE_GC_UNOBSERVED')
        if later: removed = dict(later[0]); break
        if time.monotonic() >= limit: _fail('REFERENCE_GC_UNOBSERVED')
        bus.process(limit - time.monotonic())
    gone = 0
    for _ in range(2):
        bus.drain(); _prep_zero_jobs(bus.jobs())
        if bus.get_unit(_PREP_SERVICE) is not None: _fail('REFERENCE_GC_UNOBSERVED')
        gone += 1
    bus.drain(); _prep_zero_jobs(bus.jobs()); bus.drain()
    if bus.manager_owner() != conn['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
    return removed, gone


class _PrepBus(_ReferenceBus):
    """The holder connection plus one fixed NameOwnerChanged match for the
    manager name (sender/header/arg0 checked); the timer bus is unchanged."""
    def subscribe_owner(self, sink):
        def callback(message, _userdata, _error):
            try:
                name = ctypes.c_char_p(); old = ctypes.c_char_p(); new = ctypes.c_char_p()
                if self.lib.sd_bus_message_read(message, b"sss", ctypes.byref(name), ctypes.byref(old), ctypes.byref(new)) <= 0:
                    _fail("SYSTEMD_PROTOCOL_ERROR")
                if (self.lib.sd_bus_message_get_sender(message) != b"org.freedesktop.DBus" or
                        self.lib.sd_bus_message_get_path(message) != b"/org/freedesktop/DBus" or
                        name.value != b"org.freedesktop.systemd1"):
                    _fail("SYSTEMD_PROTOCOL_ERROR")
                sink(name.value.decode('ascii'), (old.value or b'').decode('ascii'), (new.value or b'').decode('ascii'))
            except Refused as exc: self.callback_error = exc; return -74
            except Exception: self.callback_error = Refused("SYSTEMD_PROTOCOL_ERROR"); return -74
            return 0
        cb = self._handler_type(callback); self.callbacks.append(cb); slot = ctypes.c_void_p()
        rule = ("type='signal',sender='org.freedesktop.DBus',path='/org/freedesktop/DBus',"
                "interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0='org.freedesktop.systemd1'").encode()
        if self.lib.sd_bus_add_match(self.bus, ctypes.byref(slot), rule, cb, None) < 0: _fail("SYSTEMD_BUS_UNAVAILABLE")
        self.slots.append(slot)


def _prep_child_protocol(bus, channel, payload, identity, source_fd, parent_alive=None):
    """Sealed prep child body on ONE owner connection; returns the exit code.

    Reads and subscriptions only until the parent's exact ``ref`` command;
    then exactly one RefUnit.  A refusal after the RefUnit never closes the
    bus: the connection stays held until close() or process death."""
    expected = payload['expected']; deadline = payload['deadline']; service = _PREP_SERVICE
    if parent_alive is None: parent_alive = lambda: os.getppid() == payload['parentPid']
    watch = _PrepWatch(); state = {'ref': False, 'unref': False}; ref_call = [{'method': 'RefUnit', 'unit': service}]
    link = {}
    def send(kind, sequence, **values):
        _reference_send(channel, {'schema': _PREP_CHILD_SCHEMA, 'kind': kind, 'sequence': sequence,
                                  **identity, **values})
    def events(sequence):
        """The whole pending ledger: full EVENTS chunks first, the rest rides
        on the final message of the same sequence."""
        pending = watch.take()
        while len(pending) > 128 and 'conn' in link:
            send('EVENTS', sequence, events=pending[:128], **link['conn']); pending = pending[128:]
        return pending[:128] if 'conn' not in link else pending
    def refuse(sequence, exc):
        code = str(exc) if isinstance(exc, Refused) else 'REFERENCE_PROTOCOL'
        try: send('ERROR', sequence, error=code, refSent=state['ref'], unrefSent=state['unref'], events=events(sequence))
        except (Refused, OSError): return False
        return True
    phase = 0
    try:
        bus.subscribe(watch.job); bus.subscribe_manager(watch.manager); bus.subscribe_removed(service)
        bus.subscribe_load(service, watch.load); bus.subscribe_owner(watch.owner); bus.manager_subscribe(); bus.drain()
        epoch = bus.manager_owner()
        if type(epoch) is not str or not epoch.startswith(':') or bus.manager_uid(epoch) != payload['owner']['uid']:
            _fail('REFERENCE_IDENTITY')
        sender = bus.unique_name(); fd = bus.bus_fd(); st = os.fstat(fd)
        conn = {'managerEpoch': epoch, 'managerUid': payload['owner']['uid'], 'sender': sender,
                'bus': {'fd': fd, 'dev': st.st_dev, 'ino': st.st_ino}, 'objectPath': _load_object_path(service)}
        link['conn'] = conn
        before = _prep_absent(bus)
        if bus.manager_owner() != epoch or watch.events: _fail('SYSTEMD_STATE_MISMATCH')
        send('BEFORE', 0, before=before, **conn); phase = 1
        value = _reference_receive(channel, max(0.001, min(payload['timeout'] + 2, deadline - time.monotonic())))
        if value != {'op': 'ref', 'sequence': 1}: _fail('REFERENCE_PROTOCOL')
        os.fstat(source_fd)
        _deadline_check(deadline)
        _prep_absent(bus)
        if bus.manager_owner() != epoch or bus.unique_name() != sender or watch.events:
            _fail('SYSTEMD_STATE_MISMATCH')
        _deadline_check(deadline)
        state['ref'] = True
        bus.reference(service, True)
        reads = []
        for _ in range(2):
            found, row, env = _typed_unit_row(bus, service)
            bus.drain(); _prep_zero_jobs(bus.jobs()); bus.drain()
            reads.append([found, row, env])
        want = [conn['objectPath'], expected['properties'], expected['environment']]
        if reads != [want, want]: _fail('SYSTEMD_PROPERTIES_CHANGED')
        refs = _unit_refs(bus, conn['objectPath'])
        if refs != [sender]: _fail('REFERENCE_NOT_OWNED')
        if bus.manager_owner() != epoch: _fail('SYSTEMD_OWNER_CHANGED')
        if any(e['signal'] not in ('UnitNew', 'PropertiesChanged') for e in watch.events):
            _fail('SYSTEMD_STATE_MISMATCH')
        watch.strict = False
        send('READY', 1, observed={'properties': row, 'environment': env, 'refs': refs},
             calls=ref_call, events=events(1), **conn)
        held = False
    except (Refused, OSError) as exc:
        if not refuse(phase, exc) or not state['ref']:
            return 70
        held = True
    sequence = 2
    while True:
        try: value, stray = _prep_receive_fds(channel, None)
        except Refused: return 70   # parent EOF/death: only this own connection ends with the process
        if stray:
            for fd in stray: os.close(fd)
            value = None   # an unexpected ancillary FD is a protocol refusal
        try:
            if (type(value) is not dict or set(value) != {'op', 'sequence'} or value['op'] not in ('check', 'close') or
                    type(value['sequence']) is not int or value['sequence'] != sequence):
                _fail('REFERENCE_PROTOCOL')
            if held: _fail('PREP_HELD')
            os.fstat(source_fd)
            _deadline_check(deadline)
            if value['op'] == 'close':
                # Record the queued holding-period history, then the strict
                # close window: from here any job/manager signal refuses.
                bus.drain(); watch.strict = True; watch.closing = True
            observed = _prep_verify(bus, conn, expected)
            if value['op'] == 'close':
                for _ in range(2):   # the legal N activation was restored away
                    if bus.get_unit(_PREP_TIMER) is not None: _fail('SYSTEMD_STATE_MISMATCH')
                bus.drain(); _prep_zero_jobs(bus.jobs())
        except (Refused, OSError) as exc:
            if not refuse(sequence, exc): return 70
            # A refused close sent Unref=0; the connection stays held and no
            # later command may release it.  A refused check stays read-only.
            if type(value) is dict and value.get('op') == 'close': held = True
            sequence += 1; continue
        if value['op'] == 'check':
            send('CHECK', sequence, observed=observed, events=events(sequence), **conn)
            sequence += 1; continue
        unref_call = [{'method': 'UnrefUnit', 'unit': service}]; received = []
        wait = lambda: max(0.001, min(payload['timeout'] + 2, deadline - time.monotonic()))
        try:
            send('FENCE', sequence, observed=observed, events=events(sequence), **conn)
            # Watch handoff: exactly the live queue + the sealed RO map.
            packet, received = _prep_receive_fds(channel, wait())
            if packet == {'op': 'abort', 'sequence': sequence} and not received: _fail('PREP_HELD')
            queue, _mapfd, index = _prep_accept_watch(packet, received, payload['prepId'], sequence)
            _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)
            send('WATCH_READY', sequence, watchMapSha256=packet['mapSha256'], events=events(sequence), **conn)
            _prep_expect(channel, wait(), 'unref', sequence)
            # The genuine bus tail (the last method calls of this close).
            _prep_zero_jobs(bus.jobs()); bus.drain()
            if bus.manager_owner() != conn['managerEpoch']: _fail('SYSTEMD_OWNER_CHANGED')
            refs = _unit_refs(bus, conn['objectPath'])
            if refs != [conn['sender']]: _fail('REFERENCE_NOT_OWNED')
            bus.drain()
            if getattr(bus, 'callback_error', None) is not None: raise bus.callback_error
            _deadline_check(deadline); os.fstat(source_fd)
            send('TAIL', sequence, observed={'jobs': [], 'managerEpoch': conn['managerEpoch'], 'refs': refs},
                 events=events(sequence), **conn)
            _prep_expect(channel, wait(), 'commit', sequence)
            _prep_final_local(channel, source_fd, identity['sourceSha256'], parent_alive, bus, queue, index, watch, deadline)
            bus.removed.clear(); watch.gc = True; state['unref'] = True
            cookie = bus.unref(service)
            send('UNREF_SENT', sequence, cookie=cookie, calls=unref_call, **conn)
            removed, gone = _prep_gc(bus, conn, cookie, payload['timeout'])
        except (Refused, OSError) as exc:
            for fd in received:
                try: os.close(fd)
                except OSError: pass
            refuse(sequence, exc)
            if state['unref']: return 70    # never a second Unref, never a re-Ref
            held = True; sequence += 1; continue    # Unref=0: the connection stays physically held
        for fd in received: os.close(fd)
        bus.close()
        send('RELEASED', sequence, removed=removed, noSuchUnit=gone, jobs=[], calls=unref_call,
             events=events(sequence), connectionClosed=True, **conn)
        return 0


def _prep_child(payload, source_sha, source_fd):
    import socket, struct
    owner = payload['owner']
    environment = {'HOME': payload['home'], 'USER': owner['name'], 'LOGNAME': owner['name'], 'PATH': '/usr/bin:/bin',
                   'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'XDG_RUNTIME_DIR': '/run/user/%d' % owner['uid'],
                   'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/%d/bus' % owner['uid']}
    if ((os.getuid(), os.geteuid(), os.getgid(), os.getegid()) != (owner['uid'], owner['uid'], owner['gid'], owner['gid'])
            or os.getgroups() or dict(os.environ) != environment):
        _fail('PRIVILEGE_FAILURE')
    _prep_payload(payload)
    channel = socket.socket(fileno=payload['controlFd'])
    if channel.family != socket.AF_UNIX or channel.type != socket.SOCK_SEQPACKET: _fail('REFERENCE_PROTOCOL')
    peer = struct.unpack('3i', channel.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    if peer != (payload['parentPid'], 0, 0) or os.getppid() != payload['parentPid']: _fail('REFERENCE_IDENTITY')
    with open('/proc/self/stat', 'rb') as stream: ticks = _start_ticks(stream.read())
    identity = {'pid': os.getpid(), 'startTicks': ticks, 'sourceSha256': source_sha, 'unit': _PREP_SERVICE,
                'uid': owner['uid'], 'gid': owner['gid'], 'groups': [], 'prepId': payload['prepId']}
    try: bus = _PrepBus(payload['timeout'])
    except Refused as exc:
        _reference_send(channel, {'schema': _PREP_CHILD_SCHEMA, 'kind': 'ERROR', 'sequence': 0, **identity,
                                  'error': str(exc), 'refSent': False, 'unrefSent': False, 'events': []})
        return 70
    return _prep_child_protocol(bus, channel, payload, identity, source_fd,
                                lambda: os.getppid() == payload['parentPid'])


def _prep_metadata():
    """Fresh GCE identity: fixed link-local address, no proxy, Google
    response header, bounded reads.  Any failure refuses."""
    import http.client
    out = {}
    for key, suffix in (('name', 'instance/name'), ('project', 'project/project-id'), ('instanceId', 'instance/id')):
        connection = http.client.HTTPConnection('169.254.169.254', 80, timeout=5)
        try:
            connection.request('GET', '/computeMetadata/v1/' + suffix, headers={'Metadata-Flavor': 'Google'})
            response = connection.getresponse(); raw = response.read(4097)
            if response.status != 200 or response.getheader('Metadata-Flavor') != 'Google' or not 0 < len(raw) <= 4096:
                _fail('PREP_METADATA')
            out[key] = raw.decode('ascii').strip()
        except (OSError, http.client.HTTPException, UnicodeError): _fail('PREP_METADATA')
        finally: connection.close()
    return out


def _prep_file_row(st, raw):
    return {'type': 'file', 'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid,
            'dev': st.st_dev, 'ino': st.st_ino, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def _prep_dir_row(st):
    return {'type': 'directory', 'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid,
            'dev': st.st_dev, 'ino': st.st_ino}


def _prep_read(fd, st, limit=65536):
    if not stat.S_ISREG(st.st_mode) or st.st_size > limit: _fail('PREP_FILES_UNSUPPORTED')
    raw = os.pread(fd, limit + 1, 0)
    if len(raw) != st.st_size or _stat_signature(os.fstat(fd)) != _stat_signature(st): _fail('SYSTEMD_FILES_CHANGED')
    return raw


def _prep_custody(st):
    """Prep-private held-file identity: (dev, ino, mode, uid, gid, size,
    mtime).  ctime/nlink are left out ONLY here: a legal B3 backup hardlink
    of the same inode changes them irreversibly.  Bytes are still compared
    through the same FD, the fresh path and the parent directory."""
    return (st.st_dev, st.st_ino, st.st_mode, st.st_uid, st.st_gid, st.st_size, st.st_mtime_ns)


def _prep_hold(path, owners, limit=65536):
    """No-follow O_RDONLY descriptors on one known file AND its parent
    directory, held until cleanup (never writable: not an audit writer)."""
    try:
        parent = _open_manager_dir(os.path.dirname(path))
    except OSError: _fail('PREP_FILES_UNSUPPORTED')
    try:
        fd = os.open(os.path.basename(path), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=parent)
    except OSError:
        os.close(parent); _fail('PREP_FILES_UNSUPPORTED')
    try:
        st = os.fstat(fd)
        if st.st_uid not in owners or st.st_mode & 0o022: _fail('PREP_FILES_UNSUPPORTED')
        raw = _prep_read(fd, st, limit)
        return {'path': path, 'fd': fd, 'dirFd': parent, 'raw': raw, 'signature': _prep_custody(st), 'limit': limit,
                'row': _prep_file_row(st, raw), 'dirRow': _prep_dir_row(os.fstat(parent))}
    except BaseException:
        os.close(fd); os.close(parent); raise


def _prep_held_check(item):
    """Same FD bytes/signature, and a fresh no-follow pathname resolves to the
    same file and parent inode (pathname hashing alone is not custody)."""
    try:
        if (_prep_custody(os.fstat(item['fd'])) != item['signature'] or
                os.pread(item['fd'], item['limit'] + 1, 0) != item['raw'] or
                _prep_dir_row(os.fstat(item['dirFd'])) != item['dirRow']):
            _fail('SYSTEMD_FILES_CHANGED')
        fresh = _open_manager_dir(os.path.dirname(item['path']))
        try:
            st = os.stat(os.path.basename(item['path']), dir_fd=fresh, follow_symlinks=False)
            if (_prep_custody(st) != item['signature'] or
                    _prep_dir_row(os.fstat(fresh)) != item['dirRow']):
                _fail('SYSTEMD_FILES_CHANGED')
        finally: os.close(fresh)
    except OSError: _fail('SYSTEMD_FILES_CHANGED')


def _prep_entry_row(parent, name):
    st = os.stat(name, dir_fd=parent, follow_symlinks=False)
    if stat.S_ISLNK(st.st_mode):
        return {'type': 'symlink', 'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid,
                'dev': st.st_dev, 'ino': st.st_ino, 'target': os.readlink(name, dir_fd=parent)}, st
    if stat.S_ISDIR(st.st_mode): return _prep_dir_row(st), st
    if not stat.S_ISREG(st.st_mode): _fail('PREP_FILES_UNSUPPORTED')
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=parent)
    try: return _prep_file_row(st, _prep_read(fd, st)), st
    finally: os.close(fd)


def _prep_inventory(unit_dirs):
    """Bounded no-follow inventory of every unit search layer for the names
    that can shadow, extend or alias the fixed instance, and for N: fragments,
    every drop-in directory (with its full contents) and every
    .wants/.requires/.upholds link naming them."""
    names = {_PREP_SERVICE, _PREP_TEMPLATE, _PREP_TIMER, _PREP_TIMER + '.d', _PREP_SERVICE + '.d'} | _prep_dropin_names()
    links = {_PREP_SERVICE, _PREP_TEMPLATE, _PREP_TIMER}
    rows = {}
    for directory in unit_dirs:
        directory = _absolute(directory)
        try: fd = _open_manager_dir(directory)
        except FileNotFoundError: rows[directory] = {'type': 'ABSENT'}; continue
        except OSError: _fail('PREP_FILES_UNSUPPORTED')
        try:
            rows[directory] = _prep_dir_row(os.fstat(fd)); entries = os.listdir(fd)
            if len(entries) > 8192: _fail('PREP_FILES_UNSUPPORTED')
            for name in sorted(entries):
                st = os.stat(name, dir_fd=fd, follow_symlinks=False)
                wants = stat.S_ISDIR(st.st_mode) and name.endswith(('.wants', '.requires', '.upholds'))
                if name not in names and not wants: continue
                rows[directory + '/' + name], st = _prep_entry_row(fd, name)
                if not stat.S_ISDIR(st.st_mode): continue
                sub = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=fd)
                try:
                    children = os.listdir(sub)
                    if len(children) > 1024: _fail('PREP_FILES_UNSUPPORTED')
                    for child in sorted(children):
                        if wants and child not in links: continue
                        rows[directory + '/' + name + '/' + child] = _prep_entry_row(sub, child)[0]
                finally: os.close(sub)
        except OSError: _fail('SYSTEMD_FILES_CHANGED')
        finally: os.close(fd)
    return rows


def _prep_inventory_policy(rows, unit_dirs, paths, held):
    """v1 only: the fragment is the install-dir template, the only drop-in
    in any layer is the approved pin file, no instance override, alias, link,
    shadow or N file anywhere in the search domain."""
    pin_dir = os.path.dirname(paths['pin'])
    for path, row in rows.items():
        parent, _, name = path.rpartition('/')
        if path in unit_dirs:
            if row['type'] not in ('ABSENT', 'directory') or (path == paths['directory'] and row['type'] != 'directory'):
                _fail('PREP_FILES_UNSUPPORTED')
        elif path == paths['template']:
            if row != held['template']['row']: _fail('SYSTEMD_FILES_CHANGED')
        elif path == pin_dir:
            if row != held['pin']['dirRow']: _fail('SYSTEMD_FILES_CHANGED')
        elif path == paths['pin']:
            if row != held['pin']['row']: _fail('SYSTEMD_FILES_CHANGED')
        elif not (parent in unit_dirs and row['type'] == 'directory' and name.endswith(('.wants', '.requires', '.upholds'))):
            _fail('PREP_FILES_UNSUPPORTED')
    if paths['template'] not in rows or paths['pin'] not in rows: _fail('PREP_FILES_UNSUPPORTED')


def _prep_runtime_inodes(repo):
    """Inodes of the candidate's runtime files (podcast/data, podcast/.tmp,
    .tmp, podcast/ep*), no-follow and bounded: a kernel lock on any of them
    is busy, as in the candidate's writers.locks."""
    repo = _absolute(repo); roots = [repo + '/podcast/data', repo + '/podcast/.tmp', repo + '/.tmp']
    try: roots += [repo + '/podcast/' + n for n in os.listdir(repo + '/podcast') if n.startswith('ep')]
    except FileNotFoundError: pass
    except OSError: _fail('PREP_BUSY')
    found = set(); seen = 0
    for top in roots:
        if not os.path.isdir(top) or os.path.islink(top):
            if os.path.lexists(top) and stat.S_ISREG(os.lstat(top).st_mode): found.add(str(os.lstat(top).st_ino))
            continue
        for parent, dirs, files in os.walk(top, followlinks=False, onerror=lambda e: _fail('PREP_BUSY')):
            seen += len(dirs) + len(files)
            if seen > 2000000: _fail('PREP_BUSY')
            for name in files:
                st = os.lstat(os.path.join(parent, name))
                if stat.S_ISREG(st.st_mode): found.add(str(st.st_ino))
    return found


def _prep_idle(policy, ctx):
    """P3 idle through the SAME pinned receiver and the ORIGINAL collector
    audits the candidate uses (native_capture._RealReader._audit: proc/fd,
    kernel locks, cgroups) -- no own scanner, no PID/FD/self exclusion, no
    lease exclusion, no swallowed audit gap.  Any marker entry, observed
    writer/lane/jcv-podcast process, populated jcv-podcast cgroup or producer
    flock is busy."""
    if os.path.lexists(policy['markerPath']): _fail('PREP_BUSY')
    reader = ctx['capture']._RealReader(_copy_json(policy), ctx['contracts'], {})
    processes, kernel, cgroups = reader._audit({})
    if processes or any(cgroups.values()): _fail('PREP_BUSY')
    producer = policy['producer']['path']
    if os.path.lexists(producer):
        ino = ':%d' % os.lstat(producer).st_ino
        if any(row['inodeKey'].endswith(ino) for row in kernel): _fail('PREP_BUSY')
    held = {row['inodeKey'].rsplit(':', 1)[-1] for row in kernel}
    if held & _prep_runtime_inodes(policy['repo']): _fail('PREP_BUSY')
    return {'marker': 'ABSENT', 'proc': [], 'cgroup': sorted(cgroups), 'producerLocked': False,
            'kernelLocksSha256': hashlib.sha256(_prep_encode(kernel)).hexdigest()}


def _prep_host(ctx):
    """Owner, held custody FDs, search inventory and the closed expected
    projection.  Pure FS reads; no manager call."""
    policy = ctx['policy']; owner = policy['owner']
    try: account = pwd.getpwnam(owner['name'])
    except (KeyError, OSError): _fail('BAD_OWNER')
    if (account.pw_uid, account.pw_gid) != (owner['uid'], owner['gid']) or owner['uid'] <= 0 or account.pw_dir != policy['home']:
        _fail('BAD_OWNER')
    paths = _prep_paths(policy)
    unit_dirs = [_absolute(d) for d in policy['unitDirs']]
    held = {}
    try:
        # Unit files keep the unit-file bound; config and the runtime manifest
        # use the existing trusted-document bound of the same closure's trust.
        document = ctx['trust'].MAX_DOCUMENT
        for key, owners, limit in (('template', {owner['uid']}, 65536), ('pin', {owner['uid']}, 65536),
                                   ('config', {0, owner['uid']}, document), ('manifest', {owner['uid']}, document)):
            held[key] = _prep_hold(paths[key], owners, limit)
        digests = {'manifest': held['manifest']['row']['sha256'], 'config': held['config']['row']['sha256']}
        try: texts = {k: held[k]['raw'].decode('utf-8', 'strict') for k in ('template', 'pin')}
        except UnicodeError: _fail('PREP_FILES_UNSUPPORTED')
        expected = _prep_expected(texts['template'], texts['pin'], paths['template'], paths['pin'], digests)
        inventory = _prep_inventory(unit_dirs)
        _prep_inventory_policy(inventory, unit_dirs, paths, held)
        idle = _prep_idle(policy, ctx)
    except BaseException:
        _prep_release_host({'held': held}); raise
    return {'owner': dict(owner), 'paths': paths, 'unitDirs': unit_dirs, 'held': held, 'expected': expected,
            'inventory': inventory, 'idle': idle}


def _prep_release_host(host):
    for item in host['held'].values():
        for key in ('fd', 'dirFd'):
            try: os.close(item[key])
            except OSError: pass
    host['held'] = {}


def _prep_host_check(host, ctx):
    for item in host['held'].values(): _prep_held_check(item)
    inventory = _prep_inventory(host['unitDirs'])
    if inventory != host['inventory']: _fail('SYSTEMD_FILES_CHANGED')
    _prep_inventory_policy(inventory, host['unitDirs'], host['paths'], host['held'])
    return _prep_idle(ctx['policy'], ctx)


def _prep_encode(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True, allow_nan=False).encode()


def _prep_record_check(record):
    """Strict friday-native-staging-service-prep/v1 record; unknown key,
    stage, status or version refuses.  before/expected/observed stay apart."""
    if type(record) is not dict or set(record) != _PREP_RECORD_KEYS or record['schema'] != _PREP_SCHEMA:
        _fail('PREP_JOURNAL')
    stage, status = record['stage'], record['status']
    allowed = _PREP_STATUS.get(stage) if type(stage) is str else None
    if (allowed is None or status not in (allowed if type(allowed) is tuple else (allowed,)) or
            record['formal'] is not False or record['deployAllowed'] is not False or
            record['unit'] != _PREP_SERVICE or type(record['prepId']) is not str or not _PREP_ID.fullmatch(record['prepId']) or
            type(record['sequence']) is not int or record['sequence'] < 0 or
            (record['sequence'] == 0) != (record['priorRecordSha256'] is None) or
            (record['priorRecordSha256'] is not None and not _SHA256.fullmatch(record['priorRecordSha256'])) or
            type(record['expected']) is not dict or set(record['expected']) != {'properties', 'environment'} or
            (record['reason'] is not None and (type(record['reason']) is not str or not _PREP_REASON.fullmatch(record['reason']))) or
            (stage in ('READY', 'CHECK') and record['reason'] is None and
             (type(record['observed']) is not dict or set(record['observed']) != {'properties', 'environment', 'refs'} or
              record['observed']['properties'] != record['expected']['properties'] or
              record['observed']['environment'] != record['expected']['environment'])) or
            (stage in ('INTENT', 'REF_ATTEMPTED', 'CLOSE_INTENT', 'INDEX_ADVANCE') and record['observed'] is not None) or
            (stage == 'INDEX_ADVANCE' and (type(record['policyWitness']) is not dict or not record['policyWitness'].get('added'))) or
            (stage != 'REFUSED' and record['before'] is None and stage != 'LOST') or
            (record['before'] is not None and set(record['before']) != {'manager', 'files', 'idle', 'metadata'})):
        _fail('PREP_JOURNAL')
    _prep_encode(record)
    return record


class _PrepJournal:
    """Private append-only prep records under vaultRoot/staging-service-prep/:
    root pre-installed 0700, same filesystem, outside product scopes.  Each
    record is an exclusive 0600 no-follow create, bounded full write,
    file+directory fsync, same-FD and independent no-follow readback."""
    def __init__(self, policy):
        vault = _absolute(policy['vaultRoot']); self.path = vault + '/' + _PREP_DIR
        scopes = [policy['repo'], policy['home'], policy['unitInstallDir'], policy['pinFile'], policy['configPath'],
                  policy['markerPath'], *policy['unitDirs'], *policy['aliases']]
        if any(self.path == s or s.startswith(self.path + '/') or self.path.startswith(s.rstrip('/') + '/') for s in scopes):
            _fail('PREP_JOURNAL')
        try:
            self.dirfd = _open_manager_dir(self.path); vst = os.lstat(vault)
        except OSError: _fail('PREP_JOURNAL')
        st = os.fstat(self.dirfd)
        if (not stat.S_ISDIR(st.st_mode) or st.st_uid != _PREP_NAMESPACE_OWNER or stat.S_IMODE(st.st_mode) != 0o700 or
                st.st_dev != vst.st_dev):
            os.close(self.dirfd); _fail('PREP_JOURNAL')
        self.identity = (st.st_dev, st.st_ino)
        self.prep_id = 'prep-' + os.urandom(16).hex(); self.sequence = 0; self.prior = None; self.names = []

    def append(self, record):
        record = dict(record, sequence=self.sequence, priorRecordSha256=self.prior, prepId=self.prep_id)
        raw = _prep_encode(_prep_record_check(record)) + b'\n'
        if len(raw) > 1048576: _fail('PREP_JOURNAL')
        name = '%s.%04d.%s.json' % (self.prep_id, self.sequence, record['stage'])
        fd = None
        try:
            fresh = _open_manager_dir(self.path)
            try:
                st = os.fstat(fresh)
                if (st.st_dev, st.st_ino) != self.identity or (os.fstat(self.dirfd).st_dev, os.fstat(self.dirfd).st_ino) != self.identity:
                    _fail('PREP_JOURNAL')
            finally: os.close(fresh)
            fd = os.open(name, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600, dir_fd=self.dirfd)
            st = os.fstat(fd)
            if stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != _PREP_NAMESPACE_OWNER or st.st_nlink != 1:
                _fail('PREP_JOURNAL')
            view = memoryview(raw)
            while view:
                written = os.write(fd, view)
                if written <= 0: _fail('PREP_JOURNAL')
                view = view[written:]
            os.fsync(fd); os.fsync(self.dirfd)
            if os.pread(fd, len(raw) + 1, 0) != raw: _fail('PREP_JOURNAL')
            again = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=self.dirfd)
            try:
                other = os.fstat(again)
                if (os.pread(again, len(raw) + 1, 0) != raw or (other.st_dev, other.st_ino) != (st.st_dev, st.st_ino) or
                        other.st_nlink != 1):
                    _fail('PREP_JOURNAL')
            finally: os.close(again)
        except OSError: _fail('PREP_JOURNAL')
        finally:
            if fd is not None: os.close(fd)
        self.prior = hashlib.sha256(raw).hexdigest(); self.sequence += 1; self.names.append(name)
        return {'name': name, 'sequence': record['sequence'], 'sha256': self.prior}

    def close(self):
        if self.dirfd is not None: os.close(self.dirfd); self.dirfd = None


def _prep_context(capture_policy):
    """Root + injected verified closure + the REAL trust._CapturePolicy from
    that same closure + exact policy + fresh staging identity."""
    if os.getuid() != 0 or os.geteuid() != 0: _fail('PRIVILEGE_FAILURE')
    modules = globals().get('_PINNED_NATIVE_MODULES'); recheck = globals().get('_BOOTSTRAP_RECHECK')
    bundle = globals().get('_VERIFIED_BUNDLE'); boot = globals().get('_BOOTSTRAP_PROVENANCE')
    if (type(modules) is not dict or not callable(recheck) or bundle is None or boot is None or
            any(name not in modules for name in ('native_systemd', 'native_trust', 'native_adapter', 'native_capture')) or
            getattr(modules['native_systemd'], '__dict__', None) is not globals() or
            set(boot) != {'bootstrap', 'artifactRoot', 'files'} or set(boot['files']) != set(bundle) or
            type(bundle.get('native_systemd.py')) is not bytes):
        _fail('PREP_NOT_VERIFIED')
    recheck()
    trust = modules['native_trust']; contracts = modules['native_adapter']._contracts()
    private = getattr(capture_policy, '_private', None)
    if (type(capture_policy) is not trust._CapturePolicy or type(private) is not dict or
            set(private) != {'path', 'rawSha256', 'witness', 'policySha256'} or private['path'] != trust.HOST_CONFIG_PATH):
        _fail('PREP_RECEIVER_REQUIRED')
    trust.recheck_capture_policy(capture_policy, contracts=contracts)
    policy = _copy_json(dict(capture_policy))
    if policy['identity'] != _PREP_IDENTITY: _fail('PREP_IDENTITY')
    metadata = _prep_metadata()
    if metadata != _PREP_IDENTITY: _fail('PREP_IDENTITY')
    bootstrap = {'path': boot['bootstrap']['path'], 'rawSha256': boot['bootstrap']['rawSha256'],
                 'witness': list(boot['bootstrap']['witness']), 'artifactRoot': boot['artifactRoot'],
                 'files': {name: {'sha256': row['sha256'], 'witness': list(row['witness'])}
                           for name, row in sorted(boot['files'].items())}}
    return {'trust': trust, 'contracts': contracts, 'recheck': recheck, 'policy': policy,
            'capture': modules['native_capture'], 'provenance': boot,
            'private': {'path': private['path'], 'rawSha256': private['rawSha256'],
                        'witness': list(private['witness']), 'policySha256': private['policySha256']},
            'seen': {'rawSha256': private['rawSha256'], 'witness': list(private['witness']),
                     'releaseRefs': _copy_json(policy['releaseRefs'])},
            'metadata': metadata, 'bootstrap': bootstrap,
            'closure': contracts.guard._digest({name: hashlib.sha256(raw).hexdigest() for name, raw in sorted(bundle.items())})}


def _prep_policy_holding(ctx):
    """Holding-time policy recheck through the existing trust readers.

    The only accepted host-file change is an append-only releaseRefs advance:
    every earlier entry kept exactly, each new id SAFE_ID with the 3-field
    Ref shape, root custody with matching bytes/sha, a scope:staging release
    descriptor, outside the candidate and prep namespaces; the stable policy
    stays exact.  The advance is read back and returned for a durable record."""
    from pathlib import Path
    trust, contracts = ctx['trust'], ctx['contracts']
    doc, private = trust._host_document(contracts)
    stable = lambda value: {k: v for k, v in value.items() if k != 'releaseRefs'}
    if private['policySha256'] != ctx['private']['policySha256'] or stable(doc) != stable(ctx['policy']):
        _fail('PREP_POLICY_DRIFT')
    seen = ctx['seen']; current = {'rawSha256': private['rawSha256'], 'witness': list(private['witness'])}
    if current == {'rawSha256': seen['rawSha256'], 'witness': seen['witness']}:
        return {'acquired': dict(ctx['private']), 'current': current, 'added': []}, None
    old, new = seen['releaseRefs'], doc['releaseRefs']
    if type(new) is not dict or any(new.get(k) != v for k, v in old.items()) or not set(new) - set(old):
        _fail('PREP_POLICY_DRIFT')
    vault = Path(doc['vaultRoot']); added = sorted(set(new) - set(old))
    for rid in added:
        ref = new[rid]
        if trust.SAFE_ID.fullmatch(rid) is None or type(ref) is not dict or set(ref) != trust.REF_KEYS:
            _fail('PREP_POLICY_DRIFT')
        path = trust._validate_ref(ref, vault, contracts)
        if trust._in_candidates(path, vault) or path.relative_to(vault).parts[0] == _PREP_DIR:
            _fail('PREP_POLICY_DRIFT')
        raw, _witness = trust._read_regular(path, contracts, expected=ref)
        body = trust._strict_json(raw, contracts)
        # Closed descriptor shape of the same closure (RELEASE_KEYS) plus
        # schema/id/scope.  The index advance verifies no plan/CI/reviews/time
        # window and grants no Permit; the normal gate re-verifies everything.
        if (type(body) is not dict or set(body) != trust.RELEASE_KEYS or body['schema'] != 'friday-native-release/v1' or
                body['id'] != rid or body['scope'] != 'staging' or type(body['baselineRef']) is not dict or
                set(body['baselineRef']) != trust.REF_KEYS):
            _fail('PREP_POLICY_DRIFT')
        # baselineRef: original three fields, inside the vault, root custody
        # with matching bytes/sha, never in candidates/ or staging-service-prep/.
        baseline = trust._validate_ref(body['baselineRef'], vault, contracts)
        if trust._in_candidates(baseline, vault) or baseline.relative_to(vault).parts[0] == _PREP_DIR:
            _fail('PREP_POLICY_DRIFT')
        trust._read_regular(baseline, contracts, expected=body['baselineRef'])
    again, again_private = trust._host_document(contracts)
    if (again_private['rawSha256'], list(again_private['witness'])) != (current['rawSha256'], current['witness']) or again != doc:
        _fail('PREP_POLICY_DRIFT')
    advance = {'acquired': dict(ctx['private']), 'current': current, 'added': added,
               'addedRefs': {rid: dict(new[rid]) for rid in added}}
    return advance, {**current, 'releaseRefs': _copy_json(new)}


def _prep_spawn(payload, owner, home):
    """The existing sealed reference child (memfd, four seals, SEQPACKET,
    demoted owner, new session); no new executable or argv."""
    import socket, fcntl
    source = _source_bytes(); sha = hashlib.sha256(source).hexdigest()
    fd = os.memfd_create('jcv-native-reference', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    parent = child = proc = None
    try:
        offset = 0
        while offset < len(source):
            written = os.write(fd, source[offset:])
            if written <= 0: _fail('CHILD_FAILURE')
            offset += written
        seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, seals)
        if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & seals != seals: _fail('CHILD_FAILURE')
        parent, child = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET | socket.SOCK_CLOEXEC)
        payload = dict(payload, controlFd=child.fileno()); child_number = child.fileno()
        raw = json.dumps(payload, separators=(',', ':'), ensure_ascii=True, allow_nan=False).encode()
        if len(raw) > _REFERENCE_LIMIT: _fail('BAD_INPUT')
        def demote(): os.setgroups([]); os.setgid(owner['gid']); os.setuid(owner['uid']); os.chdir(home)
        env = {'HOME': home, 'USER': owner['name'], 'LOGNAME': owner['name'], 'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8',
               'LC_ALL': 'C.UTF-8', 'XDG_RUNTIME_DIR': '/run/user/%d' % owner['uid'],
               'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/%d/bus' % owner['uid']}
        proc = subprocess.Popen(['/usr/bin/python3', '-I', '-B', '/proc/self/fd/%d' % fd, '--sealed-reference-child', sha],
            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env,
            pass_fds=(fd, child_number), preexec_fn=demote, start_new_session=True)
        child.close(); child = None
        with open('/proc/%d/stat' % proc.pid, 'rb') as stream: ticks = _start_ticks(stream.read())
        control = os.stat('/proc/%d/fd/%d' % (proc.pid, child_number))
        proc.stdin.write(raw); proc.stdin.close()
        identity = lambda number: (os.fstat(number).st_dev, os.fstat(number).st_ino, os.fstat(number).st_mode)
        return {'proc': proc, 'channel': parent, 'sourceFd': fd, 'childFd': child_number, 'sha256': sha,
                'bytes': len(source), 'ticks': ticks, 'controlIdentity': identity(parent.fileno()),
                'sourceIdentity': identity(fd), 'childControl': (control.st_dev, control.st_ino)}
    except BaseException:
        if proc is not None: _kill_manager_group(proc)
        if parent is not None: parent.close()
        if child is not None: child.close()
        os.close(fd)
        raise


def _prep_reap(proc):
    """Only for a child that provably sent no RefUnit (pre-Ref refusal)."""
    _kill_manager_group(proc)


class StagingDeadlineFixture:
    """Root library holder of the ONE staging service prep reference.

    Constructed only by prepare_staging_deadline_fixture(); it cannot be
    copied, pickled or rebuilt from JSON into authority.  check() is a
    read-only proof (no Ref/Unref, no renewal); close() is the single own
    GC UnrefUnit.  States: HELD, HELD_REQUIRES_OWNER, UNKNOWN_PARTIAL, LOST,
    REFUSED, RELEASED -- a state name never claims a physical reference."""
    def __init__(self, *_args, **_kwargs): raise TypeError('PREP_NOT_CONSTRUCTIBLE')
    def __reduce_ex__(self, _protocol): raise TypeError('PREP_NOT_SERIALISABLE')
    def __copy__(self): raise TypeError('PREP_NOT_SERIALISABLE')
    def __deepcopy__(self, _memo): raise TypeError('PREP_NOT_SERIALISABLE')

    @property
    def state(self): return self._state
    @property
    def prep_id(self): return self._journal.prep_id

    def _record(self, stage, status, *, reason=None, observed=None, calls=(), refs=None, jobs=None, policy=None):
        """Append one record carrying every received event not yet durable
        (the operation ledger is filled as chunks ARRIVE); the durable cursor
        advances only after the append succeeded, so a sink failure leaves the
        events pending (an explicit sink gap), never silently dropped."""
        spawn = self._spawn; conn = self._conn or {}; pending = list(self._ledger[self._durable:])
        child = None if spawn is None else {'pid': spawn['proc'].pid, 'startTicks': spawn['ticks'],
                                            'uid': self._host['owner']['uid'], 'gid': self._host['owner']['gid'],
                                            'groups': [], 'argv': ['/usr/bin/python3', '-I', '-B',
                                            '/proc/self/fd/%d' % spawn['sourceFd'], '--sealed-reference-child', spawn['sha256']]}
        record = {'schema': _PREP_SCHEMA, 'prepId': self._journal.prep_id, 'stage': stage, 'sequence': 0,
                  'priorRecordSha256': None,
                  'identity': {'policy': dict(self._ctx['policy']['identity']), 'metadata': dict(self._ctx['metadata'])},
                  'owner': dict(self._host['owner']), 'bootstrapWitness': self._ctx['bootstrap'],
                  'closureSha256': self._ctx['closure'],
                  'policyWitness': policy if policy is not None else {'acquired': dict(self._ctx['private'])},
                  'deadlineMonotonic': self._deadline, 'parentIdentity': self._parent,
                  'childIdentity': child,
                  'sourceMemfd': None if spawn is None else {'sha256': spawn['sha256'], 'bytes': spawn['bytes'],
                                                             'seals': ['WRITE', 'GROW', 'SHRINK', 'SEAL'],
                                                             'dev': spawn['sourceIdentity'][0], 'ino': spawn['sourceIdentity'][1]},
                  'controlIdentity': None if spawn is None else {'parent': list(spawn['controlIdentity']),
                                                                 'childFd': spawn['childFd'],
                                                                 'child': list(spawn['childControl'])},
                  'managerEpoch': conn.get('managerEpoch'), 'managerUid': conn.get('managerUid'),
                  'sender': conn.get('sender'), 'bus': conn.get('bus'), 'unit': _PREP_SERVICE,
                  'objectPath': conn.get('objectPath'), 'before': self._before, 'expected': self._host['expected'],
                  'observed': observed,
                  'inventoryWitness': {'unitDirs': self._host['inventory'],
                                       'held': {k: {'row': v['row'], 'dirRow': v['dirRow'], 'path': v['path']}
                                                for k, v in self._held_rows.items()}},
                  'jobs': [] if jobs is None else jobs, 'events': pending, 'calls': list(calls), 'refs': refs,
                  'status': status, 'reason': reason, 'formal': False, 'deployAllowed': False}
        receipt = self._journal.append(_copy_json(record))
        self._durable += len(pending)
        return receipt

    def _identity(self):
        import fcntl
        spawn = self._spawn; proc = spawn['proc']; owner = self._host['owner']
        if proc.poll() is not None or self._fd_identity(spawn['channel'].fileno()) != spawn['controlIdentity'] \
                or self._fd_identity(spawn['sourceFd']) != spawn['sourceIdentity']:
            _fail('REFERENCE_IDENTITY')
        pid = proc.pid
        try:
            with open('/proc/%d/stat' % pid, 'rb') as stream: ticks = _start_ticks(stream.read())
            with open('/proc/%d/status' % pid) as stream: fields = dict(line.split(':', 1) for line in stream if ':' in line)
            with open('/proc/%d/cmdline' % pid, 'rb') as stream: cmd = stream.read().split(b'\0')[:-1]
            child = os.stat('/proc/%d/fd/%d' % (pid, spawn['childFd']))
            source = os.stat('/proc/%d/fd/%d' % (pid, spawn['sourceFd']))
            bus = os.stat('/proc/%d/fd/%d' % (pid, self._conn['bus']['fd'])) if self._conn else None
        except (OSError, ValueError, KeyError): _fail('REFERENCE_IDENTITY')
        argv = [b'/usr/bin/python3', b'-I', b'-B', ('/proc/self/fd/%d' % spawn['sourceFd']).encode(),
                b'--sealed-reference-child', spawn['sha256'].encode()]
        if (ticks != spawn['ticks'] or [int(x) for x in fields['Uid'].split()] != [owner['uid']] * 4 or
                [int(x) for x in fields['Gid'].split()] != [owner['gid']] * 4 or fields['Groups'].split() or
                cmd != argv or os.getsid(pid) != pid or [child.st_dev, child.st_ino] != list(spawn['childControl']) or
                (source.st_dev, source.st_ino, source.st_mode) != spawn['sourceIdentity'] or
                (bus is not None and (bus.st_dev, bus.st_ino) != (self._conn['bus']['dev'], self._conn['bus']['ino']))):
            _fail('REFERENCE_IDENTITY')
        seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
        if fcntl.fcntl(spawn['sourceFd'], fcntl.F_GET_SEALS) & seals != seals: _fail('REFERENCE_IDENTITY')
        st = os.fstat(spawn['sourceFd'])
        if hashlib.sha256(os.pread(spawn['sourceFd'], st.st_size + 1, 0)).hexdigest() != spawn['sha256']:
            _fail('REFERENCE_IDENTITY')

    @staticmethod
    def _fd_identity(fd):
        st = os.fstat(fd); return (st.st_dev, st.st_ino, st.st_mode)

    def _recheck(self, acquire):
        """Root/custody recheck: same bootstrap closure, same policy (exact at
        acquisition; append-only releaseRefs advance while held), fresh
        staging identity, held FDs + search inventory, idle, frozen deadline."""
        _deadline_check(self._deadline)
        self._ctx['recheck']()
        if acquire:
            self._ctx['trust'].recheck_capture_policy(self._capture_policy, contracts=self._ctx['contracts'])
            witness, seen = {'acquired': dict(self._ctx['private'])}, None
        else:
            witness, seen = _prep_policy_holding(self._ctx)
            if seen is not None:
                # C2: the accepted index-only advance is durable BEFORE it
                # becomes the next comparison base (raw/witness/seq/prior hash).
                self._record('INDEX_ADVANCE', 'HELD', policy=witness)
                self._ctx['seen'] = seen
        metadata = _prep_metadata()
        if metadata != _PREP_IDENTITY: _fail('PREP_IDENTITY')
        self._ctx['metadata'] = metadata
        idle = _prep_host_check(self._host, self._ctx)
        _deadline_check(self._deadline)
        return witness, seen, idle

    def _control_eof(self):
        """The child closed its control end (it ended): a peek returns EOF."""
        import socket
        try: return self._spawn['channel'].recv(1, socket.MSG_PEEK | socket.MSG_DONTWAIT) == b''
        except (BlockingIOError, InterruptedError): return False
        except OSError: return True

    def _lost(self, exc):
        """True LOST: the child died or its control connection ended -- never
        claimed as a physically held connection."""
        return self._spawn['proc'].poll() is not None or str(exc) == 'PREP_LOST'

    def _receive(self, timeout):
        try: value = _reference_receive(self._spawn['channel'], max(0.001, timeout))
        except Refused:
            if self._control_eof(): _fail('PREP_LOST')
            raise
        spawn = self._spawn; owner = self._host['owner']
        kind = value.get('kind')
        keys = _PREP_MESSAGES.get(kind) if type(kind) is str else None
        wanted = {'pid': spawn['proc'].pid, 'startTicks': spawn['ticks'], 'sourceSha256': spawn['sha256'],
                  'unit': _PREP_SERVICE, 'uid': owner['uid'], 'gid': owner['gid'], 'groups': [],
                  'prepId': self._journal.prep_id}
        if (keys is None or set(value) != {'schema', 'kind', 'sequence', *_PREP_CHILD_IDENTITY, *keys} or
                value['schema'] != _PREP_CHILD_SCHEMA or any(value[k] != v for k, v in wanted.items()) or
                type(value['sequence']) is not int or
                (self._conn is not None and kind != 'ERROR' and any(value[k] != self._conn[k] for k in _PREP_CONN))):
            _fail('REFERENCE_PROTOCOL')
        if kind == 'ERROR' and (value['error'] not in _ERRORS or type(value['refSent']) is not bool or
                                type(value['unrefSent']) is not bool):
            _fail('REFERENCE_PROTOCOL')
        return value

    def _final(self, timeout, sequence):
        """One reply of ``sequence``.  Every EVENTS chunk and the reply's own
        events enter the operation ledger AS THEY ARRIVE, so a later receive or
        parse failure never drops an already received prefix."""
        start = len(self._ledger)
        for _ in range(64):
            value = self._receive(timeout)
            if (value['sequence'] != sequence or type(value.get('events', [])) is not list or
                    any(type(e) is not dict for e in value.get('events', []))):
                _fail('REFERENCE_PROTOCOL')
            self._ledger.extend(value.get('events', []))
            if value['kind'] != 'EVENTS':
                if 'events' in value: value['events'] = self._ledger[start:]
                return value
        _fail('REFERENCE_PROTOCOL')

    @staticmethod
    def _reason(reason):
        return reason if type(reason) is str and _PREP_REASON.fullmatch(reason) else 'REFERENCE_PROTOCOL'

    def _keep_held(self, status, reason):
        """The record carries the complete ledger received so far (exactly
        once, via the durable cursor).  A failed append is an EXPLICIT sink
        gap: the true state and the connection stay, the received prefix
        stays pending in the ledger (never dropped), and the raised refusal
        chains the sink error and names the original reason."""
        self._state = 'HELD_REQUIRES_OWNER' if status == 'HELD_REQUIRES_OWNER' else status
        if self not in _PREP_HELD: _PREP_HELD.append(self)
        stage = 'HELD' if status == 'HELD_REQUIRES_OWNER' else 'LOST'
        try: self._record(stage, status, reason=self._reason(reason))
        except Exception as sink: self._sink_failed(stage, reason, sink)

    def _sink_failed(self, stage, reason, sink, code=None):
        self._sink_gap = {'stage': stage, 'state': self._state, 'reason': self._reason(reason),
                          'sinkError': str(sink) if isinstance(sink, Refused) else type(sink).__name__,
                          'durableEvents': self._durable, 'pendingReceivedEvents': len(self._ledger) - self._durable}
        error = Refused(code or ('PREP_UNKNOWN_PARTIAL' if self._state == 'UNKNOWN_PARTIAL' else 'PREP_SINK_GAP'))
        error.fixture = self; error.reason = self._reason(reason); error.sinkGap = dict(self._sink_gap)
        raise error from sink

    @property
    def sink_gap(self):
        """The last explicit journal sink gap (None when every record landed)."""
        return None if self._sink_gap is None else dict(self._sink_gap)

    def _refuse(self, reason):
        """Pre-Ref only: the child made reads/subscriptions, never a RefUnit."""
        try: self._record('REFUSED', 'REFUSED', reason=self._reason(reason))
        except Exception as sink:
            self._teardown(reap=True); self._state = 'REFUSED'
            self._sink_failed('REFUSED', reason, sink)
        self._teardown(reap=True); self._state = 'REFUSED'

    def _watch_probe(self):
        """Pi §3.1: before the only Ref, one bounded feasibility arm of the
        SAME fixed close watch set (same ctx/host/verified provenance):
        armed, drained, kernel-fdinfo verified, sealed within bounds -- then
        every probe FD is closed.  Never kept as a holding-time watch; the
        close arms its own real watch."""
        probe = _prep_arm_watch(self._ctx, self._host)
        try:
            _prep_watch_drain(probe.fd, probe.watches, lambda _event: None)
            _prep_watch_verify(probe.fd, list(probe.watches.values()))
            probe.seal(self._journal.prep_id, 0)
        finally: probe.close()

    def _teardown(self, reap):
        spawn = self._spawn
        if spawn is not None:
            if reap and spawn['proc'].poll() is None: _prep_reap(spawn['proc'])
            spawn['channel'].close(); os.close(spawn['sourceFd'])
        _prep_release_host(self._host); self._journal.close()

    def _acquire(self):
        p = self._payload
        try:
            spawn = _prep_spawn(p, self._host['owner'], self._ctx['policy']['home'])
        except Exception as exc:
            self._refuse(str(exc)); raise
        self._spawn = spawn
        try:
            message = self._receive(min(p['timeout'] + 2, self._deadline - time.monotonic()))
            if message['kind'] != 'BEFORE' or message['sequence'] != 0: _fail(message.get('error') or 'REFERENCE_PROTOCOL')
            if (message['managerUid'] != self._host['owner']['uid'] or message['objectPath'] != _load_object_path(_PREP_SERVICE) or
                    message['before'] != {'managerAbsent': {'service': ['NoSuchUnit'] * 2, 'timer': ['NoSuchUnit'] * 2,
                                                            'jobs': [[], [], []]}} or
                    type(message['bus']) is not dict or set(message['bus']) != {'fd', 'dev', 'ino'} or
                    type(message['sender']) is not str or not message['sender'].startswith(':') or
                    type(message['managerEpoch']) is not str or not message['managerEpoch'].startswith(':')):
                _fail('REFERENCE_PROTOCOL')
            self._conn = {k: _copy_json(message[k]) for k in _PREP_CONN}
            self._identity()
            self._before = {'manager': message['before'], 'files': self._host['inventory'],
                            'idle': self._host['idle'], 'metadata': dict(self._ctx['metadata'])}
            self._record('INTENT', 'INTENT')
            witness, _seen, idle = self._recheck(acquire=True)
            self._watch_probe()   # a close watch that cannot be armed refuses here, Ref=0
            self._identity()
            self._record('REF_ATTEMPTED', 'REF_ATTEMPTED', calls=[{'method': 'RefUnit', 'unit': _PREP_SERVICE}],
                         policy=witness)
            _deadline_check(self._deadline)
            _reference_send(self._spawn['channel'], {'op': 'ref', 'sequence': 1})
        except Exception as exc:
            self._refuse(str(exc)); raise
        try:
            message = self._final(min(p['timeout'] + 2, self._deadline - time.monotonic()), 1)
        except Exception as exc:
            self._keep_held('LOST' if spawn['proc'].poll() is not None else 'UNKNOWN_PARTIAL', str(exc))
            exc.fixture = self; raise
        if message['kind'] == 'ERROR' and message['refSent'] is False and message['sequence'] == 1:
            self._refuse(message['error']); _fail(message['error'])
        try:
            observed = message.get('observed')
            if (message['kind'] != 'READY' or message['sequence'] != 1 or
                    message['calls'] != [{'method': 'RefUnit', 'unit': _PREP_SERVICE}] or type(observed) is not dict or
                    set(observed) != {'properties', 'environment', 'refs'} or
                    observed['properties'] != self._host['expected']['properties'] or
                    observed['environment'] != self._host['expected']['environment'] or
                    observed['refs'] != [self._conn['sender']] or type(message['events']) is not list):
                _fail(message.get('error') or 'REFERENCE_PROTOCOL')
            # Host AFTER boundary: FS/metadata/bootstrap/policy/idle drift
            # during the Ref or the two reads never seals a false READY.
            self._recheck(acquire=True)
            self._identity()
            self._record('READY', 'HELD', observed=observed, refs=observed['refs'],
                         calls=message['calls'])
        except Exception as exc:
            # The ref command was sent: the exception carries the same opaque
            # local handle (never a JSON authority) with its true stage.
            self._keep_held('HELD_REQUIRES_OWNER' if spawn['proc'].poll() is None else 'LOST', str(exc))
            exc.fixture = self; raise
        self._observed = observed; self._sequence = 2; self._state = 'HELD'

    def _require_held(self):
        if self._state != 'HELD':
            _fail('PREP_CLOSED' if self._state in ('RELEASED', 'REFUSED') else
                  'PREP_HELD' if self._state == 'HELD_REQUIRES_OWNER' else
                  'PREP_UNKNOWN_PARTIAL' if self._state == 'UNKNOWN_PARTIAL' else 'PREP_LOST')

    def check(self):
        """Read-only proof against the frozen acquisition expectation; never
        Ref/Unref, never renews the deadline, never reopens after expiry."""
        self._require_held()
        try:
            self._identity()
            witness, seen, idle = self._recheck(acquire=False)
        except Exception as exc:
            if self._spawn['proc'].poll() is not None: self._keep_held('LOST', str(exc))
            raise
        sequence = self._sequence
        try:
            _reference_send(self._spawn['channel'], {'op': 'check', 'sequence': sequence})
            message = self._final(self._payload['timeout'] + 2, sequence)
        except Exception as exc:
            self._keep_held('LOST' if self._lost(exc) else 'HELD_REQUIRES_OWNER', str(exc)); raise
        self._sequence += 1
        if message['sequence'] != sequence: self._keep_held('HELD_REQUIRES_OWNER', 'REFERENCE_PROTOCOL'); _fail('REFERENCE_PROTOCOL')
        if message['kind'] == 'ERROR':
            self._record('CHECK', 'HELD', reason=message['error'], policy=witness)
            _fail(message['error'])
        observed = message.get('observed')
        if message['kind'] != 'CHECK' or observed != self._observed or type(message['events']) is not list:
            self._keep_held('HELD_REQUIRES_OWNER', 'REFERENCE_PROTOCOL'); _fail('REFERENCE_PROTOCOL')
        self._identity()
        receipt = self._record('CHECK', 'HELD', observed=observed, refs=observed['refs'],
                               policy=witness)
        return _copy_json({'status': 'HELD', 'record': receipt, 'observed': observed, 'events': message['events'],
                           'idle': idle, 'policyAdvance': witness.get('added', [])})

    def _recheck_frozen(self):
        """A close-window host round: NO index admission -- the policy must
        equal the last durable accepted ``ctx['seen']`` raw/witness exactly;
        full bootstrap/closure recheck, REAL fresh metadata, held FD bytes /
        fresh namespace / inventory, the original idle audit, frozen deadline."""
        from pathlib import Path
        _deadline_check(self._deadline)
        self._ctx['recheck']()
        trust, seen = self._ctx['trust'], self._ctx['seen']
        raw, witness = trust._read_regular(Path(trust.HOST_CONFIG_PATH), self._ctx['contracts'])
        if hashlib.sha256(raw).hexdigest() != seen['rawSha256'] or list(witness) != list(seen['witness']):
            _fail('PREP_POLICY_DRIFT')
        metadata = _prep_metadata()
        if metadata != _PREP_IDENTITY: _fail('PREP_IDENTITY')
        self._ctx['metadata'] = metadata
        _prep_host_check(self._host, self._ctx)
        _deadline_check(self._deadline)
        return {'acquired': dict(self._ctx['private']),
                'frozen': {'rawSha256': seen['rawSha256'], 'witness': list(seen['witness'])}, 'added': []}

    def _child_refused(self, message):
        """A child ERROR inside close: Unref provably not sent -> HELD with the
        connection kept; sent or unknowable -> UNKNOWN_PARTIAL (never re-sent)."""
        if message['unrefSent'] or message['refSent'] is not True:
            self._keep_held('UNKNOWN_PARTIAL', message['error'])
            error = Refused('PREP_UNKNOWN_PARTIAL')
        else:
            self._keep_held('HELD_REQUIRES_OWNER', message['error']); error = Refused(message['error'])
        error.fixture = self; raise error

    def close(self):
        """Fixed gc=True; at most one own UnrefUnit (C1 v3 order).

        child final boundary -> FENCE -> Root full host fence, watch armed and
        handed over (queue + sealed map, SCM_RIGHTS) -> WATCH_READY -> unref
        (enter the tail) -> child bus tail (jobs/epoch/Refs/drain/deadline) ->
        TAIL -> Root's last full host round incl. REAL fresh metadata ->
        received events durable -> the one commit -> child non-blocking
        checks (callback/control/queue to EAGAIN/deadline) -> one own Unref ->
        GC proof.  No method call, HTTP or Root round trip after the last
        host round.  Observed drift refuses with Unref=0 and the connection
        held; an Unref of unknown outcome is UNKNOWN_PARTIAL, never re-sent."""
        self._require_held()
        unref = [{'method': 'UnrefUnit', 'unit': _PREP_SERVICE}]
        try:
            self._identity()
            witness, _seen, _idle = self._recheck(acquire=False)   # the last index admission
            self._record('CLOSE_INTENT', 'HELD', calls=unref, policy=witness)
            _deadline_check(self._deadline)
        except Exception as exc:
            if self._spawn['proc'].poll() is not None: self._keep_held('LOST', str(exc))
            raise
        sequence = self._sequence; channel = self._spawn['channel']
        try:
            _reference_send(channel, {'op': 'close', 'sequence': sequence})
        except Exception as exc:
            self._keep_held('LOST' if self._spawn['proc'].poll() is not None else 'UNKNOWN_PARTIAL', str(exc)); raise
        self._sequence += 1
        timeout = self._payload['timeout'] + 2; waiting = False; host_watch = None
        try:
            message = self._final(timeout, sequence)
            if message['kind'] == 'ERROR': self._child_refused(message)
            if message['kind'] != 'FENCE': _fail('REFERENCE_PROTOCOL')
            waiting = True
            if message['observed'] != self._observed: _fail('SYSTEMD_PROPERTIES_CHANGED')
            frozen = self._recheck_frozen(); self._identity()
            host_watch = _prep_arm_watch(self._ctx, self._host)
            # The parent is the only reader BEFORE the handoff; never after.
            _prep_watch_drain(host_watch.fd, host_watch.watches, self._ledger.append)
            host_watch.send(channel, host_watch.seal(self._journal.prep_id, sequence))
            message = self._final(timeout, sequence)
            if message['kind'] == 'ERROR': waiting = False; self._child_refused(message)
            if message['kind'] != 'WATCH_READY' or message['watchMapSha256'] != host_watch.map_sha:
                _fail('PREP_WATCH_GAP')
            _reference_send(channel, {'op': 'unref', 'sequence': sequence})
            message = self._final(timeout, sequence)
            if message['kind'] == 'ERROR': waiting = False; self._child_refused(message)
            if (message['kind'] != 'TAIL' or message['observed'] !=
                    {'jobs': [], 'managerEpoch': self._conn['managerEpoch'], 'refs': [self._conn['sender']]}):
                _fail('REFERENCE_PROTOCOL')
            frozen = self._recheck_frozen(); self._identity()   # the LAST host round
            frozen['watch'] = {'mapSha256': host_watch.map_sha, 'mapBytes': host_watch.map_bytes,
                               'watches': len(host_watch.watches)}
            self._record('CLOSE_INTENT', 'HELD', calls=unref, policy=frozen)   # every received event durable
            _deadline_check(self._deadline)
        except Exception as exc:
            if getattr(exc, 'fixture', None) is self:
                if host_watch is not None: host_watch.close()
                raise
            if waiting:
                try: _reference_send(channel, {'op': 'abort', 'sequence': sequence})
                except Exception: pass
                else:
                    try: self._final(timeout, sequence)   # the child's refusal + its ledger
                    except Exception: pass
            if host_watch is not None: host_watch.close()
            self._keep_held('LOST' if self._lost(exc) else 'HELD_REQUIRES_OWNER', str(exc))
            exc.fixture = self; raise
        try: _reference_send(channel, {'op': 'commit', 'sequence': sequence})
        except Exception as exc:
            host_watch.close(); self._keep_held('UNKNOWN_PARTIAL', str(exc))
            error = Refused('PREP_UNKNOWN_PARTIAL'); error.fixture = self; raise error
        try: message = self._final(timeout, sequence)
        except Exception as exc:
            host_watch.close(); self._keep_held('UNKNOWN_PARTIAL', str(exc))
            error = Refused('PREP_UNKNOWN_PARTIAL'); error.fixture = self; raise error
        if message['kind'] == 'ERROR':
            host_watch.close(); self._child_refused(message)
        if message['kind'] != 'UNREF_SENT' or message['calls'] != unref or type(message['cookie']) is not int:
            host_watch.close(); self._keep_held('UNKNOWN_PARTIAL', 'REFERENCE_PROTOCOL')
            error = Refused('PREP_UNKNOWN_PARTIAL'); error.fixture = self; raise error
        cookie = message['cookie']
        try:
            self._record('UNREF_SENT', 'UNREF_SENT', calls=unref, observed={'unrefReplyCookie': cookie})
            message = self._final(timeout, sequence)
            exact = {'sender': self._conn['managerEpoch'], 'headerPath': _MANAGER_PATH, 'name': _PREP_SERVICE,
                     'objectPath': self._conn['objectPath']}
            removed = message.get('removed')
            if (message['kind'] != 'RELEASED' or message['calls'] != unref or
                    message['noSuchUnit'] != 2 or message['jobs'] != [] or message['connectionClosed'] is not True or
                    type(removed) is not dict or set(removed) != set(exact) | {'cookie'} or
                    any(removed[k] != v for k, v in exact.items()) or type(removed['cookie']) is not int or
                    removed['cookie'] <= cookie):
                _fail(message.get('error') or 'REFERENCE_GC_UNOBSERVED')
            _prep_host_check(self._host, self._ctx)
            self._ctx['recheck']()
            code = self._spawn['proc'].wait(timeout=self._payload['timeout'])
            if code != 0: _fail('REFERENCE_HELD')
        except Exception as exc:
            host_watch.close(); self._keep_held('UNKNOWN_PARTIAL', str(exc))
            error = Refused('PREP_UNKNOWN_PARTIAL'); error.fixture = self; raise error
        host_watch.close()
        observed = {'removed': removed, 'noSuchUnit': 2, 'unrefReplyCookie': cookie, 'reaped': 0}
        try:
            receipt = self._record('RELEASED', 'RELEASED', calls=unref, observed=observed)
        except Exception as exc:
            # The Unref was sent and GC observed, but RELEASED is not durable:
            # never left as HELD, never re-sent.
            try: self._keep_held('UNKNOWN_PARTIAL', str(exc))
            finally: self._teardown(reap=False)
            error = Refused('PREP_UNKNOWN_PARTIAL'); error.fixture = self; raise error
        self._teardown(reap=False); self._state = 'RELEASED'
        return _copy_json({'status': 'RELEASED', 'record': receipt, 'observed': observed})


def prepare_staging_deadline_fixture(capture_policy):
    """Prepare the fixed staging deadline service fixture (library only).

    ``capture_policy`` must be the real trust._CapturePolicy of the same
    injected verified closure; nothing else is accepted -- no unit, VM, bus,
    expected, pins, command, path, callback or deadline override.  The one
    3600 s monotonic deadline is frozen here and never extended."""
    ctx = _prep_context(capture_policy)
    deadline = time.monotonic() + _PREP_WINDOW
    host = _prep_host(ctx)
    try: journal = _PrepJournal(ctx['policy'])
    except BaseException: _prep_release_host(host); raise
    fixture = object.__new__(StagingDeadlineFixture)
    with open('/proc/self/stat', 'rb') as stream: ticks = _start_ticks(stream.read())
    fixture.__dict__.update(_ctx=ctx, _capture_policy=capture_policy, _host=host, _journal=journal,
        _deadline=deadline, _spawn=None, _conn=None, _before=None, _observed=None, _sequence=1, _state='NEW',
        _ledger=[], _durable=0, _sink_gap=None,
        _held_rows=dict(host['held']), _parent={'pid': os.getpid(), 'startTicks': ticks, 'uid': os.getuid()},
        _payload={'schema': _PREP_PAYLOAD_SCHEMA, 'prepId': journal.prep_id, 'owner': dict(host['owner']),
                  'home': ctx['policy']['home'], 'unit': _PREP_SERVICE, 'template': host['paths']['template'],
                  'pinFile': host['paths']['pin'], 'expected': _copy_json(host['expected']), 'deadline': deadline,
                  'timeout': 30, 'controlFd': 3, 'parentPid': os.getpid()})
    try: _prep_payload(fixture._payload)
    except BaseException: _prep_release_host(host); journal.close(); raise
    fixture._acquire()
    return fixture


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
            # Exact version discriminator: only the closed prep payload schema
            # selects the prep branch; a payload without it keeps the original
            # timer validator (which refuses any extra key, schema included).
            if type(p) is dict and p.get("schema") == _PREP_PAYLOAD_SCHEMA:
                _prep_payload(p)
                return _prep_child(p, sys.argv[2], source_fd)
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
