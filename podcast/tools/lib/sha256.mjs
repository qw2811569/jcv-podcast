import crypto from 'node:crypto'
import fs from 'node:fs'

/**
 * @param {string | NodeJS.ArrayBufferView} bytesOrText
 * @returns {string}
 */
export function sha256(bytesOrText) {
  return crypto.createHash('sha256').update(bytesOrText).digest('hex')
}

/**
 * @param {import('node:fs').PathOrFileDescriptor} file
 * @returns {string}
 */
export function sha256File(file) {
  return sha256(fs.readFileSync(file))
}
