import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export function fixtureRef(root, relative, bytes) {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, bytes)
  return { path: relative, bytes: Buffer.byteLength(bytes), sha256: createHash('sha256').update(bytes).digest('hex') }
}
