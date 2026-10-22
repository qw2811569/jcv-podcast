"""SYNTHETIC host/bus trace of the v3 close order (real protocol, real inotify/SCM_RIGHTS)."""
import importlib.util,json,sys,os
spec=importlib.util.spec_from_file_location('t',sys.argv[1]);t=importlib.util.module_from_spec(spec);sys.modules['t']=t;spec.loader.exec_module(t)
m=t.m;case=t.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal');case.setUp()
log=[];fixture=case.prepare();bus=case.bus
for name in ('jobs','manager_owner','get_unit','unref','drain'):
    orig=getattr(bus,name)
    def wrap(*a,_o=orig,_n=name):
        if _n=='drain': log.append(('bus','drain')); return _o(*a)
        log.append(('bus',_n)+tuple(x for x in a if isinstance(x,str) and len(x)<60)); return _o(*a)
    setattr(bus,name,wrap)
og=bus.get_property
def gp(path,iface,prop,sig):
    if prop in ('Refs','Environment'): log.append(('bus','Properties.Get',prop))
    return og(path,iface,prop,sig)
bus.get_property=gp
real_send=m._reference_send
def send(ch,v):
    if 'op' in v: log.append(('parent->child',v['op']))
    elif 'kind' in v: log.append(('child->parent',v['kind']))
    return real_send(ch,v)
m._reference_send=send
for fn in ('_recheck_frozen',):
    o=getattr(m.StagingDeadlineFixture,fn)
    def w(self,_o=o,_n=fn): log.append(('parent','host round (fresh metadata, bootstrap, policy frozen, FDs/inventory, idle audit)')); return _o(self)
    setattr(m.StagingDeadlineFixture,fn,w)
oa=m._prep_arm_watch
def arm(*a): r=oa(*a); log.append(('parent','watch armed: %d watches'%len(r.watches))); return r
m._prep_arm_watch=arm
os_send=m._PrepHostWatch.send
def hs(self,ch,p): log.append(('parent->child','watch (SCM_RIGHTS: queue + sealed RO map)')); return os_send(self,ch,p)
m._PrepHostWatch.send=hs
oj=m._PrepJournal.append
def ja(self,r): log.append(('journal',r['stage'],'events=%d'%len(r['events']))); return oj(self,r)
m._PrepJournal.append=ja
log.append(('api','close'));result=fixture.close();log.append(('api','close ->',result['status']))
case.doCleanups()
for i,e in enumerate(log): print('%03d'%i,' | '.join(map(str,e)))
idx=lambda pred:next(i for i,e in enumerate(log) if pred(e))
last_host=max(i for i,e in enumerate(log) if e[0]=='parent' and e[1].startswith('host round'))
last_method=max(i for i,e in enumerate(log) if e[0]=='bus' and e[1] in ('jobs','manager_owner','Properties.Get','get_unit') and i<idx(lambda e:e[:2]==('bus','unref')))
print(json.dumps({'lastBusMethodBeforeUnref':last_method,'lastHostRound':last_host,'commit':idx(lambda e:e==('parent->child','commit')),
                  'unref':idx(lambda e:e[:2]==('bus','unref')),'unrefCount':sum(e[:2]==('bus','unref') for e in log),
                  'order_ok':last_method<last_host<idx(lambda e:e==('parent->child','commit'))<idx(lambda e:e[:2]==('bus','unref'))}))
