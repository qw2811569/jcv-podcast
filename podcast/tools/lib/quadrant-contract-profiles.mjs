// Versioned Q1–Q4 issuance authority shared by renderer and owner-ruled freeze.
import fs from 'node:fs'
import { createHash } from 'node:crypto'

export const UNIFIED_RULER_FROM_EPISODE = 84
const LEGACY_PROFILE_SHA256 = '6481deae70d08c5a5dfda2a9ad2190b2126d9a47050938bee7de8a5778a782ec'
const EP84_PROFILE_SHA256 = '302f7e693d2dab590874d20b3c6b83ede96dd5aa54deffa020839fc31e6480d5'

function parseEpisodeNumber(episode) {
  if (episode == null) return null
  if (Number.isInteger(episode) && episode >= 1) return episode
  if (typeof episode === 'string') {
    const match = /^ep([1-9]\d*)$/iu.exec(episode)
    if (match) return Number(match[1])
  }
  throw new Error('無效的集數')
}

export function loadQuadrantContractProfiles(episode = null) {
  const episodeNumber = parseEpisodeNumber(episode)
  const unified = episodeNumber !== null && episodeNumber >= UNIFIED_RULER_FROM_EPISODE
  const bytes = fs.readFileSync(
    unified
      ? new URL('./quadrant-contract-profiles-ep84.json', import.meta.url)
      : new URL('./quadrant-contract-profiles.json', import.meta.url),
  )
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const expected = unified ? EP84_PROFILE_SHA256 : LEGACY_PROFILE_SHA256
  if (sha256 !== expected) throw new Error('repo profile source SHA 不符')
  const relPath = unified
    ? 'tools/lib/quadrant-contract-profiles-ep84.json'
    : 'tools/lib/quadrant-contract-profiles.json'
  return { ...JSON.parse(bytes), profile_source: { path: relPath, sha256 } }
}
