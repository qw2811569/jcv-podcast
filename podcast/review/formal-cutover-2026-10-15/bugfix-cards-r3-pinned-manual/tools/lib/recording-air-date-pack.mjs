import path from 'node:path'
import { breadthSpeechForms } from './recording-breadth-speech.mjs'

export function inspectAirDateRecordingPack(contract, episodeDir, claimLines, exists, readFile) {
  const rel = 'recording-market-pack.json'
  const file = path.join(episodeDir, rel)
  if (!exists(file)) {
    return [`draft.md 第一段採 air-date 市場資料時必須有 ${rel} 並通過 market-pack checker`]
  }
  let pack
  try {
    pack = JSON.parse(readFile(file, 'utf8'))
  } catch (error) {
    return [`${rel} JSON 解析失敗：${error.message}`]
  }
  const airDate = contract.registry.air_date
  const issues = []
  if (pack.episode !== contract.episode) {
    issues.push(`${rel}.episode 必須是 ${contract.episode}，不可跨集借 pack`)
  }
  if (pack.as_of !== airDate) issues.push(`${rel}.as_of 必須是 air date ${airDate}`)
  if (pack.extensions?.recording_freshness?.price_as_of !== airDate) {
    issues.push(`${rel}.extensions.recording_freshness.price_as_of 必須是 air date ${airDate}`)
  }
  const rows = Array.isArray(pack.rows)
    ? pack.rows.filter((row) => row?.date === airDate && ['twse', 'tpex'].includes(row?.market))
    : []
  const markets = [...new Set(rows.map((row) => row.market))].sort()
  if (JSON.stringify(markets) !== JSON.stringify(['tpex', 'twse'])) {
    issues.push(`${rel} 必須有 ${airDate} 的 TWSE＋TPEx breadth rows`)
    return issues
  }
  const advancing = rows.reduce((sum, row) => sum + Number(row.breadth?.advancing ?? NaN), 0)
  const universe = rows.reduce((sum, row) => sum + Number(row.breadth?.universe_count ?? NaN), 0)
  if (!Number.isInteger(advancing) || !Number.isInteger(universe) || advancing < 0 || universe <= 0 || advancing > universe) {
    issues.push(`${rel} 的 air-date breadth 不是可重算整數`)
    return issues
  }
  const percent = (advancing / universe) * 100
  const forms = breadthSpeechForms(percent)
  const compact = claimLines.join('\n').normalize('NFKC').replace(/\s/gu, '')
  if (!forms.some((form) => compact.includes(form.normalize('NFKC')))) {
    issues.push(`draft.md 第一段同一句 air-date 廣度必須對上 ${advancing}/${universe}=${percent.toFixed(1)}%（可口播「${forms.at(-1)}」）`)
  }
  return issues
}
