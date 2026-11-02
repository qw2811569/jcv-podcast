import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

// issue #11: this allowlist verifies the exact published historical bundle.
// It does not replay today's ruler or grant authority to rewrite old contracts.
export const HISTORICAL_VERDICT_RULERS = {
  ep42: {
    ruler: 'EP42-frozen-2026-08-01',
    provenance: 'jcv-podcast/issues/11; imported frozen Git artifacts',
    files: {
      "ep40/published-calls.json": "3ba7c725ef37aa6500982edbdae11f76831993af116ed67ba525e1aa375f843b",
      "ep40/forecast-contracts.json": "89c27fcdd64383bbb10954383309d27736066b198b41bf3494ec932cca0bbd80",
      "ep42/definition-lock.json": "63bd13ec5c7d50adacff2b91f5d9f86e981c90672898e299605dd68ebb1b0ec2",
      "ep42/forecast-contracts.json": "3a61f61c218b033f0620c1b0db8d137cb346a18f204918aaa3de241fd04ed658",
      "ep42/reveal-scan-contract.json": "d78c861813a96a78fb024a47c08488ff0081e9f70bf2838d912467bdcd300ea2",
      "ep42/reveal-daily.json": "c12d0b43ea239dbbbcf3128b2221c5a16a7ca7b0bb53ea096e50b9350209313c",
      "ep42/verdicts.computed.json": "11ae7b35758f36117facfc3387df0f028084104a1bdfd886c61a7e4932de6b19",
      "ep42/scoring-population.json": "5aa6634147faed8ba7ad71d5a7d2e7eb598f7dafcdd1bdf8694e782a0dc45399"
},
  },
}

export function verifyHistoricalVerdictBundle(podcastDir, episode) {
  const policy = HISTORICAL_VERDICT_RULERS[episode]
  if (!policy) return null
  for (const [rel, expected] of Object.entries(policy.files)) {
    const file = path.join(podcastDir, rel)
    if (!fs.lstatSync(file).isFile()) throw Error(`HISTORICAL_RULER_DRIFT: ${rel} is not a regular file`)
    const actual = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    if (actual !== expected) throw Error(`HISTORICAL_RULER_DRIFT: ${rel} SHA mismatch`)
  }
  const read = rel => JSON.parse(fs.readFileSync(path.join(podcastDir, rel), 'utf8'))
  const frozen = read(`${episode}/verdicts.computed.json`)
  const population = read(`${episode}/scoring-population.json`)
  const locked = read(`${episode}/definition-lock.json`).scoring_population.codes.map(String).sort()
  const rows = frozen.results
  const codes = rows.map(row => row.code).sort()
  const populationCodes = population.items.map(row => String(row.stock).split(' ')[0]).sort()
  if (new Set(codes).size !== codes.length || JSON.stringify(codes) !== JSON.stringify(locked) ||
      JSON.stringify(codes) !== JSON.stringify(populationCodes)) throw Error('HISTORICAL_RULER_DRIFT: population mismatch')
  const strip = { '大中': 0, '中': 0, '失準': 0, '平手': 0 }
  for (const row of rows) {
    if (!Object.hasOwn(strip, row.verdict)) throw Error('HISTORICAL_RULER_DRIFT: unknown verdict')
    strip[row.verdict]++
    const item = population.items.find(item => String(item.stock).split(' ')[0] === row.code)
    // The immutable historical population records two decimals, the runner four.
    if (item.verdict !== row.verdict || Number(item.excess_pp) !== Number(row.excess_pp.toFixed(2))) {
      throw Error(`HISTORICAL_RULER_DRIFT: ${row.code} verdict/excess mismatch`)
    }
  }
  for (const [verdict, count] of Object.entries(strip)) {
    if (frozen.strip[verdict] !== count || population.expected_strip[verdict] !== count) {
      throw Error('HISTORICAL_RULER_DRIFT: strip mismatch')
    }
  }
  const hits = strip['大中'] + strip['中']
  const denominator = hits + strip['失準']
  const rate = denominator ? Number((100 * hits / denominator).toFixed(1)) : null
  if (frozen.hit_rate_pct !== rate || (population.hit_rate_pct !== undefined && population.hit_rate_pct !== rate)) {
    throw Error('HISTORICAL_RULER_DRIFT: rate mismatch')
  }
  return { status: 'HISTORICAL_FROZEN_INTEGRITY_PASS', ruler: policy.ruler, hits, denominator,
    hit_rate_pct: rate, checked_files: Object.keys(policy.files).length,
    current_ruler_status: 'NOT_REPLAYED',
    current_ruler_note: '現行尺需通過現行 invalidation 授權；本核驗不代新尺重算。issue #11 的 4/7=57.1% 是當時新尺比較紀錄。' }
}
