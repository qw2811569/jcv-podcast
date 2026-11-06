#!/usr/bin/env python3
"""Offline provider double: never imports any provider client or contacts a host."""
import hashlib
import json
import os
from pathlib import Path
import sys

scenario = sys.argv[1] if len(sys.argv) > 3 else 'empty'
request_file = Path(sys.argv[-1])
raw = request_file.read_bytes()
r = json.loads(raw)
assert Path.cwd() == Path(os.environ['HOME'])
assert not any(key in os.environ for key in ('NOTION_TOKEN','OPENAPI_MCP_HEADERS','NODE_OPTIONS','PYTHONPATH','ANTHROPIC_API_KEY','OPENAI_API_KEY'))
if scenario == 'provider-failure': sys.exit(1)
if scenario == 'timeout':
    import time
    time.sleep(5)
reply = {'schema':'asr-correction-proposal/v1','episode':r['episode'],
    'request_sha256':hashlib.sha256(raw).hexdigest(),'reviewed_cue_count':len(r['cues']),
    'last_cue_id':r['cues'][-1]['id'],'patches':[],'uncertain':[]}
if scenario == 'truncated': reply['reviewed_cue_count'] -= 1
if scenario == 'cross-episode': reply['episode'] = 'ep1'
if scenario in ('patch','numbers','zero-hit'):
    source, replacement = ('偽創','緯創') if scenario != 'numbers' else ('十','九')
    cue = next(c for c in r['cues'] if source in c['text'])
    evidence = next((x['id'] for x in r['references'] if replacement in x['text']), 'company:0')
    reply['patches']=[{'cue_id':cue['id'],'cue_sha256':cue['text_sha256'],
        'offset':cue['text'].index(source),'from':source if scenario!='zero-hit' else '不存在',
        'to':replacement,'evidence':[evidence]}]
if scenario == 'uncertain':
    cue=r['cues'][0]
    reply['uncertain']=[{'cue_id':cue['id'],'cue_sha256':cue['text_sha256'],'offset':0,
        'candidate':'PRIVATE_CANDIDATE','reason':'PRIVATE_REASON'}]
print(json.dumps(reply,ensure_ascii=False))
