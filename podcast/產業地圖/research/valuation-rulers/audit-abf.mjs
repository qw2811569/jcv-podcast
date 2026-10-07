import fs from 'node:fs'
import assert from 'node:assert/strict'
import path from 'node:path'

// Codex獨立從raw重算，不import collector的函式或使用其算式輸出當expected。
const base = path.resolve(process.argv[2] ?? '.tmp/curriculum-continuity-20260911/abf')
const read = name => JSON.parse(fs.readFileSync(path.join(base, name), 'utf8'))
const result = read('computed/abf-companies.json')
const per = read('raw/twse-per.json')
const sharesTable = read('raw/twse-shares.json')
const basics = read('raw/twse-basic.json')
assert.equal(result.as_of, '2026-09-07')
assert.equal(per.date, '20260907')
assert.equal(sharesTable.date, '20260907')
assert.deepEqual(result.companies.map(c => c.ticker), ['3037', '8046', '3189'])
let checked = 0
for (const c of result.companies) {
  const rows = Object.fromEntries(['valuation', 'price', 'shareholding', 'revenue'].map(type => [type, read(`raw/${type}-${c.ticker}-${result.as_of}.json`)]))
  for (const list of Object.values(rows)) {
    assert.ok(list.every(r => r.stock_id === c.ticker && r.date <= result.as_of))
  }
  const official = per.data.find(r => r[0] === c.ticker)
  const basis = basics.find(r => r['公司代號'] === c.ticker)
  assert.equal(basis['出表日期'], '1150907')
  assert.equal(c.price, Number(official[2].replaceAll(',', '')))
  for (const [key, field, col] of [['PE', 'PER', 5], ['PB', 'PBR', 6]]) {
    const latest = rows.valuation.find(r => r.date === result.as_of)[field]
    const values = rows.valuation.filter(r => r.date >= '2023-09-08' && Number.isFinite(r[field]) && r[field] > 0).map(r => r[field]).sort((a,b) => a-b)
    const m = c.metrics[key]
    assert.equal(m.current, Number(official[col]))
    assert.equal(m.current, latest)
    assert.equal(m.n, values.length)
    assert.equal(m.median, values[Math.floor((values.length - 1) * .5)])
    assert.equal(m.percentile, Math.round(values.filter(v => v <= latest).length / values.length * 100))
    checked++
  }
  const ps = c.metrics.PS
  if (ps.status === 'ready') {
    const basicShares = Number(basis['已發行普通股數或TDR原股發行股數'])
    const foreignShares = Number(sharesTable.data.find(r => r[0] === c.ticker)[3].replaceAll(',', ''))
    assert.equal(basicShares, foreignShares)
    const currentShares = rows.shareholding.find(r => r.date === result.as_of).NumberOfSharesIssued
    assert.equal(currentShares, basicShares)
    const revenue = rows.revenue.filter(r => {
      const month = `${r.revenue_year}-${String(r.revenue_month).padStart(2, '0')}`
      return month >= '2025-08' && month <= '2026-07'
    })
    assert.equal(revenue.length, 12)
    const denominator = revenue.reduce((sum,r) => sum + r.revenue, 0)
    assert.equal(ps.inputs.ttm_revenue, denominator)
    assert.equal(ps.current, c.price * basicShares / denominator)
    const monthEnds = new Map()
    for (const r of rows.price.toSorted((a,b) => a.date.localeCompare(b.date))) {
      if (r.date >= '2023-09-01' && r.date < '2026-09-01') monthEnds.set(r.date.slice(0,7), r)
    }
    // 排除月份以已獨立查得的3189資本事件固定斷言，不拿producer的清單作expected。
    const expectedExcluded = c.ticker === '3189' ? ['2026-03'] : []
    assert.deepEqual(ps.excluded_months, expectedExcluded)
    const comparisons = []
    for (const [month, p] of monthEnds) {
      if (expectedExcluded.includes(month)) continue
      const endSerial = Number(month.slice(0,4)) * 12 + Number(month.slice(5,7)) - 3
      const trailing = rows.revenue.filter(r => {
        const serial = r.revenue_year * 12 + r.revenue_month - 1
        return serial >= endSerial - 11 && serial <= endSerial
      })
      assert.equal(trailing.length, 12)
      const s = rows.shareholding.find(r => r.date === p.date)
      assert.ok(s.NumberOfSharesIssued > 0)
      comparisons.push(p.close * s.NumberOfSharesIssued / trailing.reduce((sum,r) => sum+r.revenue,0))
    }
    comparisons.sort((a,b) => a-b)
    assert.equal(ps.n, comparisons.length)
    assert.equal(ps.median, comparisons[Math.floor((comparisons.length-1)*.5)])
    assert.equal(ps.percentile, Math.round(comparisons.filter(v => v<=ps.current).length/comparisons.length*100))
    console.log(`  descriptive PS history independently matched: ${comparisons.length} retained month-ends; exclusions=${expectedExcluded.join(',') || 'none'}`)
    checked++
  }
  console.log(`2026-09-07(Mon) ${c.ticker} official-price/PE/PB/current-PS independently matched; historical legal event timing is not certified`)
}
console.log(`ABF_INDEPENDENT_PASS checked_metrics=${checked}`)
