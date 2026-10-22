"""SYNTHETIC host/bus same-point AFTER receipts for the three confirmed source
gaps (Root gap 1 preflight, Root gap 2 / Pi R2 sink, Pi R1 parse prefix):
real prep protocol, real inotify/SCM_RIGHTS/journal append path, faults only
through fixed seams.  Prints one JSON document."""
import importlib.util,json,sys,os,struct,hashlib
from unittest import mock
spec=importlib.util.spec_from_file_location('t',sys.argv[1]);t=importlib.util.module_from_spec(spec);sys.modules['t']=t;spec.loader.exec_module(t)
m=t.m;src=os.path.join(os.path.dirname(sys.argv[1]),'native_systemd.py')
sha=lambda:hashlib.sha256(open(src,'rb').read()).hexdigest();before=sha()
def case():
    c=t.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal');c.setUp();return c
refs=lambda c:len([e for e in c.bus.events if type(e) is tuple and e[0]=='reference'])
unrefs=lambda c:len(t.refs_sent(c.bus,'UnrefUnit'))
out=[]
# 1. watch unavailable before prepare
c=case();arms=[];real=m._prep_arm_watch
def failing(ctx,host):arms.append(refs(c));raise m.Refused('PREP_WATCH_GAP')
err=None
with mock.patch.object(m,'_prep_arm_watch',failing):
    try:c.prepare()
    except m.Refused as e:err=str(e)
out.append({'case':'watch_unavailable_before_prepare','prepareError':err,'armAttemptsBeforeRef':len(arms),
            'refsAtArm':arms,'refCount':refs(c),'unrefCount':unrefs(c),'lastStage':c.stages()[-1],'inotifyFds':c.inotify_fds()})
c.doCleanups()
c=case();arms=[]
def counting(ctx,host):arms.append(refs(c));return real(ctx,host)
with mock.patch.object(m,'_prep_arm_watch',counting):
    f=c.prepare();held=f.state;fds=c.inotify_fds();status=f.close()['status']
out.append({'case':'normal_probe_then_close','refsAtEachArm':arms,'stateAfterPrepare':held,'inotifyFdsAfterPrepare':fds,
            'closeStatus':status,'refCount':refs(c),'unrefCount':unrefs(c),'inotifyFdsAfterClose':c.inotify_fds()})
c.stop_children();c.doCleanups()
# 2. journal failure during the refused close (300 history + foreign Ref)
c=case();f=c.prepare();expected=c.queue_history();c.bus.foreign.append(':1.5');e=None
with c.fail_stage('HELD','fsync'):
    try:f.close()
    except m.Refused as x:e=x
pending=f._ledger[f._durable:]
out.append({'case':'journal_failure_during_refused_close','errorReturned':str(e),'originalReason':getattr(e,'reason',None),
            'causeChained':type(e.__cause__).__name__ if e.__cause__ else None,'sinkGap':e.sinkGap,
            'pendingReceivedJobs':len([p for p in pending if 'job' in p]),'pendingJobsInOrder':[p['job'] for p in pending if 'job' in p]==expected,
            'state':f.state,'unrefCount':unrefs(c),'refCount':refs(c),'childAlive':c.children[-1].thread.is_alive()})
c.stop_children();c.doCleanups()
# 3. valid(cookie 71) + 3 malformed bytes in one raw batch (parent and child drains)
raw=struct.pack('iIII',1,m._IN_MODIFY,71,0)+b'\x01\x00\x00'
for where in ('parent','child'):
    c=case();f=c.prepare();inject=[];realread=m._prep_inotify_read
    def read(fd):return inject.pop() if inject else realread(fd)
    if where=='parent':inject.append(raw)
    else:c.tail_hook('final-drain',lambda:inject.append(raw))
    e=None
    with mock.patch.object(m,'_prep_inotify_read',read):
        try:f.close()
        except m.Refused as x:e=str(x)
    durable=[ev for r in c.journal() for ev in r[2]['events'] if ev.get('signal') in ('inotify','inotify-gap')]
    out.append({'case':'valid_then_malformed_tail_'+where,'rawBytes':len(raw),'rawSha256':hashlib.sha256(raw).hexdigest(),'error':e,
                'durableWatchEvents':durable,'state':f.state,'unrefCount':unrefs(c),'childAlive':c.children[-1].thread.is_alive(),
                'inotifyFds':c.inotify_fds()})
    c.stop_children();c.doCleanups()
print(json.dumps({'scope':'actual prep protocol; SYNTHETIC host/bus, fault seams only','nativeAccepted':False,
                  'sourceBefore':before,'sourceAfter':sha(),'results':out},indent=1,ensure_ascii=False))
