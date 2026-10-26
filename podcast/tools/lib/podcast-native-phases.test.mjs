import assert from 'node:assert/strict'
import test from 'node:test'

import {
  NativePhaseError,
  prepareNativePhasePacket,
  readNativePhasePacket,
  readNativePhaseState,
  stageNativeResearchReturn,
} from './podcast-native-phases.mjs'

test('desktop phase bootstrap exposes only the four sealed public operations', () => {
  assert.equal(typeof prepareNativePhasePacket, 'function')
  assert.equal(typeof readNativePhasePacket, 'function')
  assert.equal(typeof stageNativeResearchReturn, 'function')
  assert.equal(typeof readNativePhaseState, 'function')
})

test('phase APIs reject an aliased or non-podcast execution root before effects', async () => {
  const expected = error => error instanceof NativePhaseError && error.code === 'NATIVE_PHASE_ROOT_INVALID'
  await assert.rejects(prepareNativePhasePacket({ podcastDir: '/tmp/not-podcast', writerRef: {}, phase: 'research', outputRoot: '/tmp/out' }), expected)
  assert.throws(() => readNativePhasePacket({ podcastDir: '/tmp/not-podcast', writerRef: {}, phaseRef: {}, stagingRoot: '/tmp/out' }), expected)
  await assert.rejects(stageNativeResearchReturn({ podcastDir: '/tmp/not-podcast', writerRef: {}, researchReturn: {}, outputRoot: '/tmp/out' }), expected)
  assert.throws(() => readNativePhaseState({ podcastDir: '/tmp/not-podcast', writerRef: {} }), expected)
})
