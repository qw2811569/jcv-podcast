import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import { genuineEpisode } from './podcast-web-session.test.mjs'
import { provisionWebNormalAuthority } from './podcast-web-session.mjs'
import { prepareNativePhasePacket } from './podcast-native-phases.mjs'
import { requestNativeWriter } from './podcast-native-writer.mjs'

test('LOCAL_SYNTHETIC normal bootstrap emits a self-contained research packet', async t => {
  const f = genuineEpisode(t, 'wed', { stopAt: 'research-brief', episodeNumber: 58, freeze: false })
  const repo = path.dirname(f.root)
  const git = (args) => assert.equal(Bun === undefined, false)
  // The fixture is an independent local repository; configuring origin never accesses the network.
  const { spawnSync } = await import('node:child_process')
  assert.equal(spawnSync('git', ['-C', repo, 'init', '-q']).status, 0)
  assert.equal(spawnSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git']).status, 0)
  provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'local-synthetic-owner', approvedAt: '2026-10-27T00:00:00Z' })
  t.mock.timers.enable({ apis: ['Date'], now: f.now })
  const request = { schema: 'podcast-native-writer-request/v1', request_id: '20261027T000000Z-bootstrap1', episode: 58,
    air_date: f.entry.air_date, slot_type: 'wed', mode: 'normal' }
  const reserved = await requestNativeWriter({ podcastDir: f.root, request })
  const outputRoot = fs.mkdtempSync(path.join(path.dirname(f.root), 'native-output-'))
  const prepared = await prepareNativePhasePacket({ podcastDir: f.root, writerRef: reserved.writer_ref, phase: 'research', outputRoot })
  const manifest = JSON.parse(fs.readFileSync(prepared.packet_ref.manifest_ref.path, 'utf8'))
  assert.equal(manifest.schema, 'podcast-native-research-packet/v2')
  assert.ok(manifest.files.length > 5)
  assert.ok(manifest.files.every(member => fs.existsSync(path.join(path.dirname(prepared.packet_ref.manifest_ref.path), member.packet_path))))
  const driver = path.resolve(import.meta.dirname, '../testlib/native-bootstrap-provider.mjs')
  const returnDir = path.join(outputRoot, 'provider-return')
  const child = spawnSync(process.execPath, ['--experimental-permission', `--allow-fs-read=${driver}`, `--allow-fs-read=${path.dirname(prepared.packet_ref.manifest_ref.path)}`,
    `--allow-fs-write=${returnDir}`, driver, prepared.packet_ref.manifest_ref.path, returnDir, path.join(f.root, 'episode-registry.json')],
  { encoding: 'utf8' })
  assert.equal(child.status, 0, `${child.stdout}${child.stderr}`)
  const proof = JSON.parse(fs.readFileSync(path.join(returnDir, 'provider-proof.json'), 'utf8'))
  assert.equal(proof.denied, true)
  assert.equal(proof.read.length, manifest.files.length)
  assert.ok(proof.read.every(member => member.actual_bytes === member.bytes))
})
