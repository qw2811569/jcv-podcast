import pathlib,json,hashlib,difflib
O=pathlib.Path(__file__).parent;R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3');F=R/'reference/r2-pi'
old='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024';new='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024'
original=old+'/podcast/review/system-completion-2026-10-24/C04-C05/reference/C04-C05-event-runtime-first-pi-review/drivers.mjs'
rows=[]
for name in ['fixtures.mjs','r1-matrix.mjs','normal-chain.mjs','consumer-probes.mjs']:
 s=(F/name).read_text();t=s.replace(original,str(R/'reference/first-review-fixture-driver.mjs')).replace(old,new)
 (O/name).write_text(t)
 rows.append({'path':name,'reference_sha256':hashlib.sha256(s.encode()).hexdigest(),'generated_sha256':hashlib.sha256(t.encode()).hexdigest(),'diff':''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='immutable-reference/'+name,tofile='own/'+name)),'transform_reversible':t.replace(str(R/'reference/first-review-fixture-driver.mjs'),original).replace(new,old)==s})
assert all(r['transform_reversible']for r in rows)
(O/'dependencies.mjs').write_bytes((F/'dependencies.mjs').read_bytes())
(O/'witness-diffs.json').write_text(json.dumps({'changes':'absolute source/import/fixture-driver location only; no assertions, expectations or cases changed','drivers':rows},ensure_ascii=False,indent=2)+'\n')
(O/'tmp').mkdir(exist_ok=True)
