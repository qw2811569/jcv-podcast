import pathlib,json,hashlib,difflib
O=pathlib.Path(__file__).parent;R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R4')
old='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024';new='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024'
orig='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3/reference/first-review-fixture-driver.mjs';dest=str(R/'reference/first-review-fixture-driver.mjs')
rows=[]
for name in ['fixtures.mjs','r1-matrix.mjs','normal-chain.mjs','consumer-probes.mjs','friday-compatibility.mjs','positive-boundaries-complete-fixture.mjs']:
 s=(R/('reference/r3-pi-'+name)).read_text();t=s.replace(orig,dest).replace(old,new);assert t.replace(dest,orig).replace(new,old)==s
 (O/name).write_text(t)
 rows.append({'reference':'reference/r3-pi-'+name,'working':name,'before_sha256':hashlib.sha256(s.encode()).hexdigest(),'after_sha256':hashlib.sha256(t.encode()).hexdigest(),'reversible':True,'diff':''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='reference/'+name,tofile='own/'+name))})
(O/'harness-transformations.json').write_text(json.dumps({'changes':'Only unique source root and immutable first-review fixture-driver absolute path; no assertions, expected values, case selection or body changes','files':rows},ensure_ascii=False,indent=2)+'\n')
(O/'dependencies.mjs').write_bytes((R/'dependencies.mjs').read_bytes())
(O/'scratch').mkdir(exist_ok=True)
print('Six working copies generated; all path-only transforms reversible.')
