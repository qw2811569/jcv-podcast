"""Read bytes/Git objects only; never imports candidate code or executes tests."""
import datetime, hashlib, json, re, subprocess
from pathlib import Path

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-closure-r3-20261024')
OUT = Path(__file__).parent
REL = Path('podcast/review/system-completion-2026-10-24/C14-CI')
P1 = ROOT.parent / 'p3-c14-ci-r2-20261024' / REL
P2 = ROOT / REL / 'closure-followup'
reads = []
def sha(raw): return hashlib.sha256(raw).hexdigest()
def read(p, purpose):
    raw = Path(p).read_bytes()
    reads.append({'path':str(p),'bytes':len(raw),'sha256':sha(raw),'purpose':purpose})
    return raw
def obj(ref, p):
    raw = subprocess.check_output(['git','-C',str(ROOT),'show',f'{ref}:{p}'])
    reads.append({'gitObject':f'{ref}:{p}','bytes':len(raw),'sha256':sha(raw),'purpose':'exact reference bytes'})
    return raw
def refpins():
    return {ref:subprocess.check_output(['git','-C',str(ROOT),'rev-parse',ref],text=True).strip()
            for ref in ['HEAD','9c1f29800005529832313c7e56298110eedaba7b','d573be80b0df267aaf170db74f1075dbd0e7daed','2acae2b73edb8b55108bb75f4cecbfdcf17f102f']}
def pins(spec):
    rows=[]
    for row in spec['sources']:
        p=row['path']; raw=read(ROOT/p,'full-byte source pin; changed hunks/context reviewed separately')
        base=obj(spec['base'],p); sealed=obj(spec['candidate'],p)
        rows.append({'path':p,'bytes':len(raw),'sha256':sha(raw),'matchesManifest':sha(raw)==row['candidateSha256'] and len(raw)==row['candidateBytes'],
                     'matchesSealedBlob':raw==sealed,'baseMatches':sha(base)==row['baseSha256'] and len(base)==row['baseBytes']})
    return rows
def reconstruct(diff, base):
    result={}
    for part in re.split(br'(?m)^diff --git ', diff)[1:]:
        lines=part.splitlines(keepends=True)
        m=re.match(br'a/(.*?) b/(.*?)\n',lines[0]); p=m.group(2).decode()
        new=any(x.startswith(b'new file mode ') for x in lines)
        original=[] if new else obj(base,p).splitlines(keepends=True)
        output=[]; cursor=0; i=1
        while i<len(lines):
            h=re.match(br'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',lines[i])
            if not h: i+=1; continue
            start=int(h.group(1)); oldcount=int(h.group(2) or b'1'); count=int(h.group(4) or b'1')
            at=start-1 if start else 0
            output+=original[cursor:at]; cursor=at; i+=1; used=added=0
            while i<len(lines) and (used<oldcount or added<count):
                line=lines[i]; prefix=line[:1]; body=line[1:]
                if prefix in (b' ',b'-'):
                    assert original[cursor]==body,(p,cursor)
                    cursor+=1; used+=1
                if prefix in (b' ',b'+'): output.append(body); added+=1
                i+=1
            assert used==oldcount and added==count,p
        output+=original[cursor:]; result[p]=b''.join(output)
    return result

if __name__=='__main__':
    spec=json.loads(read(P2/'review-package/source-pins12.json','review subject'))
    before=refpins(); first=pins(spec)
    tasks=json.loads(read(P2/'review-package/native-tasks.json','native task provenance'))
    reconstructed={}; native=[]
    for task in tasks:
        raw=read(task['fullDiff']['path'],'entire native diff; all hunks parsed and reconstructed in memory')
        assert len(raw)==task['fullDiff']['bytes'] and sha(raw)==task['fullDiff']['sha256']
        files=reconstruct(raw,task['source_head']); reconstructed.update(files)
        sourceRows=[]; artifactRows=[]
        for p, data in files.items():
            if '/native-author/' in p:
                actual=read(Path(task['proofDirectory'])/'native-author'/Path(p).name,'native author artifact exact to diff')
                artifactRows.append({'path':p,'nativeExact':actual==data,'sha256':sha(actual)})
            else: sourceRows.append({'path':p,'sha256':sha(data),'bytes':len(data)})
        native.append({'task':task['task_id'],'fullDiffSha256':sha(raw),'fullDiffBytes':len(raw),'sources':sourceRows,'authorArtifacts':artifactRows})
    cumulative=[]
    for row in spec['sources']:
        p=row['path']; cumulative.append({'path':p,'nativeCumulativeExact':read(ROOT/p,'compare cumulative native source')==reconstructed[p]})
    # Read every raw evidence artifact in the two approved proof directories;
    # indexes/hashes are not represented as a line-by-line semantic review.
    for proof in [P1,P2]:
        for p in sorted(proof.rglob('*')):
            if p.is_file() and not p.is_symlink():
                read(p,'raw evidence byte inventory; semantic selections named in report')
    protected=[]
    for directory in [P1,P2]:
        baseline=json.loads(read(directory/'controller-baseline.json','controller before pins'))
        for p,row in baseline['protected'].items():
            raw=read(ROOT/p,'protected source verification')
            protected.append({'path':p,'baseline':str(directory),'matches':sha(raw)==row['sha256'],'sha256':sha(raw)})
    workflow=read(ROOT/'.github/workflows/podcast-ci.yml','workflow commands/M1 normalized body').decode()
    # Match the unchanged native parser's body boundary: retain initial newline.
    jobs_at=re.search(r'(?m)^jobs:\s*$',workflow)
    jobs=workflow[jobs_at.end():]
    matches=list(re.finditer(r'(?m)^  ([A-Za-z0-9_-]+):\s*$',jobs))
    fast=jobs[matches[0].end():matches[1].start()]
    fastsha=sha((fast.rstrip()+'\n').encode())
    result={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'refsBefore':before,'sourcePinsFirst':first,
            'nativeTasks':native,'nativeCumulative':cumulative,'protectedPins':protected,'M1FastNormalizedSha256':fastsha,
            'readReceipts':reads,'limitations':['Raw inventory means bytes read, not every log line semantically reviewed. See report for semantic scopes.','No candidate imports, suites, CI, models, installs or environment operations executed.']}
    (OUT/'read-receipts.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'pins12':all(x['matchesManifest'] and x['matchesSealedBlob'] and x['baseMatches'] for x in first),
                     'nativeCumulative12':all(x['nativeCumulativeExact'] for x in cumulative),'authorArtifactsExact':all(x['nativeExact'] for t in native for x in t['authorArtifacts']),
                     'protected':all(x['matches'] for x in protected),'fastSha':fastsha,'reads':len(reads)},indent=2))
