// One bounded independent consumer experiment. LOCAL SYNTHETIC, no injected checker.
// Imports frozen candidate; all mutable fixtures belong to /tmp.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const repo = process.argv[2]
const tool = relative => pathToFileURL(path.join(repo, 'podcast/tools', relative)).href
const ws = await import(tool('lib/podcast-web-session.mjs'))
const { genuineEpisode, authorRaw3 } = await import(tool('lib/podcast-web-session.test.mjs'))
const { buildCoworkBrief, writeCoworkBrief } = await import(tool('build-cowork-brief.mjs'))
const { checkCoworkBrief } = await import(tool('check-cowork-brief.mjs'))
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const cleanups = []
const t = { after: fn => cleanups.push(fn) }
const tmp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c08-pi-resume-')); cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
function tree(root) {
  const rows = []
  const visit = dir => { for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, ent.name)
    if (ent.isDirectory()) visit(file)
    else rows.push([path.relative(root, file), hash(fs.readFileSync(file))])
  } }
  visit(root)
  return hash(JSON.stringify(rows))
}
const rows = []
try {
  for (const lateResearch of [false, true]) {
    const f = genuineEpisode(t, 'wed')
    for (const args of [['init', '-q'], ['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git']]) {
      const git = spawnSync('git', ['-C', path.dirname(f.root), ...args], { encoding: 'utf8' })
      assert.equal(git.status, 0, git.stderr)
    }
    const authority = ws.provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'LOCAL SYNTHETIC independent reviewer', approvedAt: '2026-09-01T00:00:00Z' })
    assert.equal(authority.status, 'AUTHORITY_PROVISIONED')
    const outputs = [tmp(), tmp()]
    const base = { enabled: true, podcastDir: f.root, now: f.now }
    const packets = outputs.map(outputRoot => ws.exportWebNormalPacket({ ...base, outputRoot }))
    assert.ok(packets.every(p => p.status === 'PACKET_STAGED'))
    assert.equal(packets[0].packet_id, packets[1].packet_id)
    const raw = authorRaw3(f)
    const args = { ...base, now: f.now.toISOString(), outputRoot: outputs[0], packetId: packets[0].packet_id, raw3: raw, requestId: 'historical-winner' }
    const childFile = path.join(tmp(), 'reserve-and-kill.mjs')
    fs.writeFileSync(childFile, `
      import { stageWebNormalRaw3 } from ${JSON.stringify(tool('lib/podcast-web-session.mjs'))};
      const args=JSON.parse(process.argv[2]);
      stageWebNormalRaw3({...args, now:new Date(args.now), faults:at=>{if(at==='reserved')process.kill(process.pid,'SIGKILL')}});
    `)
    const killed = spawnSync(process.execPath, [childFile, JSON.stringify(args)], { encoding: 'utf8' })
    assert.equal(killed.signal, 'SIGKILL', killed.stderr)
    const subject = ws.normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
    const lineage = path.join(authority.root, f.ep, 'normal-lineage', subject.id)
    const reservationFile = path.join(lineage, 'reservations/r0.json')
    const reservationBytes = fs.readFileSync(reservationFile)
    const reservation = JSON.parse(reservationBytes)
    const historicalTree = tree(authority.root)
    let newPacket = null
    let writingCheck = null
    if (lateResearch) {
      // Valid new current source, not a broken fixture: append research, run the
      // real writing brief builder/checker. The reserved historical raw/context
      // and its packet are untouched in both output roots.
      fs.appendFileSync(path.join(f.root, f.ep, 'cowork/staged/research-pack.md'), '\n晚到研究：這段不應取代已保留 revision 的歷史研究。\n')
      const brief = buildCoworkBrief({ podcastDir: f.root, episodeArg: f.ep, phase: 'writing' })
      writeCoworkBrief({ podcastDir: f.root, brief })
      writingCheck = checkCoworkBrief({ podcastDir: f.root, episodeArg: f.ep, phase: 'writing' }).ok
      assert.equal(writingCheck, true)
      fs.writeFileSync(path.join(f.root, f.ep, 'cowork/review.md'), '# 晚到 review，不是 winner merge base\n')
      newPacket = ws.exportWebNormalPacket({ ...base, outputRoot: outputs[1] })
      assert.equal(newPacket.status, 'PACKET_STAGED', JSON.stringify(newPacket))
      assert.notEqual(newPacket.packet_id, packets[0].packet_id)
    }
    const submit = packetId => ws.stageWebNormalRaw3({ ...base, outputRoot: outputs[1], packetId, raw3: raw, requestId: 'cross-process-resumer' })
    const resume = submit(packets[0].packet_id)
    const usingNewPacket = newPacket ? submit(newPacket.packet_id) : null
    const read = ws.readNormalLineage({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot })
    const row = {
      case: lateResearch ? 'SIGKILL_then_valid_late_research_reprepare_and_review' : 'SIGKILL_pristine_cross_output_control',
      killed: killed.signal, writing_checker_ok: writingCheck,
      current_source: ws.inspectWebNormalSource(base).status,
      historical_packet: packets[0].packet_id, new_packet: newPacket?.packet_id ?? null,
      historical_context: reservation.context_digest,
      resume_old_packet: resume.status, resume_old_errors: resume.errors ?? [],
      resume_new_packet: usingNewPacket?.status ?? null,
      reservation_bytes_preserved: fs.readFileSync(reservationFile).equals(reservationBytes),
      reservation_files: fs.readdirSync(path.join(lineage, 'reservations')).sort(),
      authority_tree_preserved: tree(authority.root) === historicalTree,
      readback_status: read.status, completed: read.completed,
    }
    if (!lateResearch) {
      assert.equal(resume.status, 'CANDIDATE_STAGED_FOR_REVIEW', JSON.stringify(resume))
      assert.equal(resume.resumed, true)
      assert.equal(resume.budget_consumed, false)
      const envelope = JSON.parse(fs.readFileSync(path.join(lineage, 'revisions/r0/derived/envelope.json')))
      assert.equal(envelope.request_id, 'historical-winner')
    }
    rows.push(row)
  }
  const blocked = rows[1].resume_old_packet !== 'CANDIDATE_STAGED_FOR_REVIEW'
  console.log(JSON.stringify({ node: process.version, fixtures: 'LOCAL SYNTHETIC', rows, historical_resume_blocked: blocked }, null, 2))
  process.exitCode = blocked ? 1 : 0
} finally { for (const fn of cleanups.reverse()) fn() }
