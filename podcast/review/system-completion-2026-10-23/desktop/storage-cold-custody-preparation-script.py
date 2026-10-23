from pathlib import Path,PurePosixPath
import os,stat,re,json,hashlib,subprocess,datetime,time,socket,tarfile,gzip,posixpath,tempfile,shutil

MAIN=Path('/home/chenkuichen/app/jcv-podcast')
TREE=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
BASE=MAIN/'podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022'
OUT=TREE/'podcast/review/system-completion-2026-10-23/desktop'
REPO='qw2811569/jcv-podcast'
SHORTS=['e35de7d6c688','a20f9a95e7e1','19d9da861015','6dbfd958b15e','3a2a6d1c639b']
LATEST=MAIN/'.tmp/p3-native-staging-ee1f967dab3a/source.tar.gz'
TARGET='ee1f967dab3a0c369d6616fac52178a30d437eaf'
DENIED_PATH=re.compile(r'(^|/)(?:\.credentials(?:_rsaparams)?|\.env(?:\.[^/]+)?|\.podcast-local\.json|id_rsa|id_ed25519|credentials\.json|token\.json|\.runner)(?:/|$)|^(?:\.git/|\.tmp/|\.venv/|node_modules/|podcast/data/(?:author-jobs|delivery-jobs|card-jobs|mainline-jobs|vm-runtime|ep65-flow|production-notify)/|podcast/\.tmp/)')
SECRETS=[('github_token',re.compile(rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})')),
 ('anthropic_or_openai_key',re.compile(rb'sk-(?:ant-api[0-9]+-|proj-)[A-Za-z0-9_-]{40,}')),
 ('pem_private_key',re.compile(rb'(?m)^-----BEGIN (?:OPENSSH |RSA |EC |DSA )?PRIVATE KEY-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n){2,}')),
 ('json_private_key',re.compile(rb'"private_key"\s*:\s*"-----BEGIN PRIVATE KEY-----\\n[A-Za-z0-9+/]{64,}'))]
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def save(name,value):
    p=OUT/name;p.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n');return p
def sha_file(p):
    h=hashlib.sha256();n=0
    fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|getattr(os,'O_NOATIME',0))
    with os.fdopen(fd,'rb') as f:
        while b:=f.read(1024*1024):h.update(b);n+=len(b)
    return {'path':str(p),'bytes':n,'sha256':h.hexdigest()}
def stat_id(p):
    s=p.lstat();assert stat.S_ISREG(s.st_mode) and s.st_nlink==1 and s.st_uid==os.getuid()
    return {'path':str(p),'dev':s.st_dev,'inode':s.st_ino,'bytes':s.st_size,'mode':oct(stat.S_IMODE(s.st_mode)),'uid':s.st_uid,'gid':s.st_gid,'nlink':s.st_nlink,'mtime_ns':s.st_mtime_ns,'ctime_ns':s.st_ctime_ns}
def space(p):
    s=os.statvfs(p);return {'path':str(p),'available_bytes':s.f_bavail*s.f_frsize,'total_bytes':s.f_blocks*s.f_frsize}
def api(endpoint,method='GET',value=None,timeout=30):
    argv=['gh','api',endpoint,'--method',method]
    if value is not None:argv+=['--input','-']
    r=subprocess.run(argv,input=json.dumps(value) if value is not None else None,capture_output=True,text=True,timeout=timeout)
    if r.returncode:raise RuntimeError(f'gh API failed {method} {endpoint}: '+r.stderr[:1200])
    return json.loads(r.stdout)
def private_repo():
    v=api(f'repos/{REPO}')
    assert v['private'] is True and not v['archived'] and not v['disabled'] and v['permissions']['push'] is True,'PRIVATE_REPO_PUSH_REQUIRED'
    return {k:v.get(k) for k in ['id','full_name','private','visibility','archived','disabled','permissions']}
def draft_release(release_id):
    v=api(f'repos/{REPO}/releases/{release_id}')
    assert v['draft'] is True and v['published_at'] is None,'DRAFT_ONLY_REQUIRED'
    return v
class DigestReader:
    def __init__(self,f):self.f=f;self.sha=hashlib.sha256();self.bytes=0
    def read(self,n=-1):
        b=self.f.read(n);self.sha.update(b);self.bytes+=len(b);return b

def verify_local(short):
    if short==SHORTS[0]:
        seal_path=BASE/'final-frozen-source-artifact-seal.json';rows_path=BASE/'final-frozen-git-tree-rows.json';readback=BASE/'final-frozen-source-artifact-readback.json'
    else:
        prefix=BASE/f'source-export-{short}';seal_path=prefix/'seal.json';rows_path=prefix/'tree-rows.json';readback=prefix/'readback.json'
    seal=json.loads(seal_path.read_bytes());doc=json.loads(rows_path.read_bytes());rows=doc['rows']
    assert doc['head']==seal['head'] and doc['tree']==seal['tree']
    assert hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(',',':')).encode()).hexdigest()==seal['rowsSha256']
    assert len(rows)==seal.get('rows',seal.get('gitTreeRows'))
    assert sum(r['bytes'] for r in rows)==seal.get('uncompressedBytes',seal.get('totalUncompressedBytes'))
    head=seal['head'];tree=subprocess.check_output(['git','rev-parse',head+'^{tree}'],cwd=MAIN,text=True).strip();assert tree==seal['tree']
    expected={r['path']:r for r in rows};git_rows={}
    for line in subprocess.check_output(['git','ls-tree','-r','-z','--full-tree',head],cwd=MAIN).split(b'\0'):
        if not line:continue
        meta,name=line.split(b'\t',1);mode,kind,blob=meta.decode().split();git_rows[name.decode()]={'mode':mode,'type':kind,'blob':blob}
    assert len(expected)==len(rows) and set(expected)==set(git_rows)
    for name,row in expected.items():
        assert not DENIED_PATH.search(name),f'CREDENTIAL_OR_LIVE_RUNTIME_PATH:{name}'
        assert row['mode'] in ['100644','100755','120000'] and all(row[k]==git_rows[name][k] for k in ['mode','type','blob'])
    archive=Path(seal['archive']['path']);assert archive.parent.parent==MAIN/'.tmp' and archive.name=='source.tar.gz' and archive!=LATEST
    before=stat_id(archive);seen=set();directory_count=0;secret_hits=[];uncompressed=0;symlink_count=0
    fd=os.open(archive,os.O_RDONLY|os.O_NOFOLLOW|getattr(os,'O_NOATIME',0))
    with os.fdopen(fd,'rb') as raw:
        hashed=DigestReader(raw)
        with gzip.GzipFile(fileobj=hashed,mode='rb') as gz:
            with tarfile.open(fileobj=gz,mode='r|') as tar:
                for member in tar:
                    name=member.name.rstrip('/');parts=PurePosixPath(name).parts
                    assert name and not name.startswith('/') and '..' not in parts and str(PurePosixPath(name))==name,f'UNSAFE_MEMBER_PATH:{name}'
                    assert not DENIED_PATH.search(name),f'UNSAFE_MEMBER_SCOPE:{name}'
                    if member.isdir():directory_count+=1;continue
                    assert name in expected and name not in seen,f'UNTRACKED_OR_DUPLICATE_MEMBER:{name}'
                    row=expected[name];seen.add(name)
                    if member.issym():
                        assert row['mode']=='120000' and not member.linkname.startswith('/')
                        destination=posixpath.normpath(posixpath.join(str(PurePosixPath(name).parent),member.linkname))
                        assert destination!='..' and not destination.startswith('../'),'ESCAPING_SYMLINK'
                        content=member.linkname.encode();assert len(content)==row['bytes'];blob=hashlib.sha1(f'blob {len(content)}\0'.encode()+content).hexdigest();h=hashlib.sha256(content).hexdigest();symlink_count+=1
                    else:
                        assert member.isfile() and row['mode'] in ['100644','100755']
                        assert bool(member.mode&0o111)==(row['mode']=='100755') and member.size==row['bytes']
                        blob_hasher=hashlib.sha1(f'blob {member.size}\0'.encode());hash_hasher=hashlib.sha256();n=0;tail=b''
                        with tar.extractfile(member) as stream:
                            while block:=stream.read(1024*1024):
                                n+=len(block);blob_hasher.update(block);hash_hasher.update(block)
                                probe=tail+block
                                for kind,pattern in SECRETS:
                                    if pattern.search(probe):secret_hits.append({'path':name,'pattern':kind})
                                tail=probe[-4096:]
                        assert n==row['bytes'];blob=blob_hasher.hexdigest();h=hash_hasher.hexdigest()
                    assert blob==row['blob'] and h==row['sha256'],f'BLOB_OR_SHA_MISMATCH:{name}'
                    uncompressed+=row['bytes']
                comment=tar.pax_headers.get('comment');assert comment==head,f'GIT_ARCHIVE_COMMIT_COMMENT_MISMATCH:{comment}'
            while gz.read(1024*1024):pass
        while hashed.read(1024*1024):pass
    assert seen==set(expected) and not secret_hits,{'missing_count':len(set(expected)-seen),'credential_signature_hits':secret_hits}
    assert hashed.bytes==seal['archive']['bytes'] and hashed.sha.hexdigest()==seal['archive']['sha256'],'LOCAL_ARCHIVE_SEAL_MISMATCH'
    assert stat_id(archive)==before,'LOCAL_SOURCE_CHANGED_DURING_READ'
    return {'status':'PASS_GIT_TRACKED_FROZEN_SOURCE_AND_FRESH_LOCAL_ARCHIVE','source_commit':head,'source_tree':tree,
        'original_path':str(archive),'bytes':hashed.bytes,'sha256':hashed.sha.hexdigest(),'source_file_identity':before,
        'creator':sha_file(BASE/'export-frozen-source.py'),'seal_receipt':sha_file(seal_path),'original_readback_receipt':sha_file(readback),'source_rows_manifest':sha_file(rows_path),
        'verification':{'git_archive_commit_comment':comment,'exact_git_tree_members':len(seen),'uncompressed_member_bytes':uncompressed,
            'directories':directory_count,'symlinks':symlink_count,'type_mode_executable_blob_bytes_sha_all_exact':True,
            'excluded_canonical_runtime_or_credentials_paths':0,'credential_signature_hits':0,
            'working_tree_or_untracked_files_added':False,'mode_contract':'Git type and executable bit, matching original readback policy',
            'screening_limit':'Known credential file names and explicit token/private-key signatures; no absolute claim about every possible secret encoding.'},
        'dependencies':{'root_owner_authorization':'Old five prepared sources are not active rollback this round; retain originals pending root custody review.',
            'latest_ee1f967':'Excluded and retained locally for native/staging pending gates','engineering_acceptance':'Historical acceptance/rejection unchanged; cold custody does not approve native/formal source.'}}

def upload_asset(release_id,p,name,content_type):
    draft_release(release_id)
    existing=api(f'repos/{REPO}/releases/{release_id}/assets?per_page=100')
    found=[a for a in existing if a['name']==name]
    if found:assert len(found)==1;return found[0]
    endpoint=f'https://uploads.github.com/repos/{REPO}/releases/{release_id}/assets?name={name}'
    argv=['gh','api',endpoint,'--method','POST','-H',f'Content-Type: {content_type}','--input',str(p)]
    r=subprocess.run(argv,capture_output=True,text=True,timeout=600)
    if r.returncode:raise RuntimeError(f'UPLOAD_FAILED:{name}:'+r.stderr[:1000])
    return json.loads(r.stdout)

def verify_remote(asset,expected,scratch):
    assert asset['size']==expected['bytes'] and asset['state']=='uploaded'
    p=scratch/asset['name'];assert not p.exists();before=space(scratch)
    argv=['gh','api',f'repos/{REPO}/releases/assets/{asset["id"]}','-H','Accept: application/octet-stream']
    with p.open('xb') as f:
        r=subprocess.run(argv,stdout=f,stderr=subprocess.PIPE,timeout=600)
    if r.returncode:raise RuntimeError(f'DOWNLOAD_FAILED:{asset["name"]}:'+r.stderr.decode()[:1000])
    downloaded=sha_file(p)
    assert downloaded['bytes']==expected['bytes'] and downloaded['sha256']==expected['sha256'],'ACTUAL_DOWNLOADED_ASSET_HASH_MISMATCH'
    identity=stat_id(p)
    assert p.parent==scratch and stat_id(p)==identity
    p.unlink() # Only our just-created verification download, never original archives.
    return {'status':'PASS_ACTUAL_FULL_DOWNLOAD_SHA256_AND_BYTES','asset_id':asset['id'],'asset_name':asset['name'],
        'api_url':asset['url'],'browser_download_url':asset['browser_download_url'],'metadata_digest':asset.get('digest'),
        'download_argv':argv,'download_exit':r.returncode,'downloaded_bytes':downloaded['bytes'],'downloaded_sha256':downloaded['sha256'],
        'verification_scratch_path':str(p),'verification_scratch_removed':True,'before_download_space':before,'after_verification_scratch_removal_space':space(scratch)}

result={'schema':'p3-c13-private-cold-custody-result/v1','started_at':now(),'host':socket.gethostname(),
    'authorization':'Root explicitly authorized preparing only five old sources in a private draft release, full download/hash readback, no original deletion.',
    'source_archives_deleted':0,'latest_source_identity_before':stat_id(LATEST),'filesystem_before':space(MAIN),
    'local_preflight':[],'assets':[],'status':'LOCAL_PREFLIGHT_RUNNING'}
result_path=OUT/'storage-cold-custody-result.json'
def checkpoint():save(result_path.name,result)
checkpoint()
for short in SHORTS:
    try:
        entry=verify_local(short);result['local_preflight'].append(entry)
        print(json.dumps({'stage':'LOCAL_PREFLIGHT_PASS','head':entry['source_commit'],'bytes':entry['bytes'],'sha256':entry['sha256']},ensure_ascii=False),flush=True)
    except Exception as exc:
        result['local_preflight'].append({'status':'HELD_LOCAL_SOURCE_FACT_MISSING_OR_UNSAFE','short':short,'reason':str(exc)[:2000]})
        print(json.dumps({'stage':'LOCAL_PREFLIGHT_HELD','short':short,'reason':str(exc)[:2000]},ensure_ascii=False),flush=True)
    checkpoint()
approved=[r for r in result['local_preflight'] if r['status'].startswith('PASS_')]
assert approved,'NO_ARCHIVE_SAFE_TO_UPLOAD'
result['repository_before_release']=private_repo()
created=OUT/'storage-cold-release-created.json'
if created.exists():
    release=draft_release(json.loads(created.read_text())['id'])
else:
    tag='p3-dev-source-cold-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    release=api(f'repos/{REPO}/releases','POST',{'tag_name':tag,'target_commitish':TARGET,'name':'P3 development frozen source cold custody 2026-10-23',
        'draft':True,'prerelease':False,'body':'Private draft cold custody of five historical Git source exports. Original local files retained. Not native, staging or formal acceptance. Manifest and independent downloaded SHA/bytes evidence are prepared under system-completion-2026-10-23/desktop.'})
    assert release['draft'] is True and release['published_at'] is None
    save(created.name,release)
result['release']={k:release.get(k) for k in ['id','tag_name','html_url','draft','published_at','target_commitish']}
result['status']='UPLOADING_DRAFT_ASSETS';checkpoint()
scratch=Path(tempfile.mkdtemp(prefix='p3-c13-cold-verify-'));os.chmod(scratch,0o700)
result['verification_scratch_root']=str(scratch)
for item in approved:
    original=Path(item['original_path']);assert stat_id(original)==item['source_file_identity']
    name=f'p3-source-{item["source_commit"][:12]}.tar.gz'
    asset=upload_asset(release['id'],original,name,'application/gzip')
    print(json.dumps({'stage':'UPLOADED','head':item['source_commit'],'asset_id':asset['id'],'name':name},ensure_ascii=False),flush=True)
    remote=verify_remote(asset,item,scratch)
    assert stat_id(original)==item['source_file_identity']
    result['assets'].append({**item,'remote':remote,'local_original_retained':True})
    print(json.dumps({'stage':'DOWNLOADED_HASH_PASS','asset_id':asset['id'],'bytes':remote['downloaded_bytes'],'sha256':remote['downloaded_sha256']},ensure_ascii=False),flush=True)
    checkpoint()
manifest={'schema':'p3-private-frozen-source-cold-manifest/v1','at':now(),'repository':REPO,'repository_private':True,'release':result['release'],
    'source_archives_deleted':0,'latest_ee1f967_retained':True,'assets':result['assets'],
    'held_preflight':[r for r in result['local_preflight'] if not r['status'].startswith('PASS_')],
    'restore_method':['Read exact private draft release/asset ID and verify repository remains private.',
        'Download the exact asset; recompute whole compressed bytes SHA-256 and byte count against this manifest.',
        'Load the pinned Git rows manifest and source commit/tree; validate all tar member paths, duplicates, types, executable bits, Git blob IDs and per-file SHA/bytes before extracting.',
        'Reject absolute/dot-dot paths, escaping symlinks, hardlinks, devices and any undeclared member. Restore only into a new empty private directory, never over a live checkout.',
        'Extract with no-same-owner/no-same-permissions, then restore exact Git modes (644/755 or validated relative symlink). Re-verify restored rows against the commit.',
        'Any native or formal restore still requires its original owner, custody and acceptance gates; this is historical source recovery only.'],
    'remaining_gate':'Root review must approve exact remote custody before any later original-file reclamation. Latest ee1f remains excluded.'}
manifest_path=save('storage-cold-custody-manifest.json',manifest);manifest_proof=sha_file(manifest_path)
manifest_asset=upload_asset(release['id'],manifest_path,manifest_path.name,'application/json')
result['remote_manifest']=verify_remote(manifest_asset,manifest_proof,scratch)
result['local_manifest']=manifest_proof
draft_release(release['id'])
api(f'repos/{REPO}/releases/{release["id"]}','PATCH',{'draft':True,'body':f'Private draft cold custody; five historical prepared Git source exports; all original local archives retained.\n\nManifest: {manifest_path.name}\nManifest SHA-256: {manifest_proof["sha256"]}\nVerified full asset downloads: {len(result["assets"])}\n\nLatest ee1f967 stays local for pending native/staging gates. No native/formal acceptance or original deletion.'})
result['repository_final']=private_repo()
final=draft_release(release['id']);result['release_final']={k:final.get(k) for k in ['id','tag_name','html_url','draft','published_at','target_commitish']}
result['latest_source_identity_after']=stat_id(LATEST);assert result['latest_source_identity_after']==result['latest_source_identity_before']
assert not any(scratch.iterdir());scratch.rmdir()
result['verification_scratch_root_removed']=True
result['verification_scratch_removed_bytes']=sum(x['remote']['downloaded_bytes'] for x in result['assets'])+result['remote_manifest']['downloaded_bytes']
result['source_archives_deleted']=0;result['filesystem_after']=space(MAIN)
result['status']='PASS_PRIVATE_DRAFT_FULL_DOWNLOAD_CUSTODY_ORIGINALS_RETAINED' if len(result['assets'])==5 else 'PARTIAL_PRIVATE_DRAFT_CUSTODY_UNSAFE_OR_MISSING_ORIGINALS_RETAINED'
result['finished_at']=now();checkpoint()
print(json.dumps({'stage':'COMPLETE','status':result['status'],'release':result['release_final'],'verified_assets':len(result['assets']),'manifest':manifest_proof,'originals_deleted':0,'latest_retained':True},ensure_ascii=False),flush=True)
