// Local packet builder. Never connects to Drive, runs a lane, or changes registry.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'

export const INBOX = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
export const DRYRUN = '1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF'
export const METHOD = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
export const PACKET_ID = '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'
const METHOD_FILES = ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']
const fullDate = value => `${value}(${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))})`
const FIELDS = ['episode', 'air_date', 'slot', 'data_as_of', 'phase']
export const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
export function validatePacket(packet) {
  if (Object.keys(packet).sort().join() !== [...FIELDS].sort().join() || FIELDS.some(key => typeof packet[key] !== 'string' || !packet[key].trim())) throw Error('PACKET_MUST_HAVE_EXACTLY_FIVE_NONEMPTY_FIELDS')
  if (!/^ep[1-9]\d*$/.test(packet.episode) || !['wed', 'fri'].includes(packet.slot)) throw Error('PACKET_IDENTITY_INVALID')
  for (const value of [packet.air_date, packet.data_as_of]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) throw Error('INVALID_DATE')
  }
  if (packet.data_as_of > packet.air_date || new Date(packet.air_date + 'T00:00:00Z').getUTCDay() !== ({ wed: 3, fri: 5 })[packet.slot]) throw Error('PACKET_DATE_OR_WEEKDAY_MISMATCH')
  return packet
}
function namesOfTranscripts(files) { return [...files.keys()].some(p => /(?:published-transcript|actual-transcript|\/transcript)\.(md|txt)$/.test(p)) }
function safeRelative(relative) {
  if (typeof relative !== 'string' || relative.includes('\\') || path.posix.isAbsolute(relative) || relative.split('/').some(x => !x || x === '.' || x === '..')) throw Error('UNSAFE_SOURCE_PATH')
  return relative
}
export function buildSession({ snapshot, out, dataAsOf, dryrun = false, replayPacket, extras = [], methodRoot }) {
  const entry = snapshot.registry_entry
  const episode = snapshot.episode
  if (!entry || !/^ep[1-9]\d*$/.test(episode)) throw Error('SNAPSHOT_IDENTITY_INVALID')
  if (!dryrun && (snapshot.active_episode !== episode || entry.status !== 'in_production' || snapshot.identity?.['instance/name'] !== 'jcv-dev' || snapshot.identity?.['project/project-id'] !== 'jcv-dev-joyce-20260605')) throw Error('CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED')
  const files = new Map()
  for (const row of snapshot.files) {
    safeRelative(row.path)
    const raw = Buffer.from(row.base64, 'base64')
    if (raw.length !== row.bytes || sha(raw) !== row.sha256 || files.has(row.path)) throw Error('RAW_SOURCE_BINDING_MISMATCH')
    files.set(row.path, raw)
  }
  for (const extra of extras) {
    safeRelative(extra.path)
    if (!dryrun || files.has(extra.path)) throw Error('EXTRAS_ONLY_IN_DRYRUN')
    files.set(extra.path, extra.raw)
  }
  const readJson = relative => files.has(relative) ? JSON.parse(files.get(relative)) : null
  const registry = readJson('episode-registry.json')
  if (!registry || JSON.stringify(registry.episodes?.[episode]) !== JSON.stringify(entry) || registry.active_episode !== snapshot.active_episode) throw Error('REGISTRY_RAW_BINDING_MISMATCH')
  const packet = validatePacket(replayPacket ?? { episode, air_date: entry.air_date, slot: entry.slot_type, data_as_of: dataAsOf, phase: 'writing' })
  if (replayPacket && !dryrun) throw Error('REPLAY_ONLY_IN_DRYRUN')
  if (packet.episode !== episode || packet.air_date !== entry.air_date || packet.slot !== entry.slot_type) throw Error('PACKET_REGISTRY_MISMATCH')
  if (!dryrun && (packet.data_as_of !== entry.air_date || packet.phase !== 'writing')) throw Error('CURRENT_CLOSE_REQUIRED')
  const warnings = []
  if (!namesOfTranscripts(files)) warnings.push('recent published actual transcripts absent; do not substitute delivered scripts')
  const gaps = []
  const names = [...files.keys()]
  if (!names.some(p => p.startsWith(episode + '/editorial-intake-sources/research/') || p === `${episode}/cowork/staged/research-pack.md` || p.startsWith('archive/EP'))) gaps.push('research originals missing')
  const board = readJson(`${episode}/sector-board.json`)
  if (!board || board.episode !== episode || board.window?.as_of !== packet.data_as_of) gaps.push('same-period sector-board missing/mismatch')
  const weekly = readJson(`${episode}/weekly-scorecard-delivery.json`)
  if (!weekly || weekly.episode !== episode || weekly.window?.end !== packet.data_as_of || !names.some(p => new RegExp(`^${episode}/weekly-scorecard-${packet.data_as_of}-data\\.(json|csv)$`).test(p))) gaps.push('same-period weekly-scorecard originals missing/mismatch')
  if (board && weekly && board.window?.baseline_date && weekly.window?.week_start && board.window.baseline_date !== weekly.window.week_start) gaps.push('sector-board/weekly-scorecard baseline mismatch')
  if (packet.slot === 'fri') {
    for (const name of ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']) {
      const value = readJson(`${episode}/${name}`)
      if (!value || (value.episode && value.episode !== episode)) gaps.push('Friday source missing/mismatch: ' + name)
    }
    const prior = Object.entries(registry.episodes).filter(([, e]) => e.slot_type === 'fri' && e.air_date < entry.air_date && e.status !== 'cancelled').sort((a, b) => b[1].air_date.localeCompare(a[1].air_date))[0]
    if (!prior || prior[1].status !== 'published') gaps.push('previous Friday publication not established')
    else for (const name of ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']) {
      if (!files.has(`${prior[0]}/${name}`)) gaps.push('Friday prior source missing: ' + prior[0] + '/' + name)
    }
  }
  const ready = gaps.length === 0
  if (fs.existsSync(out)) throw Error('OUTPUT_EXISTS_USE_NEW_ATTEMPT')
  fs.mkdirSync(out, { recursive: true })
  const status = ready ? (dryrun ? 'DRYRUN_READY' : 'READY') : (dryrun ? 'DRYRUN_INCOMPLETE' : 'NOT_READY')
  fs.writeFileSync(path.join(out, 'readiness.json'), JSON.stringify({ status, episode, gaps, warnings, snapshot_at_utc: snapshot.at_utc }, null, 2) + '\n')
  if (!ready && !dryrun) return { status, episode, gaps, manifest: null }
  const parent = dryrun ? DRYRUN : INBOX
  const manifest = { schema: 'drive-agent-upload/v1', episode, dryrun, ready, packet_rule: 'update pinned existing packet ID LAST; never create a second session-packet.json', files: [] }
  function emit(relative, raw, mime, source, packetFile = false) {
    const target = path.join(out, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, raw, { flag: 'wx', mode: 0o600 })
    manifest.files.push({ local_path: path.resolve(target), folder_id: parent, file_name: path.basename(relative), mime_type: mime, bytes: raw.length, sha256: sha(raw), source,
      operation: packetFile && !dryrun ? 'update' : (!dryrun && source === 'generated routing note' ? 'update_or_create_unique' : 'upload_or_reuse_exact'), file_id: packetFile && !dryrun ? PACKET_ID : null, publish_last: packetFile })
  }
  const index = []
  for (const [relative, raw] of files) {
    const extension = path.extname(relative)
    const name = `${episode.toUpperCase()}-${relative.replace(/[^\p{L}\p{N}._-]/gu, '__').slice(0, 145).replace(/\.[^.]+$/, '')}-${sha(raw).slice(0, 16)}${extension}`
    emit('inbox/' + name, raw, ({ '.json': 'application/json', '.md': 'text/markdown', '.csv': 'text/csv', '.pdf': 'application/pdf' })[extension] ?? 'text/plain', relative)
    index.push(`- ${relative} → ${name}`)
  }
  const note = `# ${episode.toUpperCase()} 原料\n\n播出日 ${fullDate(packet.air_date)}；資料截至 ${fullDate(packet.data_as_of)}。\n${dryrun ? 'DRYRUN ONLY：不能用來開新集或發布。\n' : ''}\n只讀以下本集原件；保留日期／來源口徑，舊稿不是實錄。方法讀固定 method ID 下現行五檔。週五固定單元：下週族群表態、每週台股大小事、大小事後來呢；盤後晚間正式選股尚未生成不當作已有。缺來源在自審列出，不補造交易／數字。\n\n缺件：${[...gaps, ...warnings].join('; ') || '核心原料已備；數字雙證仍由內容研究核對'}\n\n${index.join('\n')}\n\n三份原稿交 outbox/<episode>/r<N>/，回報三個檔案 ID。\n`
  emit(`inbox/START-HERE-${episode.toUpperCase()}.md`, Buffer.from(note), 'text/markdown', 'generated routing note')
  emit('inbox/session-packet.json', Buffer.from(JSON.stringify(packet, null, 2) + '\n'), 'application/json', 'registry + verified source period', true)
  manifest.method_candidates = []
  if (methodRoot && !dryrun) for (const name of METHOD_FILES) {
    const source = path.join(methodRoot, name)
    if (!fs.lstatSync(source).isFile() || fs.lstatSync(source).isSymbolicLink()) throw Error('METHOD_NOT_REGULAR_FILE')
    const raw = fs.readFileSync(source)
    const target = path.join(out, 'method', name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, raw, { flag: 'wx', mode: 0o600 })
    manifest.method_candidates.push({ local_path: path.resolve(target), folder_id: METHOD, file_name: name,
      mime_type: 'text/markdown', bytes: raw.length, sha256: sha(raw), operation: 'update_existing_id_only_if_raw_sha_differs' })
  }
  fs.writeFileSync(path.join(out, 'upload-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return { status, episode, gaps, manifest: path.resolve(out, 'upload-manifest.json') }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { snapshot: { type: 'string' }, out: { type: 'string' }, 'data-as-of': { type: 'string' }, dryrun: { type: 'boolean' }, 'replay-packet': { type: 'string' }, 'extra-dir': { type: 'string' }, 'method-root': { type: 'string' } } })
  if (!values.snapshot || !values.out) throw Error('Require --snapshot --out --data-as-of YYYY-MM-DD [--dryrun]')
  const extras = values['extra-dir'] ? fs.readdirSync(values['extra-dir']).map(name => {
    const p = path.join(values['extra-dir'], name)
    if (!fs.lstatSync(p).isFile() || fs.lstatSync(p).isSymbolicLink()) throw Error('EXTRA_MUST_BE_REGULAR_FILE')
    return { path: 'archive/' + name, raw: fs.readFileSync(p) }
  }).filter(x => !x.path.endsWith('session-packet.json')) : []
  const result = buildSession({ snapshot: JSON.parse(fs.readFileSync(values.snapshot)), out: path.resolve(values.out), dataAsOf: values['data-as-of'], dryrun: !!values.dryrun, replayPacket: values['replay-packet'] ? JSON.parse(fs.readFileSync(values['replay-packet'])) : undefined, extras, methodRoot: values['method-root'] })
  console.log(JSON.stringify(result))
  if (result.status === 'NOT_READY') process.exitCode = 3
}
