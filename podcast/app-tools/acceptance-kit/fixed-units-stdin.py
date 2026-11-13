"""Use the unchanged fixed-unit checker with the bytes hashed by the Node runner."""
import argparse
import importlib.util
from pathlib import Path
import json
import sys

root = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('fixed_units', root / 'check-fixed-units-v1.0.1.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
parser = argparse.ArgumentParser()
parser.add_argument('--slot', choices=['wed', 'fri'], required=True)
args = parser.parse_args()
result = module.check(args.slot, sys.stdin.buffer.read().decode('utf-8'), (root / 'episode-types.json').read_bytes())
print(json.dumps(result, ensure_ascii=False, indent=2))
sys.exit(1 if result['missing'] else 0)
