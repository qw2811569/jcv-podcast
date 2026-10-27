#!/usr/bin/env python3
"""Isolated workers for the durable transport contract.

This file is deliberately dependency-free.  It is invoked as a real process by
the contract driver; all communication is newline-delimited JSON on stdio.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import runpy
import sys
import time


def _wire(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def _load(path: Path):
    spec = importlib.util.spec_from_file_location("podcast_apps_transport_durable_sut", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _result(value):
    if isinstance(value, (bytes, bytearray)):
        return {"encoding": "base64", "bytes": len(value), "sha256": hashlib.sha256(value).hexdigest(),
                "value": base64.b64encode(value).decode()}
    return value


def api(args):
    sut = _load(Path(args.sdk))
    original_home, original_http = sut._effective_context_home, sut._http_connection
    # These are the only two product facts replaced by the independent fixture.
    sut._effective_context_home = lambda: Path(args.context_home)
    if args.http_module:
        helper = _load(Path(args.http_module))
        sut._http_connection = helper.loopback_connection
    request = json.loads(sys.stdin.buffer.readline())
    try:
        name = request["api"]
        values = request["args"]
        if name not in {"inspect_transport", "send_files", "receive_files", "reconcile_send"}:
            raise ValueError("closed public API")
        decoded = [base64.b64decode(v["base64"], validate=True) if isinstance(v, dict) and set(v) == {"base64"} else v
                   for v in values]
        value = getattr(sut, name)(*decoded)
        sys.stdout.buffer.write(_wire({"ok": True, "result": _result(value)})); sys.stdout.buffer.flush()
    except BaseException as error:
        public = error.public() if hasattr(error, "public") else {
            "status": "HARNESS_WORKER_ERROR", "type": type(error).__name__, "message": str(error)}
        sys.stdout.buffer.write(_wire({"ok": False, "error": public})); sys.stdout.buffer.flush()
    finally:
        sut._effective_context_home, sut._http_connection = original_home, original_http


def cli(args):
    """Enter the original cli frame after an exact, one-shot two-fact trace.

    The trace checks both the resolved filename and code object, installs only
    the two facts seams on the first call to ``cli``, and removes itself before
    original argparse/dispatch executes.  The SDK source and sys.argv remain
    untouched.
    """
    sdk = str(Path(args.sdk).resolve(strict=True))
    old_argv = sys.argv
    sys.argv = [sdk, *json.loads(args.effective_argv)]
    armed = {"done": False}

    def trace(frame, event, arg):
        if (not armed["done"] and event == "call" and frame.f_code.co_name == "cli"
                and str(Path(frame.f_code.co_filename).resolve()) == sdk):
            armed["done"] = True
            globs = frame.f_globals
            globs["_effective_context_home"] = lambda: Path(args.context_home)
            if args.http_module:
                globs["_http_connection"] = _load(Path(args.http_module)).loopback_connection
            sys.settrace(None)
        return trace

    sys.settrace(trace)
    try:
        runpy.run_path(sdk, run_name="__main__")
    finally:
        sys.settrace(None)
        sys.argv = old_argv
        if not armed["done"]:
            raise RuntimeError("original cli frame was not entered")


def peer(args):
    """Small real stdio JSON-RPC peer used for pressure/protocol controls."""
    behavior = args.behavior
    for raw in sys.stdin.buffer:
        if behavior == "no-read":
            time.sleep(float(args.delay)); continue
        if behavior == "eof-partial":
            sys.stdout.buffer.write(b'{"jsonrpc":"2.0"'); sys.stdout.buffer.flush(); return
        req = json.loads(raw)
        if behavior == "no-reply":
            time.sleep(float(args.delay)); continue
        ident = req.get("id")
        if behavior == "wrong-id": ident = (ident or 0) + 1
        response = {"jsonrpc": "2.0", "id": ident, "result": {"ok": True}}
        encoded = _wire(response)
        if behavior == "fragment":
            for byte in encoded:
                sys.stdout.buffer.write(bytes([byte])); sys.stdout.buffer.flush()
        else:
            sys.stdout.buffer.write(encoded); sys.stdout.buffer.flush()


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="mode", required=True)
    p = sub.add_parser("api"); p.add_argument("--sdk", required=True); p.add_argument("--context-home", required=True)
    p.add_argument("--http-module"); p.set_defaults(fn=api)
    p = sub.add_parser("cli"); p.add_argument("--sdk", required=True); p.add_argument("--context-home", required=True)
    p.add_argument("--http-module"); p.add_argument("--effective-argv", required=True); p.set_defaults(fn=cli)
    p = sub.add_parser("peer"); p.add_argument("--behavior", required=True,
        choices=("echo", "no-read", "no-reply", "wrong-id", "eof-partial", "fragment"))
    p.add_argument("--delay", default="60"); p.set_defaults(fn=peer)
    args = parser.parse_args(); args.fn(args)


if __name__ == "__main__":
    main()
