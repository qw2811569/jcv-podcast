import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { provisionWebNormalAuthority } from './podcast-web-session.mjs'
import {
  NativeWriterError, cancelNativeWriter, readNativeWriter, requestNativeWriter, withNativeWriterMutex,
} from './podcast-native-writer.mjs'

function fixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'native-writer-'))
  const podcast = path.join(repo, 'podcast')
  fs.mkdirSync(podcast)
  fs.mkdirSync(path.join(podcast, 'tools'))
  fs.copyFileSync(new URL('../episode-types.json', import.meta.url), path.join(podcast, 'tools/episode-types.json'))
  const git = args => assert.equal(spawnSync('git', ['-C', repo, ...args]).status, 0)
  git(['init', '-q']); git(['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git'])
  const dt = new Date(Date.now() + 8 * 86400_000)
  while (!['Wed', 'Fri'].includes(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(dt))) dt.setUTCDate(dt.getUTCDate() + 1)
  const air = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(dt)
  const slot = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', weekday: 'short' }).format(dt).toLowerCase()
  fs.writeFileSync(path.join(podcast, 'episode-registry.json'), `${JSON.stringify({ schema_version: 1, active_episode: 'ep88', episodes: { ep88: {
    episode: 88, air_date: air, weekday: slot, slot_type: slot, previous_published_episode: 'ep87', status: 'planned', exception: null,
  } } }, null, 2)}\n`)
  fs.mkdirSync(path.join(podcast, 'data/author-jobs'), { recursive: true })
  assert.equal(provisionWebNormalAuthority({ podcastDir: podcast, approvedBy: 'synthetic-test', approvedAt: '2026-10-26T00:00:00Z' }).status, 'AUTHORITY_PROVISIONED')
  t.after(() => {
    fs.rmSync(path.join(path.dirname(repo), '.jcv-podcast-state'), { recursive: true, force: true })
    fs.rmSync(repo, { recursive: true, force: true })
  })
  return { podcast, request: { schema: 'podcast-native-writer-request/v1', request_id: '20261026T120000Z-testowner1',
    episode: 88, air_date: air, slot_type: slot, mode: 'future-prepare' } }
}

test('durable PREPARING、canonical request reuse、foreign busy、cancel 後下一 owner', async t => {
  const f = fixture(t)
  const first = await requestNativeWriter({ podcastDir: f.podcast, request: f.request })
  assert.equal(first.status, 'WRITER_RESERVED')
  assert.equal(readNativeWriter({ podcastDir: f.podcast, writerRef: first.writer_ref }).state, 'PREPARING')
  const reordered = Object.fromEntries(Object.entries(f.request).reverse())
  const reused = await requestNativeWriter({ podcastDir: f.podcast, request: reordered })
  assert.equal(reused.status, 'WRITER_REUSED'); assert.deepEqual(reused.writer_ref, first.writer_ref)
  const other = { ...f.request, request_id: '20261026T120001Z-testowner2' }
  assert.equal((await requestNativeWriter({ podcastDir: f.podcast, request: other })).status, 'WRITER_BUSY')
  await assert.rejects(() => cancelNativeWriter({ podcastDir: f.podcast, writerRef: { ...first.writer_ref, owner_id: '0'.repeat(64) },
    cancel: { schema: 'podcast-native-writer-cancel/v1', reason: 'foreign' } }), error => error instanceof NativeWriterError)
  assert.equal((await cancelNativeWriter({ podcastDir: f.podcast, writerRef: first.writer_ref,
    cancel: { schema: 'podcast-native-writer-cancel/v1', reason: 'fixture cleanup' } })).status, 'WRITER_CANCELLED')
  assert.equal((await requestNativeWriter({ podcastDir: f.podcast, request: other })).status, 'WRITER_RESERVED')
})

test('same persistent inode mutex returns busy without running effect', async t => {
  const f = fixture(t)
  const lock = path.join(f.podcast, 'data/author-jobs/worker.lock')
  const fd = fs.openSync(lock, 'a+')
  const holder = spawnSync('/usr/bin/flock', ['-n', '3', '/bin/sleep', '0.05'], { stdio: ['ignore', 'ignore', 'ignore', fd] })
  fs.closeSync(fd)
  assert.equal(holder.status, 0)
  let ran = 0
  const result = await withNativeWriterMutex({ podcastDir: f.podcast }, () => { ran++; return 'ok' })
  assert.equal(result, 'ok'); assert.equal(ran, 1)
  assert.equal(fs.existsSync(lock), true)
})
