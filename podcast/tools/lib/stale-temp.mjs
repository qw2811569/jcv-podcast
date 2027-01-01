import fs from 'node:fs'
import path from 'node:path'

/** @param {unknown} error */
function failureReason(error) {
  if (!(error instanceof Error)) return String(error)
  return 'code' in error && typeof error.code === 'string' ? error.code : error.message
}

// 先看完整個候選目錄，裡面有捷徑或特殊檔就原樣保留。
/** @param {string} dir */
function checkTree(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.isDirectory()) checkTree(path.join(dir, item.name))
    else if (!item.isFile()) throw new Error(item.isSymbolicLink() ? 'symlink' : '特殊檔案')
  }
}

/**
 * @param {Array<{
 *   dir: string,
 *   pattern: RegExp,
 *   directory?: boolean,
 *   eligible?: (file: string, stat: import('node:fs').Stats) => boolean
 * }>} groups
 */
export function sweepStaleTemps(groups) {
  let removed = 0
  /** @type {string[]} */
  const skipped = []
  for (const { dir, pattern, directory = false, eligible } of groups) {
    let names
    try {
      const parent = fs.lstatSync(dir, { throwIfNoEntry: false })
      if (!parent) continue
      if (!parent.isDirectory()) throw new Error(parent.isSymbolicLink() ? 'symlink' : '非目錄')
      names = fs.readdirSync(dir)
    } catch (error) {
      skipped.push(failureReason(error))
      continue
    }
    for (const name of names) {
      if (!pattern.test(name)) continue
      const file = path.join(dir, name)
      try {
        const stat = fs.lstatSync(file)
        if (stat.isSymbolicLink()) throw new Error('symlink')
        if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error('類型不符')
        if (eligible && !eligible(file, stat)) continue
        if (directory) checkTree(file)
        fs.rmSync(file, { recursive: directory })
        removed++
      } catch (error) {
        skipped.push(failureReason(error))
      }
    }
  }
  if (removed) console.log(`收掉上次中斷留下的 ${removed} 個暫存檔`)
  if (skipped.length) console.log(`有 ${skipped.length} 個暫存檔沒收：${[...new Set(skipped)].join('、')}`)
}
