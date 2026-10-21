"""Closed, privilege-separated systemd timer job helper.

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
_MAX_INPUT = 16384
_ERRORS = {"BAD_INPUT", "BAD_OWNER", "BAD_HOME", "BAD_OPERATION", "BAD_UNIT",
           "BAD_BEFORE", "BAD_TIMEOUT", "PRIVILEGE_FAILURE", "CHILD_FAILURE",
           "CHILD_TIMEOUT", "SYSTEMD_LIBRARY_UNAVAILABLE", "SYSTEMD_BUS_UNAVAILABLE",
           "SYSTEMD_PROTOCOL_ERROR", "SYSTEMD_JOB_CONFLICT", "SYSTEMD_JOB_FAILED",
           "SYSTEMD_JOB_TIMEOUT", "SYSTEMD_PROPERTIES_CHANGED", "SYSTEMD_STATE_MISMATCH"}


class Refused(RuntimeError):
    pass


def _fail(code):
    if code not in _ERRORS:
        code = "SYSTEMD_PROTOCOL_ERROR"
    raise Refused(code)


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


def _protocol(bus, operation, unit, before, timeout_sec, show):
    """Causal protocol; ``bus`` is real sd-bus or an explicitly synthetic test bus."""
    prior = ("inactive", "dead") if operation == "StartUnit" else ("active", "waiting")
    if before["ActiveState"] != prior[0] or before["SubState"] != prior[1]:
        _fail("SYSTEMD_STATE_MISMATCH")
    state = _State(unit)
    deadline = time.monotonic() + timeout_sec
    bus.subscribe(state.signal)                 # both matches are installed synchronously
    bus.manager_subscribe()                     # before the mutating call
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


def _show(unit, timeout):
    argv = ["/usr/bin/systemctl", "--user", "show", unit, "--all"]
    for prop in PROPS: argv += ["-p", prop]
    try:
        cp = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, close_fds=True, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired):
        _fail("SYSTEMD_BUS_UNAVAILABLE")
    if cp.returncode or len(cp.stdout) > 65536:
        _fail("SYSTEMD_BUS_UNAVAILABLE")
    out = {}
    try:
        for raw in cp.stdout.decode("utf-8", "strict").splitlines():
            key, sep, value = raw.partition("=")
            if not sep or key in out or key not in PROPS: _fail("SYSTEMD_PROTOCOL_ERROR")
            out[key] = value
    except UnicodeError:
        _fail("SYSTEMD_PROTOCOL_ERROR")
    load = out.get("LoadState")
    if load != "loaded":
        _fail("SYSTEMD_PROTOCOL_ERROR")
    if unit.endswith(".timer"):
        inapplicable = ("MainPID", "ControlGroup")
    elif unit.endswith(".service"):
        inapplicable = ("LastTriggerUSec", "NextElapseUSecRealtime")
    else:
        _fail("SYSTEMD_PROTOCOL_ERROR")
    for key in inapplicable:
        if key not in out: out[key] = ""
    if set(out) != set(PROPS): _fail("SYSTEMD_PROTOCOL_ERROR")
    return {key: out[key] for key in PROPS}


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
        proof = _protocol(bus, payload["operation"], payload["unit"], payload["before"], payload["timeout"], _show)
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


def run_timer_job(owner, home, operation, unit, before, *, timeout_sec=30):
    _validate(owner, home, operation, unit, before, timeout_sec)
    if os.getuid() != 0 or os.geteuid() != 0:
        _fail("PRIVILEGE_FAILURE")
    source = _source_bytes(); sha = hashlib.sha256(source).hexdigest()
    payload = json.dumps({"owner": owner, "home": home, "operation": operation, "unit": unit,
                          "before": before, "timeout": timeout_sec}, separators=(",", ":"), ensure_ascii=True).encode()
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


def _main():
    if len(sys.argv) != 3 or sys.argv[1] != "--sealed-child" or not re.fullmatch(r"[0-9a-f]{64}", sys.argv[2]):
        return 64
    raw = sys.stdin.buffer.read(_MAX_INPUT + 1)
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
        if len(raw) > _MAX_INPUT: _fail("BAD_INPUT")
        p = _strict_load(raw)
        if type(p) is not dict or set(p) != {"owner","home","operation","unit","before","timeout"}: _fail("BAD_INPUT")
        _validate(p["owner"], p["home"], p["operation"], p["unit"], p["before"], p["timeout"])
        data = _child(p, sys.argv[2])
        sys.stdout.write(json.dumps(data, separators=(",", ":"), ensure_ascii=True))
        return 0
    except Refused as exc:
        sys.stdout.write(json.dumps({"error": str(exc)}, separators=(",", ":")))
        return 70


if __name__ == "__main__":
    raise SystemExit(_main())
