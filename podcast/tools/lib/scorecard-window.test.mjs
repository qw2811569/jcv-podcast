import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveScorecardWindow, SCORECARD_NO_TRADING_WEEK } from './scorecard-window.mjs'

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8')
}

test('resolveScorecardWindow 承接上一個有效對帳週三並略過無交易週與停播集，缺前卡必停', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scorecard-window-test-'))
  try {
    writeJson(path.join(root, 'episode-registry.json'), {
      active_episode: 'ep91',
      episodes: {
        ep87: { episode: 87, air_date: '2027-01-20', slot_type: 'wed', status: 'published' },
        ep88: { episode: 88, air_date: '2027-01-27', slot_type: 'wed', status: 'cancelled' },
        ep89: { episode: 89, air_date: '2027-02-03', slot_type: 'wed', status: 'published' },
        ep90: { episode: 90, air_date: '2027-02-10', slot_type: 'wed', status: 'published' },
        ep91: { episode: 91, air_date: '2027-02-17', slot_type: 'wed', status: 'in_production' },
      },
    })
    writeJson(path.join(root, 'ep87/weekly-scorecard-2027-01-19-data.json'), {
      episode: 'EP87',
      window: { week_start: '2027-01-12', end: '2027-01-19', completeness: 'full', expected_full_end: '2027-01-19' },
    })
    const ep89File = path.join(root, 'ep89/weekly-scorecard-2027-02-01-data.json')
    writeJson(ep89File, {
      episode: 'EP89',
      window: { week_start: '2027-01-19', end: '2027-02-01', completeness: 'full', expected_full_end: '2027-02-01' },
    })

    // 2027-02-10 (CNY): week_start === end === 2027-02-01 -> NO_TRADING_WEEK
    const ntw = resolveScorecardWindow({ root, episodeArg: 'ep90' })
    assert.equal(ntw.status, SCORECARD_NO_TRADING_WEEK)
    assert.equal(ntw.nominalTuesday, '2027-02-09')
    assert.equal(ntw.weekStart, '2027-02-01')
    assert.equal(ntw.end, '2027-02-01')

    // 2027-02-17: skips NO_TRADING_WEEK ep90, chains to ep89
    const normal = resolveScorecardWindow({ root, episodeArg: 'ep91' })
    assert.equal(normal.status, 'TRADING_WEEK')
    assert.equal(normal.weekStart, '2027-02-01')
    assert.equal(normal.end, '2027-02-16')
    assert.equal(normal.previous.episodeArg, 'ep89')

    // 2027-02-03: skips cancelled ep88, chains to ep87
    const afterCancelled = resolveScorecardWindow({ root, episodeArg: 'ep89' })
    assert.equal(afterCancelled.status, 'TRADING_WEEK')
    assert.equal(afterCancelled.weekStart, '2027-01-19')
    assert.equal(afterCancelled.end, '2027-02-01')
    assert.equal(afterCancelled.previous.episodeArg, 'ep87')

    // Missing ep89 data MUST throw, never silently fall back to ep87
    fs.unlinkSync(ep89File)
    assert.throws(() => resolveScorecardWindow({ root, episodeArg: 'ep91' }), /ep89/u)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
