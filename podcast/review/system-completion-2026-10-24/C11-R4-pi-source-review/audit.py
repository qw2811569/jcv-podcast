"""Read frozen inputs only. No product execution, patch application, or index writes."""
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

O = Path(__file__).resolve().parent
A = O.parents[3]
C = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r4-20261024')
R3 = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r3-20261024')
REL = Path('podcast/review/system-completion-2026-10-24')
E = C/REL/'C11-Pixel-R4'
B = 'e4989b023263120d6d7c4f9f15d6d3a5c683f1a3'
H = '971691f800e2b5c4cb8dc481cc950674c3032e4b'
SEED = '363fcdf719e5646c1180a43617fef8962c52f94d'
sha = lambda b: hashlib.sha256(b).hexdigest()
blob = lambda b: hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
load = lambda p: json.loads(p.read_text())
def write(name, value):
    (O/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
def pin(p):
    b=p.read_bytes()
    return {'path':str(p),'bytes':len(b),'sha256':sha(b)}
def git(root,*args):
    return subprocess.check_output(['git','-C',str(root),*args],stderr=subprocess.DEVNULL)
def checked(p,row):
    b=p.read_bytes()
    assert len(b)==row['bytes'] and sha(b)==row['sha256'],str(p)
    return b
def digest_rows(rows):
    return sha(json.dumps(rows,sort_keys=True,separators=(',',':')).encode())

def snapshot():
    assert git(A,'rev-parse','HEAD').decode().strip()==H
    assert git(C,'rev-parse','HEAD').decode().strip()==SEED
    for n,h in {
        'REPORT.md':'d7f7c3f030d96f7da0a966d3bf6bf3052ebd3acf4c19db1fc28a03661697d7a8',
        'review-package.json':'57f57f8c947777b06ca9776a83838240427d9f00db4ff99e0e3cbbc4a509d87f',
        'source-seal.json':'656c40a734243300c6343a4b6cb4a110a5db1cc835c6850589d789baf890b8d3',
        'evidence-manifest.json':'dac5a668b0ef55c81b025e4c40c07f5fd7b8966e26fc9317e4c245e5898121d3',
    }.items():assert sha((E/n).read_bytes())==h
    m=load(E/'evidence-manifest.json');assert len(m['files'])==422
    for x in m['files']:checked(E/x['path'],x)
    assert sum(x['bytes'] for x in m['files'])==1355831
    seal=load(E/'source-seal.json');assert seal['accepted_base']==B and seal['seed']==SEED
    assert seal['task_id']=='task_e_6adc27939e008323847852086791bc97'
    sources=[]
    for x in seal['source']:
        b=checked(C/x['path'],x);assert blob(b)==x['git_blob'];sources.append(x)
    for x in seal['diffs'].values():checked(E/x['path'],x)
    old=load(E/'protected-legacy-before.json')['files']
    for x in old:checked(Path(x['path']),x)
    r3m=load(R3/REL/'C11-Pixel-R3/evidence-manifest.json');assert len(r3m['files'])==421
    for x in r3m['files']:checked(R3/REL/'C11-Pixel-R3'/x['path'],x)
    protected=[pin(O/n) for n in ['prompt.md','root-preflight.json']]
    protected += [pin(A/REL/'C11-Pixel-R4/final-review-handoff.json')]
    review3=A/REL/'C11-R3-pi-source-review'
    oldreview=load(review3/'evidence-manifest.json')
    for x in oldreview['files']:checked(review3/x['path'],x)
    protected += [pin(p) for p in sorted(review3.rglob('*')) if p.is_file()]
    preimages=[]
    for x in sources:
        rel=x['path'];base=git(A,'ls-tree',B,'--',rel);current=git(A,'ls-tree',H,'--',rel)
        assert base==current
        p=A/rel
        if base:
            b=git(A,'show',B+':'+rel);assert b==p.read_bytes()
            preimages.append({'path':rel,'exists':True,'bytes':len(b),'sha256':sha(b)})
        else:
            assert not p.exists();preimages.append({'path':rel,'exists':False})
    return {'source':sources,'r4Artifacts':422,'r4Bytes':1355831,'r4Manifest':pin(E/'evidence-manifest.json'),
        'r4VerifiedFileSetSha256':digest_rows(m['files']),'r3Artifacts':421,'r3Manifest':pin(R3/REL/'C11-Pixel-R3/evidence-manifest.json'),
        'r3VerifiedFileSetSha256':digest_rows(r3m['files']),'protectedLegacyEntries':len(old),'protectedLegacyFileSetSha256':digest_rows(old),
        'protectedLocalOriginals':protected,'rootFourPreimages':preimages}

def reconstruct(diff,base,root):
    lines=diff.read_bytes().splitlines(keepends=True)
    starts=[i for i,s in enumerate(lines) if s.startswith(b'diff --git ')]
    paths=[]
    for k,start in enumerate(starts):
        section=lines[start:starts[k+1] if k+1<len(starts) else len(lines)]
        rel=section[0].split(b' b/')[1].strip().decode();paths.append(rel)
        isnew=any(line.startswith(b'new file mode ') for line in section)
        old=[] if isnew else git(root,'show',base+':'+rel).splitlines(keepends=True)
        output=[];pos=0;i=0
        while i<len(section):
            if not section[i].startswith(b'@@ '):i+=1;continue
            m=re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',section[i]);oldstart=max(0,int(m[1])-1)
            output.extend(old[pos:oldstart]);pos=oldstart;oc=nc=0;i+=1
            while i<len(section) and not section[i].startswith(b'@@ '):
                line=section[i]
                if line[:1]==b' ':assert old[pos]==line[1:];output.append(line[1:]);pos+=1;oc+=1;nc+=1
                elif line[:1]==b'-':assert old[pos]==line[1:];pos+=1;oc+=1
                elif line[:1]==b'+':output.append(line[1:]);nc+=1
                else:raise AssertionError(repr(line))
                i+=1
            assert oc==int(m[2] or 1) and nc==int(m[4] or 1)
        output.extend(old[pos:]);actual=(C/rel).read_bytes();assert b''.join(output)==actual
        index=next(s for s in section if s.startswith(b'index ')).split()[1].split(b'..')
        assert blob(actual).startswith(index[1].decode())
        if not isnew:assert blob(b''.join(old)).startswith(index[0].decode())
    return paths

def streams(d,stem,row):
    assert row.get('error') is None and row.get('signal') is None
    for ext,key in [('stdout','stdoutSha256'),('stderr','stderrSha256')]:assert sha((d/(stem+'.'+ext)).read_bytes())==row[key]

def audit():
    seal=load(E/'source-seal.json');paths=[x['path'] for x in seal['source']]
    assert sorted(reconstruct(E/'source-only.diff',B,A))==sorted(paths)
    test='podcast/tools/check-card-source-alignment.test.mjs'
    assert reconstruct(E/'native-test-only.diff',SEED,C)==[test]
    native=reconstruct(E/'native-full.diff',SEED,C);assert len(native)==52
    assert set(native)=={test}|{x['path'] for x in seal['author_originals']}
    assert reconstruct(E/'author/test-only.diff',SEED,C)==[test]
    assert len(seal['author_originals'])==51 and sum(x['bytes'] for x in seal['author_originals'])==96844
    for x in seal['author_originals']:
        b=checked(C/x['path'],x);assert blob(b)==x['git_blob']==x['native_after']
    old=(R3/test).read_bytes();new=(C/test).read_bytes();assert old==git(C,'show',SEED+':'+test)
    start="test('ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限'".encode()
    end="\ntest('ordinary verify：malformed palette tRNS is terminal".encode()
    a=old.index(start);b=old.index(end,a);c=new.index(start);d=new.index(end,c)
    assert a==c and old[:a]==new[:c] and old[b:]==new[d:]
    assert sha(old[:a])==seal['outsidePrefixSha256'] and sha(old[b:])==seal['outsideSuffixSha256']
    assert sha(old[a:b])==seal['callbackBeforeSha256'] and sha(new[c:d])==seal['callbackAfterSha256']
    for rel in paths:
        if rel!=test:assert (C/rel).read_bytes()==(R3/rel).read_bytes()==git(C,'show',SEED+':'+rel)
    suite=load(E/'controller-direct-suite.json');out=(E/'controller-direct-suite.stdout').read_bytes()
    assert suite['exit']==0 and suite['node_version']=='v24.13.1'
    assert len(out)==16376 and sha(out)==suite['stdout_sha256']=='4005fc6b7dbda6da2831d44059d6e89a40017f0709093f91bd0a4646bc8b311f'
    assert sha((E/'controller-direct-suite.stderr').read_bytes())==suite['stderr_sha256']
    assert suite['source_before']==suite['source_after']=={x['path']:x['sha256'] for x in seal['source']}
    text=out.decode()
    for marker in ['ℹ tests 169','ℹ pass 169','ℹ fail 0','ℹ skipped 0','ℹ cancelled 0','Pillow capability: available (10.2.0)','Observed current route: rgba_pixels; prior route: ffmpeg_rgba_pixels']:
        assert marker in text
    assert '✔ ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限' in text
    for row in load(E/'controller-capabilities.json')['rows']:
        assert row['exit']==0;streams(E,row['name'],row)
    pillow=load(E/'python-path-pillow-capability.json');assert pillow['exit']==0
    assert '10.2.0' in (E/'python-path-pillow-capability.stdout').read_text()
    for run in load(E/'controller-observations-run.json')['runs']:
        assert run['exit']==0;streams(E,run['name'],run)
    rows=load(E/'diagnostic-results.json')['rows'];assert len(rows)==13
    observations=[]
    for row in rows:
        d0=E/row['id']
        if row['kind']=='direct-helper':
            child=load(d0/'decode.json');assert child['exit']==row['expectedExit'];streams(d0,'decode',child)
            assert row['expectedCode'] in (d0/'decode.stderr').read_text()
        else:
            assert row['cli']['exit']==1;streams(d0,'cli',row['cli'])
            pre=(d0/'receipt-before.json').read_bytes();post=(d0/'receipt-after.json').read_bytes()
            assert pre==post and sha(pre)==row['receiptBeforeSha256']==row['receiptAfterSha256']
        observations.append({'id':row['id'],'exit':row.get('exit',row.get('cli',{}).get('exit')),'receiptExact':None if row['kind']=='direct-helper' else True})
    for name,needle in [('F1-ordinary','跨解碼方式只允許 current portable supported-static PNG'),('F1-scope','跨解碼方式只允許 current portable supported-static PNG'),('F2-ordinary','canonical'),('F3-ordinary','tRNS exceeds PLTE entries')]:assert needle in (E/name/'cli.stderr').read_text()
    positives=[]
    for sub,index,prior,rawhex,pairs in [
        ('controller-supported-corrected-fixture','controller-cli-oracles.json','legacy-prior.json','285a8c00c83c14ff1ea046ffdcc81eff',8),
        ('controller-legacy-corrected-fixture','controller-legacy-positive-results.json','receipt-before.json','285a8cffc83c14ff1ea046ffdcc81eff',2),
    ]:
        group=E/sub;rs=load(group/index)['rows'];assert len(rs)==2
        raw=bytes.fromhex(rawhex);fs=list(group.rglob('*ffmpeg.rgba'));assert len(fs)==pairs
        for f in fs:assert f.read_bytes()==f.with_name(f.name.replace('ffmpeg.rgba','pillow.rgba')).read_bytes()==raw
        for row in rs:
            d0=group/row['id'];assert row['cli']['exit']==0;streams(d0,'cli',row['cli'])
            pre=(d0/prior).read_bytes();post=(d0/'receipt-after.json').read_bytes()
            assert sha(pre)==row['receiptBeforeSha256'] and sha(post)==row['receiptAfterSha256']
            scope='scope' in row['id'];a=json.loads(pre);b=json.loads(post)
            if pairs==2:
                for receipt in [a,b]:assert next(x for x in receipt['cards'] if x['rel']=='cards/cover.png')['method']=='ffmpeg_rgba_pixels'
            if not scope:assert pre==post
            else:
                assert len(a['cards'])==4 and len(b['cards'])==6 and b['audit_history'][:-1]==a['audit_history']
                assert b['render_fingerprint']==a['render_fingerprint']
                for k,v in a['card_roles'].items():assert b['card_roles'][k]==v
                for k,v in a['template_hashes'].items():assert b['template_hashes'][k]==v
                for k,v in a['source_hashes'].items():
                    if k!='deliverables.json':assert b['source_hashes'][k]==v
                current={x['rel']:x for x in b['cards']}
                for card in a['cards']:
                    now=current[card['rel']]
                    for k in ['rel','hash','size','raw_length']:assert card[k]==now[k]
                    if pairs==8:assert card['method']=='ffmpeg_rgba_pixels' and now['method']=='rgba_pixels'
                    else:assert card['method']==now['method']
                probe=row.get('reviewProbe',row.get('probe'));assert probe['exit']==2;streams(d0,'review-probe' if pairs==8 else 'probe',probe)
            positives.append({'id':row['id'],'exit':0,'ordinaryReceiptExact':not scope,'scope4to6ProtectedExact':scope})
    # Fresh F1 uses the original opaque RGBA oracle, not the alpha0 baseline.
    for name in ['F1-ordinary','F1-scope']:
        d0=E/name;raw=bytes.fromhex('285a8cffc83c14ff1ea046ffdcc81eff')
        assert (d0/'ffmpeg.rgba').read_bytes()==(d0/'pillow.rgba').read_bytes()==raw
    author=[]
    for f in sorted((E/'author/raw').glob('*.exit')):
        stem=f.name[:-5];code=int(f.read_text());text=(f.parent/(stem+'.stdout')).read_text()
        author.append({'name':stem,'exit':code,'counts':{k:re.findall(r'(?:#|ℹ) '+k+r' (\d+)',text)[-1:] for k in ['tests','pass','fail','skipped']}})
    return {'state':'READ_ONLY_EVIDENCE_AUDIT_PASS','complete4FromAcceptedBaseExact':True,'native52PostimagesExact':True,
        'threeOtherSourcesExact':True,'outsideT1CallbackExact':True,'author51ExactBytes':96844,
        'controllerSuite':suite,'original13':observations,'fourPositives':positives,'knownRawOraclePairs':12,
        'authorChronology':author,'freshProductTests':0,'freshProductConsumers':0,'countsNotSummedAsUnique':True}

mode=sys.argv[1]
if mode in ['before','after']:
    state=snapshot();p=O/'source-before-after-pins.json'
    if mode=='before':assert not p.exists();doc={}
    else:
        doc=load(p);assert doc['before']['checks']==state
    doc[mode]={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'checks':state}
    write(p.name,doc);print(mode.upper()+': four pins, all422 artifacts, R3 originals, root preimages and local prompt/preflight verified')
elif mode=='audit':write('audit.json',audit());print('PASS: read-only evidence audit; no product executions')
elif mode=='seal':
    doc=load(O/'source-before-after-pins.json');assert snapshot()==doc['before']['checks']==doc['after']['checks']
    summary=load(O/'summary.json');assert summary['sourcePins']==doc['after']['checks']['source']
    assert summary['verdict']=='SOURCE_PIXEL_DECODER_ACCEPTED' and not summary['rootSourceAdoptedHere']
    files=[{**pin(p),'path':str(p.relative_to(O))} for p in sorted(O.rglob('*')) if p.is_file() and p.name!='evidence-manifest.json']
    write('evidence-manifest.json',{'schema':'c11-r4-pi-source-review/v1','verdict':'SOURCE_PIXEL_DECODER_ACCEPTED','fourSourcePins':doc['after']['checks']['source'],
        'inputManifestSha256':doc['after']['checks']['r4Manifest']['sha256'],'inputArtifactsVerified':422,'inputBytes':1355831,
        'sourceAndOriginalsUnchanged':True,'files':files,'localFileCount':len(files),'fileSetSha256':digest_rows(files),'selfExcluded':True})
