"""Read-only audit of frozen inputs; output is confined to this review directory."""
import datetime
import hashlib
import json
import pathlib
import re
import subprocess
import sys

O = pathlib.Path(__file__).resolve().parent
C = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r3-20261024')
A = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
E = C / 'podcast/review/system-completion-2026-10-24/C11-Pixel-R3'
B = 'f709ca7c283e6e49c60012bdeb39e01574895d62'
sha = lambda b: hashlib.sha256(b).hexdigest()
readj = lambda p: json.loads(p.read_text())
def git(*args):
    return subprocess.check_output(['git','-C',str(A),*args])
def pin(p):
    b=p.read_bytes()
    return {'path':str(p),'bytes':len(b),'sha256':sha(b)}
def verify_inputs():
    manifest=readj(E/'evidence-manifest.json')
    assert sha((E/'evidence-manifest.json').read_bytes()) == '3f925eda1793d43ac1e25b2b52c69fdfdca06f6c77323318a92e4c045b13f609'
    assert sha((E/'REPORT.md').read_bytes()) == 'ff885757b1401604580a3d97ae58a18c2060ae8bf5fc0aadad1300dc74423442'
    assert len(manifest['files'])==421 and sum(x['bytes'] for x in manifest['files'])==1680803
    for x in manifest['files']:
        p=E/x['path'];b=p.read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256'],str(p)
    seal=readj(E/'source-seal.json')
    assert seal['accepted_base']==B and seal['seed']=='eb06c44b291f480267a2f35ac06e6edc47325f9c'
    pins=[]
    for x in seal['source']:
        b=(C/x['path']).read_bytes()
        blob=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
        assert len(b)==x['bytes'] and sha(b)==x['sha256'] and blob==x['git_blob']
        pins.append({**pin(C/x['path']),'gitBlob':blob})
    return manifest,seal,pins
manifest,seal,pins=verify_inputs()
if sys.argv[1]=='before':
    protected=[E/'evidence-manifest.json', O/'prompt.md']
    protected += [E/x['path'] for x in manifest['files']]
    protected += [A/'podcast/review/system-completion-2026-10-24/C11-pi-design-review'/n for n in ['report.md','report.json','root-design-decision.json']]
    protected += [A/'podcast/review/system-completion-2026-10-24/C11-pi-source-review'/n for n in ['report.md','summary.json','evidence-manifest.json']]
    snapshot={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':pins,'protected':[pin(p) for p in protected]}
    (O/'source-before-after-pins.json').write_text(json.dumps({'before':snapshot},indent=2)+'\n')
    print('BEFORE: four frozen pins, 421 artifacts/1680803 bytes and authority/prompt hashes verified')
elif sys.argv[1]=='audit':
    result={'checks':{},'productionTestsRunHere':0}
    # Full accepted-base patch, reconstructed without applying it to any worktree.
    patch=(E/'source-only.diff').read_bytes().splitlines(keepends=True)
    starts=[i for i,line in enumerate(patch) if line.startswith(b'diff --git ')]
    paths=[]
    for n,start in enumerate(starts):
        section=patch[start:starts[n+1] if n+1<len(starts) else len(patch)]
        rel=section[0].split(b' b/')[1].strip().decode();paths.append(rel)
        old=[] if b'--- /dev/null\n' in section else git('show',B+':'+rel).splitlines(keepends=True)
        output=[];position=0;i=0
        while i<len(section):
            if not section[i].startswith(b'@@ '):i+=1;continue
            m=re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',section[i]); old_start=max(0,int(m[1])-1)
            output.extend(old[position:old_start]);position=old_start;oc=nc=0;i+=1
            while i<len(section) and not section[i].startswith(b'@@ '):
                line=section[i]
                if line[:1]==b' ':assert old[position]==line[1:];output.append(line[1:]);position+=1;oc+=1;nc+=1
                elif line[:1]==b'-':assert old[position]==line[1:];position+=1;oc+=1
                elif line[:1]==b'+':output.append(line[1:]);nc+=1
                else:raise AssertionError(repr(line))
                i+=1
            assert oc==int(m[2] or 1) and nc==int(m[4] or 1)
        output.extend(old[position:]);assert b''.join(output)==(C/rel).read_bytes()
    assert sorted(paths)==sorted(x['path'] for x in seal['source'])
    result['checks']['fullAcceptedBaseDiffReconstructsExactFourPins']=True
    for k,x in seal['diffs'].items():
        b=(E/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
    result['checks']['threeDistinctDiffsVerified']=seal['diffs']
    preimages=[]
    for rel in paths:
        baseline=git('ls-tree',B,'--',rel).decode().strip()
        current=git('ls-tree','e4989b023263120d6d7c4f9f15d6d3a5c683f1a3','--',rel).decode().strip()
        assert baseline==current
        p=A/rel
        if baseline:
            data=git('show',B+':'+rel);assert p.read_bytes()==data
            preimages.append({'path':rel,'exists':True,'bytes':len(data),'sha256':sha(data),'exactAtF709E498AndRootWorkingFile':True})
        else:
            assert not p.exists();preimages.append({'path':rel,'exists':False,'absentAtF709E498AndRootWorkingTree':True})
    result['checks']['rootFourPreimages']=preimages
    result['checks']['candidateIsNotRootTreeEquivalent']=True
    suite=readj(E/'controller-direct-suite.json');out=(E/'controller-direct-suite.stdout').read_bytes()
    assert sha(out)==suite['stdout_sha256'] and sha((E/'controller-direct-suite.stderr').read_bytes())==suite['stderr_sha256']
    assert suite['exit']==1 and suite['source_before']==suite['source_after']
    text=out.decode()
    for item in ['tests 169','pass 168','fail 1','skipped 0','ffmpeg_rgba_pixels']:assert item in text
    result['checks']['controllerFullSuiteRetainsRed']={'exit':1,'total':169,'pass':168,'fail':1,'skip':0,'stdoutSha256':sha(out)}
    obs=readj(E/'controller-13-observations-final.json');assert len(obs['rows'])==13
    checked=[]
    for row in obs['rows']:
        d=E/row['artifact_directory']
        if row['kind']=='direct-helper':
            child=readj(d/'decode.json');assert child['exit']==row['exit']
            checked.append({'id':row['id'],'exit':row['exit'],'receipt':'N/A'});continue
        pre=(d/'receipt-before.json').read_bytes();post=(d/'receipt-after.json').read_bytes()
        assert pre==post and sha(pre)==row['receiptBeforeSha256']==row['receiptAfterSha256']
        assert row['cli']['exit']==1
        for suffix,key in [('stdout','stdoutSha256'),('stderr','stderrSha256')]:
            b=(d/('cli.'+suffix)).read_bytes();assert sha(b)==row['cli'][key]
        checked.append({'id':row['id'],'exit':1,'receiptExact':True})
    result['checks']['original13ArtifactChecks']=checked
    pos=readj(E/'controller-four-positive-final.json');result['checks']['fourPositiveIndex']=pos
    positives=[]
    for family,sub,name,rawhex,priorfile in [
        ('supported','controller-supported-corrected-fixture','controller-cli-oracles.json','285a8c00c83c14ff1ea046ffdcc81eff','legacy-prior.json'),
        ('unsupported-same-method','controller-legacy-corrected-fixture','controller-legacy-positive-results.json','285a8cffc83c14ff1ea046ffdcc81eff','receipt-before.json'),
    ]:
        group=E/sub;rows=readj(group/name)['rows'];assert len(rows)==2
        expected=bytes.fromhex(rawhex);oracle_count=0
        for f in group.rglob('*ffmpeg.rgba'):
            pair=f.with_name(f.name.replace('ffmpeg.rgba','pillow.rgba'))
            assert f.read_bytes()==pair.read_bytes()==expected;oracle_count+=1
        assert oracle_count==(8 if family=='supported' else 2)
        for row in rows:
            d=group/row['id'];pre=(d/priorfile).read_bytes();post=(d/'receipt-after.json').read_bytes()
            a=json.loads(pre);b=json.loads(post);scope='scope' in row['id']
            assert row['cli']['exit']==0
            assert sha(pre)==row['receiptBeforeSha256'] and sha(post)==row['receiptAfterSha256']
            if scope:
                assert len(a['cards'])==4 and len(b['cards'])==6
                assert b['audit_history'][:-1]==a['audit_history']
                assert b['render_fingerprint']==a['render_fingerprint']
                assert all(b['card_roles'][k]==v for k,v in a['card_roles'].items())
                assert all(b['source_hashes'].get(k)==v for k,v in a['source_hashes'].items() if k!='deliverables.json')
                assert all(b['template_hashes'].get(k)==v for k,v in a['template_hashes'].items())
                byrel={x['rel']:x for x in b['cards']}
                for prior in a['cards']:
                    now=byrel[prior['rel']]
                    assert all(prior.get(k)==now.get(k) for k in ['hash','size','raw_length','rel'])
                assert row.get('reviewProbe',row.get('probe'))['exit']==2
            else:assert pre==post
            positives.append({'family':family,'id':row['id'],'exit':0,'ordinaryReceiptExact':not scope,'scope4to6AndProtectedFieldsExact':scope,'rawOraclePairsInGroup':oracle_count})
    result['checks']['fourPositiveOriginalArtifactsVerified']=positives
    result['checks']['authorAttempts']={}
    for n in ['red-decoder','red-full','green-full','green-final']:
        code=int((E/f'author/raw/{n}.exit').read_text());t=(E/f'author/raw/{n}.stdout').read_text()
        counts={key:re.findall(r'(?:#|ℹ) '+key+r' (\d+)',t)[-1:] for key in ['tests','pass','fail','skipped']}
        result['checks']['authorAttempts'][n]={'exit':code,'counts':counts}
    result['state']='READ_ONLY_AUDIT_PASS_NOT_SOURCE_DONE'
    (O/'audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False,indent=2))
elif sys.argv[1]=='after':
    p=O/'source-before-after-pins.json';snap=readj(p)
    for x in snap['before']['protected']:assert pin(pathlib.Path(x['path']))==x
    assert pins==snap['before']['source']
    for x in readj(O/'audit.json')['checks']['rootFourPreimages']:
        p0=A/x['path']
        if x['exists']:
            assert p0.read_bytes()==git('show',B+':'+x['path'])
        else:assert not p0.exists()
    snap['after']={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':pins,'fourPinsUnchanged':True,'sealedArtifactsVerified':421,'sealedArtifactBytes':1680803,'protectedInputsUnchanged':True}
    p.write_text(json.dumps(snap,indent=2)+'\n')
    print('AFTER: four source pins, all421 frozen artifacts, design/R2 authority and prompt unchanged')
elif sys.argv[1]=='seal':
    snapshot=readj(O/'source-before-after-pins.json');assert snapshot['after']['source']==pins==snapshot['before']['source']
    for x in snapshot['before']['protected']:assert pin(pathlib.Path(x['path']))==x
    summary=readj(O/'summary.json');assert summary['verdict']=='REJECT' and not summary['sourceDoneGranted']
    for s,x in zip(summary['sourcePins'],pins):
        assert C/s['path']==pathlib.Path(x['path'])
        assert all(s[k]==x[k] for k in ['bytes','sha256','gitBlob'])
    files=[]
    for p0 in sorted(O.rglob('*')):
        if p0.is_file() and p0.name!='evidence-manifest.json':files.append({**pin(p0),'path':str(p0.relative_to(O))})
    evidence={'schema':'c11-r3-pi-local-evidence/v1','verdict':'REJECT','sourceDoneGranted':False,'frozenInputManifestSha256':sha((E/'evidence-manifest.json').read_bytes()),'frozenInputsVerified':421,'frozenInputBytes':1680803,'fourSourcePinsUnchanged':True,'authorityAndPromptUnchanged':True,'localFiles':len(files),'localBytes':sum(x['bytes'] for x in files),'fileSetSha256':sha(json.dumps(files,sort_keys=True,separators=(',',':')).encode()),'files':files,'selfExcludedToAvoidHashCycle':True}
    (O/'evidence-manifest.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
