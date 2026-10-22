"""SYNTHETIC first-side-effect trace of the prep positive path (custody fixture)."""
import importlib.util,json,sys,os
spec=importlib.util.spec_from_file_location('t',sys.argv[1]);t=importlib.util.module_from_spec(spec);sys.modules['t']=t;spec.loader.exec_module(t)
m=t.m;case=t.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal');case.setUp()
log=[]
real_open=os.open
def opened(path,flags,*a,**k):
    if k.get('dir_fd') is not None or str(path).startswith(case.tmp.name):
        kind='WRITE' if flags&(os.O_WRONLY|os.O_RDWR|os.O_CREAT) else 'RDONLY'
        log.append(('open',kind,os.path.basename(str(path))))
    return real_open(path,flags,*a,**k)
spawn=case.spawn
def traced_spawn(*a):log.append(('spawn-sealed-child',));return spawn(*a)
append=m._PrepJournal.append
def traced_append(self,record):log.append(('journal',record['stage']));return append(self,record)
bus=case.bus;orig=bus.events.append
class Ev(list):
    def append(self,e):log.append(('bus',)+(e if type(e) is tuple else (e,)));list.append(self,e)
bus.events=Ev(bus.events)
from unittest import mock
with mock.patch.object(m.os,'open',opened),mock.patch.object(m,'_prep_spawn',traced_spawn),mock.patch.object(m._PrepJournal,'append',traced_append):
    f=case.prepare();log.append(('api','check'));f.check();log.append(('api','close'));f.close()
case.doCleanups()
first_mut=next(i for i,e in enumerate(log) if e[:2]==('bus','reference'))
first_write=next(i for i,e in enumerate(log) if e[:2]==('open','WRITE'))
for i,e in enumerate(log):print('%03d'%i,' '.join(map(str,e)))
print(json.dumps({'firstManagerMutationIndex':first_mut,'firstFileWriteIndex':first_write,
                  'journalBeforeRef':[e[1] for e in log[:first_mut] if e[0]=='journal'],
                  'refCount':sum(1 for e in log if e[:2]==('bus','reference')),
                  'unrefCount':sum(1 for e in log if e[:2]==('bus','UnrefUnit'))}))
