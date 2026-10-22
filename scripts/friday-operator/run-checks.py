"""Run only the pinned SYNTHETIC Friday operator suites in isolated Python."""
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

ROOT=Path(__file__).resolve().parent
SOURCE=ROOT/'source'
SUITES=(
    ('evidence','friday-r18-gates',('test_current_anchors.py','test_fixture_delta.py','test_release_gate_original.py')),
    ('binding','friday-r18-composed',('test_binding.py',)),
    ('transaction','friday-r18-composed',('test_transaction.py',)),
)
CHILD='''import importlib.util, os, pathlib, stat, sys, tempfile, unittest
source=pathlib.Path(sys.argv[1]); directory=source/sys.argv[2]
sys.path.insert(0,str(directory)); suite=unittest.TestSuite()
identity=(os.getuid(),os.geteuid(),os.getgid(),os.getegid(),tuple(os.getgroups()))
# Owner is an explicitly declared request identity, not the executing OS user.
# Only the existing owner's constructor input changes in private fixtures.
if directory.name=='friday-r18-composed':
 path=source/'friday-r16-git/git_trust.py'
 spec=importlib.util.spec_from_file_location('git_trust',path)
 trust=importlib.util.module_from_spec(spec);sys.modules['git_trust']=trust;spec.loader.exec_module(trust)
 rt=trust.original(); original_owner_runner=trust.RootOwnerRunner
 def fixture_owner_runner(repo,*args,**kwargs):
  repo=rt.physical(repo); parent=repo.parent; row=parent.stat()
  rt.need(parent.name.startswith('SYNTHETIC-') and
       any(p in repo.parents for p in (pathlib.Path('/tmp'),pathlib.Path('/var/tmp'))) and
       row.st_uid==os.geteuid() and stat.S_IMODE(row.st_mode)==0o700,
       'SYNTHETIC_OWNER_SCOPE')
  marker=repo/'.R14-SYNTHETIC-SANDBOX'
  rt.need(not marker.is_symlink() and stat.S_ISREG(marker.lstat().st_mode) and
       marker.read_bytes()==b'SYNTHETIC\\n','SYNTHETIC_OWNER_SCOPE')
  if kwargs.get('owner') is None:
   group=os.getgid();rt.need(group>0,'NONROOT_SYNTHETIC_GROUP_REQUIRED')
   kwargs['owner']=rt.Owner('chenkuichen',1001,group,tuple(set(os.getgroups())|{group}),parent)
  return original_owner_runner(repo,*args,**kwargs)
 trust.RootOwnerRunner=fixture_owner_runner
 print('DECLARED_SYNTHETIC_OWNER chenkuichen/1001; ACTUAL_OS_UID',identity[0],flush=True)
artifacts=source.parent/'artifacts';artifacts.mkdir(exist_ok=True)
output=pathlib.Path(tempfile.mkdtemp(prefix='SYNTHETIC-ci-evidence-',dir=artifacts))
for filename in sys.argv[3:]:
 path=directory/filename
 spec=importlib.util.spec_from_file_location(path.stem,path)
 module=importlib.util.module_from_spec(spec);sys.modules[path.stem]=module;spec.loader.exec_module(module)
 if filename=='test_transaction.py':module.H=output
 suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(module))
result=unittest.TextTestRunner(verbosity=2).run(suite)
if identity!=(os.getuid(),os.geteuid(),os.getgid(),os.getegid(),tuple(os.getgroups())):
 raise RuntimeError('OS_IDENTITY_CHANGED')
for name,module in sys.modules.copy().items():
 path=getattr(module,'__file__',None)
 if path and str(path).startswith(str(source.parents[2])) and not pathlib.Path(path).is_relative_to(source):
  raise RuntimeError('EXTERNAL_CHECKOUT_IMPORT '+name)
raise SystemExit(0 if result.wasSuccessful() and not result.skipped else 1)
'''

def verify_sources():
    manifest=json.loads((ROOT/'SOURCE.json').read_bytes())
    if manifest['nativeAllowed'] is not False or manifest['formal'] is not False:
        raise RuntimeError('SYNTHETIC_SOURCE_REQUIRED')
    rows=manifest['files'];names=set()
    for row in rows:
        rel=row['path'];parts=rel.split('/')
        if rel.startswith('/') or any(x in ('','.','..') for x in parts) or rel in names:
            raise RuntimeError('SOURCE_PATH_SCOPE')
        names.add(rel);path=SOURCE/rel
        if path.resolve()!=path or not stat.S_ISREG(path.lstat().st_mode):
            raise RuntimeError('SOURCE_PATH_ALIAS')
        raw=path.read_bytes()
        if len(raw)!=row['bytes'] or hashlib.sha256(raw).hexdigest()!=row['sha256']:
            raise RuntimeError('SOURCE_BYTES_DRIFT')
    actual={str(p.relative_to(SOURCE)) for p in SOURCE.rglob('*.py')}
    if actual!=names or len(names)!=manifest['sourceFiles'] or len(names)!=28:
        raise RuntimeError('SOURCE_CLOSURE_DRIFT')
    print('PINNED_SYNTHETIC_SOURCE_FILES',len(names),flush=True)

def main():
    if len(sys.argv)!=1:raise RuntimeError('NO_EXTRA_ARGUMENTS')
    verify_sources()
    env={k:v for k,v in os.environ.items() if not k.startswith(('GIT_','PYTHON'))}
    # Child-only: the original SYNTHETIC owner fixtures accept only a private
    # parent under physical /tmp; the runner's own TMPDIR stays untouched.
    env.update(TMPDIR='/tmp',TMP='/tmp',TEMP='/tmp')
    for name,directory,files in SUITES:
        print('SYNTHETIC_SUITE',name,flush=True)
        cp=subprocess.run([sys.executable,'-I','-B','-c',CHILD,str(SOURCE),directory,*files],
            cwd=SOURCE,env=env,stdin=subprocess.DEVNULL,check=False)
        if cp.returncode:raise SystemExit(cp.returncode)
        verify_sources()

if __name__=='__main__':main()
