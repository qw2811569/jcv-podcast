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
    let logFdCleanup = Promise.resolve(true)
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
        const [logFdClosed, gone] = await Promise.all([
          logFdCleanup,
          pgid === null ? true : waitGroupGone(pgid, groupGraceMs)
        ])
        settled = true
        if (logFdClosed && gone) reject(error)
        else reject(Object.assign(new Error('started child process group cleanup did not complete'), {
          name: 'ChildStartCleanupError',
          code: 'CHILD_START_CLEANUP_INCOMPLETE',
          cause: error,
          pid: pgid,
          pgid,
          group_gone: gone,
          ...(!logFdClosed ? { log_fd_closed: false } : {})
        }))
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
      let fdIdentity
      try {
        try {
          fd = fs.openSync(log, 'a', 0o600)
          fdIdentity = fs.fstatSync(fd)
          child = spawn(file, args, { cwd, env, detached: true,
            stdio: ['ignore', fd, fd, ...(inheritedFd === null ? [] : [inheritedFd])] })
          // Capture ownership and observe lifecycle as soon as spawn returns. In
          // particular, closeSync and bookkeeping below are allowed to throw.
          pgid = child.pid ?? null
          child.once('error', error => { void settle(127, error.message) })
          child.once('close', code => { void settle(code) })
        } finally {
          if (fd !== undefined) {
            try { fs.closeSync(fd) }
            catch (error) {
              // close(2) errors are ownership-sensitive: the numeric descriptor
              // may already have been closed and reused. Only schedule a second,
              // bounded close while it still identifies our opened log file.
              let current
              try { current = fs.fstatSync(fd) }
              catch (checkError) {
                if (checkError?.code !== 'EBADF') logFdCleanup = Promise.resolve(false)
              }
              if (current) {
                const stillOwned = current.dev === fdIdentity.dev && current.ino === fdIdentity.ino
                if (stillOwned) {
                  logFdCleanup = new Promise(resolve => {
                    let done = false
                    const finish = value => { if (!done) { done = true; resolve(value) } }
                    try { fs.close(fd, closeError => finish(closeError == null || closeError.code === 'EBADF')) }
                    catch { finish(false) }
                    setTimeout(() => finish(false), groupGraceMs).unref()
                  })
                } else logFdCleanup = Promise.resolve(false)
              }
              throw error
            }
          }
        }
      } catch (error) {
        // A guard may catch start()'s exception. Remember post-spawn failures so
        // that doing so cannot turn a partially started child into success.
        if (startGuard !== null) guardedFailure ??= error
        throw error
      }
      try {
        if (pgid) {
          const bookkeeping = onSpawn({ pid: pgid, pgid })
          if (startGuard !== null && bookkeeping != null && typeof bookkeeping.then === 'function') {
            if (bookkeeping instanceof Promise) void bookkeeping.catch(() => {})
            throw makeError('ChildStartAsyncBookkeepingError', 'guarded onSpawn must finish synchronously')
          }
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
      if (thenable && value instanceof Promise) void value.catch(() => {})
      const failure = guardedFailure ?? thrown ?? startViolation ??
        (thenable ? makeError('ChildStartGuardThenableError', 'startGuard must not return a thenable') : null) ??
        (!started ? makeError('ChildStartGuardMissingStartError', 'startGuard must call start synchronously') : null)
      if (failure) {
        if (started && (pgid !== null || guardedFailure !== null)) { guardedFailure = null; rejectAfterCleanup(failure) } else reject(failure)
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
