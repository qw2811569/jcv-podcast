#!/usr/bin/env python3
"""Offline provider double: receives only instructions and compact cue text."""
import json
import os
from pathlib import Path
import sys

scenario = sys.argv[1] if len(sys.argv) > 3 else 'patch'
text = Path(sys.argv[-1]).read_text()
assert Path.cwd() == Path(os.environ['HOME'])
assert not Path('request.json').exists()
assert 'sha256' not in text and 'text_sha256' not in text
assert not any(key in os.environ for key in ('NOTION_TOKEN','OPENAPI_MCP_HEADERS','NODE_OPTIONS','PYTHONPATH','ANTHROPIC_API_KEY','OPENAI_API_KEY'))
if scenario == 'provider-failure': sys.exit(1)
if scenario == 'timeout':
    import time
    time.sleep(5)
lines=text.splitlines()
meta=dict(line.split('=',1) for line in lines[:4])
cues=[line.split('\t',2) for line in lines if '\t' in line]
reply={'schema':'asr-correction-proposal/v2','episode':meta['episode'],
    'reviewed_cue_count':int(meta['reviewed_cue_count']),'last_cue_id':meta['last_cue_id'],'patches':[],'uncertain':[]}
source,replacement='韭采之聲','韭菜之聲'
cue=next(c for c in cues if source in c[2])
reply['patches']=[{'cue_id':cue[0],'from':source,'to':replacement,'kind':'name'}]
if scenario == 'empty': reply['patches']=[]
if scenario == 'truncated': reply['reviewed_cue_count']-=1
if scenario == 'cross-episode': reply['episode']='ep1'
if scenario in ('partial','uncertain','multi-uncertain'):
    # A meaningful accepted edit plus one invalid row stays below the 30% cutoff.
    reply['patches'] += [{'cue_id':cues[1][0],'from':'增咖','to':'增加','kind':'word'},
        {'cue_id':cues[1][0],'from':'營受','to':'營收','kind':'word'},
        {'cue_id':cues[1][0],'from':'不存在','to':'不會套用','kind':'word'}]
if scenario in ('uncertain','multi-uncertain'):
    reply['uncertain']=[{'cue_id':cue[0],'at':'大家好','candidate':'PRIVATE_CANDIDATE','reason':'PRIVATE_REASON'}]
    if scenario=='multi-uncertain':reply['uncertain'].append({'cue_id':cue[0],'at':'歡迎','candidate':'秘密','reason':'不確定'})
output=json.dumps(reply,ensure_ascii=False)
if scenario == 'code-fence': output='```json\n'+output+'\n```'
if scenario == 'bad-json': output='{"schema":'
print(output)
