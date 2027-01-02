import { closeSync, constants, openSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

// Both implementations lock the inherited open file description. The caller
// keeps its fd open until work finishes, even after the flock process exits.
export function tryRuntimeFlock(fd, platform = process.platform, run = spawnSync) {
  const binary = platform === 'darwin' ? '/opt/homebrew/bin/flock'
    : platform === 'linux' ? '/usr/bin/flock' : null
  if (!binary) return { error: 'UNSUPPORTED_PLATFORM' }
  const result = run(binary, ['-n', '-E', '75', '3'], {
    stdio: ['ignore', 'ignore', 'ignore', fd], timeout: 5000,
  })
  if (result.error || result.signal) return { error: result.error?.code ?? result.signal }
  if (result.status === 75) return { busy: true }
  if (result.status !== 0) return { error: String(result.status) }
  return { locked: true }
}

// Keep the inode in place so all contenders lock the same file, even after a crash.
/** @param {string} file @returns {{ busy: true } | { release: () => void }} */
export function openRuntimeFlock(file) {
  const fd = openSync(file, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600)
  let acquired = false
  try {
    const result = tryRuntimeFlock(fd)
    if (result.busy) return { busy: true }
    if (!result.locked) throw new Error(`flock failed: ${result.error}`)
    acquired = true
    return { release: () => closeSync(fd) }
  } finally {
    if (!acquired) closeSync(fd)
  }
}
