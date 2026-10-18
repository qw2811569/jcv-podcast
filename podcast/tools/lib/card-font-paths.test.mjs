import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cardFontUrl } from './card-font-paths.mjs'

const name = 'Gloock-Regular.ttf'
const source = path.resolve(import.meta.dirname, '../../vendor/fonts', name)
test('an explicit render font root preserves exact deployment URLs and verifies the font bytes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-font-root-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.copyFileSync(source, path.join(dir, name))
  assert.equal(fileURLToPath(cardFontUrl(name, { fontRoot: dir })), path.join(dir, name))
  assert.equal(fileURLToPath(cardFontUrl(name)), source)
})
test('an alternate font root cannot substitute different font bytes or an alias', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-font-root-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, name), 'different font')
  assert.throws(() => cardFontUrl(name, { fontRoot: dir }), /CARD_FONT_BYTES_DIFFER/)
  fs.unlinkSync(path.join(dir, name))
  fs.symlinkSync(source, path.join(dir, name))
  assert.throws(() => cardFontUrl(name, { fontRoot: dir }), /CARD_FONT_NOT_REGULAR/)
  assert.throws(() => cardFontUrl(name, { fontRoot: 'relative' }), /CARD_FONT_ROOT_ABSOLUTE/)
})
