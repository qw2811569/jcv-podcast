#!/usr/bin/env python3
"""Save EP68 review candidates using the current Friday calls field names."""
from hashlib import sha256
from pathlib import Path
import json

here = Path(__file__).resolve().parent
root = here.parents[3]
scan_path = root / '.tmp/codex30b/scan-output/biaotai-scan.json'
scan_raw = scan_path.read_bytes()
scan = json.loads(scan_raw)
assert scan['metadata']['episode'] == 68
assert scan['validation']['official_date_gate'] == 'PASS'
calls_dir = here / 'calls'
calls_dir.mkdir(exist_ok=True)
roster_snapshot = {'episode':'EP68','source_scan_sha256':sha256(scan_raw).hexdigest(),
                   'week_start':scan['metadata']['week_start'],'week_end':scan['metadata']['week_end'],
                   'price_start':scan['metadata']['price_start'],
                   'official_date_gate':scan['validation']['official_date_gate'],
                   'selected_prefix_preflight_gate':scan['validation']['selected_prefix_preflight_gate'],
                   'expressed_ranking':scan['expressed_ranking'],
                   'flow_out_ranking':scan['flow_out_ranking'],
                   'divergence_ranking':scan['divergence_ranking']}
roster_bytes=(json.dumps(roster_snapshot,ensure_ascii=False,indent=2)+'\n').encode()
(calls_dir/'scan-roster.json').write_bytes(roster_bytes)
window = {'start': '2026-11-02', 'end': '2026-11-06'}
rows = [(2, 'expressed_ranking', '已發動 · 追高別上', 'quadrants-v2.q2-no-chase@2'),
        (3, 'flow_out_ranking', '雙賣，流出要避', 'quadrants-v2.q3-flow-out@1'),
        (4, 'divergence_ranking', '看戲別當佈局', 'quadrants-v2.q4-divergence-avoid@3')]
calls = []
for quadrant, key, direction, profile in rows:
    for item in scan[key]:
        calls.append({'call_id': f"EP68-{item['stock_id']}", 'code': item['stock_id'],
                      'group': item['name'], 'unit': 'stock',
                      'named_constituents': [f"{item['stock_id']} {item['name']}"],
                      'direction': direction, 'quadrant': quadrant, 'window': window,
                      'contract_profile': profile, 'source_status': item['status'],
                      'source_array': key})
frozen = {'episode': 'EP68', 'status': 'REVIEW_CANDIDATE — 尚未對外發布',
          'note': 'EP68 r3 之新預測；Q1 無已驗凍研究發行，Q2 掃描空格。selected-prefix preflight 尚 PENDING，發行前必須重新定稿。',
          'q1_research_issuance': {'lane':'research_mainline','state':'MISSING_ISSUANCE','verified_empty':False,'issuance_ref':None},
          'hybrid_selection_authority': {'contract_version':'research-q1-scanner-q234-v2',
              'q1':{'lane':'research_mainline','stock_ids':[],'issuance_ref':None,'state':'MISSING_ISSUANCE'},
              'q2_q4':{'lane':'formal_scanner','state':'PENDING_SELECTED_PREFIX_PREFLIGHT',
                        'stock_ids_by_quadrant':{'q2':[x['stock_id'] for x in scan['expressed_ranking']],
                                                  'q3':[x['stock_id'] for x in scan['flow_out_ranking']],
                                                  'q4':[x['stock_id'] for x in scan['divergence_ranking']]}}},
          'roster_source': {'path': 'calls/scan-roster.json', 'sha256': sha256(roster_bytes).hexdigest(),
                            'source_scan_sha256':sha256(scan_raw).hexdigest(),
                            'mapping': {'expressed_ranking':'q2','flow_out_ranking':'q3','divergence_ranking':'q4'}},
          'window': window, 'reveal_episode': 'EP70', 'calls': calls, 'issued':None}
assets=[]
for stem in ('01-封面','02-上週開獎','03-籌碼矩陣','04-排行'):
    file=here/'下週族群風向'/f'EP68-下週族群風向-{stem}.png'
    raw=file.read_bytes()
    assets.append({'file':file.name,'sha256':sha256(raw).hexdigest(),'bytes':len(raw)})
published = {'episode': 'EP68', 'issued_at': None,
             'card_source': 'review/ep68-recording-2026-10-30/ep68/下週族群風向/EP68-下週族群風向.html',
             'card_html_sha256': sha256((here/'下週族群風向/EP68-下週族群風向.html').read_bytes()).hexdigest(),
             'forecast_role_policy': 'quadrants-v2', 'scoring_basis': 'profile-specific; candidate only',
             'benchmark': 'profile-specific', 'window': {**window, 'source':'EP68 候選卡④觀察週'},
             'reveal_episode': 'EP70', 'published_at': None, 'published_urls': [],
             'published_versions': [], 'publication_state':'UNPUBLISHED_REVIEW_CANDIDATE',
             'assets': assets, 'calls': [{
                 'call_id': c['call_id'], 'code': c['code'], 'name': c['group'],
                 'card_role':'quadrants','quadrant': c['quadrant'], 'slot': c['direction'],
                 'price_at_issue': None,'signal':'','source_status':c['source_status'],
                 'source_status_code':{2:'new_signal',3:'flow_out_avoid',4:'divergence_watch_only'}[c['quadrant']],
                 'evaluation_basis':'quadrants-v2 profile-specific benchmark/return band',
                 'issuance_qualifiers':[], 'scored': True,
                 'attribution': {'foreign_lots': next(x for x in scan[c['source_array']] if x['stock_id']==c['code'])['foreign_lots'],
                                 'trust_lots': next(x for x in scan[c['source_array']] if x['stock_id']==c['code'])['trust_lots']}
             } for c in calls],
             'disclosure':[{'code':c['code'],'name':c['group'],'card_role':'matrix','layer':'retrospective',
                            'scored':False,'is_recommendation':False} for c in calls]}
order = [
    {'rank':1,'group':'現金','codes':[],'stance':'優先保留'},
    {'rank':2,'group':'台光電','codes':['2383'],'related_codes':['6274','6213'],'stance':'CCL 研究最前；台燿在後；聯茂待毛利率'},
    {'rank':3,'group':'組裝','codes':['3231','2317'],'stance':'緯創、鴻海'},
    {'rank':4,'group':'電源','codes':['2301','2308'],'stance':'研究名單；光寶先看'},
    {'rank':5,'group':'載板','codes':['3037','8046','3189'],'stance':'最後'},
]
editorial = {'schema_version':'ep68-next-week-editorial-order/v1','episode':'EP68',
             'source':'podcast/review/drive-writing/ep68/20261030T121257644517Z/broadcast-script.md §下禮拜的排序',
             'source_sha256':sha256((root/'podcast/review/drive-writing/ep68/20261030T121257644517Z/broadcast-script.md').read_bytes()).hexdigest(),
             'window':window,'reveal_episode':'EP70','publication_state':'UNPUBLISHED_REVIEW_CANDIDATE',
             'calls':order,'reorder_conditions':['聯茂 Q3 毛利率低於 Q2 22%','台光電 10 月營收低於 9 月','台達電 Q4 毛利率回到 Q2 35% 以上']}
for name, payload in [('frozen-calls.json', frozen),('published-calls.json',published),('editorial-order.json',editorial)]:
    (calls_dir/name).write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'calls':len(calls),'editorial_groups':len(order),'state':'UNPUBLISHED_REVIEW_CANDIDATE'},ensure_ascii=False))
