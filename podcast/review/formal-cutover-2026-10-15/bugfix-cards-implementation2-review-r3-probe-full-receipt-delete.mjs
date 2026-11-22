// Reviewer probe on a scratch COPY of the saved pinned-auto fixture (evidence dir untouched). Offline runner, no model spend.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const root = process.argv[2]
const { runCardJob } = await import(path.join(root, 'tools/run-podcast-card-job.mjs'))
const launches = []
const runner = async (file, args, opts) => {
  if (path.basename(args[0] ?? '').startsWith('launch-')) { launches.push(path.basename(args.at(-1))); fs.appendFileSync(opts.log, 'probe: model not launched\n'); return { code: 1, group_gone: true, error: 'probe offline' } }
  const r = spawnSync(file, args, { cwd: opts.cwd, encoding: 'utf8', env: opts.env }); fs.appendFileSync(opts.log, (r.stdout ?? '') + (r.stderr ?? '')); return { code: r.status ?? 1, group_gone: true }
}
const full = path.join(root, 'data/card-jobs/ep60/full-episode/latest.json')
const before = await runCardJob({ podcastDir: root, workspaceRoot: root, check: true, runner: async () => { throw Error('check spend') } })
fs.renameSync(full, full + '.reviewer-moved')
const after = await runCardJob({ podcastDir: root, workspaceRoot: root, now: new Date('2026-10-03T00:50:00+08:00'), runner })
const state = fs.existsSync(full) ? JSON.parse(fs.readFileSync(full)) : null
console.log(JSON.stringify({ check_before: before.status, after_delete: { status: after.status, reason: after.reason ?? null, error: after.error ?? null }, launches, new_state: state && { status: state.status, attempts: state.attempts, inherited_attempts: state.inherited_attempts } }))
