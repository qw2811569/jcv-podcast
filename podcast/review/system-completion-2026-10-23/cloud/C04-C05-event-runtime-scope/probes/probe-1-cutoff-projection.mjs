import fs from 'node:fs'
import { fridayInputReadiness } from '../../../../../tools/lib/friday-fixed-units.mjs'

const root = new URL('../../../../../', import.meta.url).pathname.replace(/\/$/u, '')
const source = JSON.parse(fs.readFileSync(`${root}/ep60/event-forward-register.json`, 'utf8'))
const cutoff = '2026-10-23'
const result = fridayInputReadiness({
  contract: { episode: 66, episodeArg: 'ep66', slotType: 'fri', registry: { air_date: cutoff } },
  podcastDir: root,
  inputs: { priorFriday: 'ep60', calls: [], events: source.events, previews: [], biaotai: {
    episode_contract: { episode: 'ep66' }, market_calendar: { selection_slot_date: cutoff },
    main_ranking: [], expressed_ranking: [], flow_out_ranking: [], divergence_ranking: [],
  } },
})
console.log(JSON.stringify({
  probe: 'real fridayInputReadiness cutoff projection', cutoff,
  input_event_count: source.events.length,
  returned_event_count: result.events.length,
  input_issues: result.inputIssues,
  returned: result.events.map(event => ({
    event_id: event.event_id, date: event.date, checkpoint: event.checkpoint,
    expired_by_cutoff: event.date <= cutoff,
    has_disposition: Object.hasOwn(event, 'disposition'),
    stance: event.stance,
  })),
  boundary: 'The production helper was executed with producer-shaped inputs. expired_by_cutoff is probe annotation; the helper itself performs no cutoff projection.',
}, null, 2))
