// Read-only adapter to the same pinned freezer CLI. No caller-supplied observations,
// prior version chain, executable, writer, force option or validation callback.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { publishedSnapshotBytes } from './friday-published-snapshot.mjs'

const execute = promisify(execFile)
const freezer = fileURLToPath(new URL('../freeze-published-calls.mjs', import.meta.url))
export async function inspectExpectedPublishedSnapshot(options) {
  const {root, episodeArg, card, policy='quadrants-v2'}=options ?? {}
  if (Object.keys(options ?? {}).some(key=>!['root','episodeArg','card','policy'].includes(key))) {
    throw new Error('PUBLISHED_INSPECTION: unknown option; observations and temporal overrides are not accepted')
  }
  if (typeof root!=='string' || !/^ep\d+$/u.test(episodeArg ?? '')
    || !['quadrants-v2','legacy-card03-card04','thesis-led-public-issuance-v1'].includes(policy)) {
    throw new Error('PUBLISHED_INSPECTION: explicit root/episode/policy required')
  }
  const physical=path.resolve(root)
  if (fs.realpathSync(physical)!==physical) throw new Error('PUBLISHED_INSPECTION: physical root required')
  if (card!==undefined && (typeof card!=='string' || card.startsWith('-') || path.isAbsolute(card)
    || card.split(/[\\/]/u).some(part=>!part || part==='.' || part==='..'))) {
    throw new Error('PUBLISHED_INSPECTION: episode-relative card required')
  }
  const args=[freezer,episodeArg,'--inspect','--inspect-root',physical,'--policy',policy]
  if (card!==undefined) args.push('--card',card)
  let stdout
  try { ({stdout}=await execute(process.execPath,args,{cwd:physical,encoding:'buffer',maxBuffer:32*1024*1024,timeout:120000})) }
  catch (error) { throw new Error(`PUBLISHED_INSPECTION: freezer exit=${error.code ?? 'unknown'} ${error.stderr?.toString() ?? error.message}`) }
  const snapshot=JSON.parse(stdout.toString('utf8'))
  const bytes=Buffer.from(publishedSnapshotBytes(snapshot))
  if (!bytes.equals(stdout)) throw new Error('PUBLISHED_INSPECTION: noncanonical freezer output')
  return {snapshot,bytes}
}

// Mechanical new-lane comparison, not a release attestation. The full verifier
// must additionally prove original archive/ledger/PREPARING and all final gates.
export async function verifyExpectedPublishedSnapshot(options) {
  const {root,episodeArg}=options ?? {}
  if (typeof root!=='string' || !/^ep\d+$/u.test(episodeArg ?? '')) throw new Error('PUBLISHED_BYTES: root/episode required')
  const file=path.join(root,episodeArg,'published-calls.json')
  const before=fs.readFileSync(file)
  const prior=JSON.parse(before.toString('utf8'))
  if (!Array.isArray(prior.published_versions) || prior.published_versions.length!==0) {
    throw new Error('PUBLISHED_HISTORY: new-lane comparison requires the original empty publication chain')
  }
  const result=await inspectExpectedPublishedSnapshot(options)
  if (!fs.readFileSync(file).equals(before)) throw new Error('PUBLISHED_BYTES: current snapshot changed during inspection')
  if (!before.equals(result.bytes)) throw new Error('PUBLISHED_BYTES: current snapshot differs from full independent freezer inspection')
  return result
}
