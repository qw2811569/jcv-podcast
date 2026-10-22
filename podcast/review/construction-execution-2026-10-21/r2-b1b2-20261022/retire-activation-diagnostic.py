from pathlib import Path
import subprocess,json,hashlib,importlib.util,unittest,os,datetime
out=Path(__file__).resolve().parent;bundle=out/'native-retire-diagnostic-b05e-bundle'
spec=importlib.util.spec_from_file_location('retire_diagnostic',bundle/'test_native_retire_activation.py');t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
m=t.m;original=m.run_unit_reference;originalPopen=subprocess.Popen;events=[];children=[]
def popen(args,*a,**kw):
    if '--sealed-reference-child' in args:
        kw['stdout']=subprocess.PIPE;kw['stderr']=subprocess.PIPE
        p=originalPopen(args,*a,**kw);children.append(p);return p
    return originalPopen(args,*a,**kw)
def reference(owner,home,unit,before,**kw):
    cmd=['/usr/bin/setpriv','--reuid='+str(owner['uid']),'--regid='+str(owner['gid']),'--clear-groups','/usr/bin/busctl','--address=unix:path=/run/user/%d/bus'%owner['uid'],'--json=short','call','org.freedesktop.systemd1','/org/freedesktop/systemd1','org.freedesktop.systemd1.Manager','GetUnit','s',unit]
    p=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True);events.append({'point':'after LoadUnit helper return, immediately before original run_unit_reference','unit':unit,'expectedBefore':before,'GetUnitExit':p.returncode,'GetUnitStdout':p.stdout,'GetUnitStderr':p.stderr})
    return original(owner,home,unit,before,**kw)
m.run_unit_reference=reference;subprocess.Popen=popen
result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(t.NativePrivateTests))
subprocess.Popen=originalPopen
for p in children:
    events.append({'point':'original sealed reference child output after original parent failure handling','pid':p.pid,'exit':p.poll(),'stdout':p.stdout.read().decode(errors='replace'),'stderr':p.stderr.read().decode(errors='replace')})
x={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'tier':'instrumented original NativePrivate test, read-only GetUnit before unmodified reference call and child stdout/stderr capture only','sourceSha256':hashlib.sha256((bundle/'native_systemd.py').read_bytes()).hexdigest(),'tests':result.testsRun,'errors':len(result.errors),'failures':len(result.failures),'events':events,'originalTestAssertionsUnchanged':True,'fullNativeSession':False}
(out/'retire-activation-diagnostic.json').write_text(json.dumps(x,indent=2)+'\n');print(json.dumps(x));raise SystemExit(0 if result.wasSuccessful() else 1)
