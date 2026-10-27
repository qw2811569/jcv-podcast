#!/usr/bin/env python3
"""Independent durable-test fixture, raw recorder, and process observer."""
from __future__ import annotations

import base64
import contextlib
import datetime as dt
import hashlib
import http.client
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = "https://chatgpt.com/backend-api"
SENTINELS = ("SYNTHETIC_TOKEN_DURABLE", "synthetic-account@example.invalid", "sig=SYNTHETIC_SIGNED_URL")
_ROUTE = None


def sha(raw): return hashlib.sha256(raw).hexdigest()
def utc(): return dt.datetime.now(dt.timezone.utc).isoformat()
def wire(value): return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False) + "\n").encode()


def durable(path, raw):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)


def json_file(path, value): durable(path, wire(value))


def raw_ref(root, name, raw):
    path = Path(root) / "raw" / name
    durable(path, raw)
    return {"path": str(path.relative_to(root)), "bytes": len(raw), "sha256": sha(raw), "mode": "100600"}


def process_fact(pid):
    try:
        stat = (Path("/proc") / str(pid) / "stat").read_text().rsplit(") ", 1)[1].split()
        argv = (Path("/proc") / str(pid) / "cmdline").read_bytes()
        return {"pid": pid, "present": True, "state": stat[0], "ppid": int(stat[1]),
                "start_ticks": int(stat[19]), "argv_nul_base64": base64.b64encode(argv).decode()}
    except (OSError, ValueError, IndexError):
        return {"pid": pid, "present": False, "state": None, "start_ticks": None}


class LoopbackConnection(http.client.HTTPConnection):
    def __init__(self, host, port=None, timeout=90, **unused):
        if _ROUTE is None: raise RuntimeError("loopback route not installed")
        super().__init__(_ROUTE[0], _ROUTE[1], timeout=timeout)


def loopback_connection(url): return LoopbackConnection("fixture.invalid")


class RawServer:
    """A real HTTP server retaining complete request/response bodies and store bytes."""
    def __init__(self, root, behavior="normal"):
        self.root, self.behavior = Path(root), behavior
        self.files, self.events, self.serial = {}, [], 0
        owner = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *unused): pass
            def body(self):
                length = int(self.headers.get("Content-Length", "0")); return self.rfile.read(length)
            def answer(self, status, value, mime="application/json"):
                raw = wire(value) if isinstance(value, dict) else value
                owner.capture("response", self.command, self.path, raw, status)
                self.send_response(status); self.send_header("Content-Length", str(len(raw)))
                self.send_header("Content-Type", mime); self.end_headers(); self.wfile.write(raw); self.wfile.flush()
            def do_POST(self):
                raw = self.body(); owner.capture("request", "POST", self.path, raw)
                if self.path == "/backend-api/files":
                    if owner.behavior.startswith("create-"):
                        return self.answer(int(owner.behavior.split("-")[1]), {"error": SENTINELS[0]})
                    owner.serial += 1; fid = f"durable-file-{owner.serial:04d}"
                    owner.files[fid] = {"create": json.loads(raw), "bytes": b"", "ready": False}
                    return self.answer(200, {"file_id": fid, "status": "success",
                        "upload_url": f"https://blob.fixture.invalid/upload/{fid}"})
                fid = self.path.split("/")[-2]
                if owner.behavior.startswith("finalize-"):
                    return self.answer(int(owner.behavior.split("-")[1]), {"error": SENTINELS[2]})
                owner.files[fid]["ready"] = True
                return self.answer(200, {"status": "success", "download_url": f"https://files.fixture.invalid/{fid}",
                                         "file_size_bytes": len(owner.files[fid]["bytes"])})
            def do_PUT(self):
                raw = self.body(); owner.capture("request", "PUT", self.path, raw)
                fid = self.path.rsplit("/", 1)[-1]; owner.files[fid]["bytes"] = raw; self.answer(201, b"")
            def do_GET(self):
                owner.capture("request", "GET", self.path, b"")
                fid = self.path.rsplit("/", 1)[-1]; self.answer(200, owner.files[fid]["bytes"], "application/octet-stream")

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    def capture(self, direction, method, path, raw, status=None):
        index = len(self.events); ref = raw_ref(self.root, f"http-{index:04d}-{direction}.bin", raw)
        event = {"at": utc(), "direction": direction, "method": method, "path": path, "status": status, "raw": ref}
        self.events.append(event); json_file(self.root / "http-events.json", self.events)
    def __enter__(self):
        global _ROUTE
        self.thread.start(); _ROUTE = self.httpd.server_address; return self
    def __exit__(self, *unused):
        global _ROUTE
        self.httpd.shutdown(); self.httpd.server_close(); self.thread.join(5); _ROUTE = None


class Case:
    def __init__(self, root, case_id):
        self.root = Path(root) / "cases" / case_id; self.root.mkdir(parents=True, exist_ok=False)
        self.case_id, self.refs, self.events = case_id, [], []
    def raw(self, name, raw):
        ref = raw_ref(self.root, name, raw); self.refs.append(ref); return ref
    def event(self, name, **values):
        row = {"at_utc": utc(), "monotonic_ns": time.monotonic_ns(), "event": name, **values}
        self.events.append(row); json_file(self.root / "events.json", self.events); return row
    def finish(self, outcome, detail=None):
        value = {"case_id": self.case_id, "outcome": outcome, "detail": detail or {}, "evidence": self.refs,
                 "events": "events.json", "finished_utc": utc()}
        json_file(self.root / "outcome.json", value); return value


def spawn(command, *, stdin=b"", timeout=30, env=None, evidence=None):
    started = time.monotonic_ns()
    child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             start_new_session=True, env=env)
    before = process_fact(child.pid)
    intervened = False
    try:
        out, err = child.communicate(stdin, timeout=timeout)
    except subprocess.TimeoutExpired:
        passive = process_fact(child.pid); intervened = True
        os.killpg(child.pid, signal.SIGKILL); out, err = child.communicate(timeout=5)
    after = process_fact(child.pid)
    record = {"command": command, "before": before, "passive_before_observer_intervention": passive if intervened else after,
              "observer_intervened": intervened, "returncode": child.returncode, "elapsed_ns": time.monotonic_ns()-started}
    if evidence:
        record["stdout"] = evidence.raw("stdout.bin", out); record["stderr"] = evidence.raw("stderr.bin", err)
        json_file(evidence.root / "process.json", record)
    return record, out, err


def deterministic_payload(size):
    unit = b"PODCAST-DURABLE-32M-SYNTHETIC\x00"
    return (unit * (size // len(unit) + 1))[:size]


def manifest_for(path, raw):
    return wire({"schema": "podcast-native-transport-manifest/v1", "kind": "packet",
                 "context": {"packet_id": "durable-contract", "writer_ref": None},
                 "files": [{"path": path, "bytes": len(raw), "sha256": sha(raw)}]})


def scan_regular(root):
    rows = []
    for path in sorted(Path(root).rglob("*")):
        if path.is_symlink(): raise RuntimeError("symlink evidence forbidden")
        if path.is_file():
            raw = path.read_bytes(); rows.append({"path": str(path.relative_to(root)), "bytes": len(raw),
                                                   "sha256": sha(raw), "mode": oct(path.stat().st_mode & 0o777)})
    return rows
