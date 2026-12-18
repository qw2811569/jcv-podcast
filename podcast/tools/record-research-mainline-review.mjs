#!/usr/bin/env node
// Register an existing review. Never issue signatures or change the reviewed files.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { checkProposedMainlineIndex } from './check-research-mainline-strategy.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX as INDEX,
  researchMainlineSha256Bytes as sha,
  validateResearchMainlineIndex,
  validateResearchMainlineReview,
} from './lib/research-mainline-strategy.mjs'

function read(root, relative) {
  const file = path.join(root, relative)
  if (!file.startsWith(root + path.sep) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) {
    throw Error('expected regular file within podcast root')
  }
  return fs.readFileSync(file)
}

export function recordResearchMainlineReview({ podcastDir, reviewPath, indexSha256, write = false }) {
  const root = fs.realpathSync(podcastDir)
  const current = () => {
    const raw = read(root, INDEX)
    if (sha(raw) !== indexSha256) throw Error('stale index SHA')
    return raw
  }
  const index = validateResearchMainlineIndex(JSON.parse(current()))
  if (!/^data\/strategy-evaluation\/research-mainline-review-\d{4}-\d{4}-\d{4}-\d{2}-\d{2}\.json$/u.test(reviewPath)) {
    throw Error('expected podcast-relative research-mainline-review-NNNN-NNNN-YYYY-MM-DD.json')
  }
  const raw = read(root, reviewPath)
  const review = validateResearchMainlineReview(JSON.parse(raw))
  const { start_sequence, end_sequence } = review.range
  if (start_sequence !== (index.reviews.at(-1)?.end_sequence ?? 0) + 1 || end_sequence % 4 !== 0) {
    throw Error('only the next four-week review may be appended')
  }
  if (Date.parse(review.reviewed_at) > Date.now()) throw Error('future review')
  const range = [start_sequence, end_sequence].map(n => String(n).padStart(4, '0')).join('-')
  const refs = Object.values(review.review_evidence_refs)
  for (const ref of [{ path: reviewPath }, ...refs]) {
    if (!path.basename(ref.path).includes(`-${range}-`)) throw Error('review evidence range mismatch')
  }
  const row = { start_sequence, end_sequence, review_ref: { path: reviewPath, sha256: sha(raw) } }
  index.reviews.push(row)
  const last = index.entries.find(entry => entry.sequence === end_sequence)
  if (!last) throw Error('review requires four settled weeks')
  // Checks both signoff.reviewers and the separate memo SHA pins, settlement
  // bytes, metrics, review timing, and the cadence including any later MISSED.
  checkProposedMainlineIndex(root, last.episode, index)
  const verifyEvidence = () => {
    for (const ref of [row.review_ref, ...refs]) {
      const bytes = read(root, ref.path)
      if (!bytes.toString().trim() || sha(bytes) !== ref.sha256) throw Error('review evidence missing or changed')
    }
  }
  if (write) {
    const file = path.join(root, INDEX)
    const lock = path.join(path.dirname(file), '.process-settlement-lock')
    const temporary = `${file}.${randomUUID()}.tmp`
    fs.mkdirSync(lock)
    try {
      fs.writeFileSync(temporary, JSON.stringify(index, null, 2) + '\n', { flag: 'wx' })
      verifyEvidence()
      current()
      fs.renameSync(temporary, file)
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
      fs.rmdirSync(lock)
    }
  } else verifyEvidence()
  return row
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [reviewPath, flag, indexSha256, ...args] = process.argv.slice(2)
    if (flag !== '--index-sha256' || !indexSha256 || args.length > 1 || args.some(arg => arg !== '--write')) {
      throw Error('Usage: record-research-mainline-review.mjs <review> --index-sha256 <sha> [--write]')
    }
    const write = args.includes('--write')
    const row = recordResearchMainlineReview({ podcastDir: path.resolve(import.meta.dirname, '..'),
      reviewPath, indexSha256, write })
    console.log(write ? 'WROTE' : 'PREVIEW', row.start_sequence, row.end_sequence, row.review_ref.sha256)
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
