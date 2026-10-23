import pathlib,json,hashlib,subprocess
r=pathlib.Path.cwd(); t=r/'podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal'
base='4007ccae9346d9bab18d9ca03f5e3fd75c13f62d'; native='103bfee968ce398723728c4409a04098a7793ca2'
def gitbytes(ref,p):return subprocess.check_output(['git','show',ref+':'+p])
def pin(b):return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
rec=json.loads((t/'native-root-recovery.json').read_text()); m=json.loads((t/'actual-dispatch-manifest.json').read_text())
rows=[]
for x in rec['files']:
 b=(r/x['path']).read_bytes(); n=gitbytes(native,x['path']);rows.append({'path':x['path'],**pin(b),'exact_native':b==n,'exact_supplied_pin':pin(b)=={k:x[k] for k in ['bytes','sha256']}})
contexts=[]
for x in m['context_manifest']:
 b=(r/x['path']).read_bytes(); contexts.append({'path':x['path'],'exact_pin':pin(b)=={k:x[k] for k in ['bytes','sha256']},'exact_base':b==gitbytes(base,x['path'])})
source=[]
for x in m['source_manifest']:
 p=x['path']
 if x.get('state')=='absent':continue
 b=(r/p).read_bytes();source.append({'path':p,'exact_base_pin':pin(gitbytes(base,p))=={k:x[k] for k in ['bytes','sha256']},'local_equals_base':b==gitbytes(base,p)})
p='podcast/tools/run-podcast-author-job.mjs'; old=gitbytes(base,p).decode();new=(r/p).read_text(); helper=(r/'podcast/tools/lib/podcast-source-freeze.mjs').read_text()
body=old.split('  const freezeResearchSources = (expectedSha = null) => {\n',1)[1].split('\n  }\n\n  const record',1)[0]
body='\n'.join(line[2:] if line.startswith('  ') else line for line in body.split('\n'))
for a,b in [('new AuthorJobError(', 'fail('),('`${ep}/cowork/brief.research.json`','researchBriefRelative(ep)'),('`${ep}/cowork/source-freeze.json`','sourceFreezeRelative(ep)'),('Number(ep.slice(2)) >= 58','Number(ep.slice(2)) >= METHOD_SNAPSHOT_FIRST_EPISODE'),("['industry_map_packet', 'industry_map_freeze_receipt']",'IMAP_FREEZE_ROLES'),('window.id','windowId'),('state.attempt','attempt')]:body=body.replace(a,b)
actual=helper.split('}) {\n',1)[1].split('\n}\n\n// 與 author',1)[0]
regions=[]
for start,end in [('  const publicContextIdentity = (context, expectedReceipt = null) => {','  // 接手自己上一輪留下的 marker'),('function readPublicReleaseContext(','export class AuthorJobError')]:
 a=old[old.index(start):old.index(end)];b=new[new.index(start):new.index(end)]; regions.append({'start':start,'exact_accepted_base':a==b,**pin(b.encode())})
atomicold=old.split('function atomic(file, value) {',1)[1].split('\n}',1)[0]
atomicnew=helper.split('function atomic(file, value) {',1)[1].split('\n}',1)[0]
print(json.dumps({'schema':'p3-c08-pi-static-audit/v1','base':base,'native':native,'native19':rows,'contexts':contexts,'sources':source,'freeze_extraction_normalized_body_equal':body==actual,'freeze_normalized_sha256':pin(body.encode()),'freeze_actual_sha256':pin(actual.encode()),'atomic_body_equal':atomicold==atomicnew,'c05_regions':regions,'source_fallback':'No matching worktree graph; existing graph 2026-10-07 has excluded/missing paths. Direct exact-source audit used.','optional_root_to_fill_is_historical':json.loads((t/'optional-preparation.json').read_text())['root_to_fill']},indent=2,ensure_ascii=False))
