import { createHash } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs'
import {
  dirname,
  isAbsolute,
  relative,
  resolve,
} from 'node:path'

import { validateRevealDailyContract } from './reveal-daily-contract.mjs'
import { strictPositive } from './strict-number.mjs'

const ARTIFACT_PATH = /^(ep\d+)(\/research-mainline)?\/reveal-daily\.json$/u
const CORRECTION_ARTIFACT_PATH = /^data\/strategy-evaluation\/research-mainline-owner-corrections\/\d{6}\/reveal-daily\.json$/u
const SHA256 = /^[a-f0-9]{64}$/u
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u
const FIELDS = new Set(['open', 'close'])

function fail(message) {
  throw new Error(`research-mainline price evidence：${message}`)
}

function exactKeys(value, expected, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} 必須是 object`)
  const actual = Object.keys(value).sort()
  const wanted = [...expected].sort()
  if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
    fail(`${label} keys 必須 exact ${wanted.join(',')}`)
  }
}

function containedFile(root, path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) fail(`${label} 不存在或不是一般檔案`)
  const realRoot = realpathSync(root)
  const realFile = realpathSync(path)
  const physical = relative(realRoot, realFile)
  if (physical === '..' || physical.startsWith('../') || isAbsolute(physical)) {
    fail(`${label} symlink 逃出 podcastDir`)
  }
  return realFile
}

function readJsonFile(root, path, label) {
  const file = containedFile(root, path, label)
  const raw = readFileSync(file)
  try {
    return { raw, value: JSON.parse(raw.toString('utf8')) }
  } catch (error) {
    fail(`${label} 不是合法 JSON：${error.message}`)
  }
}

function digest(raw) {
  return createHash('sha256').update(raw).digest('hex')
}

export function loadResearchMainlinePriceEvidenceResolver({ podcastDir, artifactRef, preview = null }) {
  if (typeof podcastDir !== 'string' || !podcastDir.trim()) fail('podcastDir 必須是非空 path')
  const root = resolve(podcastDir)
  if (!existsSync(root) || !statSync(root).isDirectory()) fail('podcastDir 不存在或不是目錄')

  exactKeys(artifactRef, ['path', 'sha256'], 'artifactRef')
  const matched = ARTIFACT_PATH.exec(artifactRef.path)
  const correctionMatched = !matched && CORRECTION_ARTIFACT_PATH.test(artifactRef.path)
  if (!matched && !correctionMatched) fail('artifactRef.path 只能是 ep<N>/reveal-daily.json 或改判資料夾 reveal-daily.json')
  if (!SHA256.test(String(artifactRef.sha256 ?? ''))) fail('artifactRef.sha256 必須是小寫 64 位 sha256')

  const loadJsonRel = (rel, label) => {
    if (preview?.has(rel)) {
      const raw = preview.get(rel)
      try {
        return { raw, value: JSON.parse(raw.toString('utf8')) }
      } catch (error) {
        fail(`${label} 不是合法 JSON：${error.message}`)
      }
    }
    return readJsonFile(root, resolve(root, rel), label)
  }

  const loaded = loadJsonRel(artifactRef.path, artifactRef.path)
  const actualSha256 = digest(loaded.raw)
  if (actualSha256 !== artifactRef.sha256) {
    fail(`artifactRef.sha256 與 reveal-daily current bytes 不一致：expected=${artifactRef.sha256} actual=${actualSha256}`)
  }

  const mainline = correctionMatched || Boolean(matched[2])
  const dir = correctionMatched ? dirname(artifactRef.path) : matched[1] + (matched[2] ?? '')
  const episode = correctionMatched ? String(loaded.value.episode ?? '') : matched[1]
  const lockFile = loadJsonRel(`${dir}/definition-lock.json`, dir + '/definition-lock.json')
  const scanFile = loadJsonRel(`${dir}/reveal-scan-contract.json`, dir + '/reveal-scan-contract.json')
  if (mainline && (loaded.value.lock_sha256 !== digest(lockFile.raw) || loaded.value.scan_sha256 !== digest(scanFile.raw))) {
    fail(dir + ' definition-lock.json / reveal-scan-contract.json SHA 漂移')
  }
  const lock = lockFile.value
  const scan = scanFile.value
  validateRevealDailyContract({
    lock,
    scan,
    daily: loaded.value,
    episodeArg: episode,
    podcastDir: root, mainline, preview,
  })

  const series = loaded.value.series
  return Object.freeze({
    episode,
    artifact_ref: Object.freeze({ ...artifactRef }),
    scan, scanSha256: digest(scanFile.raw),
    resolve(query) {
      exactKeys(query, ['stock_id', 'date', 'field'], 'resolver query')
      const stockId = String(query.stock_id ?? '')
      if (!Object.hasOwn(series, stockId)) fail(`reveal-daily 缺 stock_id=${stockId || '(missing)'}`)
      if (typeof query.date !== 'string' || !ISO_DATE.test(query.date)) {
        fail(`date 必須是 YYYY-MM-DD：${query.date ?? '(missing)'}`)
      }
      if (!FIELDS.has(query.field)) fail(`field 只能是 open 或 close：${query.field ?? '(missing)'}`)
      const row = series[stockId].find((candidate) => candidate?.date === query.date)
      if (!row) fail(`reveal-daily 缺 stock_id=${stockId} date=${query.date}`)
      const value = strictPositive(row[query.field])
      if (value === null) fail(`stock_id=${stockId} date=${query.date} field=${query.field} 不是嚴格正數`)
      return value
    },
  })
}
