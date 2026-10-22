"""Same-point AFTER for Pi R1 (70eaf241 review 085d30e9): actual drain plus the
actual child _PrepWatch (_add / _gap / room, exactly as the child protocol
calls it); controlled raw/history only, no kernel/manager acceptance."""
import importlib.util,json,sys,os,struct,hashlib
from unittest import mock
spec=importlib.util.spec_from_file_location('ns',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
sha=lambda:hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest();before=sha()
rec=lambda c:struct.pack('iIII',1,m._IN_MODIFY,c,0)
index={1:{'wd':1,'bindings':[{'role':'held-file','path':'/diagnostic','names':[]}]}}
def run(name,history,batches):
    w=m._PrepWatch();w.strict=False
    for i in range(1,history+1):w.job('JobNew',i,'/org/freedesktop/systemd1/job/%d'%i,'other-%d.service'%i)
    reads=list(batches);err=None
    with mock.patch.object(m,'_prep_inotify_read',lambda fd:reads.pop(0) if reads else b''):
        try:m._prep_watch_drain(-1,index,w._add,w._gap,w.room)
        except m.Refused as e:err=str(e)
    ino=[e for e in w.events if e.get('signal')=='inotify']
    return {'case':name,'error':err,'historyEvents':history,'recordedInotify':len(ino),
            'gapMarkers':[e for e in w.events if e.get('signal')=='inotify-gap'],
            'lastRecordedInotify':ino[-1] if ino else None,'ordinary':w.ordinary,'gaps':w.gaps,'unreadBatches':len(reads)}
out=[run('empty_then_4097_records',0,[b''.join(rec(i) for i in range(4096)),rec(4096)]),
     run('history_4095_then_valid_and_parse_gap',4095,[rec(71)+b'\x01\x00\x00']),
     run('history_4096_then_valid_and_parse_gap',4096,[rec(71)+b'\x01\x00\x00'])]
print(json.dumps({'scope':'actual drain + actual child _PrepWatch; controlled raw/history, no kernel/manager acceptance',
                  'actualManagerCalls':0,'sourceBefore':before,'sourceAfter':sha(),'results':out},indent=1))
