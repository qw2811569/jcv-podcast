// Versioned Q2–Q4 issuance authority shared by renderer and owner-ruled freeze.
import fs from 'node:fs'
import { createHash } from 'node:crypto'

export function loadQuadrantContractProfiles() {
  const bytes = fs.readFileSync(new URL('./quadrant-contract-profiles.json', import.meta.url))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== '6481deae70d08c5a5dfda2a9ad2190b2126d9a47050938bee7de8a5778a782ec') throw new Error('repo profile source SHA 不符')
  return { ...JSON.parse(bytes), profile_source: { path: 'tools/lib/quadrant-contract-profiles.json', sha256 } }
}
