import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function cardFontUrl(name) {
  if (!/^[A-Za-z0-9_-]+\.ttf$/u.test(name)) throw Error('CARD_FONT_INVALID_NAME')
  const file = path.resolve(import.meta.dirname, '../../vendor/fonts', name)
  if (!fs.existsSync(file)) throw Error(`CARD_FONT_MISSING ${name}`)
  return pathToFileURL(file).href
}
