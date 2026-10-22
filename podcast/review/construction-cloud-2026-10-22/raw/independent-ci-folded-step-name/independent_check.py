"""Reviewer probe: real API step names (Root evidence) and an INDEPENDENT YAML parser vs the test literals."""
import ast,json,sys,yaml
W=sys.argv[1]
job=json.load(open(W+'/fast-job.json'));api=[s['name'] for s in job['steps']]
src=open(W+'/after/test_native_trust.py').read();tree=ast.parse(src)
lit={t.id:ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) for t in n.targets
     if isinstance(t,ast.Name) and t.id in ('REAL_FAST_FOLDED_TITLE','M1_FOLDED_FRAGMENT')}
# REAL_FAST_API_STEPS references REAL_FAST_FOLDED_TITLE: evaluate with that name bound
for n in tree.body:
    if isinstance(n,ast.Assign) and any(getattr(t,'id',None)=='REAL_FAST_API_STEPS' for t in n.targets):
        lit['REAL_FAST_API_STEPS']=eval(compile(ast.Expression(n.value),'x','eval'),{'REAL_FAST_FOLDED_TITLE':lit['REAL_FAST_FOLDED_TITLE']})
print('job',job.get('id'),job.get('name'),job.get('status'),job.get('conclusion'),'steps',len(api))
print('API steps == test literal REAL_FAST_API_STEPS:',api==lit['REAL_FAST_API_STEPS'])
wf=yaml.safe_load(open(W+'/podcast-ci.yml'))
steps=wf['jobs']['fast']['steps']
yaml_names=[s.get('name') or ('Run '+(s['uses'] if 'uses' in s else s['run'])) for s in steps]
folded=[s for s in steps if 'run' in s and 'name' not in s and '\n' not in s['run'] and s['run'].startswith('python3 -m unittest')]
print('PyYAML folded value == title literal:', len(folded)==1 and 'Run '+folded[0]['run']==lit['REAL_FAST_FOLDED_TITLE'])
print('PyYAML names (unnamed run => Run+value) == API minus setup/post/complete:',
      yaml_names==[n for n in api if n not in ('Set up job','Complete job') and not n.startswith('Post ')])
print('M1 fragment literal present byte-exact in 3a2 workflow:', lit['M1_FOLDED_FRAGMENT'] in open(W+'/podcast-ci.yml').read())
