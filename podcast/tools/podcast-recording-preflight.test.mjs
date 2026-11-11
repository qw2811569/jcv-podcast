import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { inspectRecordingPreflight, targetAirDate } from './podcast-recording-preflight.mjs'
import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'
import { classifyLaneResult } from './lib/production-notify.mjs'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recording-preflight-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, 'episode-registry.json'), JSON.stringify({ episodes: {
    ep58: { episode: 58, air_date: '2026-09-25', slot_type: 'fri' },
    ep59: { episode: 59, air_date: '2026-09-30', slot_type: 'wed' },
    ep60: { episode: 60, air_date: '2026-10-02', slot_type: 'fri' },
  } }))
  fs.mkdirSync(path.join(dir, 'ep58'))
  fs.writeFileSync(path.join(dir, 'ep58', 'event-forward-register.json'), JSON.stringify({ events: [
    { event_id: 'sep-revenue', date: '2026-10-10' }, { event_id: 'reopen', date: '2026-09-29' },
  ] }))
  return dir
}

const thursdayNight = new Date('2026-10-01T12:00:00Z') // 台北 10/01（四）20:00
const big = 50 * 1024 ** 3

test('前一晚就問本人持倉：週四晚上看週五那集', (t) => {
  const dir = fixture(t)
  const result = inspectRecordingPreflight({ podcastDir: dir, now: thursdayNight, freeBytes: big })
  assert.equal(result.status, 'OWNER_INPUT_REQUIRED')
  assert.equal(result.episode, 'ep60')
  assert.match(result.owner_asks[0], /2026-09-30 上一集之後到現在有沒有新的買賣/u)
  assert.ok(result.notes.some((note) => note.includes('sep-revenue（2026-10-10）')))
  assert.ok(!result.notes.some((note) => note.includes('reopen')))
})

test('持倉檔已在就 READY；週一 NOT_DUE', (t) => {
  const dir = fixture(t)
  fs.mkdirSync(path.join(dir, 'ep60'))
  fs.writeFileSync(path.join(dir, 'ep60', 'holdings-source.md'), '# EP60 持倉\n')
  assert.equal(inspectRecordingPreflight({ podcastDir: dir, now: thursdayNight, freeBytes: big }).status, 'OWNER_INPUT_REQUIRED', '只有標題的空檔不算確認')
  fs.writeFileSync(path.join(dir, 'ep60', 'holdings-source.md'), '# EP60 持倉\n本人 10/01 回覆：九月三十日之後沒有新的買賣。\n')
  assert.equal(inspectRecordingPreflight({ podcastDir: dir, now: thursdayNight, freeBytes: big }).status, 'READY')
  assert.equal(targetAirDate(new Date('2026-10-05T02:00:00Z')), null) // 台北週一上午
  assert.equal(targetAirDate(new Date('2026-10-06T12:00:00Z')), '2026-10-07') // 台北週二晚上看週三
})

test('registry 還沒有下一集：用最大集數＋1 當預計集數', (t) => {
  const dir = fixture(t)
  const result = inspectRecordingPreflight({ podcastDir: dir, now: new Date('2026-10-06T12:00:00Z'), freeBytes: big })
  assert.equal(result.episode, 'ep61')
  assert.equal(result.planned_episode, true)
  assert.match(result.owner_asks[0], /ep61（2026-10-07）/u)
})

test('磁碟不足 5 GiB 是 Code 要先處理的卡點', (t) => {
  const dir = fixture(t)
  fs.mkdirSync(path.join(dir, 'ep60'))
  fs.writeFileSync(path.join(dir, 'ep60', 'holdings-source.md'), '# EP60 持倉\n本人 10/01 回覆：九月三十日之後沒有新的買賣。\n')
  const result = inspectRecordingPreflight({ podcastDir: dir, now: thursdayNight, freeBytes: 3 * 1024 ** 3 })
  assert.equal(result.status, 'CODE_ACTION_REQUIRED')
  assert.match(result.code_issues[0], /低於 5 GiB/u)
})

test('通知分類：本人要回答的歸本人，READY 不通知', () => {
  const owner = classifyLaneResult('preflight', { status: 'OWNER_INPUT_REQUIRED', episode: 'ep60', owner_asks: ['持倉確認'] })
  assert.equal(owner.owner, '本人（錄前確認）')
  assert.deepEqual(owner.missing, ['持倉確認'])
  assert.equal(classifyLaneResult('preflight', { status: 'READY' }), null)
})

test('上一個週五的事件預告檔壞掉要報 Code，不能靜默略過', (t) => {
  const dir = fixture(t)
  fs.writeFileSync(path.join(dir, 'ep58', 'event-forward-register.json'), '{ broken')
  fs.mkdirSync(path.join(dir, 'ep60'))
  fs.writeFileSync(path.join(dir, 'ep60', 'holdings-source.md'), '# EP60 持倉\n本人 10/01 回覆：九月三十日之後沒有新的買賣。\n')
  const result = inspectRecordingPreflight({ podcastDir: dir, now: thursdayNight, freeBytes: big })
  assert.equal(result.status, 'CODE_ACTION_REQUIRED')
  assert.match(result.code_issues.join('\n'), /event-forward-register\.json 讀不到/u)
})

function appMode(dir) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-app-'));
  fs.writeFileSync(path.join(root, '.podcast-local.json'), JSON.stringify({recordingNotionWriter:'claude-app'}));
  fs.renameSync(dir, path.join(root, 'podcast'));
  return root;
}
test('app missing owner receipt stays UNKNOWN and asks the existing holdings question', t => {
  const root = appMode(fixture(t)); t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'podcast');
  fs.unlinkSync(path.join(dir,'ep58/event-forward-register.json'));
  const result = inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big});
  assert.equal(result.status,'OWNER_INPUT_REQUIRED');
  assert.equal(result.owner_asks.length,1);
  assert.match(result.owner_asks[0],/ep60（2026-10-02）持倉確認/u);
  assert.equal(result.app.owner_dependency,'UNKNOWN');
  assert.ok(result.code_issues.some(x=>x.includes('UNKNOWN')));
  assert.ok(!result.code_issues.some(x=>x.includes('下午事件開獎會卡住')));
});
test('app confirmed and missing owner dependencies require source binding and keep correct notification owner', t => {
  const root = appMode(fixture(t)); t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'podcast');
  const evidence = path.join(dir,'app-owner.json');
  const value = {schema:'recording-owner-dependency/v1',episode:'ep60',air_date:'2026-10-02',status:'MISSING',question:'請確認尚未回答的新交易日期'};
  const source = path.join(dir,'owner-original.txt'); fs.writeFileSync(source,'Synthetic offline owner dependency original');
  value.source={path:source,sha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex')};
  fs.writeFileSync(evidence,JSON.stringify(value));
  fs.writeFileSync(path.join(root,'.podcast-local.json'),JSON.stringify({recordingNotionWriter:'claude-app',recordingPreflight:{ownerDependencyPath:evidence}}));
  const missing = inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big});
  assert.equal(missing.status,'OWNER_INPUT_REQUIRED');
  assert.deepEqual(missing.owner_asks,[value.question]);
  value.status='CONFIRMED'; delete value.question; fs.writeFileSync(evidence,JSON.stringify(value));
  const confirmed=inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big});
  assert.deepEqual(confirmed.owner_asks,[]);
  assert.equal(confirmed.app.owner_dependency,'CONFIRMED');
  value.episode='ep59'; fs.writeFileSync(evidence,JSON.stringify(value));
  const wrong=inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big});
  assert.equal(wrong.app.owner_dependency,'UNKNOWN');
  assert.equal(wrong.owner_asks.length,1);
  assert.match(wrong.notes.join('\n'),/ownerDependencyPath.*config 指別集已忽略/u);
});

test('real candidate delivery remains candidate-only; drift, newer revision and source mismatch never become owner asks', async t => {
  const root=appMode(fixture(t)); t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'podcast'), received=path.join(root,'received'), candidateRoot=path.join(root,'candidates');
  fs.mkdirSync(received); fs.mkdirSync(candidateRoot);
  const originals={'broadcast-script.md':'# Synthetic EP60 offline script\nNo market data.','title-and-description.md':'# Synthetic EP60 title\nOffline fixture.','candidate-review.md':'Synthetic self-review, not a real approval.'};
  const files=Object.entries(originals).map(([name,text])=>{
    const file=path.join(received,name); fs.writeFileSync(file,text);
    return {name,path:file,bytes:Buffer.byteLength(text),sha256:crypto.createHash('sha256').update(text).digest('hex'),driveId:'synthetic_'+name.replaceAll('.','_')};
  });
  const receipt={episode:'ep60',revision:1,complete:true,files}, receiptPath=path.join(received,'receipt.json');
  fs.writeFileSync(receiptPath,JSON.stringify(receipt));
  await deliverDriveCandidate({receipt,receiptPath,selection:{episode:'ep60',selection_reason:'LATEST_COMPLETE',selected_revision:1,latest_complete_revision:1,latest_seen_revision:1,revisions:[{revision:1,complete:true,receipt:receiptPath}]},
    episode:'ep60',revision:1,podcastDir:dir,candidateRoot,readIdentity:async()=>({episode:'ep60',entry:{status:'in_production',air_date:'2026-10-02'}})});
  const statePath=path.join(candidateRoot,'ep60/r1/delivery-state.json');
  const ownerSource=path.join(root,'owner.txt');fs.writeFileSync(ownerSource,'Synthetic confirmed no new trades.');
  const ownerReceipt=path.join(root,'owner.json');fs.writeFileSync(ownerReceipt,JSON.stringify({schema:'recording-owner-dependency/v1',episode:'ep60',air_date:'2026-10-02',status:'CONFIRMED',source:{path:ownerSource,sha256:crypto.createHash('sha256').update(fs.readFileSync(ownerSource)).digest('hex')}}));
  fs.writeFileSync(path.join(root,'.podcast-local.json'),JSON.stringify({recordingNotionWriter:'claude-app',recordingPreflight:{candidateStatePath:statePath,ownerDependencyPath:ownerReceipt}}));
  const inspect=()=>inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big});
  const result=inspect();
  assert.equal(result.app.candidate,'CANDIDATE_ONLY');assert.equal(result.app.canonical,'NOT_ADOPTED');
  assert.equal(result.app.canonical_gate,'NOT_RUN');assert.deepEqual(result.owner_asks,[]);assert.equal(result.status,'CODE_ACTION_REQUIRED');
  const stateBytes=fs.readFileSync(statePath);
  fs.writeFileSync(path.join(candidateRoot,'ep60/r1/broadcast-script.md'),'changed');
  assert.equal(inspect().app.candidate,'UNKNOWN');assert.ok(fs.readFileSync(statePath).equals(stateBytes),'inspection never changes receipts');
  fs.writeFileSync(path.join(candidateRoot,'ep60/r1/broadcast-script.md'),originals['broadcast-script.md']);
  fs.mkdirSync(path.join(candidateRoot,'ep60/r2'));fs.writeFileSync(path.join(candidateRoot,'ep60/r2/delivery-state.json'),JSON.stringify({status:'DELIVERED'}));
  assert.equal(inspect().app.candidate,'STALE_CANDIDATE','older candidate receipt cannot stand in for current revision');
  fs.writeFileSync(ownerSource,'source drift');
  assert.equal(inspect().app.owner_dependency,'UNKNOWN');assert.deepEqual(inspect().owner_asks,[]);
});

test('writer config read failure preserves the complete legacy preflight', t => {
  const root = appMode(fixture(t)); t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const dir = path.join(root, 'podcast');
  fs.writeFileSync(path.join(root, '.podcast-local.json'), '{broken');
  fs.unlinkSync(path.join(dir, 'ep58/event-forward-register.json'));
  const result = inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:1});
  assert.equal(result.writer, 'legacy');
  assert.equal(result.status, 'OWNER_INPUT_REQUIRED');
  assert.equal(result.owner_asks.length, 1);
  assert.ok(result.code_issues.some(x => x.includes('event-forward-register.json')));
  assert.ok(result.code_issues.some(x => x.includes('低於 5 GiB')));
});

function ownerFixture(t) {
  const root = appMode(fixture(t)); t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root, 'podcast'), file = path.join(dir, 'owner.json'), source = path.join(dir, 'owner.txt');
  fs.writeFileSync(source, 'Synthetic original, not an owner approval.');
  const receipt = {schema:'recording-owner-dependency/v1',episode:'ep60',air_date:'2026-10-02',status:'MISSING',question:'Synthetic question',
    source:{path:source,sha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex')}};
  const save = () => fs.writeFileSync(file, JSON.stringify(receipt)); save();
  fs.writeFileSync(path.join(root, '.podcast-local.json'), JSON.stringify({recordingNotionWriter:'claude-app',recordingPreflight:{ownerDependencyPath:file}}));
  return {root,dir,file,source,receipt,save,inspect:() => inspectRecordingPreflight({podcastDir:dir,now:thursdayNight,freeBytes:big})};
}

test('owner receipt symlink escaping the approved root is rejected', t => {
  const f = ownerFixture(t), outside = path.join(f.root, 'outside.json');
  fs.renameSync(f.file, outside); fs.symlinkSync(outside, f.file);
  assert.equal(f.inspect().app.owner_dependency, 'UNKNOWN');
  assert.deepEqual(f.inspect().owner_asks, []);
});

test('owner original larger than 1MiB is rejected even with matching SHA', t => {
  const f = ownerFixture(t); fs.writeFileSync(f.source, Buffer.alloc(1024 * 1024 + 1, 'x'));
  f.receipt.source.sha256 = crypto.createHash('sha256').update(fs.readFileSync(f.source)).digest('hex'); f.save();
  assert.equal(f.inspect().app.owner_dependency, 'UNKNOWN');
  assert.deepEqual(f.inspect().owner_asks, []);
});

test('MISSING with an empty question stays UNKNOWN and never asks owner', t => {
  const f = ownerFixture(t); f.receipt.question = ' \n '; f.save();
  assert.equal(f.inspect().app.owner_dependency, 'UNKNOWN');
  assert.deepEqual(f.inspect().owner_asks, []);
});

test('symlink ancestor resolving within approved root is accepted', t => {
  const f = ownerFixture(t), alias = path.join(f.root, 'podcast-alias'); fs.symlinkSync(f.dir, alias);
  fs.writeFileSync(path.join(f.root, '.podcast-local.json'), JSON.stringify({recordingNotionWriter:'claude-app',recordingPreflight:{ownerDependencyPath:path.join(alias,'owner.json')}}));
  assert.equal(f.inspect().app.owner_dependency, 'MISSING');
  assert.deepEqual(f.inspect().owner_asks, ['Synthetic question']);
});
