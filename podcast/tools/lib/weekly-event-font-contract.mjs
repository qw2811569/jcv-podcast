import crypto from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cardFontUrl } from './card-font-paths.mjs'

export const WEEKLY_EVENT_FONT_CONTRACT = 'weekly-events-bundled/v1'
// Pinned vendor inputs, not values copied from a browser readback or episode QA config.
const fonts = [
  ['Noto Sans TC Local', 'NotoSansTC-VariableFont_wght.ttf', '864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f', 'NotoSansTC-Thin'],
  ['Noto Serif TC', 'NotoSerifTC-VariableFont_wght.ttf', '0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6', 'NotoSerifTC-ExtraLight'],
  ['Gloock', 'Gloock-Regular.ttf', 'e86b4ce66dbd3f1f83eee8db99ec96e0da1128c3f53df0e9b3b7472025dfe960', 'Gloock-Regular'],
  ['PlexMono', 'IBMPlexMono-Regular.ttf', 'ab08018ccd276b79fb2c636bb95b9c543598f9d50505fe92506fcb4dae7810cd', 'IBMPlexMono-Regular'],
  ['PlexMonoB', 'IBMPlexMono-Bold.ttf', 'dbd2a2fb024579438d6400a84e57579bfd2dbe67c306c8fd9fde92a61e4f2eea', 'IBMPlexMono-Bold'],
]
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

export function weeklyEventFontContractErrors(integrity, loadedFonts) {
  const errors = []
  const declarations = integrity.declarations
  if (declarations.imports.length || declarations.inaccessibleStylesheets.length
    || integrity.remoteResources.length || integrity.dynamicFontFaces.length) errors.push('事件字型只允許受控本地靜態 font-face')
  if (declarations.fontFaces.length !== fonts.length || integrity.localFonts.length !== fonts.length) errors.push('事件字型必須恰好五份宣告及本地 binary')
  for (const [family, file, expectedSha] of fonts) {
    const url = cardFontUrl(file)
    const cssFamily = family.includes(' ') ? `"${family}"` : family
    const rules = declarations.fontFaces.filter((rule) => rule.includes(`font-family: ${cssFamily};`))
    const weight = file.includes('Variable') ? '100 900' : file.includes('Bold') ? '700' : '400'
    const expectedRule = `@font-face { font-family: ${cssFamily}; src: url("${url}") format("truetype"); font-style: normal; font-weight: ${weight}; font-display: block; }`
    if (rules.length !== 1 || rules[0] !== expectedRule) errors.push(`事件字型宣告不符：${family}`)
    const actual = integrity.localFonts.filter((entry) => entry.url === url)
    if (actual.length !== 1 || actual[0].sha256 !== expectedSha
      || sha(fs.readFileSync(fileURLToPath(url))) !== expectedSha) errors.push(`事件字型 binary 不符：${file}`)
    if (loadedFonts[family] !== true) errors.push(`事件字型未載入：${family}`)
  }
  const allowed = new Set(fonts.map((font) => font[3]))
  for (const font of integrity.platformFonts) {
    if (!font.isCustomFont || !allowed.has(font.postScriptName)) errors.push(`事件字型落到非受控 glyph：${font.postScriptName}`)
  }
  if (!integrity.platformFonts.length) errors.push('事件字型缺 painted glyph 證據')
  return errors
}
