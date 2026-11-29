// JP-109: last check before any outbound action of a scheduled Mac mini lane run.
// The launchd scheduler hands each run its slot, an outbound deadline and the host's accumulated
// sleep (two monotonic clocks) at launch. If the host slept since then, or the deadline passed,
// the action is refused as known-not-sent; nothing here sends, retries or reads secrets.
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const MACMINI_MODE = 'production-macmini'
export const SLEEP_TOLERANCE_NS = 50_000_000n
const CLOCK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'macmini-clock.py')

export function readHostSleepNs({ env = process.env, run = spawnSync } = {}) {
  const python = env.PODCAST_PYTHON_BIN || '/usr/bin/python3'
  const r = run(python, [CLOCK, '--once'], { encoding: 'utf8', timeout: 5000, env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' } })
  try {
    const value = JSON.parse(r.stdout)
    return r.status === 0 && Number.isInteger(value.sleep_ns) ? BigInt(value.sleep_ns) : null
  } catch { return null }
}

export function outboundSlotGate({ env = process.env, now = Date.now(), readSleepNs = () => readHostSleepNs({ env }) } = {}) {
  if (env.PODCAST_RUNTIME_MODE !== MACMINI_MODE) return { ok: true, scope: 'not-macmini' }
  if (!env.PODCAST_SCHEDULER_SLOT) return { ok: true, scope: 'manual' }
  const notAfter = Date.parse(env.PODCAST_OUTBOUND_NOT_AFTER ?? '')
  if (!Number.isFinite(notAfter)) return { ok: false, reason: 'NOT_AFTER_MISSING' }
  if (now > notAfter) return { ok: false, reason: 'WINDOW_CLOSED' }
  if (!/^\d+$/u.test(env.PODCAST_SCHEDULER_SLEEP_BASELINE_NS ?? '')) return { ok: false, reason: 'SLEEP_BASELINE_MISSING' }
  const current = readSleepNs()
  if (typeof current !== 'bigint') return { ok: false, reason: 'SLEEP_CLOCK_UNAVAILABLE' }
  if (current - BigInt(env.PODCAST_SCHEDULER_SLEEP_BASELINE_NS) > SLEEP_TOLERANCE_NS) return { ok: false, reason: 'HOST_SLEPT_SINCE_SLOT' }
  return { ok: true, scope: 'scheduled' }
}
