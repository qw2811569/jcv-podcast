import fs from 'node:fs'
import path from 'node:path'

const sourceTools = path.resolve(import.meta.dirname, '..')

// Real R064/R066 imports, including the cycle through seat-policy and preflight.
// Keep the list explicit: a new dependency must fail the isolated-load witness.
const modules = [
  'lib/friday-copy-amendment.mjs',
  'lib/friday-release-markers.mjs',
  'lib/ep62-promotion-state.mjs',
  'lib/ep62-reselection.mjs',
  'lib/ep62-copy-cleanup.mjs',
  'lib/friday-copy-cleanup-text.mjs',
  'lib/disclosure-stock-name.mjs',
  'lib/biaotai-seat-policy.mjs',
  'lib/q1-sector-confirmation.mjs',
  'lib/shared-rules.mjs',
  'lib/strategy-governance.mjs',
  'lib/workspace-roots.mjs',
  'preflight-new-call.mjs',
]

export function installFridayCopyFixture(toolsDir) {
  if (path.basename(toolsDir) !== 'tools') {
    throw new Error(`installFridayCopyFixture expects a tools directory, got ${toolsDir}`)
  }
  for (const rel of modules) {
    const target = path.join(toolsDir, rel)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(sourceTools, rel), target)
  }
  const sharedRulesDest = path.resolve(toolsDir, '../data/shared-rules.json')
  fs.mkdirSync(path.dirname(sharedRulesDest), { recursive: true })
  fs.copyFileSync(path.resolve(sourceTools, '../data/shared-rules.json'), sharedRulesDest)
}
