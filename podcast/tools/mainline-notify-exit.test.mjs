// 實跑兩個 CLI 與真通知 producer；只隔離時鐘、deadline 輸入與 transport。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

function fixture(t, consumer, mode, status = 'SOURCE_UNAVAILABLE') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mainline-notify-exit-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const tools = path.join(root, 'tools')
  fs.mkdirSync(tools)
  fs.copyFileSync(path.join(import.meta.dirname, consumer), path.join(tools, consumer))
  fs.writeFileSync(path.join(root, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep60', episodes: { ep60: { slot_type: 'fri', air_date: '2026-10-02' } },
  }))
  const producer = pathToFileURL(path.join(import.meta.dirname, 'lib/production-notify.mjs')).href
  fs.writeFileSync(path.join(root, 'notify.mjs'), `
    import fs from 'node:fs'
    import { notifyLaneResult as realNotify } from ${JSON.stringify(producer)}
    export { notifyReported } from ${JSON.stringify(producer)}
    export async function notifyLaneResult(args) {
      const mode = ${JSON.stringify(mode)}
      if (['send_unknown', 'notify_error', 'ignored'].includes(mode)) return { action: mode }
      const transport = async () => {
        fs.appendFileSync(${JSON.stringify(path.join(root, 'attempts'))}, 'send\\n')
        if (mode === 'throw') throw Error('PRIVATE_TRANSPORT_DETAIL')
        return { outcome: mode, channel: 'isolated-test' }
      }
      transport.disabled = mode === 'disabled'
      return realNotify({ ...args, secondaries: [], transport })
    }
  `)
  fs.writeFileSync(path.join(root, 'deadline.mjs'), `
    export async function reconcileResearchMainlineDeadline() {
      return { episode: 'ep60', status: ${JSON.stringify(status)} }
    }
  `)
  fs.writeFileSync(path.join(root, 'loader.mjs'), `
    import { registerHooks } from 'node:module'
    const RealDate = Date
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : ['2026-10-02T08:31:00Z'])) }
      static now() { return RealDate.parse('2026-10-02T08:31:00Z') }
    }
    registerHooks({ resolve(specifier, context, nextResolve) {
      if (context.parentURL === ${JSON.stringify(pathToFileURL(path.join(tools, consumer)).href)}) {
        if (specifier === './lib/production-notify.mjs') return {
          url: new URL('./notify.mjs', import.meta.url).href, shortCircuit: true }
        if (specifier === './lib/research-mainline-deadline.mjs') return {
          url: new URL('./deadline.mjs', import.meta.url).href, shortCircuit: true }
      }
      return nextResolve(specifier, context)
    } })
  `)
  return {
    root,
    run() {
      const run = spawnSync(process.execPath, ['--import', path.join(root, 'loader.mjs'), path.join(tools, consumer)],
        { encoding: 'utf8', timeout: 15_000, env: { PATH: process.env.PATH, TZ: 'UTC' } })
      assert.ifError(run.error)
      assert.equal(run.signal, null)
      assert.equal(run.stderr, '')
      assert.doesNotMatch(run.stdout, /PRIVATE_TRANSPORT_DETAIL/u)
      const rows = run.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
      return { code: run.status, rows, receipt: rows.at(-1) }
    },
    attempts() { return fs.existsSync(path.join(root, 'attempts')) ? fs.readFileSync(path.join(root, 'attempts'), 'utf8').trim().split('\n').length : 0 },
  }
}

for (const [consumer, reportedCode] of [
  ['notify-research-mainline-startup.mjs', 0], ['run-research-mainline-preflight.mjs', 4],
]) {
  test(`${consumer}：首次 held 發一次備用告警，後續 held 不重送，既有 exit 契約不變`, async t => {
    await t.test('transport 例外首次 exit3，第二次 held 告警已要求，跨 process 不重送', t => {
      const f = fixture(t, consumer, 'throw')
      const first = f.run()
      assert.equal(first.code, 3)
      assert.equal(first.receipt.action, 'held')
      assert.equal(first.receipt.outcome, 'unknown')
      assert.equal(first.receipt.alert_required, true)
      const second = f.run()
      assert.equal(second.code, reportedCode)
      assert.equal(second.receipt.action, 'held')
      assert.equal(second.receipt.outcome, 'unknown')
      assert.equal(second.receipt.alert_required, false)
      assert.equal(f.attempts(), 1)
    })
    for (const mode of ['sent', 'disabled']) await t.test(`${mode}／deduped exit 不變`, t => {
      const f = fixture(t, consumer, mode)
      assert.equal(f.run().code, reportedCode)
      const second = f.run()
      assert.equal(second.code, reportedCode)
      assert.equal(second.receipt.action, 'deduped')
      assert.equal(f.attempts(), 1)
    })
    await t.test('明確 send_failed 仍 exit3，下次可重試', t => {
      const f = fixture(t, consumer, 'failed')
      for (let i = 0; i < 2; i++) {
        const run = f.run()
        assert.equal(run.code, 3)
        assert.equal(run.receipt.action, 'send_failed')
      }
      assert.equal(f.attempts(), 2)
    })
    for (const mode of ['send_unknown', 'notify_error']) await t.test(`${mode} exit3`, t => {
      assert.equal(fixture(t, consumer, mode).run().code, 3)
    })
    await t.test('ignored exit 不變', t => {
      assert.equal(fixture(t, consumer, 'ignored').run().code, reportedCode)
    })
    await t.test('not_due 不送通知且 exit0', t => {
      const f = fixture(t, consumer, 'failed', 'NOT_DUE')
      fs.writeFileSync(path.join(f.root, 'episode-registry.json'), JSON.stringify({
        active_episode: 'ep60', episodes: { ep60: { slot_type: 'wed', air_date: '2026-10-02' } },
      }))
      assert.equal(f.run().code, 0)
      assert.equal(f.attempts(), 0)
    })
    if (consumer === 'run-research-mainline-preflight.mjs') await t.test('ISSUED_VERIFIED／ignored 仍 exit0', t => {
      assert.equal(fixture(t, consumer, 'ignored', 'ISSUED_VERIFIED').run().code, 0)
    })
  })
}
