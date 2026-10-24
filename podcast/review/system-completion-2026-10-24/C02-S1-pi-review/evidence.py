import datetime, gzip, hashlib, json, pathlib, subprocess, sys

OUT = pathlib.Path(__file__).resolve().parent
ROOT = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024')
CONTROL = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-20261024/podcast/review/system-completion-2026-10-24/C02-S1')
AUTHOR = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S1'

def ident(path):
    p = pathlib.Path(path)
    if not p.exists(): return {'exists': False}
    b = p.read_bytes(); s = p.stat()
    return {'exists': True, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'inode': s.st_ino}

def read(path, use='semantic source/evidence reading'):
    p = pathlib.Path(path); b = p.read_bytes()
    with (OUT / 'read-receipts.jsonl').open('a') as f:
        f.write(json.dumps({'path': str(p), **ident(p), 'use': use,
                            'at': datetime.datetime.now(datetime.timezone.utc).isoformat()})+'\n')
    return b

def js(path): return json.loads(read(path))

def write(name, obj):
    (OUT/name).write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n')

def baseline():
    sub = js(OUT/'source-subject.json'); seed = js(CONTROL/'seed-provenance.json')
    candidate = js(CONTROL/'review-candidate.json')
    paths = {str(OUT/'source-subject.json'),str(OUT/'prompt.md')}
    for x in sub['controller_files']:
        a=ident(x['path']); assert all(a[k]==x[k] for k in ['bytes','sha256']),x['path']; paths.add(x['path'])
    for x in sub['source_test_pins']:
        p=ROOT/x['path']; a=ident(p)
        assert (a['exists'] is False if x.get('exists') is False else all(a[k]==x[k] for k in ['bytes','sha256'])),x
        paths.add(str(p))
    for p,x in seed['protected_base_files'].items():
        a=ident(ROOT/p); assert all(a[k]==x[k] for k in ['exists','bytes','sha256']); paths.add(str(ROOT/p))
    for x in candidate['rows']:
        p=ROOT/x['path']; b=read(p,'full-byte candidate provenance verification')
        assert len(b)==x['bytes'] and hashlib.sha256(b).hexdigest()==x['sha256']
        blob=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
        assert blob==x['new_blob']==x['actual_blob']
        try: old=subprocess.check_output(['git','show',f"{sub['seed']}:{x['path']}"],cwd=ROOT,stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError: old=None
        oldblob='0'*40 if old is None else hashlib.sha1(b'blob '+str(len(old)).encode()+b'\0'+old).hexdigest()
        assert oldblob==x['old_blob']; paths.add(str(p))
    for base in [AUTHOR/'reference',CONTROL/'reference']:
        for p in base.rglob('*'):
            if p.is_file(): paths.add(str(p))
    for p in [ROOT/'AGENTS.md',ROOT/'INDEX.md',ROOT/'podcast/INDEX.md',
              ROOT/'podcast/tools/prepare-research-mainline-calendar.test.mjs',
              ROOT/'podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json',
              ROOT/'podcast/tools/fixtures/research-mainline/twse-holiday-schedule-2026.json',
              pathlib.Path('/home/chenkuichen/.pi/agent/skills/codebase-memory/SKILL.md'),
              pathlib.Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md')]: paths.add(str(p))
    for p in paths: read(p,'full-byte initial preservation inventory; semantic ranges recorded by review tool transcript') if pathlib.Path(p).exists() else None
    write('before.json', {'paths':{p:ident(p) for p in sorted(paths)},
                         'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
                         'status':subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=all'],cwd=ROOT,text=True),
                         'native_blobs_exact':30})
    assert (OUT/'before.json').is_file()
    print('BEFORE: all four identities, controller pins, eight protected pins, 30 native old/new blobs exact;',len(paths),'paths')

def originals():
    focused=js(CONTROL/'controller-focused.json'); streams={}
    for name,x in focused['streams'].items():
        raw=gzip.decompress(read(CONTROL/x['artifact'],'gzip original stream'))
        assert len(raw)==x['raw_bytes'] and hashlib.sha256(raw).hexdigest()==x['raw_sha256']
        streams[name]={'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
        if name=='stdout':
            text=raw.decode(); print(text)
            for k,v in focused['counts'].items(): assert f'# {k} {v}\n' in text
    assert focused['node']=='v24.13.1' and focused['exit']==0
    a=js(AUTHOR/'report.json')
    for run in a['runs']:
        for name in ['stdout','stderr']:
            x=run[name]; b=read(ROOT/x['path'],'author counted run original stream')
            assert len(b)==x['bytes'] and hashlib.sha256(b).hexdigest()==x['sha256']
    for p in (AUTHOR/'raw').iterdir(): read(p,'author raw all retained runs')
    diff=read(CONTROL/'native-full.diff','native source/evidence patch')
    assert len(diff)==82028 and hashlib.sha256(diff).hexdigest()=='59d90928e7d60e98be57d0c3dcb1939471614879132264da4e24dfb3df0dcec8'
    sections=diff.decode().split('diff --git ')
    source=[s for s in sections if s.startswith('a/podcast/tools/')]
    (OUT/'source-only.diff').write_text(''.join('diff --git '+s for s in source))
    assert len(source)==3
    write('original-verification.json', {'controller_node':focused['node'],'controller_counts':focused['counts'],
          'controller_seconds':focused['seconds'],'controller_streams_verified':streams,
          'controller_argv':focused['argv'],'controller_env':focused['env'],'cwd':focused['cwd'],
          'native_diff_verified':True,'source_sections':3,'native_rows':30,
          'author_argv_reliability':'optional nonexistent fourth test path listed; unsupported exact invocation; do not rewrite it or assume it existed',
          'author_counts_supported_by_raw':{'focused':5,'regression':24},
          'author_node':'v22.22.2','product_regression_rerun':False})

if __name__=='__main__':
    {'before':baseline,'originals':originals}[sys.argv[1]]()
