#!/usr/bin/env node
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { backfillDefinitionLock } from './settle-research-mainline.mjs'

export { backfillDefinitionLock }

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [revealEpisode, ...args] = process.argv.slice(2)
    if (!revealEpisode || args.length > 1 || args.some(arg => arg !== '--write')) {
      throw Error('Usage: backfill-definition-lock.mjs <ep66|ep68> [--write]')
    }
    const write = args.includes('--write')
    const lock = backfillDefinitionLock({ podcastDir: resolve(import.meta.dirname, '..'), revealEpisode, write })
    console.log(write ? 'WROTE' : 'PREVIEW', lock.episode, lock.backfill.ruling_id)
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
