"""Cheap syntax checks without importing producers or writing bytecode/data."""
import ast
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def check(paths, root=ROOT):
    required = {'package.json', 'package-lock.json', 'scripts/ci/ci_scope.py',
                'scripts/ci/check_changed_syntax.py'}
    checked = []
    for name in sorted(required | set(paths or [])):
        relative = PurePosixPath(name)
        if relative.is_absolute() or '..' in relative.parts:
            raise ValueError('syntax path outside checkout')
        file = root / name
        if file.is_symlink() or not file.is_file():
            continue
        if file.suffix == '.json':
            json.loads(file.read_text())
        elif file.suffix == '.py':
            ast.parse(file.read_text(), filename=name)
        elif file.suffix in {'.mjs', '.cjs', '.js'}:
            subprocess.run(['node', '--check', str(file)], check=True)
        elif file.suffix == '.sh':
            subprocess.run(['bash', '-n', str(file)], check=True)
        else:
            continue
        checked.append(name)
    print(f'Syntax PASS: {len(checked)} files; no producer executed')


if __name__ == '__main__':
    check(json.loads(Path(sys.argv[1]).read_text()))
