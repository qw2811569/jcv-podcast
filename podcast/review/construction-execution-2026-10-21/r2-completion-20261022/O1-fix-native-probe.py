from pathlib import Path
import sys,os,pwd,importlib.util,json,datetime,subprocess,uuid,time,hashlib
here=Path(__file__).resolve().parent
source=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator/native_systemd.py')
spec=importlib.util.spec_from_file_location('O1_native_probe',source);helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
helper._VERIFIED_BUNDLE={'native_systemd.py':source.read_bytes()}
owner=pwd.getpwnam('chenkuichen');who={'name':owner.pw_name,'uid':owner.pw_uid,'gid':owner.pw_gid}
mode=sys.argv[1];record={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'mode':mode,'tier':'private native owner observer component only; not full NativeSession or D1','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'formal':False}
if mode=='root':
 names=json.loads((here/'O1-private-names.json').read_text())
 try:record['result']=helper.observe_owner_units(who,owner.pw_dir,names);record['success']=True
 except Exception as e:record['success']=False;record['error']={'type':type(e).__name__,'reason':str(e)}
 (here/'O1-fix-native-root.json').write_text(json.dumps(record,indent=2)+'\n');print(json.dumps(record));raise SystemExit(0 if record['success'] else 1)
stem='jcv-podcast-observer-'+uuid.uuid4().hex;timer=stem+'.timer';service=stem+'.service'
absent='jcv-podcast-observer-'+uuid.uuid4().hex+'.timer';names=[timer,service,absent]
(here/'O1-private-names.json').write_text(json.dumps(names))
env={**os.environ,'LANG':'C.UTF-8','LC_ALL':'C.UTF-8','XDG_RUNTIME_DIR':'/run/user/'+str(owner.pw_uid),'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/'+str(owner.pw_uid)+'/bus'}
os.environ.update(env);record['names']=names;record['operations']=[]
def cmd(argv):
 cp=subprocess.run(argv,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=35)
 record['operations'].append({'argv':argv,'exit':cp.returncode,'stderr':cp.stderr.decode(errors='replace')})
 return cp
def getunit(name):return cmd(['/usr/bin/busctl','--address='+env['DBUS_SESSION_BUS_ADDRESS'],'--json=short','call','org.freedesktop.systemd1','/org/freedesktop/systemd1','org.freedesktop.systemd1.Manager','GetUnit','s',name])
try:
 assert getunit(absent).returncode!=0
 cp=cmd(['/usr/bin/systemd-run','--user','--quiet','--unit='+stem,'--on-active=1h','/usr/bin/true']);assert cp.returncode==0
 root=cmd(['sudo','-n','/usr/bin/python3','-I','-B',str(Path(__file__).resolve()),'root']);record['rootExit']=root.returncode
 bus=helper._ObserverBus(10);record['propertyCalls']=[]
 original=bus.get_property
 def observed(*args):
  record['propertyCalls'].append(args)
  return original(*args)
 bus.get_property=observed
 try:
  record['unitFileSample']=[row for row in bus.list_unit_files() if 'jcv-podcast' in row[0]][:4]
  record['directResult']=helper._canonical_observation(bus,names);record['success']=True
 except Exception as e:record['success']=False;record['error']={'type':type(e).__name__,'reason':str(e)}
 finally:bus.close()
 record['absentAfterReadNotLoaded']=getunit(absent).returncode!=0
finally:
 cmd(['/usr/bin/systemctl','--user','stop',timer,service])
 record['cleanup']={name:getunit(name).returncode!=0 for name in (timer,service,absent)}
 record['sourceStable']=record['sourceSha256']==hashlib.sha256(source.read_bytes()).hexdigest()
 (here/'O1-fix-native-owner.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps({k:v for k,v in record.items() if k not in ('operations','directResult')}))
raise SystemExit(0 if record.get('success') and all(record['cleanup'].values()) else 1)
