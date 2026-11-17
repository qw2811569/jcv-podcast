import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { resolveWorkspaceRoot, resolveEnvFile } from '../workspace-roots.mjs'

export function loadBridgeDependencies(podcastDir, options = {}) {
  const workspace = resolveWorkspaceRoot(podcastDir, options)
  const require = createRequire(import.meta.url)
  const WebSocket = require(path.join(workspace, 'node_modules/ws'))
  const values = {}
  for (const line of fs.readFileSync(resolveEnvFile(podcastDir, options), 'utf8').split(/\r?\n/u)) {
    const match = line.match(/^(AGENT_BRIDGE_REMOTE_[A-Z_]+|AGENT_BRIDGE_DASHBOARD_PIN)=(.*)$/u)
    if (!match) continue
    let value = match[2].trim()
    if (value.startsWith("'")) value = value.slice(1, value.lastIndexOf("'"))
    else if (value.startsWith('"')) value = JSON.parse(value)
    values[match[1]] = value
  }
  return { WebSocket, values }
}
