"""Reviewer probe: production _verify_ci / _command_runs on REAL GitHub block-run log shapes (SYNTHETIC fixture corpus)."""
import importlib.util,sys,json
from pathlib import Path
T=Path(sys.argv[1]);spec=importlib.util.spec_from_file_location('t',T);t=importlib.util.module_from_spec(spec);sys.modules['t']=t;spec.loader.exec_module(t)
trust,op=t.trust,t.operator
FIVE=('ff_canonical','git_ff','git_undo','restore_canonical','typed_restore_canonical')
C=lambda n:'python3 -I -B scripts/friday-operator/test_native_%s.py'%n
def block(cmd,echo=None):
    return ['##[group]Run umask 0022','\x1b[36;1mumask 0022\x1b[0m','\x1b[36;1m'+(echo or cmd)+'\x1b[0m','shell: /usr/bin/bash -e {0}','##[endgroup]']
def case(prefixed,mutate=None):
    c=t.CompleteValidatorTests('test_complete_ci_positive_gh_and_api_logs');c.setUp()
    try:
        ci=c.ci_fixture(prefixed=prefixed,allowed_skip=False);ref=ci['logRefs'][3];raw=c.memory[ref['path']].decode().split('\n')
        out=[];i=0
        while i<len(raw):
            line=raw[i];body=line.split('\t',3)[-1];pre=line[:len(line)-len(body)]
            hit=[n for n in FIVE if body=='##[group]Run '+C(n)]
            if hit:
                n=hit[0];lines=block(C(n));lines=mutate(n,lines) if mutate else lines
                out+=[pre+x for x in lines];i+=2;continue
            out.append(line);i+=1
        c.memory[ref['path']]='\n'.join(out).encode();ref.update(bytes=len(c.memory[ref['path']]),sha256=__import__('hashlib').sha256(c.memory[ref['path']]).hexdigest())
        try:c.verify_ci(ci);return 'PASS'
        except op.Refused as e:return str(e)
    finally:c.tearDown()
print('runs(block)=',trust._command_runs(block(C('git_ff')),C('git_ff')),'runs(oneline header+echo)=',trust._command_runs(['##[group]Run '+C('git_ff'),C('git_ff')],C('git_ff')),
      'runs(umask && python)=',trust._command_runs(['##[group]Run umask 0022 && '+C('git_ff'),'umask 0022 && '+C('git_ff')],C('git_ff')))
for p in (False,True):
    print('prefixed',p,'real block positive ->',case(p))
    print('prefixed',p,'python echo missing ->',case(p,lambda n,l:l if n!='git_undo' else [x for x in l if 'git_undo' not in x]))
    print('prefixed',p,'"|| true" echo ->',case(p,lambda n,l:l if n!='git_ff' else block(C(n),C(n)+' || true')))
    print('prefixed',p,'oneline && form ->',case(p,lambda n,l:l if n!='ff_canonical' else ['##[group]Run umask 0022 && '+C(n),'umask 0022 && '+C(n),'##[endgroup]']))
    print('prefixed',p,'duplicate block ->',case(p,lambda n,l:l if n!='restore_canonical' else l+l))
