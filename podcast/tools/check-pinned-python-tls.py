#!/usr/bin/env python3
"""Strict TLS preflight for one release target, also under python -I."""
from functools import partial
import runpy
import socket
import sys
import time
from pathlib import Path

PIN = runpy.run_path(str(Path(__file__).resolve().parent / "lib/pinned_python.py"))


def tls_handshake(host, ctx, timeout=10.0, *, port=443):
    deadline = time.monotonic() + timeout

    def remaining():
        seconds = deadline - time.monotonic()
        if seconds <= 0:
            raise TimeoutError("TLS deadline exceeded")
        return seconds

    last = OSError("no address")
    for family, kind, proto, _, address in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
        with socket.socket(family, kind, proto) as sock:
            sock.settimeout(remaining())
            try:
                sock.connect(address)
            except OSError as exc:
                last = exc
                continue
            sock.settimeout(remaining())
            with ctx.wrap_socket(sock, server_hostname=host):
                return
    raise last


run_checks = partial(PIN["run_tls_checks"], probe=tls_handshake)


if __name__ == "__main__":
    raise SystemExit(run_checks(target=sys.argv[1] if len(sys.argv) == 2 else None))
