#!/usr/bin/env python3
"""Offline launcher double: never loads a provider, RemoteTrigger or credentials."""
import os
import sys
from pathlib import Path
assert sys.argv[-2] == '--local'
assert not any(key in os.environ for key in ('AGENT_BRIDGE_REMOTE_TOKEN','AGENT_BRIDGE_REMOTE_PIN','NOTION_TOKEN'))
brief = Path(sys.argv[-1]).read_text()
assert 'trig_01T4vNWUTpMmvvtZqsqfgRd4' in brief
assert '不要讀其他檔案' in brief
mode = sys.argv[1] if len(sys.argv) == 4 else 'ok'
print('WAKE_RESULT '+{'ok':'200','failed':'503','unknown':'unknown'}[mode])
