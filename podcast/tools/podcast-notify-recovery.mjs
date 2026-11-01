#!/usr/bin/env node
// Explicit operator recovery only. No transport, credential loader or automatic lock removal.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { inspectNotificationRecovery, recoverNotification } from './lib/production-notify.mjs'

export async function main(argv = process.argv.slice(2)) {
  try {
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      'podcast-dir': { type: 'string' }, key: { type: 'string' }, scope: { type: 'string', default: 'primary' },
      channel: { type: 'string' }, 'expect-pid': { type: 'string' }, signature: { type: 'string' },
      resolution: { type: 'string' }, evidence: { type: 'string' }, quiesced: { type: 'boolean', default: false },
    } })
    if (positionals.length !== 1 || !['inspect', 'release-lock', 'ack-unknown'].includes(positionals[0])) throw Error('RECOVERY_USAGE')
    const args = { action: positionals[0], podcastDir: values['podcast-dir'], key: values.key, scope: values.scope,
      channel: values.channel, expectedPid: Number(values['expect-pid']), signature: values.signature,
      resolution: values.resolution, evidence: values.evidence, quiesced: values.quiesced }
    const result = args.action === 'inspect' ? inspectNotificationRecovery(args) : await recoverNotification(args)
    console.log(JSON.stringify(result, null, 2))
    return 0
  } catch (error) {
    // Do not echo arbitrary paths, argument text or original exception messages.
    console.error(/^RECOVERY_[A-Z_]+$/u.test(error.message) || error.message === 'NOTIFY_LOCK_BUSY' ? error.message : 'RECOVERY_FAILED')
    return 2
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main()
