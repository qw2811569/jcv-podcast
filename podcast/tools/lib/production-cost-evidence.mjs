// Read-only projections of producer receipts. No model/log discovery or clocks.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const nonnegative = value => Number.isFinite(value) && value >= 0
export const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const HASH = /^[a-f0-9]{64}$/u
const MAX_RECEIPT_BYTES = 16 * 1024 ** 2
const pointerPart = value => value.replaceAll('~', '~0').replaceAll('/', '~1')

export function readCostReceipt(root, relative) {
  const source = { path: relative ?? null, sha256: null, bytes: null, status: 'MISSING', value: null }
  try {
    if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\')
      || relative.split('/').some(part => ['', '.', '..'].includes(part))) throw Error('UNSAFE_RECEIPT_PATH')
    let file = root
    for (const part of relative.split('/')) {
      file = path.join(file, part)
      if (fs.lstatSync(file).isSymbolicLink()) throw Error('UNSAFE_RECEIPT_PATH')
    }
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    let raw
    try {
      const stat = fs.fstatSync(fd)
      if (!stat.isFile() || stat.size > MAX_RECEIPT_BYTES) throw Error('RECEIPT_NOT_REGULAR_OR_TOO_LARGE')
      raw = fs.readFileSync(fd)
      if (raw.length > MAX_RECEIPT_BYTES) throw Error('RECEIPT_NOT_REGULAR_OR_TOO_LARGE')
    } finally { fs.closeSync(fd) }
    source.sha256 = hash(raw); source.bytes = raw.length
    if (!Buffer.from(raw.toString('utf8')).equals(raw)) throw Error('RECEIPT_INVALID_UTF8')
    try { source.value = JSON.parse(raw.toString('utf8')) }
    catch { throw Error('RECEIPT_INVALID_JSON') }
    if (!object(source.value)) throw Error('RECEIPT_INVALID_SHAPE')
    source.status = 'RECORDED'
  } catch (error) {
    source.value = null
    if (error.code !== 'ENOENT') { source.status = 'INVALID'; source.error = /^[A-Z_]+$/u.test(error.message) ? error.message : 'RECEIPT_UNREADABLE' }
  }
  return source
}

export const sourceRef = (source, jsonPointer = '') => ({ path: source.path, sha256: source.sha256, bytes: source.bytes, json_pointer: jsonPointer })
export const publicSource = ({ value, ...source }) => source
export const sourceIssues = source => source.status === 'INVALID' ? [{ code: source.error, ...sourceRef(source), next_evidence: '修復或核對原 producer 回執；本報表不補造用量。' }] : []
export function issue(source, jsonPointer, code, nextEvidence = '核對此原 producer 欄位；缺值保留 unknown。') {
  return { code, ...sourceRef(source, jsonPointer), next_evidence: nextEvidence }
}

export function instant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/u.test(value)) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}
export function interval(source, value, startKey = 'started_at', endKey = 'finished_at', prefix = '') {
  const start = instant(value?.[startKey]), end = instant(value?.[endKey])
  return { started_at: start === null ? null : value[startKey], finished_at: end === null ? null : value[endKey],
    duration_ms: start !== null && end !== null && end >= start ? end - start : null,
    evidence: { started_at: sourceRef(source, `${prefix}/${startKey}`), finished_at: sourceRef(source, `${prefix}/${endKey}`) } }
}
export function activeUnion(intervals) {
  const valid = intervals.filter(row => row.duration_ms !== null).map(row => [Date.parse(row.started_at), Date.parse(row.finished_at)]).sort((a, b) => a[0] - b[0])
  if (!valid.length) return null
  let total = 0, [start, end] = valid[0]
  for (const [nextStart, nextEnd] of valid.slice(1)) {
    if (nextStart > end) { total += end - start; start = nextStart; end = nextEnd }
    else end = Math.max(end, nextEnd)
  }
  return total + end - start
}
export function timing(source, state, status = state?.status) {
  return { latest_receipt_interval: interval(source, state),
    observed_at: instant(state?.updated_at) === null ? null : state.updated_at,
    observed_at_evidence: sourceRef(source, '/updated_at'),
    waiting: { status: typeof status === 'string' && /WAIT|BLOCKED|REQUIRED|LOCKED|DRIFT|DISPUTED|EXHAUSTED|CLOSED/u.test(status) ? 'STATUS_ONLY' : 'NOT_RECORDED',
      producer_status: status ?? null, next_action: state?.next_action ?? state?.last_next_action ?? null,
      duration_ms: null, evidence: sourceRef(source, state?.last_status ? '/last_status' : '/status'),
      next_evidence: '缺等待起訖事件；updated_at 只是觀測時間，不用現在減它推算等待。' },
    pipeline_wall_duration_ms: null, native_app_model_duration_ms: null }
}

const MAINLINE_PARTIES = { codex_memo: 'codex', claude_memo: 'claude', claude_proposal: 'claude',
  claude_mutual: 'claude', codex_mutual: 'codex', claude_proposal_r2: 'claude', claude_mutual_r2: 'claude', codex_mutual_r2: 'codex' }
export function mainlineProjection(root, episode, registry) {
  const source = readCostReceipt(root, `data/mainline-jobs/${episode}/state.json`), state = source.value
  const applicable = source.status !== 'MISSING' || registry?.episodes?.[episode]?.slot_type !== 'wed'
  const issues = sourceIssues(source), calls = [], adopted = []
  if (state) {
    if (state.contract_version !== 'research-mainline-job-state-v0' || typeof state.window_key !== 'string' || !state.window_key) issues.push(issue(source, '', 'MAINLINE_STATE_SHAPE_INVALID'))
    if (!Array.isArray(state.runs) || state.runs.some(run => !object(run) || instant(run.at) === null || typeof run.gate !== 'string')) issues.push(issue(source, '/runs', 'MAINLINE_RUN_SHAPE_INVALID'))
    // A damaged scheduler envelope must not erase an independently readable
    // stage/attempt receipt. Each layer retains its own partial issue.
    if (!object(state.stages)) issues.push(issue(source, '/stages', 'MAINLINE_STAGES_SHAPE_INVALID'))
    for (const [stage, record] of Object.entries(object(state.stages) ? state.stages : {})) {
      const at = `/stages/${pointerPart(stage)}`
      if (!Object.hasOwn(MAINLINE_PARTIES, stage) || !object(record) || !Array.isArray(record.attempts)) {
        issues.push(issue(source, at, 'MAINLINE_STAGE_SHAPE_INVALID')); continue
      }
      if (record.adopted === true) adopted.push({ stage, evidence: sourceRef(source, `${at}/adopted`) })
      record.attempts.forEach((attempt, index) => {
        const pointer = `${at}/attempts/${index}`
        if (!object(attempt) || instant(attempt.started_at) === null) { issues.push(issue(source, pointer, 'MAINLINE_ATTEMPT_SHAPE_INVALID')); return }
        const span = interval(source, attempt, 'started_at', 'finished_at', pointer)
        if (attempt.finished_at != null && span.duration_ms === null) issues.push(issue(source, pointer, 'MAINLINE_ATTEMPT_TIME_INVALID'))
        calls.push({ label: stage, attempt: index + 1, provider: MAINLINE_PARTIES[stage], usage_status: 'UNAVAILABLE',
          duration_ms: span.duration_ms, duration_basis: 'parent_model_attempt', cost_usd: null,
          prompt_tokens_including_cache: null, output_tokens: null, total_tokens: null,
          interval: span, evidence: sourceRef(source, pointer),
          usage_gap: 'state.json 只持久化 attempt 起訖／程序／退出狀態，沒有 usage 或美元費用；不讀未綁定的外部 log。' })
      })
    }
  }
  const status = !applicable ? 'NOT_APPLICABLE' : source.status === 'MISSING' ? 'NO_RECEIPT' : source.status === 'INVALID' || issues.length ? 'PARTIAL_RECEIPT' : state.last_status ?? 'IN_PROGRESS'
  return { applicable, status, sources: [publicSource(source)], issues, calls,
    model_call_count_status: source.status !== 'RECORDED' || issues.length ? 'PARTIAL_OR_UNKNOWN' : adopted.length ? 'ATTEMPTS_ONLY_PRIOR_WORK_UNKNOWN' : 'ATTEMPTS_ONLY',
    recorded_model_attempts: calls.length, native_billable_model_calls: null,
    usage_complete: source.status === 'RECORDED' && !issues.length && !calls.length && !adopted.length,
    legacy_unmeasured: false, in_flight_unmeasured: calls.some(call => call.interval.finished_at === null),
    scheduler_observations: Array.isArray(state?.runs) ? state.runs.length : null,
    adopted_stages_with_unmeasured_prior_work: adopted,
    timing: { ...timing(source, state, status), model_parent_active_union_ms: activeUnion(calls.map(call => call.interval)),
      model_parent_active_union_basis: 'completed_attempt_intervals_only_not_pipeline_wall_time' },
    gaps: applicable ? [{ code: 'MAINLINE_USAGE_NOT_PERSISTED', ...sourceRef(source, '/stages'),
      next_evidence: '由原 producer 另版保存可綁定每次 attempt 的原 launcher usage 回執；本輪只投影現存 state。' }] : [] }
}

export function appBProjection(root, episode) {
  const base = 'data/ep65-flow'
  if (episode !== 'ep65') return { applicable: false, status: 'NOT_APPLICABLE', sources: [], issues: [], calls: [], submissions: [],
    usage_complete: true, legacy_unmeasured: false, in_flight_unmeasured: false, model_call_count_status: 'NO_APP_CONTRACT_FOR_EPISODE',
    gaps: [{ code: 'APP_CONTRACT_EP65_ONLY', path: 'tools/ep65-app-intake.py', next_evidence: '現有 app intake 固定 ep65；新集須先有已驗的 producer 來源契約，不讀 EP65 充作本集。' }] }
  const flow = readCostReceipt(root, `${base}/state.json`), sources = [flow], issues = sourceIssues(flow), subjects = new Map()
  const state = flow.value
  const validFlow = state?.schema === 'ep65-flow-state/1' && HASH.test(state.packageSha ?? '') && object(state.candidates)
  if (state && !validFlow) issues.push(issue(flow, '', 'APP_FLOW_SHAPE_INVALID'))
  const candidate = validFlow ? state.candidates.B : null
  const originals = [0, 1].map(revision => readCostReceipt(root, `${base}/app-intake/received/r${revision}/manifest.json`))
  if (candidate) {
    if (!object(candidate) || !/^candidates\/B\/r[01]-[a-f0-9]{64}$/u.test(candidate.relative ?? '')) issues.push(issue(flow, '/candidates/B', 'APP_CANDIDATE_PATH_INVALID'))
    else originals.push(readCostReceipt(root, `${base}/${candidate.relative}/manifest.json`))
  }
  for (const source of originals) {
    sources.push(source); issues.push(...sourceIssues(source))
    const value = source.value
    if (!value) continue
    // Owner web revisions/context copies are not additional native model calls.
    if (value.schema === 'ep65-flow-revision/1') continue
    if (value.schema !== 'jcv-ep65-app-intake/1' || value.episode !== episode || value.candidate !== 'B'
      || ![0, 1].includes(value.revision) || !HASH.test(value.submission_sha256 ?? '') || !HASH.test(value.subject_sha256 ?? '')
      || !HASH.test(value.package_sha256 ?? '') || !object(value.provenance)) { issues.push(issue(source, '', 'APP_INTAKE_SHAPE_INVALID')); continue }
    if (validFlow && value.package_sha256 !== state.packageSha) { issues.push(issue(source, '/package_sha256', 'APP_PACKAGE_MISMATCH')); continue }
    const span = interval(source, { exported_at: value.provenance.exported_at, received_at: value.received_at }, 'exported_at', 'received_at')
    if (span.duration_ms === null) issues.push(issue(source, '/received_at', 'APP_TRANSPORT_TIME_UNKNOWN'))
    span.evidence.started_at = sourceRef(source, '/provenance/exported_at')
    const observation = { revision: value.revision, package_sha256: value.package_sha256,
      subject_sha256: value.subject_sha256, submission_sha256: value.submission_sha256,
      parent_subject_sha256: value.parent_subject_sha256 ?? null, skill_zip_sha256: value.skill_zip_sha256 ?? null,
      provenance: value.provenance.status ?? 'DECLARED_NOT_INDEPENDENTLY_VERIFIED', evidence: sourceRef(source),
      export_to_intake: { ...span, basis: 'declared_export_to_local_receive_not_model_or_wait_time' } }
    const subjectKey = `${episode}/${value.subject_sha256}`
    const previous = subjects.get(subjectKey)
    if (previous) {
      // Intake subject identity includes revision/package/skill/parent/files.
      // Its frozen receive slot also forbids a different submission for that
      // identity. Preserve conflicting observations without inventing subjects.
      if (['revision', 'package_sha256', 'submission_sha256', 'parent_subject_sha256', 'skill_zip_sha256'].some(key => previous[key] !== observation[key])) {
        issues.push(issue(source, '/subject_sha256', 'APP_SUBJECT_IDENTITY_CONFLICT',
          '同 episode／subject 出現不同 frozen intake identity；核對 ep65-app-intake.py identity／LINEAGE_CONFLICT 與原 manifest，不當成獨立 subject 或原生模型呼叫。'))
      }
      previous.observations.push(observation)
      previous.also_observed_in.push(sourceRef(source))
    } else subjects.set(subjectKey, { episode, ...observation, observations: [observation], also_observed_in: [] })
  }
  const status = issues.length ? 'PARTIAL_RECEIPT' : subjects.size ? 'RECEIVED_UNREVIEWED' : candidate ? 'CANDIDATE_REGISTERED' : flow.status === 'MISSING' ? 'NO_RECEIPT' : 'WAITING_APP_ORIGINALS'
  return { applicable: true, status, sources: sources.map(publicSource), issues, calls: [],
    submission_grouping: 'episode_and_subject_sha256', submissions: [...subjects.values()],
    usage_complete: false, legacy_unmeasured: false, in_flight_unmeasured: false, model_call_count_status: 'UNKNOWN',
    timing: { pipeline_wall_duration_ms: null, native_app_model_duration_ms: null,
      waiting: { status: 'STATUS_ONLY', producer_status: validFlow ? state.selection?.status ?? candidate?.checks?.status ?? 'CANDIDATE_B_MISSING' : null,
        duration_ms: null, evidence: sourceRef(flow, candidate ? '/candidates/B/checks' : '/candidates/B'),
        next_evidence: '缺桌面原生開始／停止與等待事件；收件時間不能回推模型時間或等待時間。' } },
    gaps: [{ code: 'APP_NATIVE_USAGE_UNKNOWN', ...sourceRef(flow, '/candidates/B'),
      next_evidence: '取得本 app session 原生 usage／計費／起訖回執並綁 submission subject；現有 intake 只證原件收件與平台自述。' }] }
}
