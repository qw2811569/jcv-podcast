import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { resolveWorkspaceRoot, resolveEnvFile } from '../workspace-roots.mjs'

export function redactBridgeDiagnostic(text, secrets = []) {
  // Only use values already in scope at the authenticated transport. Never
  // reopen the credential file from a logger or downstream collector.
  text = String(text)
  for (const secret of [...new Set(secrets.filter(Boolean))].sort((a, b) => b.length - a.length)) {
    text = text.replaceAll(secret, '[REDACTED]')
  }
  return String(text)
    .replace(/\b((?:https?|wss?):\/\/)[^\s/]+@/giu, '$1[REDACTED]@')
    .replace(/\b((?:set-cookie|cookie|(?:proxy-)?authorization)["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[^\r\n]*)/giu, '$1[REDACTED]')
    .replace(/\bBearer\s+[\w.~+/=-]+/giu, 'Bearer [REDACTED]')
    .replace(/\b((?:[\w-]*token|[\w-]*password|api[_-]?key|client[_-]?secret|(?:AGENT_BRIDGE_(?:REMOTE|DASHBOARD)_)?pin)["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[^\s&,;'"}]+)/giu, '$1[REDACTED]')
    .replace(/\b(?:sk-[\w-]{8,}|gh[pousr]_[\w-]{8,}|github_pat_[\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/gu, '[REDACTED]')
}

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
