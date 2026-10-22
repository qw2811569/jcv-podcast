"""Reviewer probe: candidate _workflow_jobs vs an independent YAML parser (PyYAML), and M1 body SHA."""
import hashlib,importlib.util,itertools,random,sys,types,yaml
from pathlib import Path
T=Path(sys.argv[1]);S=T/'scripts/friday-operator'
def load(n,p):
    m=types.ModuleType(n);m.__file__=str(p);sys.modules[n]=m;exec(compile(Path(p).read_bytes(),str(p),'exec'),m.__dict__);return m
op=load('o',S/'source/friday-r13-operator/friday_operator.py');trust=load('t',S/'native_trust.py')
C=types.SimpleNamespace(Refused=op.Refused)
def ours(steps):
    raw=('jobs:\n  demo:\n    steps:\n'+steps).encode()
    return [n for n,_ in trust._workflow_jobs(raw,C)['demo']['steps']]
def theirs(steps):
    d=yaml.safe_load('jobs:\n  demo:\n    steps:\n'+steps)
    return [s.get('name') or 'Run '+(s.get('uses') or s['run']) for s in d['jobs']['demo']['steps']]
rng=random.Random(20261022);words=['a','b  c','x#y','echo','"q"',"'s'",'$V','--flag=1','  ']
agree=refused=0
for i in range(3000):
    lines=[rng.choice(words[:-1])+str(rng.randrange(9)) for _ in range(rng.randrange(1,5))]
    tail=rng.choice(['','\n','        working-directory: w\n','      - name: next\n        run: true\n'])
    steps='      - run: >-\n'+''.join('          '+l+'\n' for l in lines)+tail
    try: a=ours(steps)
    except op.Refused: refused+=1; continue
    b=theirs(steps); assert a==b,(steps,a,b); agree+=1
print('random valid-dialect folded fragments: agree',agree,'refused',refused)
for name in ('podcast-ci.yml','friday-operator-ci.yml'):
    raw=(T/'.github/workflows'/name).read_bytes();jobs=trust._workflow_jobs(raw,C);d=yaml.safe_load(raw)
    for j,v in jobs.items():
        y=[s.get('name') or 'Run '+(s.get('uses') or s['run'].split('\n')[0]) for s in d['jobs'][j]['steps']]
        print(name,j,'names == PyYAML(first line for literal)',[n for n,_ in v['steps']]==y)
jobs=trust._workflow_jobs((T/'.github/workflows/podcast-ci.yml').read_bytes(),C)
body=jobs['fast']['body'].rstrip()+'\n';print('M1 fast body sha',hashlib.sha256(body.encode()).hexdigest(),'== constant',hashlib.sha256(body.encode()).hexdigest()==trust.M1_FAST_SHA256)
