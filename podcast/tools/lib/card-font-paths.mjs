import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'

export function cardFontUrl(name, { fontRoot = process.env.PODCAST_CARD_FONT_ROOT } = {}) {
  if (!/^[A-Za-z0-9_-]+\.ttf$/u.test(name)) throw Error('CARD_FONT_INVALID_NAME')
  const file = path.resolve(import.meta.dirname, '../../vendor/fonts', name)
  if (!fs.existsSync(file)) throw Error(`CARD_FONT_MISSING ${name}`)
  if (!fontRoot) return pathToFileURL(file).href
  // An isolated replay may name the deployment's font directory in its HTML.
  // The requested font must still be the exact font shipped with this code.
  if (!path.isAbsolute(fontRoot)) throw Error('CARD_FONT_ROOT_ABSOLUTE')
  if (fs.realpathSync(fontRoot) !== path.resolve(fontRoot)) throw Error('CARD_FONT_NOT_REGULAR')
  const alternate = path.join(fontRoot, name)
  const stat = fs.lstatSync(alternate)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw Error('CARD_FONT_NOT_REGULAR')
  const hash = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
  if (hash(alternate) !== hash(file)) throw Error('CARD_FONT_BYTES_DIFFER')
  return pathToFileURL(alternate).href
}
