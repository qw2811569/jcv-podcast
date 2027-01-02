#!/usr/bin/env python3
"""Offline unit tests for podcast/tools/check-pinned-python-tls.py (zero network)."""
from __future__ import annotations

import importlib.util
import io
import json
import os
import socket
import ssl
import subprocess
import sys
import threading
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

TOOLS_DIR = Path(__file__).resolve().parent
SCRIPT_PATH = TOOLS_DIR / "check-pinned-python-tls.py"


def _load_mod():
    spec = importlib.util.spec_from_file_location("check_pinned_python_tls", SCRIPT_PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _strict_ctx(**overrides):
    strict = getattr(ssl, "VERIFY_X509_STRICT", 0)
    data = {"verify_mode": ssl.CERT_REQUIRED, "check_hostname": True, "verify_flags": strict}
    data.update(overrides)
    return SimpleNamespace(**data)


class CheckPinnedPythonTlsTest(unittest.TestCase):
    def setUp(self) -> None:
        self.mod = _load_mod()
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.toolchain = self.root / "python-3.14.11-ca1"
        self.ca_inside = self.toolchain / "etc" / "cert.pem"
        self.ca_inside.parent.mkdir(parents=True)
        self.ca_inside.write_text("dummy\n", encoding="utf-8")
        self.ca_outside = self.root / "outside-cert.pem"
        self.ca_outside.write_text("dummy\n", encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_cafile_outside_or_missing_fails_without_probing(self) -> None:
        called = []
        for bad_ca in (None, str(self.ca_outside)):
            buf = io.StringIO()
            rc = self.mod.run_checks(
                ["www.twse.com.tw"],
                probe=lambda h, c, t: called.append(h),
                ctx=_strict_ctx(),
                cafile=bad_ca,
                toolchain_root=self.toolchain,
                stream=buf,
            )
            self.assertEqual(rc, 2)
            self.assertIn("不通", buf.getvalue())
        self.assertEqual(called, [])

    def test_weakened_tls_context_fails_without_probing(self) -> None:
        strict = getattr(ssl, "VERIFY_X509_STRICT", 0)
        if not strict:
            self.skipTest("ssl.VERIFY_X509_STRICT unavailable on this OpenSSL")
        for bad in (
            _strict_ctx(verify_mode=ssl.CERT_NONE),
            _strict_ctx(check_hostname=False),
            _strict_ctx(verify_flags=0),
        ):
            called = []
            buf = io.StringIO()
            rc = self.mod.run_checks(
                ["www.twse.com.tw"],
                probe=lambda h, c, t: called.append(h),
                ctx=bad,
                cafile=str(self.ca_inside),
                toolchain_root=self.toolchain,
                stream=buf,
            )
            self.assertEqual(rc, 2)
            self.assertIn("不通", buf.getvalue())
            self.assertEqual(called, [])

    def test_cert_error_exits_two_and_timeout_exits_one(self) -> None:
        if not getattr(ssl, "VERIFY_X509_STRICT", 0):
            self.skipTest("ssl.VERIFY_X509_STRICT unavailable on this OpenSSL")

        def cert_probe(host: str, ctx, timeout: float) -> None:
            if host == "www.twse.com.tw":
                raise ssl.SSLCertVerificationError("Missing Subject Key Identifier")

        buf = io.StringIO()
        rc = self.mod.run_checks(
            ["www.twse.com.tw", "www.tpex.org.tw"],
            probe=cert_probe,
            ctx=_strict_ctx(),
            cafile=str(self.ca_inside),
            toolchain_root=self.toolchain,
            stream=buf,
        )
        out = buf.getvalue()
        self.assertEqual(rc, 2)
        self.assertIn("www.twse.com.tw｜不通｜", out)
        self.assertIn("www.tpex.org.tw｜通｜ok", out)

        def timeout_probe(host: str, ctx, timeout: float) -> None:
            if host == "www.twse.com.tw":
                raise TimeoutError("timed out")

        buf_t = io.StringIO()
        rc_t = self.mod.run_checks(
            ["www.twse.com.tw", "www.tpex.org.tw"],
            probe=timeout_probe,
            ctx=_strict_ctx(),
            cafile=str(self.ca_inside),
            toolchain_root=self.toolchain,
            stream=buf_t,
        )
        self.assertEqual(rc_t, 1)
        self.assertIn("www.twse.com.tw｜不通｜", buf_t.getvalue())

        def mixed_probe(host: str, ctx, timeout: float) -> None:
            if host == "www.twse.com.tw":
                raise TimeoutError("timed out")
            raise ssl.SSLCertVerificationError("bad cert")

        buf_m = io.StringIO()
        rc_m = self.mod.run_checks(
            ["www.twse.com.tw", "www.tpex.org.tw"],
            probe=mixed_probe,
            ctx=_strict_ctx(),
            cafile=str(self.ca_inside),
            toolchain_root=self.toolchain,
            stream=buf_m,
        )
        self.assertEqual(rc_m, 2)

    def check(self, **kwargs):
        return self.mod.run_checks(ctx=kwargs.pop("ctx", _strict_ctx()), cafile=str(self.ca_inside),
                                   toolchain_root=self.toolchain, **kwargs)

    def test_only_target_hosts_are_probed(self):
        shared = {"www.twse.com.tw", "openapi.twse.com.tw", "www.tpex.org.tw",
                  "mopsov.twse.com.tw", "www.googleapis.com", "oauth2.googleapis.com"}
        for target, extra in (
            ("formal-root", {"mopsfin.twse.com.tw", "open.firstory.me", "www.instagram.com"}),
            ("drive-feed", {"api.finmindtrade.com"}),
        ):
            with self.subTest(target=target):
                seen = []
                rc = self.check(target=target, probe=lambda h, c, t: seen.append(h), stream=io.StringIO())
                self.assertEqual(rc, 0)
                self.assertCountEqual(seen, shared | extra)

    def test_target_required_and_bad_target_is_config_error(self):
        for args in ([], ["unknown"]):
            result = subprocess.run([sys.executable, "-I", "-B", str(SCRIPT_PATH), *args],
                                    capture_output=True, text=True, timeout=5)
            self.assertEqual(result.returncode, 2)
            self.assertIn("TLS_CONFIG", result.stdout)

    def test_invalid_certificate_markers_fail_before_any_probe(self):
        config = self.root / "pinned-python.json"
        for markers in (None, [], [""], [123], "invalid"):
            config.write_text(json.dumps({"tls_cert_markers": markers}), encoding="utf-8")
            out = io.StringIO()
            probe = mock.Mock()
            rc = self.check(hosts=["offline.test"], probe=probe, config_path=config, stream=out)
            self.assertEqual(rc, 2)
            self.assertIn("TLS_CONFIG", out.getvalue())
            probe.assert_not_called()

    def test_addresses_and_handshake_share_one_deadline(self):
        addresses = [(socket.AF_INET, socket.SOCK_STREAM, 0, "", ("127.0.0.1", n)) for n in range(4)]
        sock = mock.MagicMock()
        sock.__enter__.return_value = sock
        sock.connect.side_effect = [TimeoutError(), None]
        ctx = mock.MagicMock()
        with mock.patch.object(socket, "getaddrinfo", return_value=addresses), \
             mock.patch.object(socket, "socket", return_value=sock), \
             mock.patch.object(self.mod.time, "monotonic", side_effect=[0, 1, 6, 8]):
            self.mod.tls_handshake("test.invalid", ctx)
        self.assertEqual(sock.settimeout.call_args_list, [mock.call(9), mock.call(4), mock.call(2)])
        ctx.wrap_socket.assert_called_once_with(sock, server_hostname="test.invalid")

    def test_exhausted_budget_never_starts_next_ip(self):
        addresses = [(socket.AF_INET, socket.SOCK_STREAM, 0, "", ("127.0.0.1", n)) for n in range(4)]
        sock = mock.MagicMock()
        sock.__enter__.return_value = sock
        sock.connect.side_effect = TimeoutError()
        with mock.patch.object(socket, "getaddrinfo", return_value=addresses), \
             mock.patch.object(socket, "socket", return_value=sock), \
             mock.patch.object(self.mod.time, "monotonic", side_effect=[0, 0, 10]):
            with self.assertRaises(TimeoutError):
                self.mod.tls_handshake("test.invalid", _strict_ctx())
        self.assertEqual(sock.connect.call_count, 1)

    def test_flushes_fast_host_while_first_is_pending(self):
        flushed = threading.Event()
        class Output(io.StringIO):
            def flush(self):
                if "fast.test｜通｜ok" in self.getvalue():
                    flushed.set()

        def probe(host, ctx, timeout):
            if host == "slow.test" and not flushed.wait(2):
                raise TimeoutError("result buffered")
        out = Output()
        self.assertEqual(self.check(hosts=["slow.test", "fast.test"], probe=probe, stream=out), 0)
        self.assertTrue(out.getvalue().startswith("fast.test｜通｜ok"))

    def check_result(self, result):
        with mock.patch.dict(os.environ, {"PODCAST_PYTHON_BIN": sys.executable}), \
             mock.patch.object(subprocess, "run", side_effect=[result]) as run:
            outcome = self.mod.PIN["check_pinned_python_tls"](TOOLS_DIR.parents[1], "formal-root")
        self.assertEqual(run.call_args.args[0][-1], "formal-root")
        return outcome

    def test_retry_requires_valid_host_failure_without_certificate_error_or_stderr(self):
        traceback = "Traceback (most recent call last):\nImportError: cannot load _ssl"
        for stdout, stderr, retry in (
            ("", traceback, False),
            ("", "", False),
            ("TLS_CONFIG｜不通｜TimeoutError: error", "", False),
            ("www.twse.com.tw｜通｜ok", traceback, False),
            ("www.twse.com.tw｜不通｜", "", False),
            ("www.twse.com.tw｜不通｜TimeoutError: slow\nTraceback", "", False),
            ("www.twse.com.tw｜不通｜TimeoutError: slow", traceback, False),
            ("www.twse.com.tw｜不通｜TimeoutError: slow\nwww.tpex.org.tw｜不通｜SSLCertVerificationError: bad", "", False),
            ("www.twse.com.tw｜不通｜gaierror: DNS", "", True),
            ("www.twse.com.tw｜不通｜TimeoutError: 10s", "", True),  # DNS 卡住，探測期限已到
            ("www.twse.com.tw｜不通｜OSError: [Errno 64] Host is down", "", True),
            ("www.twse.com.tw｜不通｜SSLError: TLSV1_ALERT_INTERNAL_ERROR", "", True),
            ("www.twse.com.tw｜不通｜ConnectionResetError: reset", "", True),
            ("www.twse.com.tw｜不通｜TimeoutError: slow", "", True),
        ):
            with self.subTest(stdout=stdout, stderr=stderr):
                detail, actual = self.check_result(subprocess.CompletedProcess([], 1, stdout, stderr))
                self.assertTrue(detail)
                self.assertEqual(actual, retry)
                if stderr:
                    self.assertIn("_ssl", detail)

    def test_exit_zero_requires_success_for_every_target_host(self):
        pin = self.mod.PIN
        hosts = pin["tls_hosts"](pin["CONFIG_PATH"], "formal-root")
        lines = [f"{host}｜通｜ok" for host in hosts]
        for output, success in ((lines[:-1], False), (lines, True)):
            result = subprocess.CompletedProcess([], 0, "\n".join(output), "")
            with self.subTest(success=success):
                detail, retry = self.check_result(result)
                self.assertEqual(detail is None, success)
                self.assertFalse(retry)

    def test_silent_outer_timeout_is_not_retryable(self):
        timeout = subprocess.TimeoutExpired("test", 30)
        detail, retry = self.check_result(timeout)
        self.assertFalse(retry)
        self.assertIn("逾時", detail)

    def test_outer_timeout_keeps_flushed_lines_and_names_pending_hosts(self):
        partial = "www.twse.com.tw｜通｜ok\nwww.tpex.org.tw｜不通｜TimeoutError\n"
        timeout = subprocess.TimeoutExpired("test", 30, output=partial.encode())
        detail, retry = self.check_result(timeout)
        self.assertTrue(retry)
        self.assertIn(partial, detail)
        pending = detail.split("還沒回來：")[1]
        self.assertIn("openapi.twse.com.tw", pending)
        self.assertNotIn("www.twse.com.tw", pending)
        self.assertNotIn("www.tpex.org.tw", pending)
        self.assertNotIn("finmind", pending)

    def test_cert_failure_before_outer_timeout_is_not_retryable(self):
        partial = "www.twse.com.tw｜不通｜SSLCertVerificationError: untrusted\n"
        timeout = subprocess.TimeoutExpired("test", 30, output=partial.encode())
        detail, retry = self.check_result(timeout)
        self.assertFalse(retry)
        self.assertIn(partial, detail)
        self.assertIn("還沒回來：", detail)

    def test_real_handshake_rejects_self_signed_loopback(self):
        key, cert = self.root / "key.pem", self.root / "cert.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                        "-keyout", str(key), "-out", str(cert), "-days", "1", "-subj", "/CN=localhost"],
                       check=True, capture_output=True)
        server = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        server.load_cert_chain(cert, key)
        client = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        client.verify_flags |= ssl.VERIFY_X509_STRICT
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            listener.settimeout(3)
            port = listener.getsockname()[1]

            def serve():
                try:
                    with listener.accept()[0] as conn:
                        conn.settimeout(3)
                        with server.wrap_socket(conn, server_side=True):
                            pass
                except OSError:
                    pass  # Client rejects our self-signed certificate.

            worker = threading.Thread(target=serve)
            worker.start()
            out = io.StringIO()
            try:
                rc = self.check(hosts=["127.0.0.1"], ctx=client, stream=out,
                                probe=lambda h, c, t: self.mod.tls_handshake(h, c, t, port=port))
            finally:
                worker.join()
        self.assertEqual(rc, 2, out.getvalue())
        self.assertIn("SSLCertVerificationError", out.getvalue())


if __name__ == "__main__":
    unittest.main()
