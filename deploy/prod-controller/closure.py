#!/usr/bin/env python3
"""Check shipped runtime dependencies without executing producers or reading host config.

Static imports plus literal file references (including argv/path.join pieces) are
followed conservatively. Generated episode inputs and explicit P1/P2 dependencies
are reported separately; they are not installable P3 source. All shipped files
are additional roots, so optional runtime paths are checked as well as units.
"""
import sys
sys.dont_write_bytecode = True
import argparse, ast, hashlib, importlib.util, json, posixpath, re, shutil, socket, subprocess, tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CODE = {'.mjs', '.js', '.cjs', '.py', '.sh'}
FILE = re.compile(r'''[A-Za-z0-9_./㐀-鿿-]+\.(?:mjs|cjs|json|js|py|sh|md|css|html|ttf|otf|woff2?)(?![A-Za-z0-9_.-])''')
JS_IMPORT = re.compile(r'''(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']''')

def load_feed_files(root):
    spec=importlib.util.spec_from_file_location('feed_installer',root/'deploy/install-drive-feed.py')
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return list(mod.FILES)

def dependency_closure(root, seeds, policy_path=None, source_overrides=None, on_read=None):
    root=Path(root)
    source_overrides=source_overrides or {}
    def exists(rel):return rel in source_overrides or (root/rel).is_file()
    def text(rel):
        if on_read:on_read(root/rel)
        return source_overrides[rel][0].decode() if rel in source_overrides else (root/rel).read_text()
    files=set();missing=set();edges=[];external=set();unresolved=set()
    policy=Path(policy_path) if policy_path is not None else root/'deploy/runtime-external-inputs.json'
    if policy.is_file() and on_read:on_read(policy)
    policy_value=json.loads(policy.read_text()) if policy.is_file() else {}
    managed=set(policy_value.get('paths', []))
    exceptions=policy_value.get('non_source_references', {})
    # Resolve basename argv fragments against the caller, podcast/tools, and lib.
    def resolve(source, token, required=False):
        if token.startswith(('node:', 'http:', 'https:')):return None
        if '/app/test/' in token or 'scripts/launch-' in token:
            external.add(token);return None
        token=token.removeprefix('/home/chenkuichen/app/jcv-podcast/')
        if token.startswith(('/tools/', '/lib/', '/deploy/')):token=token.lstrip('/')
        candidates=[posixpath.normpath(str(Path(source).parent/token)), token,
                    'podcast/'+token, 'podcast/tools/'+token, 'podcast/tools/lib/'+token, 'podcast/data/'+token, 'podcast/data/scanner-sources/'+token, 'podcast/產業地圖/assets/'+token]
        candidates=[posixpath.normpath(x) for x in candidates]
        if token.startswith(('./','../')):
            candidates=[candidates[0],posixpath.normpath('podcast/'+token)]
        candidates=[x for x in candidates if x!='..' and not x.startswith('../') and not x.startswith('/')]
        for candidate in dict.fromkeys(candidates):
            if exists(candidate):
                if on_read and (root/candidate).is_file():on_read(root/candidate)
                return candidate
        if required and candidates:
            missing.add(candidates[0])
        return None
    pending=list(seeds)
    while pending:
        source=pending.pop()
        if source in files:continue
        if not exists(source):missing.add(source);continue
        files.add(source)
        if Path(source).suffix not in CODE|{'.service','.timer'}:continue
        source_text=text(source)
        source_text=re.sub(r'\$\{?(?:PODCAST_DIR|podcast_dir)\}?', 'podcast', source_text)
        source_text=source_text.replace('@SOURCE_ROOT@/podcast/', 'podcast/')
        targets=set()
        if Path(source).suffix in {'.mjs','.js','.cjs'}:
            for token in JS_IMPORT.findall(source_text):
                if token.startswith('.'):
                    target=resolve(source,token,True)
                    if target:targets.add(target)
                elif not token.startswith('node:'):external.add(token)
        if source.endswith('.py'):
            tree=ast.parse(source_text)
            for node in ast.walk(tree):
                names=([x.name for x in node.names] if isinstance(node,ast.Import) else
                       [node.module] if isinstance(node,ast.ImportFrom) and node.module else [])
                for name in names:
                    target=resolve(source,name.replace('.','/')+'.py')
                    if target:targets.add(target)
                    elif name.split('.')[0] in sys.stdlib_module_names|{'faster_whisper','mlx_whisper','opencc'}:
                        external.add('python:'+name)
                    else:missing.add(str(Path(source).parent/(name.replace('.','/')+'.py')))
        for token in re.findall(r'''new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url''',source_text):
            if token.startswith(('./','../')) and Path(token).suffix:
                target=resolve(source,token,True)
                if target and target not in managed:targets.add(target)
        # Ignore comments: historical examples are not runtime dependencies.
        active='\n'.join(line for line in source_text.splitlines() if not line.lstrip().startswith(('#','//','*')))
        # These are immutable Git blob addresses, transported as data rather than
        # executed imports. The installer test verifies their pinned byte closure
        # with no checkout/Git available; normal static imports above still apply.
        material_planner=source=='podcast/tools/lib/drive-session/card-materials.mjs'
        if material_planner:
            active=re.sub(r'const REPO_TEMPLATE_ENTRIES = \{.*?\n\}', '', active, flags=re.S)
        for token in FILE.findall(active):
            # Runtime episode artifacts are not shipped source. Existing exact
            # resources still resolve; templates and absent generated files don't.
            target=resolve(source,token)
            if not target and Path(token).suffix in CODE:
                reference=source+' -> '+token
                if reference in exceptions or token in external or token.startswith(('/home/chenkuichen/app/test/', 'scripts/launch-', 'launch-', 'api/_lib/', 'ajv/')) or token=='scripts/publish-shared-research.mjs':external.add(reference)
                else:unresolved.add(reference)
            if target:
                if target=='deploy/vm-runtime-manifest.json' or target in managed or re.match(r'podcast/(?:ep[0-9]+/|review/)',target) or ((source.endswith('/formal-reader.py') or material_planner) and Path(target).suffix not in CODE):external.add(target)
                else:targets.add(target)
        for target in sorted(targets):
            edges.append({'from':source,'to':target});pending.append(target)
    return {'files':sorted(files),'missing':sorted(missing),'edges':edges,'external':sorted(external),'unresolved_code':sorted(unresolved)}

def inspect(root=REPO):
    root=Path(root)
    manifest=json.loads((root/'deploy/vm-runtime-manifest.json').read_text())
    shipped={x['path'] for x in manifest['files']}
    if len(shipped)!=len(manifest['files']) or any(Path(x).is_absolute() or '..' in Path(x).parts for x in shipped):
        raise ValueError('MANIFEST_UNSAFE_OR_DUPLICATE_PATH')
    units=sorted(str(p.relative_to(root)) for p in (root/'deploy/systemd-user-formal').glob('*') if p.suffix in {'.service','.timer'})
    lane_source='podcast/tools/run-temporary-vm-lane.mjs'
    lane_map=(root/lane_source).read_text().split('export const lanes = Object.freeze({',1)[1].split('})',1)[0]
    lane_roots=['podcast/tools/'+x for x in re.findall(r"\['([^']+)'",lane_map)]
    roots=sorted(set(units+lane_roots+[lane_source]))
    formal=dependency_closure(root,sorted(shipped|set(roots)))
    feed_files=load_feed_files(root)
    feed=dependency_closure(root,feed_files)
    bad_hash=[x['path'] for x in manifest['files'] if (root/x['path']).is_file()
              and hashlib.sha256((root/x['path']).read_bytes()).hexdigest()!=x['sha256']]
    result={'status':'PASS','formal':{**formal,'roots':roots,'unshipped':sorted(set(formal['files'])-shipped)},
            'feed':{**feed,'roots':feed_files,'unshipped':sorted(set(feed['files'])-set(feed_files))},'hash_mismatches':bad_hash}
    if formal['missing'] or feed['missing'] or formal['unresolved_code'] or feed['unresolved_code'] or result['formal']['unshipped'] or result['feed']['unshipped'] or bad_hash:result['status']='FAIL'
    return result

def verify_manifest_install(root=REPO):
    """Actual module loading and read-only CLIs from two manifest-only trees.

    Synthetic config/registry are test inputs, not proof of production identity
    or content readiness. No node_modules symlink, host env/config or credentials.
    """
    root=Path(root)
    report=inspect(root)
    if report['status']!='PASS':raise ValueError('CLOSURE_REQUIRED_BEFORE_ISOLATED_CHECK')
    manifest_path='deploy/vm-runtime-manifest.json'
    manifest=json.loads((root/manifest_path).read_text())
    node=shutil.which('node')
    registry={'schema_version':1,'active_episode':'ep69','episodes':{'ep69':{
        'episode':69,'air_date':'2026-11-04','weekday':'wed','slot_type':'wed',
        'previous_published_episode':'ep67','status':'in_production','exception':None}}}
    with tempfile.TemporaryDirectory(prefix='p3-manifest-only-') as temp:
        base=Path(temp);runtime=base/'runtime';feed=base/'feed';home=base/'home';home.mkdir()
        env={'PATH':str(Path(node).parent)+':/usr/bin:/bin','HOME':str(home),
             'PODCAST_WORKSPACE_ROOT':str(base/'external-workspace'),
             'PODCAST_ENV_FILE':str(base/'empty.env'),'PYTHONDONTWRITEBYTECODE':'1',
             'PODCAST_DISABLE_DESKTOP_ALERT':'1','PODCAST_DISABLE_TELEGRAM_ALERT':'1','TZ':'Asia/Taipei'}
        (base/'external-workspace').mkdir();(base/'empty.env').write_text('')
        def copy_tree(destination, files):
            for rel in files:
                dest=destination/rel;dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_bytes((root/rel).read_bytes())
        copy_tree(runtime,[x['path'] for x in manifest['files']]+[manifest_path])
        copy_tree(feed,load_feed_files(root))
        # Resolve the real lane map in the isolated tree; no duplicated lane list.
        def run(args,cwd=runtime,expected=0):
            child=subprocess.run(args,cwd=cwd,env=env,capture_output=True,text=True,timeout=45)
            if child.returncode!=expected:
                raise RuntimeError(json.dumps({'command':args,'exit':child.returncode,'stderr':child.stderr,'stdout':child.stdout}))
            return child.stdout
        config={'mode':'production-vm','writerHost':socket.gethostname().split('.')[0],
                'recordingNotionWriter':'claude-app','enabledLanes':[]}
        lane_code="const {lanes}=await import('./podcast/tools/run-temporary-vm-lane.mjs');console.log(JSON.stringify(lanes))"
        lanes=json.loads(run([node,'--input-type=module','-e',lane_code]))
        config['enabledLanes']=list(lanes)
        raw=(json.dumps(config)+'\n').encode();(runtime/'.podcast-local.json').write_bytes(raw)
        (runtime/'podcast/episode-registry.json').write_text(json.dumps(registry))
        env['PODCAST_VM_CONFIG_SHA256']=hashlib.sha256(raw).hexdigest()
        env['PODCAST_VM_MANIFEST_SHA256']=hashlib.sha256((runtime/manifest_path).read_bytes()).hexdigest()
        results={}
        for lane,command in lanes.items():
            output=run([node,'podcast/tools/run-temporary-vm-lane.mjs','--mode','production-vm','--verify-only',lane])
            assert json.loads(output)['ok'] is True
            results[lane]='VERIFIED_ONLY'
            entry='podcast/tools/'+command[0]
            if entry.endswith('.sh'):run(['/bin/bash','-n',entry])
            else:run([node,'--input-type=module','-e',"await import('./"+entry+"')"])
        checks={}
        for lane,file in [('author','run-podcast-author-job.mjs'),('delivery','run-podcast-delivery-job.mjs')]:
            output=run([node,'podcast/tools/'+file,'--check'])
            checks[lane]=json.loads(output)['status'];assert checks[lane]=='SKIPPED'
        # Candidate receive host verification intentionally remains native-only;
        # load its complete P3 module graph without performing metadata/Drive I/O.
        for entry in ['run-drive-candidate-delivery.mjs','check-drive-candidate-handoff.mjs','lane-health-watch.mjs']:
            run([node,'--input-type=module','-e',"await import('./podcast/tools/"+entry+"')"])
        for row in manifest['files']:
            if row['path'].endswith('.py'):compile((runtime/row['path']).read_bytes(),row['path'],'exec')
        run([node,'--input-type=module','-e',"await import('./podcast/tools/prepare-drive-session.mjs')"],cwd=feed)
        feed_registry=base/'feed-registry.json';feed_registry.write_text(json.dumps(registry))
        output=run([sys.executable,'podcast/tools/drive-cycle.py','--verify-only','--air-date','2026-11-04',
                    '--registry',str(feed_registry),'--source-root',str(feed/'podcast')],cwd=feed)
        assert json.loads(output)['status']=='VERIFIED_ONLY'
        # --check/verify-only must not create runtime jobs, candidates, locks or notifications.
        assert not (runtime/'podcast/data/author-jobs').exists()
        assert not (runtime/'podcast/data/delivery-jobs').exists()
        assert not (runtime/'podcast/data/recording-deadline').exists()
        return {'status':'PASS','files':len(manifest['files']),'lanes':results,**checks,
                'feed':'PASS','feed_files':len(load_feed_files(root)),
                'scope':'synthetic host config and content; no live host/Drive/Notion acceptance'}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--root',type=Path,default=REPO)
    parser.add_argument('--isolated',action='store_true')
    args=parser.parse_args();result=verify_manifest_install(args.root) if args.isolated else inspect(args.root)
    print(json.dumps(result,ensure_ascii=False,indent=2));sys.exit(0 if result['status']=='PASS' else 1)
