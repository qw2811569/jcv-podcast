#!/usr/bin/env node
// Existing staged recording delivery; --resync accepts a version-bound request.
// Neither path modifies canonical scripts or claims recording-ready status.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openNotionClient } from './lib/notion-stdio-client.mjs'
import { runStagedRecordingSync } from './lib/staged-recording-sync.mjs'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [episode, flag, request, ...extra] = process.argv.slice(2)
if (!/^ep[1-9][0-9]*$/u.test(episode ?? '') || extra.length ||
  (flag !== undefined && (flag !== '--resync' || !request)) || (flag === undefined && request !== undefined)) {
  throw Error('用法：node tools/sync-staged-recording-notion.mjs ep<N> [--resync REQUEST.json]')
}
const state = await runStagedRecordingSync({ podcastDir: root, episode,
  resyncRequestPath: request ? path.resolve(request) : null, openClient: openNotionClient })
console.log(JSON.stringify({ episode, status: state.status, url: state.page_url,
  paragraphs: state.paragraphs.length, projection_sha256: state.projection_sha256,
  readback_at: state.readback_at, resync_history: state.resync_history }, null, 2))
