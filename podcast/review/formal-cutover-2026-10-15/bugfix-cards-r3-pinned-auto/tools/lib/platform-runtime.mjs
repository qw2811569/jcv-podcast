// 平台差異只集中在這裡：Mac（launchd）照舊，Linux 暫時運行時不再碰 /private/tmp、lockf。
// 只放「Mac 寫死、Linux 會靜默壞掉」的兩件事：暫存區磁碟檢查路徑、release producer 鎖的唯讀探測。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

export const LINUX_FLOCK_BIN = '/usr/bin/flock'
export const PRODUCER_LOCK_CONFLICT_RC = 75

// 模型子程序與 shell pipeline 寫暫存的地方。Mac 維持原本的 /private/tmp；
// Linux 沒有 /private/tmp（statfs 回 ENOENT＝永遠 WAITING_DISK_SPACE），改量 os.tmpdir() 的真實掛載點。
export function scratchTempDir(platform = process.platform, tmpdir = os.tmpdir) {
  return platform === 'darwin' ? '/private/tmp' : path.resolve(tmpdir())
}

/**
 * 唯讀探測 release producer 鎖：只回答「現在有沒有 producer 持鎖」，不建立、不截斷、不刪、不換 inode。
 * free＝鎖檔不存在或探到沒人持有；held＝有人持有；unknown＝任何看不清的情況（呼叫端一律當忙，fail-closed）。
 * 不看 PID、不看 mtime：鎖只認 OS advisory lock 本身。
 */
export function probeReleaseProducerLock(root, { platform = process.platform, runner = spawnSync, flockBin = LINUX_FLOCK_BIN } = {}) {
  const lock = path.join(root, '.tmp/post-close/producer.lock')
  let before
  try { before = fs.lstatSync(lock) } catch (error) {
    return error.code === 'ENOENT' ? { state: 'free', reason: 'LOCK_FILE_ABSENT' } : { state: 'unknown', reason: `LSTAT_${error.code ?? 'FAILED'}` }
  }
  if (before.isSymbolicLink() || !before.isFile()) return { state: 'unknown', reason: 'LOCK_NOT_REGULAR_FILE' }
  if (platform === 'darwin') {
    // 原 Mac 行為：-n 不建檔、-k 不刪檔；lockf 自己 open 唯讀探測。
    const probe = runner('/usr/bin/lockf', ['-s', '-n', '-k', '-t', '0', lock, '/usr/bin/true'], { encoding: 'utf8' })
    if (probe.error) return { state: 'unknown', reason: `LOCKF_${probe.error.code ?? 'ERROR'}` }
    if (probe.status === 0) return { state: 'free', reason: 'LOCKF_FREE' }
    return probe.status === PRODUCER_LOCK_CONFLICT_RC ? { state: 'held', reason: 'LOCKF_HELD' } : { state: 'unknown', reason: `LOCKF_EXIT_${probe.status}` }
  }
  let fd
  try { fd = fs.openSync(lock, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) } catch (error) {
    // 探測與 open 之間被刪：仍視為看不清，不當作沒有 producer。
    return { state: 'unknown', reason: `OPEN_${error.code ?? 'FAILED'}` }
  }
  try {
    const opened = fs.fstatSync(fd)
    if (!opened.isFile() || opened.ino !== before.ino || opened.dev !== before.dev) return { state: 'unknown', reason: 'LOCK_INODE_CHANGED' }
    // flock 拿到的是我們這個 fd 的 open file description；子程序結束後鎖跟著這個 fd，下面 closeSync 即放掉。
    const probe = runner(flockBin, ['-n', '-E', String(PRODUCER_LOCK_CONFLICT_RC), '3'], { stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8' })
    if (probe.error) return { state: 'unknown', reason: `FLOCK_${probe.error.code ?? 'ERROR'}` }
    if (probe.status === 0) return { state: 'free', reason: 'FLOCK_FREE' }
    if (probe.status === PRODUCER_LOCK_CONFLICT_RC) return { state: 'held', reason: 'FLOCK_HELD' }
    return { state: 'unknown', reason: probe.signal ? `FLOCK_SIGNAL_${probe.signal}` : `FLOCK_EXIT_${probe.status}` }
  } finally { fs.closeSync(fd) }
}
