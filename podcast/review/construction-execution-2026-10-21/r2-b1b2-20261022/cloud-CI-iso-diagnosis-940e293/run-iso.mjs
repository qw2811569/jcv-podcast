// Measure the real isolated runner with the maximal allowed budget (diagnosis only).
import { runIsolatedRuntime } from '/tmp/ci6/podcast/tools/test-isolated-runtime.mjs'
import { performance } from 'node:perf_hooks'
const t0 = performance.now()
const marks = []
const now = () => { const v = performance.now(); marks.push(v); return v }
const r = runIsolatedRuntime({ repoRoot: '/tmp/ci6', timeoutMs: 1_800_000, now })
console.error(JSON.stringify({ exitCode: r.exitCode, totalSec: (performance.now() - t0) / 1000,
  marksSec: marks.map(m => +((m - t0) / 1000).toFixed(1)) }))
