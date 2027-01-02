#!/usr/bin/env python3
"""Fail-closed CI check for drive-feed pinned Python (JP-137). Stdlib only.

Scans every file in install-drive-feed.py's FILES + MAC_WRAPPER, installer/CD scripts,
deploy/cd.json, and both fixed launchd plists. Rejects Homebrew Python, bare `python3`,
duplicate pinned paths outside pinned-python.json / the two plists, unlisted
/usr/bin/python3, plist path drift, and EXPECTED_PYTHON_VERSION mismatch.
"""
from __future__ import annotations

import argparse
import ast
import io
import json
from pathlib import Path
import plistlib
import re
import sys
import tokenize
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
PINNED_CONFIG_REL = "podcast/tools/lib/pinned-python.json"
INSTALLER_REL = "deploy/install-drive-feed.py"
LAUNCHD_PLISTS = (
    "deploy/launchd/jcv-podcast-weekly-groups.plist",
    "deploy/launchd/jcv-podcast-weekly-groups-grade.plist",
)
EXTRA_SCAN_FILES = (
    INSTALLER_REL,
    "deploy/cd/feed_release.py",
    "deploy/cd/replay_gate.py",
    "deploy/cd.json",
    *LAUNCHD_PLISTS,
)
SKIP_SUFFIXES = {".md"}

# Repo files allowed to invoke system /usr/bin/python3 (each with an explicit reason).
SYSTEM_PYTHON_EXCEPTIONS: dict[str, str] = {
    "deploy/cd.json": "換版程式自己（feed_release.py／replay_gate.py），外接碟換版或異常時仍須能啟動與回退",
    "deploy/systemd-user/jcv-podcast-drive-feed.service": "舊 Linux VM systemd 範本，非 mac-mini 正式排程",
    "podcast/tools/lib/drive-session/bridge-exec.mjs": "SSH sudo bridge 傳輸層，遠端執行使用系統 /usr/bin/python3",
}

# Host LaunchAgents allowed to use system /usr/bin/python3 when --plist-dir is supplied.
HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS: dict[str, str] = {
    "com.jiucai.mac-disk-watch.plist": "外接碟掉了也要能跑磁碟監控",
    "local.jcv.prod-watch-deadman.plist": "外接碟掉了也要能跑失聯警報",
}

HOMEBREW_PYTHON_RE = re.compile(r"/opt/homebrew/(?:bin|opt|Cellar)/[^\s'\"`<>]*python[^\s'\"`<>]*|/usr/local/bin/python\d*(?:\.\d+)*", re.I)
SYSTEM_PYTHON_RE = re.compile(r"/usr/bin/python3(?:\.\d+)?\b")
BARE_PY_JS_RE = re.compile(
    r"\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|run)\s*\(\s*['\"]python3?(?:\.\d+)?['\"]"
    r"|\bpythonBin\s*=\s*['\"]python3?(?:\.\d+)?['\"]"
    r"|\bfile\s*:\s*['\"]python3?(?:\.\d+)?['\"]"
)
BARE_PY_SEQUENCE_RE = re.compile(r"(?:\[|(?:^|[=(,])\s*\()\s*['\"]python3?(?:\.\d+)?['\"]\s*,")
PLIST_EXEC_RE = re.compile(r'alarm [0-9]+; exec @ARGV or die "[^"]+"')
BARE_PY_PLIST_RE = re.compile(r"<string>\s*python3?(?:\.\d+)?\s*</string>")
BARE_PY_SH_RE = re.compile(r"(?:^|[;&|(\s])python3?(?:\.\d+)?\s+")
EXPECTED_VER_RE = re.compile(r"EXPECTED_PYTHON_VERSION\s*=\s*['\"]([0-9]+\.[0-9]+\.[0-9]+)['\"]")
PINNED_VER_RE = re.compile(r"python-([0-9]+\.[0-9]+\.[0-9]+)")


def _load_installer_constants(repo_root: Path) -> tuple[list[str], str, str | None]:
    src = (repo_root / INSTALLER_REL).read_text(encoding="utf-8")
    tree = ast.parse(src, filename=INSTALLER_REL)
    files: list[str] = []
    wrapper = ""
    expected_ver: str | None = None
    for node in tree.body:
        if not isinstance(node, ast.Assign) or len(node.targets) != 1 or not isinstance(node.targets[0], ast.Name):
            continue
        name = node.targets[0].id
        if name == "FILES":
            # Evaluate tuple/list containing string literals and star-expressions safely.
            ns: dict[str, Any] = {}
            exec(compile(ast.Module(body=[node], type_ignores=[]), INSTALLER_REL, "exec"), {}, ns)
            files = list(ns["FILES"])
        elif name == "MAC_WRAPPER" and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            wrapper = node.value.value
        elif name == "EXPECTED_PYTHON_VERSION" and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            expected_ver = node.value.value
    if expected_ver is None:
        m = EXPECTED_VER_RE.search(src)
        expected_ver = m.group(1) if m else None
    return files, wrapper, expected_ver


def _active_lines_python(text: str) -> list[tuple[int, str]]:
    """Strip comments, shebangs, and standalone docstring string tokens."""
    ignored_spans: set[tuple[int, int]] = set()
    try:
        tokens = list(tokenize.generate_tokens(io.StringIO(text).readline))
    except tokenize.TokenError:
        return [(i + 1, line) for i, line in enumerate(text.splitlines()) if line.strip() and not line.lstrip().startswith("#")]
    lines = text.splitlines()
    comment_lines: dict[int, list[tuple[int, int]]] = {}
    prev_sig: int | None = None
    for tok in tokens:
        ttype, tstr, start, end, _ = tok
        if ttype == tokenize.COMMENT:
            comment_lines.setdefault(start[0], []).append((start[1], end[1]))
            continue
        if ttype in (tokenize.NL, tokenize.NEWLINE, tokenize.INDENT, tokenize.DEDENT, tokenize.ENDMARKER):
            if ttype == tokenize.NEWLINE:
                prev_sig = None
            continue
        if ttype == tokenize.STRING and prev_sig is None:
            for ln in range(start[0], end[0] + 1):
                ignored_spans.add((ln, -1))
        prev_sig = ttype
    out: list[tuple[int, str]] = []
    for i, line in enumerate(lines):
        ln = i + 1
        if (ln, -1) in ignored_spans:
            continue
        stripped = line.lstrip()
        if not stripped or (i == 0 and stripped.startswith("#!")) or stripped.startswith("#"):
            continue
        # Remove inline trailing comments.
        if ln in comment_lines:
            cut = min(s for s, _ in comment_lines[ln])
            line = line[:cut]
            if not line.strip():
                continue
        out.append((ln, line))
    return out


def _active_lines(text: str, suffix: str) -> list[tuple[int, str]]:
    if suffix == ".py":
        return _active_lines_python(text)
    out: list[tuple[int, str]] = []
    in_block = False
    in_xml = False
    for i, line in enumerate(text.splitlines()):
        trimmed = line.strip()
        if not trimmed or (i == 0 and trimmed.startswith("#!")):
            continue
        if suffix in (".sh", ".service", ".timer"):
            if trimmed.startswith("#"):
                continue
        elif suffix == ".plist":
            if in_xml:
                if "-->" in trimmed:
                    in_xml = False
                continue
            if trimmed.startswith("<!--"):
                if "-->" not in trimmed:
                    in_xml = True
                continue
        elif suffix in (".mjs", ".js", ".cjs"):
            if in_block:
                if "*/" in trimmed:
                    in_block = False
                continue
            if trimmed.startswith("//"):
                continue
            if trimmed.startswith("/*"):
                if "*/" not in trimmed:
                    in_block = True
                continue
        out.append((i + 1, line))
    return out


def _scan_text(rel: str, raw: str, pinned_path: str, violations: list[str], *,
               allow_pinned_literal: bool = False, allowed_system_reason: str = "") -> None:
    suffix = Path(rel).suffix
    previous = ""
    for ln, line in _active_lines(raw, suffix):
        # The command or its argv may start on the previous active line.
        command_line = previous + line if previous.endswith(("[", "(")) else line
        previous = line.rstrip()
        if not allow_pinned_literal and pinned_path and pinned_path in line:
            violations.append(f"DUPLICATE_PINNED_PATH {rel}:{ln}: 鎖定路徑只能寫在 {PINNED_CONFIG_REL} 或固定 plist")
        # Only compare the old plist value for the one-way migration. Never execute it.
        legacy_check = (rel == "deploy/cd/feed_release.py"
                        and line.strip() == 'if idx == 0 and ov == "/opt/homebrew/bin/python3":')
        if HOMEBREW_PYTHON_RE.search(line) and not legacy_check:
            violations.append(f"HOMEBREW_PYTHON {rel}:{ln}: {line.strip()[:140]}")
        if SYSTEM_PYTHON_RE.search(line) and not allowed_system_reason.strip():
            violations.append(f"UNLISTED_SYSTEM_PYTHON {rel}:{ln}: /usr/bin/python3 未列入例外清單")
        if suffix in (".mjs", ".js", ".cjs") and BARE_PY_JS_RE.search(command_line):
            violations.append(f"BARE_PYTHON {rel}:{ln}: {line.strip()[:140]}")
        elif suffix in (".py", ".mjs", ".js", ".cjs", ".json") and BARE_PY_SEQUENCE_RE.search(command_line):
            violations.append(f"BARE_PYTHON {rel}:{ln}: {line.strip()[:140]}")
        elif suffix == ".plist" and BARE_PY_PLIST_RE.search(line):
            violations.append(f"BARE_PYTHON {rel}:{ln}: {line.strip()[:140]}")
        elif suffix == ".sh" and BARE_PY_SH_RE.search(line):
            violations.append(f"BARE_PYTHON {rel}:{ln}: {line.strip()[:140]}")


def check_repo(repo_root: Path = REPO_ROOT, *, plist_dir: Path | None = None) -> dict[str, Any]:
    root = Path(repo_root).resolve()
    violations: list[str] = []
    pinned_path = ""

    cfg_path = root / PINNED_CONFIG_REL
    if not cfg_path.is_file():
        violations.append(f"MISSING_CONFIG {PINNED_CONFIG_REL}")
    else:
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            val = cfg.get("pinned_python") if isinstance(cfg, dict) else None
            if not isinstance(val, str) or not val.startswith("/"):
                violations.append(f"INVALID_CONFIG {PINNED_CONFIG_REL}: pinned_python 必須是 / 開頭字串")
            elif HOMEBREW_PYTHON_RE.search(val):
                violations.append(f"INVALID_PINNED_PYTHON {PINNED_CONFIG_REL}: 不得指向 Homebrew ({val})")
            elif SYSTEM_PYTHON_RE.search(val):
                violations.append(f"INVALID_PINNED_PYTHON {PINNED_CONFIG_REL}: 不得指向系統 /usr/bin/python3")
            else:
                pinned_path = val
        except (OSError, ValueError) as exc:
            violations.append(f"INVALID_CONFIG {PINNED_CONFIG_REL}: {exc}")

    try:
        files, wrapper, expected_ver = _load_installer_constants(root)
    except Exception as exc:
        violations.append(f"INVALID_INSTALLER {INSTALLER_REL}: {exc}")
        files, wrapper, expected_ver = [], "", None

    if pinned_path:
        m = PINNED_VER_RE.search(pinned_path)
        if not expected_ver:
            violations.append(f"MISSING_EXPECTED_PYTHON_VERSION {INSTALLER_REL}")
        elif m and m.group(1) != expected_ver:
            violations.append(f"EXPECTED_PYTHON_VERSION_MISMATCH {INSTALLER_REL}: {expected_ver} != {m.group(1)}")

    targets = list(dict.fromkeys([*files, *([wrapper] if wrapper else []), *EXTRA_SCAN_FILES]))
    scanned = 0
    for rel in targets:
        if Path(rel).suffix in SKIP_SUFFIXES or rel == PINNED_CONFIG_REL:
            continue
        full = root / rel
        if not full.is_file():
            violations.append(f"MISSING_SHIPPED_FILE {rel}")
            continue
        raw = full.read_text(encoding="utf-8")
        is_fixed_plist = rel in LAUNCHD_PLISTS
        _scan_text(
            rel, raw, pinned_path, violations,
            allow_pinned_literal=is_fixed_plist,
            allowed_system_reason=SYSTEM_PYTHON_EXCEPTIONS.get(rel, ""),
        )
        if is_fixed_plist and pinned_path:
            try:
                doc = plistlib.loads(raw.encode("utf-8"))
                pa = doc.get("ProgramArguments", []) if isinstance(doc, dict) else []
                if len(pa) < 3 or not PLIST_EXEC_RE.fullmatch(pa[2]):
                    violations.append(f"PLIST_EXEC_MISMATCH {rel}: 須用 alarm N; exec @ARGV or die")
                if pinned_path not in pa:
                    violations.append(f"PLIST_PINNED_MISMATCH {rel}: ProgramArguments 未包含 {pinned_path}")
            except Exception as exc:
                violations.append(f"INVALID_PLIST {rel}: {exc}")
        scanned += 1

    if plist_dir is not None:
        pdir = Path(plist_dir).resolve()
        if not pdir.is_dir():
            violations.append(f"MISSING_HOST_PATH --plist-dir: {pdir}")
        else:
            for entry in sorted(pdir.iterdir()):
                if not entry.is_file() or entry.suffix != ".plist":
                    continue
                if entry.name not in HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS and not entry.name.startswith("jcv-podcast-"):
                    continue
                raw = entry.read_text(encoding="utf-8")
                _scan_text(
                    str(entry), raw, pinned_path, violations,
                    allow_pinned_literal=True,
                    allowed_system_reason=HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS.get(entry.name, ""),
                )
                scanned += 1

    return {
        "ok": len(violations) == 0,
        "pinned_python": pinned_path,
        "scanned_files": scanned,
        "violations": violations,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=REPO_ROOT)
    parser.add_argument("--plist-dir", type=Path, default=None)
    args = parser.parse_args(argv)
    result = check_repo(args.repo_root, plist_dir=args.plist_dir)
    if not result["ok"]:
        for v in result["violations"]:
            print(v, file=sys.stderr)
        print(f"FAIL check-pinned-python: {len(result['violations'])} violation(s)", file=sys.stderr)
        return 1
    print(json.dumps({"ok": True, "pinned_python": result["pinned_python"], "scanned_files": result["scanned_files"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
