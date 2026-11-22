import pathlib,json,hashlib
O=pathlib.Path(__file__).parent;C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024');A=C/'podcast/review/system-completion-2026-10-24/C04-C05'
s=(A/'drivers.mjs').read_text().replace("const C='/workspace/jcv-podcast'",'const C='+json.dumps(str(C)))
s=s.replace("path.join(import.meta.dirname,'reference/C04-C05-event-runtime-first-pi-review/drivers.mjs')",json.dumps(str(A/'reference/C04-C05-event-runtime-first-pi-review/drivers.mjs')))
s=s.replace("async function run(name,fn){","async function run(name,fn){if(name==='B3-normal-materials-market-branch'){console.log(JSON.stringify({name,status:'SEPARATE_WITNESS',reason:'normal-chain.mjs supplies true offline transport and complete builder/writing chain'}));return;}")
old="const result=project(opts);const identities=result.source_receipts.map(r=>r.role+'\\0'+r.path);assert.equal(new Set(identities).size,identities.length,'Duplicate nested source identity retained');return result.source_receipts"
assert old in s;s=s.replace(old,"return rejection(()=>project(opts))")
(O/'r1-matrix.mjs').write_text(s)
prefix=(A/'reference/C04-C05-event-runtime-first-pi-review/drivers.mjs').read_text().split('\ntry {')[0].replace('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023',str(C))
prefix+='\nexport {fixture,callerFixture,basic,put,get,receipt,sha,cleanups,build,materials,write,read,project,writeBrief,check,context,temp};\n'
(O/'fixtures.mjs').write_text(prefix)
(O/'dependencies.mjs').write_bytes((A/'reference/C04-C05-event-runtime-R1-pi-review/dependencies.mjs').read_bytes())
(O/'witness-generation.json').write_text(json.dumps({'source':str(A/'drivers.mjs'),'source_sha256':hashlib.sha256((A/'drivers.mjs').read_bytes()).hexdigest(),'changes':['R2 absolute source/reference paths only','B3 normal branch replaced by separate stronger true offline normal-chain witness','B5 duplicate harness now requires rejection, preserving original negative intent'],'no_candidate_or_author_mutation':True},indent=2)+'\n')
