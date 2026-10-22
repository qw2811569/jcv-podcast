import shutil,subprocess,os,sys
src='/home/user/jcv-podcast'; out='/tmp/p3-f5-mut/c1'
U=['StagingServicePrepPureTests','StagingServicePrepCustodyTests']
M=[('baseline-unmutated','\ndef _main():\n','\ndef _main():\n'),
 ('no-last-host-round',"            frozen = self._recheck_frozen(); self._identity()   # the LAST host round\n","            frozen = {'acquired': {}, 'frozen': {}, 'added': []}\n"),
 ('no-child-final-queue-drain',"    _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)\n    _prep_watch_verify(queue, list(index.values()))\n","    _prep_watch_verify(queue, list(index.values()))\n"),
 ('no-ancestry',"        path = _absolute(path); parts = [p for p in path.split('/') if p]; current = '/'\n","        path = _absolute(path); parts = [p for p in path.split('/') if p]; current = '/'\n        return True\n"),
 ('no-fdinfo-verify','    rows = _prep_inotify_fdinfo(fd)\n    if set(rows)','    return\n    rows = _prep_inotify_fdinfo(fd)\n    if set(rows)'),
 ('sdev-raw-compare',"(row['sdev'] >> 20, row['sdev'] & 0xfffff) != (os.major(w['dev']), os.minor(w['dev']))","row['sdev'] != w['dev']"),
 ('no-mask-add',"mask | _IN_MASK_ADD | (_IN_ONLYDIR if directory else 0)","mask | (_IN_ONLYDIR if directory else 0)"),
 ('received-fds-not-closed',"    except BaseException:\n        for fd in fds:\n            try: os.close(fd)\n            except OSError: pass\n        raise\n","    except BaseException:\n        raise\n"),
 ('no-commit-gate',"            _prep_expect(channel, wait(), 'commit', sequence)\n","            pass\n"),
 ('tail-refs-dropped',"            refs = _unit_refs(bus, conn['objectPath'])\n            if refs != [conn['sender']]: _fail('REFERENCE_NOT_OWNED')\n            bus.drain()\n","            refs = [conn['sender']]\n            bus.drain()\n"),
 ('ledger-prefix-dropped',"            self._ledger.extend(value.get('events', []))\n            if value['kind'] != 'EVENTS':","            if value['kind'] != 'EVENTS':\n                self._ledger.extend(value.get('events', []))"),
 ('eof-not-lost',"            if self._control_eof(): _fail('PREP_LOST')\n",""),
 ('no-watch-probe',"            self._watch_probe()   # a close watch that cannot be armed refuses here, Ref=0\n",""),
 ('sink-swallowed',"        except Exception as sink: self._sink_failed(stage, reason, sink)\n","        except Exception: pass\n"),
 ('parse-prefix-dropped',"        events, parse = _prep_inotify_events(raw)\n","        events, parse = _prep_inotify_events(raw)\n        if parse is not None: _fail('PREP_WATCH_GAP')\n"),
 ('gap-tail-not-accounted',"                gapped = True\n            elif _prep_watch_relevant(event, index): relevant = True\n","                gapped = True; break\n            elif _prep_watch_relevant(event, index): relevant = True\n"),
 ('gap-uses-ordinary-capacity',"        self.events.append(marker); self.gaps += 1\n","        self._add(marker); self.gaps += 1\n"),
 ('child-final-drain-no-room',"    _prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)\n    _prep_watch_verify","    _prep_watch_drain(queue, index, watch._add, watch._gap)\n    _prep_watch_verify"),
 ('gap-marker-via-add',"    gap = add if gap is None else gap\n","    gap = add\n"),
 ('policy-not-frozen',"        if hashlib.sha256(raw).hexdigest() != seen['rawSha256'] or list(witness) != list(seen['witness']):\n            _fail('PREP_POLICY_DRIFT')\n        metadata","        metadata")]
for name,a,b in M:
    top=os.path.join(out,name); shutil.rmtree(top,ignore_errors=True); d=os.path.join(top,'scripts','friday-operator')
    shutil.copytree(src+'/scripts/friday-operator',d,ignore=shutil.ignore_patterns('*.pyc','__pycache__')); shutil.copytree(src+'/deploy',top+'/deploy')
    p=d+'/native_systemd.py'; s=open(p).read(); assert s.count(a)==1,(name,s.count(a)); open(p,'w').write(s.replace(a,b))
    subprocess.run(['chmod','-R','a+rX','/tmp/p3-f5-mut'])
    r=subprocess.run(['setpriv','--reuid=1001','--regid=1002','--clear-groups','env','-i','PATH=/usr/bin:/bin','HOME=/home/p3owner','LANG=C.UTF-8','/usr/bin/python3','-I','-B',d+'/test_native_unit_reference.py',*U],cwd='/tmp',capture_output=True,text=True,timeout=900)
    tail=[l for l in r.stderr.splitlines() if l.startswith(('Ran','OK','FAILED'))]
    print(name,'| exit',r.returncode,'|',' '.join(tail),flush=True)
