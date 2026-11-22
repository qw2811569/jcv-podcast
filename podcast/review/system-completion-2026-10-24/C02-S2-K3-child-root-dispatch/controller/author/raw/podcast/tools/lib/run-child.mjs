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
  return new Promise((resolve, reject) => {
    let child = null
    let pgid = null
    let spawnError = null
    let expired = false
    let settled = false
    let timer = null
    let guardActive = startGuard === null
    let started = false
    let startViolation = null
    let guardedFailure = null
    const settle = async (code, error = null) => {
      if (settled || guardedFailure) return
      settled = true
      if (timer) clearTimeout(timer)
      if (expired && pgid) try { process.kill(-pgid, 'SIGKILL') } catch {}
      const gone = pgid === null ? true : await waitGroupGone(pgid, groupGraceMs)
      resolve({ code: spawnError ? 127 : expired ? 124 : code ?? 1,
        ...(error || spawnError ? { error: String(error ?? spawnError.message) } : {}), pid: pgid, pgid, group_gone: gone })
    }

    const rejectAfterCleanup = error => {
      guardedFailure = error
      if (timer) clearTimeout(timer)
      if (pgid) try { process.kill(-pgid, 'SIGKILL') } catch {}
      void (async () => {
        if (pgid !== null) await waitGroupGone(pgid, groupGraceMs)
        settled = true
        reject(error)
      })()
    }

    const makeError = (name, message) => Object.assign(new Error(message), { name })
    const start = () => {
      if (!guardActive) {
        startViolation ??= makeError('ChildStartGuardExpiredError', 'start is no longer valid')
        return undefined
      }
      if (started) {
        const error = makeError('ChildStartGuardReuseError', 'start may be called at most once')
        startViolation ??= error
        throw error
      }
      started = true
      let fd
      try {
        fd = fs.openSync(log, 'a', 0o600)
        child = spawn(file, args, { cwd, env, detached: true,
          stdio: ['ignore', fd, fd, ...(inheritedFd === null ? [] : [inheritedFd])] })
      } finally {
        if (fd !== undefined) fs.closeSync(fd)
      }
      pgid = child.pid ?? null
      child.once('error', error => { void settle(127, error.message) })
      child.once('close', code => { void settle(code) })
      try {
        if (pgid) {
          const bookkeeping = onSpawn({ pid: pgid, pgid })
          if (startGuard !== null && bookkeeping != null && typeof bookkeeping.then === 'function')
            throw makeError('ChildStartAsyncBookkeepingError', 'guarded onSpawn must finish synchronously')
        }
      } catch (error) {
        if (startGuard !== null) { guardedFailure = error; throw error }
        spawnError = error
        try { process.kill(-pgid, 'SIGKILL') } catch {}
      }
      return child
    }

    if (startGuard !== null) {
      if (typeof startGuard !== 'function') {
        reject(makeError('ChildStartGuardTypeError', 'startGuard must be a function')); return
      }
      if (startGuard.constructor?.name === 'AsyncFunction') {
        reject(makeError('ChildStartGuardAsyncFunctionError', 'startGuard must not be async')); return
      }
      guardActive = true
      let value
      let thrown = null
      try { value = startGuard(start) } catch (error) { thrown = error }
      guardActive = false
      let thenable = false
      if (!thrown) {
        try { thenable = value != null && typeof value.then === 'function' }
        catch (error) { thrown = error }
      }
      const failure = guardedFailure ?? thrown ?? startViolation ??
        (thenable ? makeError('ChildStartGuardThenableError', 'startGuard must not return a thenable') : null) ??
        (!started ? makeError('ChildStartGuardMissingStartError', 'startGuard must call start synchronously') : null)
      if (failure) {
        if (started && pgid !== null) { guardedFailure = null; rejectAfterCleanup(failure) } else reject(failure)
        return
      }
    } else start()

    timer = spawnError || timeoutMs === null ? null : setTimeout(() => {
      expired = true
      if (!pgid) return
      try { process.kill(-pgid, 'SIGTERM') } catch {}
      setTimeout(() => { try { process.kill(-pgid, 'SIGKILL') } catch {} }, 3000).unref()
    }, timeoutMs)
  })
}
