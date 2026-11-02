// Test-only font inputs. Binary hashes and licenses are recorded in card-qa-fonts.json.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const hash = value => createHash('sha256').update(value).digest('hex')
const receipt = JSON.parse(fs.readFileSync(new URL('card-qa-fonts.json', import.meta.url)))
const faces = receipt.faces.map(face => {
  const file = fs.realpathSync(fileURLToPath(new URL(face.path, import.meta.url)))
  assert.equal(hash(fs.readFileSync(file)), face.sha256, `fixture font binary drift: ${face.path}`)
  return { ...face, url: pathToFileURL(file).href, bytes: fs.statSync(file).size }
})
const facesFor = kind => {
  assert.ok(receipt.platformHashes[kind], `unknown fixture font profile: ${kind}`)
  return kind === 'prose' || kind === 'friday'
    ? faces.filter(face => face.family === 'Noto Sans TC')
    : faces
}
const declarationsFor = fonts => fonts.map(face => {
  const family = face.family.includes(' ') ? `"${face.family}"` : face.family
  return `@font-face { font-family: ${family}; src: url("${face.url}");${face.weight ? ` font-weight: ${face.weight};` : ''} }`
}).sort()

// Prepare trusted fixture HTML once, before applying any adversarial mutations.
export function portableCardHtml(html, kind = 'friday') {
  const fonts = facesFor(kind)
  const fallback = fonts.some(face => face.family === 'Fixture Fallback') ? ', "Fixture Fallback"' : ''
  const css = `${declarationsFor(fonts).join('\n')}\nhtml, body { font-family: "Noto Sans TC"${fallback}; }`
  return html.replace(/@import\s+url\([^)]*\)\s*;/gu, '')
    .replace(/@font-face\s*\{[^}]*\}/gu, '')
    .replace(/font-family:([^;}]+)/gu, `font-family:$1${fallback}`)
    .replace(/sans-serif/gu, `"Noto Sans TC"${fallback}`)
    .replace('</style>', `${css}\n</style>`)
}
export function fixtureFontIntegrity(kind) {
  const fonts = facesFor(kind)
  const localFonts = fonts.map(({ url, sha256, bytes }) => ({ url, sha256, bytes }))
    .sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0)
  return {
    declarations: hash(JSON.stringify({ imports: [], fontFaces: declarationsFor(fonts), inaccessibleStylesheets: [] })),
    localFonts: hash(JSON.stringify(localFonts)),
    platformFonts: receipt.platformHashes[kind],
    remoteResources: hash('[]'),
    systemFontFiles: [],
  }
}
