import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { runChild } from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024/podcast/tools/lib/run-child.mjs'
const output = path.dirname(new URL(import.meta.url).pathname)
const fixture = fs.mkdtempSync(path.join(output, 'fixture-'))
const log = path.join(fixture, 'missing-parent', 'child.log')
const marker = path.join(fixture, 'child-marker')
let captured; let onSpawn = 0
const started = performance.now()
const promise = runChild(process.execPath, ['-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)},'started')`], {
 cwd: fixture, log, timeoutMs: 30,
 startGuard(start) { try { start() } catch (error) { captured = error } },
 onSpawn() { onSpawn++ }
})
const observed = await Promise.race([
 promise.then(result => ({ outcome: 'resolved', result }), error => ({ outcome: 'rejected', same_error: error === captured, error_code: error?.code })),
 new Promise(resolve => setTimeout(() => resolve({ outcome: 'hung_after_350ms' }), 350))
])
const result = { runtime: process.version, elapsed_ms: performance.now() - started, race_ms: 350, runChild_timeoutMs: 30, captured_error: captured && { name: captured.name, code: captured.code, syscall: captured.syscall }, observed, onSpawn, child_marker_exists: fs.existsSync(marker), log_exists: fs.existsSync(log), missing_parent_exists: fs.existsSync(path.dirname(log)), synthetic_fixture: fixture }
console.log(JSON.stringify(result))
fs.rmSync(fixture, { recursive: true, force: true })
process.exitCode = observed.outcome === 'rejected' && observed.same_error ? 0 : 1
