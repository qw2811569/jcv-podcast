#!/usr/bin/env node
// 週二 T−1 只讀提醒：到期判準沿用 brief builder；不建立或凍結研究原料。
import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { assertW04Q4Due, readJsonInput, verifyQ4WeekAdoption } from './build-cowork-brief.mjs'
import { findCurriculumWeek, loadCurriculum, stampDate } from './check-industry-map-curriculum.mjs'

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function args(argv) {
  const values = new Map()
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--episode', '--today', '--root'].includes(argv[i]) || !argv[i + 1]) throw Error(`未知或缺參數：${argv[i] ?? ''}`)
    values.set(argv[i], argv[i + 1])
  }
  if (!/^ep\d+$/u.test(values.get('--episode') ?? '')) throw Error('--episode 必須是 exact ep<N>')
  const today = values.get('--today')
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(today ?? '') || stampDate(today) === today) throw Error('--today 必須是真實 YYYY-MM-DD')
  return { root: path.resolve(values.get('--root') ?? defaultRoot), episode: values.get('--episode'), today }
}

function read(root, relative, label = relative) {
  return readJsonInput(root, relative, label).value
}
function receipt(root, role, relative) {
  const { resolved } = readJsonInput(root, relative, role)
  const bytes = fs.readFileSync(resolved.absolute)
  return { role, path: relative, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }
}

export function checkIndustryQ4Due({ root, episode, today }) {
  const registry = read(root, 'episode-registry.json')
  if (registry.active_episode !== episode) throw Error(`active episode 漂移：${registry.active_episode} != ${episode}`)
  const entry = registry.episodes?.[episode]
  if (!entry?.air_date || entry.slot_type !== 'wed') return { status: 'NOT_APPLICABLE', episode }
  const curriculum = loadCurriculum({ podcastDir: root })
  const week = findCurriculumWeek(curriculum, entry.air_date)
  if (!week) throw Error(`課表缺 ${stampDate(entry.air_date)} 這一週`)
  const q4 = read(root, 'data/q4-2026-opportunities.json')
  if (week.week === 4) assertW04Q4Due(q4)
  const planned = q4.weeks?.find(item => item.week === week.week)
  const adoption = week.week === 4 ? q4.recheck : planned?.adoption
  if (week.week !== 4 && planned?.status === 'provisional') return { status: 'NOT_APPLICABLE', episode, week: week.week }
  const due = adoption?.due
  if (!due) throw Error(`W${String(week.week).padStart(2, '0')} 缺 adoption.due`)
  if (today < due.slice(0, 10)) return { status: 'NOT_DUE', episode, due }
  if (today >= entry.air_date) throw Error('T−1 到期提醒不得用錄音日取代週二判定')
  const relative = adoption?.result_path
  const result = relative ? read(root, relative) : null
  verifyQ4WeekAdoption({ podcastDir: root, q4, week, result, asOfMax: today,
    makeReceipt: (role, relativePath) => receipt(root, role, relativePath) })
  return { status: week.week === 4 ? 'W04_RECHECK_READY' : 'Q4_RECHECK_READY', episode, week: week.week, due, as_of: result.as_of }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = checkIndustryQ4Due(args(process.argv.slice(2)))
    process.stdout.write(`${result.status} ${JSON.stringify(result)}\n`)
  } catch (error) {
    process.stderr.write(`W04_RECHECK_BLOCKED ${error.message}\n`)
    process.exitCode = 3
  }
}
