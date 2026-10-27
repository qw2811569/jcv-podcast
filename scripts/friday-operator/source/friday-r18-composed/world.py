"""Compose A's real checked lease fixture with B's complete add/delete budgets.

All external services remain SYNTHETIC spies. No source fixture is modified.
"""
from dataclasses import replace
import importlib.util
from pathlib import Path
import sys
from unittest.mock import patch
R=Path(__file__).resolve().parent.parent
sys.dont_write_bytecode=True

def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);sys.modules[name]=module
    spec.loader.exec_module(module);return module

support=load('_r18_composed_support',R/'friday-r18-caller/support.py')
paths=load('_r18_composed_paths',R/'friday-r18-paths/fixture_fixed.py')

def world():
    with patch.object(paths,'Fixture',support.Fixture):w=paths.World()
    w.backend.p=replace(w.backend.p,backup_roots=('SYNTHETIC-repo','units'))
    return w
