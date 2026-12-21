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
