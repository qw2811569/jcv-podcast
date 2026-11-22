import fs from 'node:fs'
import { spawn } from 'node:child_process'

// A shell wrapper can exit while its Claude/Codex descendant still writes.
// Wait for the entire detached process group before handing off the job.
export function processGroupAlive(pgid) {
  if (!Number.isInteger(pgid) || pgid <= 0) return true
  try { process.kill(-pgid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

async function waitGroupGone(pgid, graceMs) {
  const deadline = Date.now() + graceMs
  while (processGroupAlive(pgid)) {
    if (Date.now() >= deadline) return false
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return true
}

export function runChild(file, args, { cwd, log, env = process.env, timeoutMs = 20 * 60_000,
  groupGraceMs = 15_000, onSpawn = () => {}, inheritedFd = null, startGuard = null } = {}) {
  return new Promise(resolve => {
    let child
    let guardError = null
    const start = () => {
      const fd = fs.openSync(log, 'a', 0o600)
      try {
        child = spawn(file, args, { cwd, env, detached: true,
          stdio: ['ignore', fd, fd, ...(inheritedFd === null ? [] : [inheritedFd])] })
        const pgid = child.pid ?? null
        if (pgid) onSpawn({ pid: pgid, pgid })
      } finally { fs.closeSync(fd) }
      return child
    }
    try {
      if (startGuard === null) start()
      else {
        if (typeof startGuard !== 'function') throw Error('RUN_CHILD_START_GUARD_INVALID')
        if (startGuard.constructor?.name === 'AsyncFunction') throw Error('RUN_CHILD_START_GUARD_ASYNC')
        let invoked = 0
        const guardedStart = () => { if (++invoked !== 1) throw Error('RUN_CHILD_START_THUNK_REUSED'); return start() }
        const returned = startGuard(guardedStart)
        if (returned && typeof returned.then === 'function') throw Error('RUN_CHILD_START_GUARD_ASYNC')
        if (invoked !== 1 || returned !== child) throw Error('RUN_CHILD_START_GUARD_DID_NOT_START')
      }
    } catch (error) { guardError = error }
    if (!child) {
      resolve({ code: 127, error: String(guardError?.message ?? guardError), pid: null, pgid: null, group_gone: true })
      return
    }
    const pgid = child.pid ?? null
    let spawnError = guardError
    if (spawnError) {
      try { process.kill(-pgid, 'SIGKILL') } catch {}
    }
    let expired = false
    let settled = false
    const timer = spawnError || timeoutMs === null ? null : setTimeout(() => {
      expired = true
      if (!pgid) return
      try { process.kill(-pgid, 'SIGTERM') } catch {}
      setTimeout(() => { try { process.kill(-pgid, 'SIGKILL') } catch {} }, 3000).unref()
    }, timeoutMs)
    const settle = async (code, error = null) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (expired && pgid) try { process.kill(-pgid, 'SIGKILL') } catch {}
      const gone = pgid === null ? true : await waitGroupGone(pgid, groupGraceMs)
      resolve({ code: spawnError ? 127 : expired ? 124 : code ?? 1,
        ...(error || spawnError ? { error: String(error ?? spawnError.message) } : {}), pid: pgid, pgid, group_gone: gone })
    }
    child.once('error', error => { void settle(127, error.message) })
    child.once('close', code => { void settle(code) })
  })
}
