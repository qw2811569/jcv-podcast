import fs from 'node:fs'
import { inspectFridayEventDocuments } from '../../../../../tools/check-friday-events.mjs'
import { loadEpisodeContract } from '../../../../../tools/lib/episode-contract.mjs'

const root = new URL('../../../../../', import.meta.url).pathname.replace(/\/$/u, '')
const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'ep60' })
const review = JSON.parse(fs.readFileSync(`${root}/ep60/event-review-verdicts.json`, 'utf8'))
const forward = JSON.parse(fs.readFileSync(`${root}/ep60/event-forward-register.json`, 'utf8'))
const baseline = inspectFridayEventDocuments({ review, forward, contract, podcastDir: root, draft: null })
const candidate = structuredClone(forward)
candidate.events[0].disposition = '待查'
const withDisposition = inspectFridayEventDocuments({ review, forward: candidate, contract, podcastDir: root, draft: null })
console.log(JSON.stringify({
  probe: 'real inspectFridayEventDocuments exact-schema behavior',
  baseline_issue_count: baseline.length,
  baseline_issues: baseline,
  added_field: { disposition: '待查' },
  candidate_issue_count: withDisposition.length,
  candidate_new_issues: withDisposition.filter(issue => !baseline.includes(issue)),
  existing_forward_keys: Object.keys(forward.events[0]).sort(),
  existing_review_decision_fields: { outcome: review.events[0].outcome, stance: review.events[0].stance },
  boundary: 'In-memory candidate only; no production artifact was changed. This tests compatibility, not a proposed final vocabulary.',
}, null, 2))
