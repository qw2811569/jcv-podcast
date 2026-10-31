import fs from 'node:fs'
import path from 'node:path'

// The standalone repo owns content and jobs. P1/P2 tools and credentials remain
// explicit host dependencies, never inferred from the former nested checkout.
export function readLocalConfiguration(podcastDir) {
  const repoRoot = path.resolve(podcastDir, '..')
  const file = path.join(repoRoot, '.podcast-local.json')
  if (!fs.existsSync(file)) return {}
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!config || Array.isArray(config) || typeof config !== 'object') throw Error('PODCAST_INVALID_LOCAL_CONFIG')
  return config
}

function absolute(value, name) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error(`PODCAST_INVALID_${name}`)
  return path.normalize(value)
}

export function resolveWorkspaceRoot(podcastDir, { env = process.env } = {}) {
  const config = readLocalConfiguration(podcastDir)
  const value = env.PODCAST_WORKSPACE_ROOT || config.workspaceRoot
  if (!value) throw Error('PODCAST_WORKSPACE_ROOT_UNSET')
  return absolute(value, 'WORKSPACE_ROOT')
}

export function resolveEnvFile(podcastDir, { env = process.env } = {}) {
  const config = readLocalConfiguration(podcastDir)
  return absolute(env.PODCAST_ENV_FILE || config.envFile || path.join(path.resolve(podcastDir, '..'), '.env.local'), 'ENV_FILE')
}

// Same host-local, production SHA-pinned config used by workspace/env routing.
export function recordingNotionWriter(podcastDir) {
  const value = readLocalConfiguration(podcastDir).recordingNotionWriter ?? 'legacy'
  if (!['legacy', 'claude-app'].includes(value)) throw Error('PODCAST_INVALID_RECORDING_NOTION_WRITER')
  return value
}
