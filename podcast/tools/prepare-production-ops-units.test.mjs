import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const repoRoot = path.resolve(import.meta.dirname, '../..')
const tool = path.join(import.meta.dirname, 'prepare-production-ops-units.mjs')
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const configSha = 'a'.repeat(64)
const manifestSha = () => hash(fs.readFileSync(path.join(repoRoot, 'deploy/vm-runtime-manifest.json')))

async function installed(t) {
  const { prepareOpsUnitPlan, stageOpsUnits, verifyInstalledOpsUnits } = await import('./prepare-production-ops-units.mjs')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-ops-installed-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const unitRoot = path.join(tmp, 'units')
  const plan = prepareOpsUnitPlan({ manifestSha: manifestSha(), configSha })
  stageOpsUnits(plan, unitRoot)
  const states = {}
  const directives = (source, key) => [...source.matchAll(new RegExp(`^${key}=(.+)$`, 'gm'))].map(m => m[1])
  const { lanes } = await import('./run-temporary-vm-lane.mjs')
  for (const name of [...Object.keys(lanes).map(l => `jcv-podcast@${l}.service`), ...['jcv-podcast-lane-health.service', 'jcv-podcast-postclose.timer', 'jcv-podcast-lane-health.timer']]) {
    const template = name.startsWith('jcv-podcast@') ? 'jcv-podcast@.service' : name
    const source = plan.files.find(f => f.path === template).bytes.toString()
    const state = { LoadState: 'loaded', NeedDaemonReload: 'no', FragmentPath: path.join(unitRoot, template),
      Environment: [...directives(source, 'Environment'), `PODCAST_VM_MANIFEST_SHA256=${manifestSha()}`, `PODCAST_VM_CONFIG_SHA256=${configSha}`].join(' '),
      DropInPaths: name.endsWith('.service') ? path.join(unitRoot, `${template}.d/runtime-pin.conf`) : '',
      ActiveState: 'inactive', UnitFileState: 'disabled', NextElapseUSecRealtime: '',
      EnvironmentFiles: '', UnsetEnvironment: '', Persistent: 'no',
      Unit: directives(source, 'Unit')[0] ?? '',
      TimersCalendar: directives(source, 'OnCalendar').map(c => `{ OnCalendar=${c} ; next_elapse=0 }`).join(' '),
      TimersMonotonic: name === 'jcv-podcast-lane-health.timer' ? '{ OnBootUSec=5min ; next_elapse=0 } { OnUnitActiveUSec=5min ; next_elapse=0 }' : '' }
    for (const key of ['ExecStartPre', 'ExecStart', 'ExecStopPost']) {
      state[key] = directives(source, key).map(s => `{ path=${s.replace(/^-/, '').split(' ')[0]} ; argv[]=${s.replace(/^-/, '').replaceAll('%i', name.slice('jcv-podcast@'.length, -'.service'.length))} ; ignore_errors=${s.startsWith('-') ? 'yes' : 'no'} ; }`).join(' ')
    }
    states[name] = state
  }
  const show = name => Object.entries(states[name]).map(([k, v]) => `${k}=${v}`).join('\n')
  return { plan, unitRoot, states, show, verify: () => verifyInstalledOpsUnits(plan, { unitRoot, show, showEnvironment: () => '' }) }
}

test('CLI stages the four accepted units and separate template/health pins without activating anything', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-ops-units-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const stage = path.join(tmp, 'payload')
  const result = spawnSync(process.execPath, [tool, '--stage', stage, '--manifest-sha256', manifestSha(), '--config-sha256', configSha], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const receipt = JSON.parse(result.stdout)
  assert.equal(receipt.activation_performed, false)
  assert.equal(receipt.installation_pending, true)
  assert.equal(receipt.files.length, 6)
  for (const name of ['jcv-podcast@.service', 'jcv-podcast-postclose.timer', 'jcv-podcast-lane-health.service', 'jcv-podcast-lane-health.timer']) {
    assert.deepEqual(fs.readFileSync(path.join(stage, name)), fs.readFileSync(path.join(repoRoot, 'deploy/systemd-user-formal', name)))
  }
  for (const name of ['jcv-podcast@.service.d/runtime-pin.conf', 'jcv-podcast-lane-health.service.d/runtime-pin.conf']) {
    const pin = fs.readFileSync(path.join(stage, name), 'utf8')
    assert.match(pin, new RegExp(`^Environment=PODCAST_VM_MANIFEST_SHA256=${manifestSha()}$`, 'm'))
    assert.match(pin, new RegExp(`^Environment=PODCAST_VM_CONFIG_SHA256=${configSha}$`, 'm'))
  }
  assert.equal(fs.existsSync(path.join(stage, 'timers.target.wants')), false)
  const again = spawnSync(process.execPath, [tool, '--stage', stage, '--manifest-sha256', manifestSha(), '--config-sha256', configSha], { encoding: 'utf8' })
  assert.notEqual(again.status, 0, 'an existing stage must never be overwritten')
})

test('installed/loaded verification is read-only, checks all ten services plus health and both schedules, and redacts local environment', async t => {
  const fixture = await installed(t)
  const before = fixture.plan.files.map(f => hash(fs.readFileSync(path.join(fixture.unitRoot, f.path))))
  const result = fixture.verify()
  assert.equal(result.ok, true)
  assert.equal(result.units.length, 13)
  assert.equal(result.runtime_delivery_proven, false)
  assert.equal(result.activation_performed, false)
  assert.doesNotMatch(JSON.stringify(result), /SECRET_LOCAL_VALUE|do-not-print/)
  assert.deepEqual(fixture.plan.files.map(f => hash(fs.readFileSync(path.join(fixture.unitRoot, f.path)))), before)
})

test('loaded timer redirection cannot pass with unchanged installed bytes', async t => {
  const fixture = await installed(t)
  fixture.states['jcv-podcast-postclose.timer'].Unit = 'unrelated.service'
  assert.throws(fixture.verify, /LOADED_TIMER_TARGET/)
})

test('loaded hooks must keep ignore_errors=yes so watcher failure does not change producer Result', async t => {
  const fixture = await installed(t)
  fixture.states['jcv-podcast@author.service'].ExecStopPost = fixture.states['jcv-podcast@author.service'].ExecStopPost.replace('ignore_errors=yes', 'ignore_errors=no')
  assert.throws(fixture.verify, /LOADED_EXEC/)
})

test('systemctl show repeats each timer expression on its own property line', async t => {
  const fixture = await installed(t)
  const { verifyInstalledOpsUnits } = await import('./prepare-production-ops-units.mjs')
  const show = name => fixture.show(name).replaceAll(' } { OnCalendar=', ' }\nTimersCalendar={ OnCalendar=')
    .replaceAll(' } { OnUnitActiveUSec=', ' }\nTimersMonotonic={ OnUnitActiveUSec=')
  assert.equal(verifyInstalledOpsUnits(fixture.plan, { unitRoot: fixture.unitRoot, show, showEnvironment: () => '' }).ok, true)
})

test('systemctl omits empty array properties even with --all', async t => {
  const fixture = await installed(t)
  for (const state of Object.values(fixture.states)) {
    delete state.EnvironmentFiles
    if (!state.ExecStartPre) delete state.ExecStartPre
    if (!state.ExecStopPost) delete state.ExecStopPost
    if (!state.TimersCalendar) delete state.TimersCalendar
    if (!state.TimersMonotonic) delete state.TimersMonotonic
  }
  assert.equal(fixture.verify().ok, true)
})

for (const [name, alter, error] of [
  ['stale daemon', f => { f.states['jcv-podcast-lane-health.service'].NeedDaemonReload = 'yes' }, /LOADED_STATE/],
  ['missing health config pin', f => { f.states['jcv-podcast-lane-health.service'].Environment = `PODCAST_VM_MANIFEST_SHA256=${manifestSha()} PODCAST_NOTIFY_ISOLATE_SECONDARY=1` }, /LOADED_ENVIRONMENT/],
  ['old instance manifest pin', f => { f.states['jcv-podcast@cards.service'].Environment = f.states['jcv-podcast@cards.service'].Environment.replace(manifestSha(), 'b'.repeat(64)) }, /LOADED_ENVIRONMENT/],
  ['secondary isolation off', f => { f.states['jcv-podcast@cards.service'].Environment = f.states['jcv-podcast@cards.service'].Environment.replace('ISOLATE_SECONDARY=1', 'ISOLATE_SECONDARY=0') }, /LOADED_ENVIRONMENT/],
  ['Telegram disabled in health environment', f => { f.states['jcv-podcast-lane-health.service'].Environment += ' PODCAST_DISABLE_TELEGRAM_ALERT=1' }, /LOADED_ENVIRONMENT/],
  ['Telegram disabled in every lane environment', f => { for (const [n,s] of Object.entries(f.states)) if (n.startsWith('jcv-podcast@')) s.Environment += ' PODCAST_DISABLE_TELEGRAM_ALERT=1' }, /LOADED_ENVIRONMENT/],
  ['Telegram redirected', f => { f.states['jcv-podcast-lane-health.service'].Environment += ' TELEGRAM_CHAT_ID=do-not-print' }, /LOADED_ENVIRONMENT/],
  ['timezone override', f => { f.states['jcv-podcast-lane-health.service'].Environment = f.states['jcv-podcast-lane-health.service'].Environment.replace('TZ=Asia/Taipei','TZ=UTC') }, /LOADED_ENVIRONMENT/],
  ['unknown service dropin', f => { f.states['jcv-podcast-lane-health.service'].DropInPaths += ' /private/success-exit.conf' }, /LOADED_DROPINS/],
  ['unknown timer dropin', f => { f.states['jcv-podcast-postclose.timer'].DropInPaths = '/private/random-delay.conf' }, /LOADED_DROPINS/],
  ['changed executable path', f => { f.states['jcv-podcast@cards.service'].ExecStart = f.states['jcv-podcast@cards.service'].ExecStart.replace(/path=[^;]+;/, 'path=/bin/true ;') }, /LOADED_EXEC/],
  ['environment-file override', f => { f.states['jcv-podcast@author.service'].EnvironmentFiles = '/private/local.env (ignore_errors=no)' }, /LOADED_ENVIRONMENT/],
  ['unset pins', f => { f.states['jcv-podcast@author.service'].UnsetEnvironment = 'PODCAST_VM_CONFIG_SHA256' }, /LOADED_ENVIRONMENT/],
  ['hook override', f => { f.states['jcv-podcast@author.service'].ExecStartPre = '' }, /LOADED_EXEC/],
  ['old calendar', f => { f.states['jcv-podcast-postclose.timer'].TimersCalendar = '' }, /LOADED_CALENDAR/],
  ['health timer absent', f => { f.states['jcv-podcast-lane-health.timer'].LoadState = 'not-found' }, /LOADED_STATE/],
  ['wrong health cadence', f => { f.states['jcv-podcast-lane-health.timer'].TimersMonotonic = '{ OnBootUSec=10min ; }' }, /LOADED_HEALTH_SCHEDULE/],
  ['extra health trigger', f => { f.states['jcv-podcast-lane-health.timer'].TimersMonotonic += ' { OnActiveUSec=1s ; next_elapse=0 }' }, /LOADED_HEALTH_SCHEDULE/],
  ['extra postclose monotonic trigger', f => { f.states['jcv-podcast-postclose.timer'].TimersMonotonic = '{ OnActiveUSec=1s ; next_elapse=0 }' }, /LOADED_CALENDAR/],
  ['persistent postclose catchup', f => { f.states['jcv-podcast-postclose.timer'].Persistent = 'yes' }, /LOADED_TIMER_PERSISTENCE/],
  ['shadowed template', f => { f.states['jcv-podcast@postclose.service'].FragmentPath = '/tmp/unreviewed.service' }, /LOADED_FRAGMENT/],
  ['health pin missing on disk', f => { fs.unlinkSync(path.join(f.unitRoot, 'jcv-podcast-lane-health.service.d/runtime-pin.conf')) }, /ENOENT/],
  ['installed source drift', f => { fs.appendFileSync(path.join(f.unitRoot, 'jcv-podcast@.service'), '\n# drift') }, /INSTALLED_BYTES_MISMATCH/],
]) {
  test(`rejects ${name}`, async t => {
    const fixture = await installed(t)
    alter(fixture)
    assert.throws(fixture.verify, error)
  })
}

test('source validation rejects tampering, missing coverage, duplicate/traversal paths and wrong manifest pins before staging', async t => {
  const { prepareOpsUnitPlan, opsUnits } = await import('./prepare-production-ops-units.mjs')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-ops-source-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const required = [...opsUnits.map(n => `deploy/systemd-user-formal/${n}`),
    'podcast/tools/lane-health-watch.mjs', 'podcast/tools/lib/production-notify.mjs',
    'podcast/tools/run-temporary-vm-lane.mjs', 'podcast/tools/post-close-trigger.sh',
    'podcast/tools/prepare-production-ops-units.mjs']
  for (const relative of required) {
    fs.mkdirSync(path.dirname(path.join(tmp, relative)), { recursive: true })
    fs.copyFileSync(path.join(repoRoot, relative), path.join(tmp, relative))
  }
  const manifest = { schema: 'podcast-vm-runtime/v1', files: required.map(relative => ({ path: relative, sha256: hash(fs.readFileSync(path.join(tmp, relative))) })) }
  const write = value => {
    const bytes = JSON.stringify(value)
    fs.writeFileSync(path.join(tmp, 'deploy/vm-runtime-manifest.json'), bytes)
    return hash(bytes)
  }
  let sha = write(manifest)
  assert.equal(prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }).files.length, 6)
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: 'b'.repeat(64), configSha }), /MANIFEST_PIN_MISMATCH/)
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha }), /PIN_REQUIRED/)
  const source = path.join(tmp, required[0]), original = fs.readFileSync(source)
  fs.appendFileSync(source, '\n# changed')
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /SOURCE_CHANGED/)
  fs.writeFileSync(source, original)
  sha = write({ ...manifest, files: manifest.files.slice(1) })
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /SOURCE_NOT_MANIFESTED/)
  sha = write({ ...manifest, files: manifest.files.slice(0, -1) })
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /SOURCE_NOT_MANIFESTED/)
  sha = write({ ...manifest, files: [...manifest.files, manifest.files[0]] })
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /MANIFEST_PATH/)
  sha = write({ ...manifest, files: [{ path: '../outside', sha256: configSha }] })
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /MANIFEST_PATH/)
  sha = write(manifest)
  fs.unlinkSync(source)
  fs.writeFileSync(path.join(tmp, 'outside'), original)
  fs.symlinkSync(path.join(tmp, 'outside'), source)
  assert.throws(() => prepareOpsUnitPlan({ repoRoot: tmp, manifestSha: sha, configSha }), /PATH_ALIAS/)
})

test('staging and installed verification reject parent aliases', async t => {
  const fixture = await installed(t)
  const { stageOpsUnits, verifyInstalledOpsUnits } = await import('./prepare-production-ops-units.mjs')
  const alias = `${fixture.unitRoot}-alias`
  fs.symlinkSync(fixture.unitRoot, alias)
  assert.throws(() => stageOpsUnits(fixture.plan, path.join(alias, 'payload')), /PATH_ALIAS/)
  assert.throws(() => verifyInstalledOpsUnits(fixture.plan, { unitRoot: alias, show: fixture.show }), /PATH_ALIAS/)
})

test('verify-only CLI issues thirteen show requests plus manager environment preflight without leaking values', async t => {
  const fixture = await installed(t)
  const bin = path.join(fixture.unitRoot, 'fake-bin'), calls = path.join(fixture.unitRoot, 'calls.jsonl')
  fs.mkdirSync(bin)
  const responses = Object.fromEntries(Object.keys(fixture.states).map(name => [name, fixture.show(name)]))
  fs.writeFileSync(path.join(bin, 'systemctl'), `#!${process.execPath}\nimport fs from 'node:fs';const args=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(calls)},JSON.stringify(args)+'\\n');if(args[0]!=='--user')process.exit(23);if(args[1]==='show-environment'){process.stdout.write('SAFE_LOCAL_VALUE=do-not-print\\n');process.exit(0)}if(args[1]!=='show')process.exit(23);process.stdout.write(${JSON.stringify(responses)}[args[2]]);`, { mode: 0o700 })
  const result = spawnSync(process.execPath, [tool, '--verify-only', '--unit-root', fixture.unitRoot, '--manifest-sha256', manifestSha(), '--config-sha256', configSha],
    { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).ok, true)
  const requests = fs.readFileSync(calls, 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(requests.length, 14)
  assert.equal(requests.filter(args => args[1] === 'show').length, 13)
  assert.equal(requests.filter(args => args[1] === 'show-environment').length, 1)
  assert.doesNotMatch(result.stdout + result.stderr, /SECRET_LOCAL_VALUE|do-not-print/)
})

for (const key of ['PODCAST_DISABLE_TELEGRAM_ALERT', 'TELEGRAM_CHAT_ID', 'PODCAST_ENV_FILE']) {
  test(`manager inherited ${key} cannot bypass loaded environment checks`, async t => {
    const fixture = await installed(t)
    const { verifyInstalledOpsUnits } = await import('./prepare-production-ops-units.mjs')
    assert.throws(() => verifyInstalledOpsUnits(fixture.plan, { unitRoot: fixture.unitRoot, show: fixture.show,
      showEnvironment: () => `${key}=do-not-print\n` }), /MANAGER_ENVIRONMENT/)
  })
}
