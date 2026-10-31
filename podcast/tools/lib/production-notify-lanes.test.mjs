import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { classifyLaneResult, renderNotification, notifyLaneResult, notifyReported } from './production-notify.mjs'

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
  assert.deepEqual(retry,{action:'notify_error',error:'NOTIFY_LOCK_BUSY'});
  assert.equal(callsAt(root).length,1);assert.equal(read().outcome,'pending');
});
