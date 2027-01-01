import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawn, spawnSync } from 'node:child_process'
import { classifyLaneResult, renderNotification, notifyLaneResult, notifyReported, tickExitCode, macosTransport } from './production-notify.mjs'
import { runLockedTick } from '../run-podcast-production-tick.mjs'

test('錄前本人待答不被當成圖卡卡關', () => {
  const event = classifyLaneResult('preflight', { episode: 'ep63', status: 'OWNER_INPUT_REQUIRED', owner_asks: ['請確認截點'] })
  const message = renderNotification(event)
  assert.match(message.title, /錄前本人待答/u)
  assert.doesNotMatch(message.title, /圖卡/u)
  assert.match(message.body, /本人（錄前確認）/u)
})

test('錄前工程問題不被當成圖卡卡關', () => {
  const event = classifyLaneResult('preflight', { episode: 'ep63', status: 'CODE_ACTION_REQUIRED', code_issues: ['缺來源'] })
  assert.match(renderNotification(event).title, /錄前工程待修/u)
})

test('備援失敗保留截止線分類，不宣稱可錄', () => {
  const event = classifyLaneResult('deadline', { episode: 'ep63', status: 'FALLBACK_FAILED', reason: 'timeout' })
  const message = renderNotification(event)
  assert.match(message.title, /錄音截止/u)
  assert.doesNotMatch(message.title, /圖卡|可錄稿已交/u)
})

test('未知lane不預設圖卡，也不冒完成', () => {
  const message = renderNotification({ lane: 'unrecognized-lane', episode: null, status: 'FAILED', kind: 'blocked', owner: 'Code', missing: [], next: '查原件' })
  assert.match(message.title, /未知流程/u)
  assert.doesNotMatch(message.title, /圖卡|完成/u)
})

test('既有圖卡與研究主線標題不回歸', () => {
  for (const [lane, label] of [['cards', '圖卡'], ['mainline', '研究主線'], ['calendar', '官方休市表']]) {
    const message = renderNotification({ lane, episode: 'ep63', status: 'FAILED', kind: 'blocked', owner: 'Code', missing: [], next: '查原件' })
    assert.match(message.title, new RegExp(label, 'u'))
  }
})

for (const status of ['FALLBACK_DRAFT_WRITTEN', 'FALLBACK_GROUP_ALIVE', 'FALLBACK_ATTEMPTS_EXHAUSTED',
  'FALLBACK_INPUT_UNAVAILABLE', 'FALLBACK_CHECKER_ERROR', 'FALLBACK_CHECK_FAILED']) {
  test(`deadline ${status}不誤標已可錄`, () => {
    const event = classifyLaneResult('deadline', { episode: 'ep63', status, draft: 'ep63/fallback/draft.md' })
    const message = renderNotification(event)
    assert.match(message.title, /錄音截止/u)
    assert.doesNotMatch(message.title, /圖卡|可錄/u)
    assert.doesNotMatch(event.owner, /可錄/u)
    assert.doesNotMatch(message.body, /交本人錄|本人今晚可以直接念/u)
    assert.notEqual(event.kind, 'done')
    if (['FALLBACK_DRAFT_WRITTEN', 'FALLBACK_CHECK_FAILED'].includes(status)) {
      assert.match(message.body, /未雙審/u)
      assert.match(message.body, /不得直接錄音/u)
    }
  })
}

test('ops停擺與mainline-startup不改為其他lane', () => {
  const ops = classifyLaneResult('ops', { status: 'TICK_LOCK_HOLDER_DEAD' })
  assert.match(renderNotification(ops).title, /製作排程停擺/u)
  const startup = classifyLaneResult('mainline-startup', { status: 'WRITER_STARTUP_FAILED', error: 'import failed' })
  assert.match(renderNotification(startup).title, /研究主線/u)
})

test('僅改標題不改event signature或重送fake transport', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notify-lane-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const result = { episode: 'ep63', status: 'OWNER_INPUT_REQUIRED', owner_asks: ['請確認截點'] }
  const event = classifyLaneResult('preflight', result)
  // notifyLaneResult的signature由event而非rendered title生成。
  const calls = []
  const transport = async message => { calls.push(message); return { outcome: 'sent', channel: 'fake' } }
  await notifyLaneResult({ podcastDir: root, lane: 'preflight', result, transport, secondaries: [] })
  const stateFile = path.join(root, 'data/production-notify/state.json')
  const before = fs.readFileSync(stateFile, 'utf8')
  const state = JSON.parse(before)
  state['preflight:ep63'].title = '韭菜之聲｜EP63 圖卡卡關'
  fs.writeFileSync(stateFile, JSON.stringify(state))
  const second = await notifyLaneResult({ podcastDir: root, lane: 'preflight', result, transport, secondaries: [] })
  assert.equal(second.action, 'deduped')
  assert.equal(calls.length, 1)
  assert.match(calls[0].title, /本人待答/u)
  assert.deepEqual(classifyLaneResult('preflight', result), event)
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8'))['preflight:ep63'].signature,
    JSON.parse(before)['preflight:ep63'].signature)
})

// Synthetic offline transport; each job is a real process sharing the same root.
function notifyProcess(root, lane, outcome = 'sent') {
  const source = `import fs from 'node:fs';
import { notifyLaneResult, settleSecondaries } from ${JSON.stringify(new URL('./production-notify.mjs', import.meta.url).href)};
const [root, lane, outcome] = process.argv.slice(1);
const fake = channel => async () => {
  fs.appendFileSync(root + '/calls.jsonl', JSON.stringify({lane, channel, outcome}) + '\\n');
  if (channel === 'fake-primary') {
    const pending = JSON.parse(fs.readFileSync(root + '/data/production-notify/state.json'))[lane + ':ep69'];
    if (pending.outcome !== 'pending') throw Error('SEND_WITHOUT_PENDING_RECEIPT');
  }
  if (outcome === 'crash') process.exit(7);
  await new Promise(r => setTimeout(r, 100));
  return {outcome, channel, error: outcome === 'failed' ? 'HTTP_502_OK_false' : 'TIMEOUT'};
};
const result = await notifyLaneResult({podcastDir: root, lane,
  result: lane === 'cards' ? {episode:'ep69',status:'CARDS_VERIFIED'} : {episode: 'ep69', status: 'OWNER_INPUT_REQUIRED', owner_asks: ['synthetic question']},
  transport: fake('fake-primary'), secondaries: [{channel:'fake-secondary',transport:fake('fake-secondary')}]});
await settleSecondaries(); console.log(JSON.stringify(result));`;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', source, root, lane, outcome], {stdio:['ignore','pipe','pipe']});
    let out = '', err = '';
    child.stdout.on('data', c => {out += c}); child.stderr.on('data', c => {err += c});
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(JSON.parse(out)) : reject(Error(`child ${code}: ${err}`)));
  });
}
const callsAt = root => fs.readFileSync(path.join(root, 'calls.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
function processRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notify-process-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  return root;
}
test('two processes: same signature sends exactly once per fake channel', async t => {
  const root = processRoot(t);
  await Promise.all([notifyProcess(root, 'preflight'), notifyProcess(root, 'preflight')]);
  assert.equal(callsAt(root).length, 2);
  const record = JSON.parse(fs.readFileSync(path.join(root,'data/production-notify/state.json')))['preflight:ep69'];
  assert.equal(record.outcome, 'sent');
  assert.equal(record.semantics, 'transport_accepted_not_read');
});
test('two processes: rejected attempt retries, unknown attempt is held', async t => {
  for (const outcome of ['failed', 'unknown']) {
    const root = processRoot(t);
    await notifyProcess(root, 'preflight', outcome);
    await Promise.all([notifyProcess(root, 'preflight'), notifyProcess(root, 'preflight')]);
    assert.equal(callsAt(root).length, outcome === 'failed' ? 4 : 2);
    const record = JSON.parse(fs.readFileSync(path.join(root,'data/production-notify/state.json')))['preflight:ep69'];
    assert.equal(record.outcome, outcome === 'failed' ? 'sent' : 'unknown');
  }
});

test('two processes: different lanes preserve both primary state entries', async t => {
  const root=processRoot(t);
  await Promise.all([notifyProcess(root,'preflight'),notifyProcess(root,'cards')]);
  const state=JSON.parse(fs.readFileSync(path.join(root,'data/production-notify/state.json')));
  assert.deepEqual(Object.keys(state).sort(),['cards:ep69','preflight:ep69']);
  assert.equal(callsAt(root).length,4);
});
test('unknown and pending receipts never count as reported; accepted never means read', () => {
  for (const outcome of ['unknown','pending','failed']) {
    assert.equal(notifyReported({action:'deduped',outcome}),false);
    assert.equal(notifyReported({action:'notified',outcome}),false);
    assert.equal(notifyReported({action:'send_unknown',outcome}),false);
  }
  assert.equal(notifyReported({action:'deduped',outcome:'sent'}),true);
});

test('sender dies during transport: pending receipt and lock survive; next process cannot blindly resend', async t => {
  const root=processRoot(t);
  await assert.rejects(notifyProcess(root,'preflight','crash'),/child 7/);
  const read=()=>JSON.parse(fs.readFileSync(path.join(root,'data/production-notify/state.json')))['preflight:ep69'];
  assert.equal(read().outcome,'pending');assert.equal(read().semantics,'transport_result_unknown_not_read');
  const retry=await notifyProcess(root,'preflight');
  assert.equal(retry.action,'held'); assert.equal(retry.error,'NOTIFY_LOCK_BUSY');
  assert.equal(retry.alert_required,true);
  const repeat=await notifyProcess(root,'preflight');
  assert.equal(repeat.action,'held');assert.equal(repeat.alert_required,false);
  assert.equal(tickExitCode({preflight:{status:'OWNER_INPUT_REQUIRED'}},{preflight:notifyReported(retry)}),3);
  assert.equal(tickExitCode({preflight:{status:'OWNER_INPUT_REQUIRED'}},{preflight:notifyReported(repeat)}),4);
  assert.equal(callsAt(root).length,1);assert.equal(read().outcome,'pending');
});

test('legacy notification excludes code issues; app includes them', () => {
  const result={status:'OWNER_INPUT_REQUIRED',owner_asks:['question'],code_issues:['engineering']};
  assert.deepEqual(classifyLaneResult('preflight',result).missing,['question']);
  assert.deepEqual(classifyLaneResult('preflight',{...result,writer:'claude-app'}).missing,['question','engineering']);
});

test('ETIMEDOUT becomes held unknown: one generic alert per signature across processes', async t => {
  const root=processRoot(t), result={episode:'ep69',status:'OWNER_INPUT_REQUIRED',owner_asks:['synthetic question']};
  const transport=macosTransport({env:{},run:()=>({error:{code:'ETIMEDOUT'}})});
  const first=await notifyLaneResult({podcastDir:root,lane:'preflight',result,transport,secondaries:[]});
  assert.equal(first.action,'held');assert.equal(first.outcome,'unknown');assert.equal(first.alert_required,true);
  const repeats=await Promise.all([notifyProcess(root,'preflight'),notifyProcess(root,'preflight')]);
  assert.ok(repeats.every(r=>r.action==='held' && r.alert_required===false));
  assert.equal(fs.existsSync(path.join(root,'calls.jsonl')),true,'secondary may send once independently');
  assert.equal(tickExitCode({preflight:result},{preflight:notifyReported(first)}),3);
  assert.ok(repeats.every(r=>tickExitCode({preflight:result},{preflight:notifyReported(r)})===4));
  const changed=await notifyLaneResult({podcastDir:root,lane:'preflight',result:{...result,owner_asks:['new question']},transport,secondaries:[]});
  assert.equal(changed.alert_required,true,'changed signature gets its own alert');
});

test('real runLockedTick routes held through one alert then quiet blocked/done exits', async t => {
  for (const [lane,result,quiet] of [
    ['preflight',{episode:'ep69',status:'OWNER_INPUT_REQUIRED',owner_asks:['synthetic question']},4],
    ['delivery',{episode:'ep56',status:'DELIVERED'},0],
  ]) {
    const root=processRoot(t);let sends=0;
    const notify=args=>notifyLaneResult({...args,transport:async()=>{sends++;return {outcome:'unknown',error:'TIMEOUT'}},secondaries:[]});
    const tick=()=>runLockedTick({podcastDir:root,notify,log:()=>{},auditDebts:async()=>{},
      tick:async({onResult})=>{await onResult(lane,result);return {[lane]:result}}});
    assert.equal(await tick(),3);assert.equal(await tick(),quiet);assert.equal(await tick(),quiet);
    assert.equal(sends,1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'data/production-notify/state.json')))[`${lane}:${result.episode}`].outcome,'unknown');
  }
});

function recoveryCLI(root, action, options = []) {
  return spawnSync(process.execPath, [new URL('../podcast-notify-recovery.mjs', import.meta.url).pathname,
    action, '--podcast-dir', root, '--key', 'preflight:ep69', ...options], {encoding:'utf8'});
}

test('recovery CLI inspects, refuses live locks, releases only exact dead PID and preserves pending', async t => {
  const root=processRoot(t);
  await assert.rejects(notifyProcess(root,'preflight','crash'),/child 7/);
  const inspected=JSON.parse(recoveryCLI(root,'inspect').stdout);
  assert.equal(inspected.owner.state,'dead');assert.equal(inspected.record.outcome,'pending');
  const evidence=path.join(root,'operator-evidence.txt');fs.writeFileSync(evidence,'Synthetic process and receiver investigation.');
  const options=['--quiesced','--evidence',evidence,'--expect-pid',String(inspected.owner.pid)];
  assert.equal(recoveryCLI(root,'release-lock',options.filter(x=>x!=='--quiesced')).status,2);
  fs.writeFileSync(inspected.lock,`${process.pid}\n`);
  assert.equal(recoveryCLI(root,'release-lock',['--quiesced','--evidence',evidence,'--expect-pid',String(process.pid)]).status,2,'live owner cannot be cleared');
  fs.writeFileSync(inspected.lock,`${inspected.owner.pid}\n`);
  assert.equal(recoveryCLI(root,'release-lock',[...options.slice(0,-1),String(process.pid)]).status,2,'PID must match');
  const released=recoveryCLI(root,'release-lock',options);assert.equal(released.status,0,released.stderr);
  assert.equal(fs.existsSync(inspected.lock),false);
  assert.equal(JSON.parse(recoveryCLI(root,'inspect').stdout).record.outcome,'pending','unlock never acknowledges or retries');
  const ack=['--quiesced','--evidence',evidence,'--signature',inspected.record.signature,'--resolution','accepted'];
  assert.equal(recoveryCLI(root,'ack-unknown',[...ack.slice(0,3),'--signature','0'.repeat(64),'--resolution','accepted']).status,2,'wrong signature rejected');
  const result=recoveryCLI(root,'ack-unknown',ack);assert.equal(result.status,0,result.stderr);
  const read=JSON.parse(recoveryCLI(root,'inspect').stdout);assert.equal(read.record.outcome,'sent');
  assert.equal(read.record.semantics,'transport_accepted_not_read');
  const audit=JSON.parse(fs.readFileSync(JSON.parse(result.stdout).audit));
  assert.equal(audit.before.outcome,'pending');assert.equal(audit.phase,'APPLIED');
  const again=await notifyProcess(root,'preflight');assert.equal(again.action,'deduped');
  assert.equal(callsAt(root).filter(x=>x.channel==='fake-primary').length,1,'accepted ack suppresses primary resend');
});

test('recovery CLI not-accepted acknowledgement permits one retry and preserves other primary entries', async t => {
  const root=processRoot(t);
  await notifyProcess(root,'preflight','unknown');await notifyProcess(root,'cards');
  const file=path.join(root,'data/production-notify/state.json'), cards=JSON.parse(fs.readFileSync(file))['cards:ep69'];
  const evidence=path.join(root,'rejection.txt');fs.writeFileSync(evidence,'Synthetic conclusive receiver rejection.');
  const signature=JSON.parse(recoveryCLI(root,'inspect').stdout).record.signature;
  const result=recoveryCLI(root,'ack-unknown',['--quiesced','--evidence',evidence,'--signature',signature,'--resolution','not-accepted']);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(file))['cards:ep69'],cards);
  const primaryBefore=callsAt(root).filter(x=>x.channel==='fake-primary'&&x.lane==='preflight').length;
  await notifyProcess(root,'preflight');await notifyProcess(root,'preflight');
  assert.equal(callsAt(root).filter(x=>x.channel==='fake-primary'&&x.lane==='preflight').length,primaryBefore+1);
  const secondary=recoveryCLI(root,'inspect',['--scope','secondary','--channel','fake-secondary']);
  const secondaryRecord=JSON.parse(secondary.stdout).record;assert.equal(secondaryRecord.outcome,'unknown');
  const ack=recoveryCLI(root,'ack-unknown',['--scope','secondary','--channel','fake-secondary','--quiesced',
    '--evidence',evidence,'--signature',secondaryRecord.signature,'--resolution','not-accepted']);
  assert.equal(ack.status,0,ack.stderr);
  await notifyProcess(root,'preflight');await notifyProcess(root,'preflight');
  assert.equal(callsAt(root).filter(x=>x.channel==='fake-secondary'&&x.lane==='preflight').length,2);
});

test('JP-127 無交易週：週三卡片通知只有 sector_board 可判完成；無標記仍報缺', () => {
  const sectorOnly = {
    episode: 'ep95',
    status: 'CARDS_VERIFIED',
    slot_type: 'wed',
    air_date: '2027-02-10',
    expected_roles: ['sector_board'],
    sets: [{ role: 'sector_board', label: '本週族群榜', status: 'PRESENT_UNVERIFIED', images: 1, required_images: 1, missing: [] }],
  }
  const ok = classifyLaneResult('cards', { ...sectorOnly, scorecard_status: 'NO_TRADING_WEEK' })
  assert.equal(ok.status, 'CARDS_VERIFIED')
  assert.equal(ok.kind, 'done')
  const blocked = classifyLaneResult('cards', sectorOnly)
  assert.notEqual(blocked.kind, 'done')
  assert.match(blocked.missing.join('；'), /weekly_scorecard/)
})
