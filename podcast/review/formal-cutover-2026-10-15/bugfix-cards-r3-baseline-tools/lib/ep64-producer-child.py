#!/usr/bin/env python3
"""Keep inherited producer fd 3 until this command and every descendant drain.

The Node caller may disappear. Linux subreaper adoption also covers descendants
that create their own process group/session. A deadline terminates only this
supervisor's own children; the supervisor retains the lease throughout drain.
"""
import ctypes
import datetime
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import time
import uuid


def main():
    root, seconds, *command = sys.argv[1:]
    seconds = float(seconds)
    if not 0 < seconds <= 1200:
        raise RuntimeError("invalid child deadline")
    if not command or not stat.S_ISREG(os.fstat(3).st_mode):
        raise RuntimeError("missing producer lease or command")
    # PR_SET_CHILD_SUBREAPER, linux/prctl.h. Refuse to spawn without adoption.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(36, 1, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), "PR_SET_CHILD_SUBREAPER")
    for sig in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: None)

    directory = Path(root)
    for part in ("data", "ep64-card-rescue", "children"):
        directory /= part
        directory.mkdir(mode=0o700, exist_ok=True)
        if directory.is_symlink() or not directory.is_dir():
            raise RuntimeError("unsafe child receipt directory")
    receipt = directory / (str(uuid.uuid4()) + ".json")
    value = {"wrapper_pid": os.getpid(), "pgid": os.getpgrp(),
             "command": command, "status": "STARTING"}

    def persist():
        value["observed_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        temporary = receipt.with_suffix(".tmp")
        with temporary.open("x") as stream:
            os.chmod(temporary, 0o600)
            json.dump(value, stream, ensure_ascii=False)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, receipt)

    persist()
    process = None
    code = 1
    try:
        # fd 3 survives exec as an additional defence. The supervisor retains
        # its own copy even when a nested runtime closes unknown descriptors.
        process = subprocess.Popen(command, pass_fds=(3,), start_new_session=True)
        value.update(status="RUNNING", child_pid=process.pid)
        try:
            persist()
        except OSError as error:
            # The already-running child still has its deadline and lease.
            print(f"EP64_CHILD_RECEIPT_WRITE_FAILED {error}", file=sys.stderr)
        deadline = time.monotonic() + seconds
        timed_out = False
        signalled = set()
        while True:
            try:
                pid, status = os.waitpid(-1, os.WNOHANG)
                if pid == process.pid:
                    code = os.waitstatus_to_exitcode(status)
                    process.returncode = code
                if pid:
                    continue
            except InterruptedError:
                continue
            except ChildProcessError:
                break
            instant = time.monotonic()
            if instant >= deadline:
                timed_out = True
                # All listed PIDs are direct children or adopted descendants.
                children = Path(f"/proc/self/task/{os.getpid()}/children").read_text().split()
                for child in map(int, children):
                    try:
                        if instant >= deadline + 3:
                            os.kill(child, signal.SIGKILL)
                        elif child not in signalled:
                            os.kill(child, signal.SIGTERM)
                            signalled.add(child)
                    except ProcessLookupError:
                        pass
            time.sleep(0.05)
        if timed_out:
            code = 124
            value["timed_out"] = True
    finally:
        if process is not None and process.returncode is None:
            process.wait()
        # An orphaned detached writer is adopted here, not lost to PID 1.
        while True:
            try:
                pid, _ = os.waitpid(-1, os.WNOHANG)
                if pid == 0:
                    time.sleep(0.05)
            except InterruptedError:
                continue
            except ChildProcessError:
                break
        value.update(status="DRAINED", exit_code=code)
        persist()
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    sys.exit(main())
