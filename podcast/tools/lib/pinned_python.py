"""Minimal single-source resolver for the locked formal Python executable (Python 3.9+ stdlib only)."""
from __future__ import annotations

import errno
import json
import os
from pathlib import Path
import queue
import ssl
import subprocess
import sys
import threading
import time
from typing import Any, Callable, Mapping, TextIO

PINNED_PYTHON_JSON_REL = "podcast/tools/lib/pinned-python.json"
CONFIG_PATH = Path(__file__).with_name("pinned-python.json")
PINNED_PYTHON_ENV_VAR = "PODCAST_PYTHON_BIN"
ALERT_TITLE = "韭菜之聲｜鎖定 Python 缺失"


class PinnedPythonError(RuntimeError):
    """Raised when the configured or locked Python binary is missing or invalid."""

    def __init__(self, code: str, message: str, python_path: str = "") -> None:
        super().__init__(message)
        self.code = code
        self.python_path = python_path


def _default_repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def _is_executable_file(file_path: str) -> bool:
    return (
        isinstance(file_path, str)
        and file_path.startswith("/")
        and os.path.isfile(file_path)
        and os.access(file_path, os.X_OK)
    )


def get_pinned_python_path(repo_root: Path | None = None) -> str:
    root = _default_repo_root() if repo_root is None else Path(repo_root)
    try:
        parsed = json.loads((root / PINNED_PYTHON_JSON_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    if not isinstance(parsed, dict):
        return ""
    val = parsed.get("pinned_python")
    return val if isinstance(val, str) else ""


def _select_candidate(
    env: Mapping[str, str],
    repo_root: Path | None,
) -> tuple[str, bool]:
    if PINNED_PYTHON_ENV_VAR in env and env[PINNED_PYTHON_ENV_VAR] is not None:
        return env[PINNED_PYTHON_ENV_VAR], True
    return get_pinned_python_path(repo_root), False


def resolve_pinned_python(
    *,
    repo_root: Path | None = None,
    env: Mapping[str, str] | None = None,
    podcast_dir: Path | None = None,
    node_bin: str | None = None,
    notify: Callable[[str, str], Any] | bool | None = None,
    stderr: TextIO | None = None,
) -> str:
    effective_env = os.environ if env is None else env
    effective_root = _default_repo_root() if repo_root is None else Path(repo_root)
    candidate, is_override = _select_candidate(effective_env, effective_root)

    if _is_executable_file(candidate):
        return candidate

    kind_label = "指定的" if is_override else "鎖定的"
    message = f"PINNED_PYTHON_MISSING: 找不到{kind_label} Python：{candidate}（不退回 Homebrew）"
    err_stream = sys.stderr if stderr is None else stderr
    try:
        err_stream.write(message + "\n")
    except OSError:
        pass

    if callable(notify):
        try:
            notify(ALERT_TITLE, message)
        except Exception:
            pass
    elif notify is not False and effective_env.get("PODCAST_DISABLE_TELEGRAM_ALERT") != "1":
        if isinstance(node_bin, str) and _is_executable_file(node_bin):
            effective_pod = (effective_root / "podcast") if podcast_dir is None else Path(podcast_dir)
            alert_script = effective_pod / "tools" / "send-ops-alert.mjs"
            if alert_script.is_file():
                try:
                    subprocess.run(
                        [node_bin, str(alert_script), ALERT_TITLE, message],
                        cwd=str(effective_pod),
                        env=dict(effective_env),
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=15,
                        check=False,
                    )
                except Exception:
                    pass

    raise PinnedPythonError("PINNED_PYTHON_MISSING", message, candidate)


def tls_cert_markers(path: Path = CONFIG_PATH) -> tuple[str, ...]:
    config = json.loads(path.read_text(encoding="utf-8"))
    markers = config.get("tls_cert_markers") if isinstance(config, dict) else None
    if not isinstance(markers, list) or not markers or not all(
        isinstance(word, str) and word.strip() for word in markers
    ):
        raise ValueError("缺少或無效的 tls_cert_markers")
    return tuple(word.upper() for word in markers)


def _certificate_error_text(text: str, markers: tuple[str, ...]) -> bool:
    message = text.upper()
    return any(word in message for word in markers)


def certificate_verification_failed(error: BaseException) -> bool:
    """Recognize certificate verification failures without swallowing other TLS errors."""
    markers = tls_cert_markers()
    pending: list[BaseException] = [error]
    seen: set[int] = set()
    while pending:
        current = pending.pop()
        if id(current) in seen:
            continue
        seen.add(id(current))
        if _certificate_error_text(f"{type(current).__name__}: {current}", markers):
            return True
        for nested in (
            getattr(current, "reason", None),
            current.__cause__,
            current.__context__,
        ):
            if isinstance(nested, BaseException):
                pending.append(nested)
    return False


def tls_hosts(path: Path, target: str) -> list[str]:
    config = json.loads(path.read_text(encoding="utf-8"))
    groups = config.get("tls_hosts") if isinstance(config, dict) else None
    hosts = groups.get(target) if isinstance(groups, dict) else None
    if target not in ("formal-root", "drive-feed") or not isinstance(hosts, list) or not hosts:
        raise ValueError(f"缺少 tls_hosts 或線名錯誤：{target!r}")
    if not all(isinstance(host, str) and host.strip() for host in hosts):
        raise ValueError(f"tls_hosts 網域格式錯誤：{target}")
    return hosts


def check_tls_env(ctx: ssl.SSLContext, cafile: str | None, toolchain_root: Path) -> str | None:
    if not cafile or not Path(cafile).is_file():
        return f"cafile 缺失或不存在：{cafile!r}"
    if not Path(cafile).resolve().is_relative_to(toolchain_root.resolve()):
        return f"cafile 不在工具資料夾 {toolchain_root} 底下：{cafile}"
    strict = getattr(ssl, "VERIFY_X509_STRICT", 0)
    if ctx.verify_mode != ssl.CERT_REQUIRED or not ctx.check_hostname or not strict or not (ctx.verify_flags & strict):
        return "TLS 嚴格驗證未全部開啟（需 CERT_REQUIRED + check_hostname + VERIFY_X509_STRICT）"
    return None


def probe_tls_hosts(hosts, probe, ctx, timeout: float, out: TextIO, markers: tuple[str, ...]) -> int:
    # getaddrinfo has no timeout. A stuck resolver must not delay the CLI's exit.
    results = queue.Queue()
    deadline = time.monotonic() + timeout

    def check(host):
        try:
            probe(host, ctx, max(0.0, deadline - time.monotonic()))
        except Exception as exc:
            reason = f"{type(exc).__name__}: {exc}"
            code = 2 if _certificate_error_text(reason, markers) else 1
            results.put((host, code, reason))
        else:
            results.put((host, 0, "ok"))

    pending = set(hosts)
    for host in hosts:
        threading.Thread(target=check, args=(host,), daemon=True).start()
    status = 0
    while pending:
        try:
            host, code, reason = results.get(timeout=max(0.0, deadline - time.monotonic()))
        except queue.Empty:
            for host in sorted(pending):
                print(f"{host}｜不通｜TimeoutError: {timeout:g}s", file=out, flush=True)
            return max(status, 1)
        pending.discard(host)
        print(f"{host}｜{'通' if code == 0 else '不通'}｜{reason}", file=out, flush=True)
        status = max(status, code)
    return status


_UNSET = object()


def run_tls_checks(
    hosts=None, *, probe, target=None, config_path=CONFIG_PATH,
    ctx=None, cafile=_UNSET, toolchain_root=None, timeout=10.0, stream=None,
) -> int:
    out = sys.stdout if stream is None else stream
    try:
        markers = tls_cert_markers(config_path)
        if hosts is None:
            hosts = tls_hosts(config_path, target)
    except (OSError, ValueError) as exc:
        print(f"TLS_CONFIG｜不通｜{exc}", file=out, flush=True)
        return 2
    ctx = ssl.create_default_context() if ctx is None else ctx
    ca = ssl.get_default_verify_paths().cafile if cafile is _UNSET else cafile
    root = Path(sys.executable).resolve().parents[1] if toolchain_root is None else toolchain_root
    error = check_tls_env(ctx, ca, root)
    if error:
        print(f"TLS_ENV｜不通｜{error}", file=out, flush=True)
        return 2
    return probe_tls_hosts(hosts, probe, ctx, timeout, out, markers)


def _network_failure(reason: str, markers: tuple[str, ...]) -> bool:
    if _certificate_error_text(reason, markers):
        return False
    kind, _, message = reason.partition(":")
    if kind == "OSError":
        # TCP connect can report an unreachable network without a specific subclass.
        return message.strip() == "no address" or message.strip().startswith(tuple(
            f"[Errno {code}]" for code in (errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ENETDOWN)
        ))
    return kind in {
        "TimeoutError", "timeout", "gaierror", "herror", "ConnectionError", "ConnectionRefusedError",
        "ConnectionResetError", "ConnectionAbortedError", "BrokenPipeError", "SSLEOFError",
    }


def _retryable_tls_output(stdout: str, stderr: str, hosts: list[str], markers: tuple[str, ...]) -> bool:
    # Exit 1 also covers an interpreter that never loaded the probe (e.g. missing _ssl).
    if stderr.strip():
        return False
    network_failure = False
    for line in stdout.splitlines():
        fields = line.split("｜", 2)
        if len(fields) != 3 or fields[0] not in hosts:
            return False
        _, status, reason = fields
        if status == "通" and reason == "ok":
            continue
        if status != "不通" or not _network_failure(reason, markers):
            return False
        network_failure = True
    return network_failure


def check_pinned_python_tls(source_dir: Path, target: str, *, timeout: float = 30.0) -> tuple[str | None, bool]:
    try:
        python_bin = resolve_pinned_python(repo_root=source_dir, notify=False)
    except PinnedPythonError as exc:
        return str(exc), False
    config = source_dir / PINNED_PYTHON_JSON_REL
    try:
        hosts = tls_hosts(config, target)
        markers = tls_cert_markers(config)
    except (OSError, ValueError) as error:
        return f"TLS_CONFIG｜不通｜{error}", False
    script = Path(source_dir) / "podcast/tools/check-pinned-python-tls.py"
    try:
        proc = subprocess.run(
            [python_bin, "-I", "-B", str(script), target],
            env={"PATH": "/usr/bin:/bin", "PYTHONDONTWRITEBYTECODE": "1"},
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        partial = exc.stdout or ""
        if isinstance(partial, bytes):
            partial = partial.decode("utf-8", errors="replace")
        stderr = exc.stderr or ""
        if isinstance(stderr, bytes):
            stderr = stderr.decode("utf-8", errors="replace")
        completed = {line.split("｜", 1)[0] for line in partial.splitlines() if line.count("｜") >= 2}
        pending = "、".join(host for host in hosts if host not in completed)
        detail = f"TLS 檢查逾時（>{timeout:.0f}s）\n{partial}{stderr}\n還沒回來：{pending or '無'}"
        return detail, _retryable_tls_output(partial, stderr, hosts, markers)
    except OSError as exc:
        return f"TLS 檢查啟動失敗：{exc}", False
    lines = proc.stdout.splitlines()
    bad = [line.strip() for line in lines if "｜不通｜" in line]
    if proc.returncode == 0 and not bad and any(f"{host}｜通｜ok" in lines for host in hosts):
        return None, False
    retry = proc.returncode == 1 and _retryable_tls_output(proc.stdout, proc.stderr, hosts, markers)
    detail = "\n".join(bad or lines) + "\n" + proc.stderr
    return (detail.strip() or f"TLS 檢查失敗（exit={proc.returncode}）"), retry
