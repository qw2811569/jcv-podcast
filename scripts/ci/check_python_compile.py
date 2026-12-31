#!/usr/bin/env python3
"""Compile-check production Python files and post-close-trigger.sh inline Python snippets.

Stdlib only, Python 3.9+, safe for `python3 -I -B`, writes zero bytecode.
"""
from __future__ import annotations

import argparse
import ast
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
MAP_REL = "scripts/ci/python-version-map.json"
POST_CLOSE_REL = "podcast/tools/post-close-trigger.sh"
MANIFEST_REL = "deploy/vm-runtime-manifest.json"
TRACKED_PREFIXES = (
    "podcast/tools/",
    "podcast/app-tools/",
    "podcast/data/scanner-sources/",
    "podcast/vendor/",
    "deploy/",
    "scripts/ci/",
    "docs/imap/ops/",
)
ALLOWED_VERSIONS = {"3.9", "3.14", "both"}


def is_test_py(rel: str) -> bool:
    name = Path(rel).name
    return name.endswith(".test.py") or name.endswith("_test.py") or name.startswith("test_")


def normalize_post_close_py_target(raw: str) -> str:
    value = raw.strip().strip('"').strip("'")
    value = value.replace("${PODCAST_DIR}/", "podcast/").replace("$PODCAST_DIR/", "podcast/")
    if value.startswith("tools/"):
        value = "podcast/" + value
    return value


def discover_production_py(root: Path) -> list[str]:
    found: set[str] = set()
    manifest_path = root / MANIFEST_REL
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        for row in manifest.get("files", []):
            rel = row.get("path", "")
            if rel.endswith(".py"):
                found.add(rel)
    git_ok = False
    try:
        raw = subprocess.check_output(
            ["git", "-c", "core.quotepath=off", "ls-files"],
            cwd=str(root),
            text=True,
            encoding="utf-8",
            stderr=subprocess.DEVNULL,
        )
        git_ok = True
        for rel in raw.splitlines():
            if rel.endswith(".py") and rel.startswith(TRACKED_PREFIXES) and not is_test_py(rel):
                if (root / rel).is_file():
                    found.add(rel)
    except Exception:
        git_ok = False
    if not git_ok:
        for prefix in TRACKED_PREFIXES:
            base = root / prefix
            if not base.is_dir():
                continue
            for p in base.rglob("*.py"):
                rel = p.relative_to(root).as_posix()
                if not is_test_py(rel):
                    found.add(rel)
    return sorted(found)


def discover_local_py_imports(root: Path, rel: str, all_py_files: set[str]) -> list[str]:
    """Find local repo .py files imported via AST imports or code string literals."""
    file_path = root / rel
    if not file_path.is_file():
        return []
    try:
        source = file_path.read_text(encoding="utf-8")
        tree = ast.parse(source, filename=rel)
    except SyntaxError:
        # Syntax errors are caught and reported during compilation.
        return []

    root_resolved = root.resolve()
    parent = file_path.parent
    found: set[str] = set()

    def try_candidates(candidates: list[Path]) -> None:
        for cand in candidates:
            try:
                resolved = cand.resolve()
                r = resolved.relative_to(root_resolved).as_posix()
            except (OSError, ValueError):
                continue
            if r in all_py_files and r != rel:
                found.add(r)

    def resolve_module(mod_name: str, level: int = 0) -> None:
        parts = mod_name.replace(".", "/") if mod_name else ""
        cands: list[Path] = []
        if level > 0:
            base = parent
            for _ in range(level - 1):
                base = base.parent
            if parts:
                cands.append(base / (parts + ".py"))
                cands.append(base / parts / "__init__.py")
        elif parts:
            cands.extend([
                parent / (parts + ".py"),
                parent / "lib" / (parts + ".py"),
                root / "podcast/tools" / (parts + ".py"),
                root / "podcast/tools/lib" / (parts + ".py"),
                root / "podcast/tools/lib/drive-session" / (parts + ".py"),
                root / (parts + ".py"),
            ])
        try_candidates(cands)

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                resolve_module(alias.name)
        elif isinstance(node, ast.ImportFrom):
            resolve_module(node.module or "", level=node.level)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            val = node.value.strip()
            if val.endswith(".py") and len(val) < 200 and not val.startswith(("http://", "https://")):
                if re.fullmatch(r"[A-Za-z0-9_./-]+\.py", val):
                    try_candidates([
                        parent / val,
                        parent / "lib" / val,
                        root / "podcast/tools" / val,
                        root / "podcast/tools/lib" / val,
                        root / "podcast/tools/lib/drive-session" / val,
                        root / val,
                    ])
    return sorted(found)


def extract_post_close_python_sites(sh_text: str) -> dict:
    """Extract all /usr/bin/python3 call sites from post-close-trigger.sh."""
    lines = sh_text.splitlines()
    sites: list[dict] = []
    inline_snippets: list[dict] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if "/usr/bin/python3" in line:
            lineno = i + 1
            heredoc_match = re.search(r"<<'([A-Za-z0-9_]+)'", line)
            scan_idx = i
            while heredoc_match is None and scan_idx < len(lines) - 1 and lines[scan_idx].rstrip().endswith("\\"):
                scan_idx += 1
                heredoc_match = re.search(r"<<'([A-Za-z0-9_]+)'", lines[scan_idx])
            if heredoc_match:
                tag = heredoc_match.group(1)
                body_lines: list[str] = []
                j = scan_idx + 1
                while j < len(lines) and lines[j].strip() != tag:
                    body_lines.append(lines[j])
                    j += 1
                if j >= len(lines):
                    raise ValueError(f"Unterminated heredoc {tag} starting near line {lineno}")
                inline_snippets.append({
                    "line": lineno,
                    "kind": "heredoc",
                    "tag": tag,
                    "source": "\n".join(body_lines) + "\n",
                })
                sites.append({"line": lineno, "kind": "heredoc", "tag": tag})
                i = j + 1
                continue
            inline_c_match = re.search(r"/usr/bin/python3\s+-c\s+'", line)
            if inline_c_match:
                start_col = inline_c_match.end()
                rest = line[start_col:]
                close_idx = rest.find("'")
                if close_idx != -1:
                    snippet_src = rest[:close_idx] + "\n"
                    next_i = i + 1
                else:
                    body_lines = [rest] if rest else []
                    j = i + 1
                    closed = False
                    while j < len(lines):
                        cidx = lines[j].find("'")
                        if cidx != -1:
                            body_lines.append(lines[j][:cidx])
                            closed = True
                            break
                        body_lines.append(lines[j])
                        j += 1
                    if not closed:
                        raise ValueError(f"Unterminated -c single-quoted snippet starting at line {lineno}")
                    snippet_src = "\n".join(body_lines) + "\n"
                    next_i = j + 1
                inline_snippets.append({
                    "line": lineno,
                    "kind": "inline-c",
                    "tag": "-c",
                    "source": snippet_src,
                })
                sites.append({"line": lineno, "kind": "inline-c", "tag": "-c"})
                i = next_i
                continue
            file_match = re.search(r'([A-Za-z0-9_./${}-]+\.py)', line)
            if file_match:
                target = normalize_post_close_py_target(file_match.group(1))
                sites.append({"line": lineno, "kind": "file", "target": target})
            else:
                sites.append({"line": lineno, "kind": "file", "target": line.strip()})
        i += 1
    return {"sites": sites, "inline_snippets": inline_snippets}


def extract_post_close_js_python_calls(root: Path) -> list[tuple[str, str]]:
    """Extract repo .py string references from post-close-trigger.mjs and lib/post-close/*.mjs."""
    js_files: list[Path] = []
    entry = root / "podcast/tools/post-close-trigger.mjs"
    if entry.is_file():
        js_files.append(entry)
    lib_dir = root / "podcast/tools/lib/post-close"
    if lib_dir.is_dir():
        js_files.extend(sorted(lib_dir.glob("*.mjs")))
    found: set[tuple[str, str]] = set()
    for p in js_files:
        caller = p.relative_to(root).as_posix()
        for raw in re.findall(r"[A-Za-z0-9_./-]+\.py\b", p.read_text(encoding="utf-8")):
            found.add((caller, normalize_post_close_py_target(raw)))
    return sorted(found)


def validate_map(
    root: Path,
    version_map: dict,
    *,
    require_all_discovered: bool = True,
    require_transitive_39: bool = True,
) -> list[str]:
    errors: list[str] = []
    if version_map.get("schema") != "jcv-podcast-python-versions/v1":
        errors.append(f"invalid schema: {version_map.get('schema')!r}")
    files = version_map.get("files")
    if not isinstance(files, dict) or not files:
        return errors + ["files map must be a non-empty object"]

    for rel, meta in sorted(files.items()):
        if not isinstance(meta, dict):
            errors.append(f"{rel}: metadata must be an object")
            continue
        ver = meta.get("version")
        if ver not in ALLOWED_VERSIONS:
            errors.append(f"{rel}: invalid version {ver!r} (expected one of {sorted(ALLOWED_VERSIONS)})")
        caller = meta.get("caller")
        if not isinstance(caller, str) or not caller.strip():
            errors.append(f"{rel}: missing caller description")
        if not (root / rel).is_file():
            errors.append(f"{rel}: mapped file missing on disk")

    if require_all_discovered:
        discovered = set(discover_production_py(root))
        mapped = set(files)
        for missing in sorted(discovered - mapped):
            errors.append(f"UNMAPPED: {missing} (add to {MAP_REL})")
        for extra in sorted(mapped - discovered):
            errors.append(f"STALE: {extra} (not in discovered production Python files)")

    if require_transitive_39:
        all_py = set(files)
        seeds = sorted(
            rel for rel, meta in files.items()
            if isinstance(meta, dict) and meta.get("version") in {"3.9", "both"}
        )
        visited = set(seeds)
        queue = list(seeds)
        reported: set[tuple[str, str]] = set()
        while queue:
            cur = queue.pop(0)
            for dep in discover_local_py_imports(root, cur, all_py):
                dep_ver = files.get(dep, {}).get("version") if isinstance(files.get(dep), dict) else None
                if dep_ver not in {"3.9", "both"} and (cur, dep) not in reported:
                    reported.add((cur, dep))
                    errors.append(
                        f"TRANSITIVE_39_MISSING: {cur} -> {dep} (mapped as {dep_ver!r}; must be '3.9' or 'both')"
                    )
                if dep not in visited:
                    visited.add(dep)
                    queue.append(dep)
    return errors


def _site_signature(site: dict) -> tuple[str, str]:
    kind = str(site.get("kind", ""))
    if kind == "file":
        return (kind, normalize_post_close_py_target(str(site.get("target", ""))))
    return (kind, str(site.get("tag", "")))


def compile_source(source: str, label: str) -> str | None:
    try:
        compile(source, label, "exec")
        return None
    except SyntaxError as exc:
        return f"{label}:{exc.lineno}: SyntaxError: {exc.msg}"


def run_check(
    root: Path,
    target: str,
    *,
    map_path: Path | None = None,
    allow_version_mismatch: bool = False,
    check_post_close: bool = True,
) -> tuple[bool, dict]:
    if target not in {"3.9", "3.14", "all"}:
        return False, {"error": f"invalid target: {target}"}

    if target in {"3.9", "3.14"} and not allow_version_mismatch:
        want = tuple(int(p) for p in target.split("."))
        got = sys.version_info[:2]
        if got != want:
            return False, {
                "error": f"expected Python {want[0]}.{want[1]}, running {got[0]}.{got[1]} ({sys.executable})",
            }

    actual_map_path = map_path if map_path is not None else (root / MAP_REL)
    version_map = json.loads(actual_map_path.read_text(encoding="utf-8"))
    errors = validate_map(root, version_map, require_all_discovered=True, require_transitive_39=True)

    wanted_versions = {"3.9", "3.14", "both"} if target == "all" else {target, "both"}
    selected = sorted(
        rel for rel, meta in version_map.get("files", {}).items()
        if isinstance(meta, dict) and meta.get("version") in wanted_versions
    )
    selected_set = set(selected)

    compiled_files = 0
    for rel in selected:
        path = root / rel
        if not path.is_file():
            continue
        err = compile_source(path.read_text(encoding="utf-8"), rel)
        if err:
            errors.append(err)
        compiled_files += 1

    compiled_inline = 0
    post_close_sites = 0
    if check_post_close and target in {"3.9", "all"}:
        sh_path = root / POST_CLOSE_REL
        if not sh_path.is_file():
            errors.append(f"missing {POST_CLOSE_REL}")
        else:
            extracted = extract_post_close_python_sites(sh_path.read_text(encoding="utf-8"))
            actual_sites = extracted["sites"]
            expected_sites = version_map.get("post_close_trigger_39_calls", [])
            post_close_sites = len(actual_sites)
            actual_sigs = [_site_signature(s) for s in actual_sites]
            expected_sigs = [_site_signature(s) for s in expected_sites]
            if actual_sigs != expected_sigs:
                errors.append(
                    f"POST_CLOSE_SITE_MISMATCH: {POST_CLOSE_REL} /usr/bin/python3 sites do not match {MAP_REL}: "
                    f"actual={actual_sigs} expected={expected_sigs}"
                )
            files_map = version_map.get("files", {})
            for site in actual_sites:
                if site["kind"] == "file":
                    norm_target = normalize_post_close_py_target(site["target"])
                    meta = files_map.get(norm_target)
                    if not isinstance(meta, dict) or meta.get("version") not in {"3.9", "both"}:
                        ver = meta.get("version") if isinstance(meta, dict) else "unmapped"
                        errors.append(
                            f"POST_CLOSE_TARGET_VERSION: {POST_CLOSE_REL}:L{site['line']} calls {norm_target} "
                            f"(mapped as {ver!r}; must be '3.9' or 'both')"
                        )
                    elif norm_target not in selected_set:
                        errors.append(
                            f"POST_CLOSE_TARGET_NOT_COMPILED: {POST_CLOSE_REL}:L{site['line']} -> {norm_target}"
                        )
            for snippet in extracted["inline_snippets"]:
                label = f"{POST_CLOSE_REL}:L{snippet['line']}[{snippet['tag']}]"
                err = compile_source(snippet["source"], label)
                if err:
                    errors.append(err)
                compiled_inline += 1

            actual_js_calls = extract_post_close_js_python_calls(root)
            expected_js_calls = sorted(
                (str(e.get("caller", "")), normalize_post_close_py_target(str(e.get("target", ""))))
                for e in version_map.get("post_close_js_39_calls", [])
            )
            if actual_js_calls != expected_js_calls:
                errors.append(
                    f"POST_CLOSE_JS_SITE_MISMATCH: post-close JS .py calls do not match {MAP_REL}: "
                    f"actual={actual_js_calls} expected={expected_js_calls}"
                )
            for caller, norm_target in actual_js_calls:
                meta = files_map.get(norm_target)
                if not isinstance(meta, dict) or meta.get("version") not in {"3.9", "both"}:
                    ver = meta.get("version") if isinstance(meta, dict) else "unmapped"
                    errors.append(
                        f"POST_CLOSE_JS_TARGET_VERSION: {caller} calls {norm_target} "
                        f"(mapped as {ver!r}; must be '3.9' or 'both')"
                    )
                elif norm_target not in selected_set:
                    errors.append(
                        f"POST_CLOSE_JS_TARGET_NOT_COMPILED: {caller} -> {norm_target}"
                    )

    summary = {
        "ok": len(errors) == 0,
        "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "target": target,
        "compiled_files": compiled_files,
        "compiled_inline_snippets": compiled_inline,
        "post_close_sites": post_close_sites,
        "total_mapped_files": len(version_map.get("files", {})),
        "errors": errors,
    }
    return len(errors) == 0, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--map", type=Path, default=None)
    parser.add_argument("--target", choices=("3.9", "3.14", "all"), default="all")
    parser.add_argument("--allow-version-mismatch", action="store_true")
    parser.add_argument("--skip-post-close", action="store_true")
    args = parser.parse_args(argv)
    ok, summary = run_check(
        args.root.resolve(),
        args.target,
        map_path=args.map.resolve() if args.map else None,
        allow_version_mismatch=args.allow_version_mismatch,
        check_post_close=not args.skip_post_close,
    )
    if ok:
        print(
            f"Python compile PASS (target={summary['target']}, running={summary['python']}): "
            f"files={summary['compiled_files']}/{summary['total_mapped_files']}, "
            f"post-close sites={summary['post_close_sites']}, inline={summary['compiled_inline_snippets']}"
        )
        return 0
    if "error" in summary:
        print(f"ERROR: {summary['error']}", file=sys.stderr)
    for err in summary.get("errors", []):
        print(f"ERROR: {err}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
