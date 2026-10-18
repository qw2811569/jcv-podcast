import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { bindResearchCardOwner } from './lib/research-card-lane.mjs'

// Synthetic bytes only. Test the actual shared consumer, with either ancestor
// selectable for a reproducible integration RED; never launch a model/service.
async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-r11-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.cpSync(import.meta.dirname, path.join(root, 'tools'), { recursive: true })
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../node_modules'), path.join(root, 'node_modules'))
  if (process.env.LEDGER_R11_BASELINE) fs.writeFileSync(path.join(root, 'tools/run-podcast-card-job.mjs'),
    execFileSync('git', ['show', `${process.env.LEDGER_R11_BASELINE}:podcast/tools/run-podcast-card-job.mjs`], { cwd: import.meta.dirname }))
  const write = (rel, value) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }
  write('episode-registry.json', { schema_version: 1, active_episode: 'ep60', episodes: { ep60: {
    episode: 60, air_date: '2026-10-02', weekday: 'fri', slot_type: 'fri', status: 'in_production',
    previous_published_episode: 'ep59', exception: null } } })
  write('ep60/cowork/brief.research.json', { required_inputs: [] })
  write('ep60/deliverables.json', { artifacts: {
    friday_carousel: { source_html: 'cards/public.html', card1: 'cards/public.png', evidence: 'wrapup-r2-receipts/firstory.html' },
    weekly_event_review: { card: 'other/public.png' }
  } })
  for (const rel of ['cards/public.html', 'cards/public.png', 'wrapup-r2-receipts/firstory.html', 'other/public.png']) write(`ep60/${rel}`, `synthetic ${rel}`)
  bindResearchCardOwner(root, 'ep60')
  const api = await import(pathToFileURL(path.join(root, 'tools/run-podcast-card-job.mjs')))
  return { root, write, ...api }
}

test('research subject keeps R7 Firstory exclusion while retaining public-byte invalidation', async t => {
  const f = await fixture(t)
  const before = f.cardSubject(f.root, 'ep60')
  f.write('ep60/wrapup-r2-receipts/firstory.html', 'updated synthetic source receipt')
  assert.equal(f.cardSubject(f.root, 'ep60'), before, 'source evidence must not become public pixels')
  f.write('ep60/cards/public.png', 'changed public bytes')
  assert.notEqual(f.cardSubject(f.root, 'ep60'), before, 'actual public bytes remain signed')
})

test('R7 subject and source reader keep PR20 research ownership and journal', async t => {
  const f = await fixture(t)
  const before = f.cardSubject(f.root, 'ep60')
  f.write('ep60/other/public.png', 'parallel unreviewed role changes')
  assert.equal(f.cardSubject(f.root, 'ep60'), before, 'parallel role cannot invalidate research signature')
  const source = f.cardSourceSnapshot(f.root, 'ep60')
  assert.ok(Object.hasOwn(source, 'data/research-card-jobs/ep60/friday-release.jsonl'))
  assert.equal(Object.hasOwn(source, 'data/card-jobs/ep60/friday-release.jsonl'), false)
  f.write('data/research-card-jobs/ep60/friday-release.jsonl', '{"stage":"PROMOTED"}\n')
  assert.notEqual(f.cardSourceSnapshot(f.root, 'ep60')['data/research-card-jobs/ep60/friday-release.jsonl'], null)
})
