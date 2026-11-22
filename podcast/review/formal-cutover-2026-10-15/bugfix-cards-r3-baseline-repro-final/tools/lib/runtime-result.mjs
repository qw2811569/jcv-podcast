// Shared notification classification only. A business wait keeps the original
// nonzero command exit and never grants a data/recording/release gate.
export const taipeiDay = date => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit' }).format(date)
const phases = new Set(['editorial-intake-postclose-collect','market-pack-collect','sector-board-collect'])
export function runtimeTarget(registry) {
  const episode = registry?.active_episode
  const date = registry?.episodes?.[episode]?.air_date
  return /^ep[1-9][0-9]*$/u.test(episode ?? '') && /^\d{4}-\d{2}-\d{2}$/u.test(date ?? '') ? { episode, date } : null
}
export function isExpectedPostclosePending({ record, witness, target, currentTarget = target }) {
  const start = Date.parse(record?.started_at), end = Date.parse(record?.finished_at)
  const updated = Date.parse(witness?.updated_at), witnessStart = Date.parse(witness?.started_at)
  return record?.lane === 'postclose' && record.status === 'COMMAND_FAILED' && !record.signal && !record.error_code
    && Number.isInteger(record.exit_code) && record.exit_code > 0 && record.exit_code < 128
    && target != null && target.episode === currentTarget?.episode && target.date === currentTarget?.date
    && Number.isFinite(start) && end >= start && target.date === taipeiDay(new Date(start)) && target.date === taipeiDay(new Date(end))
    && witness?.schema_version === 'post-close-operational-witness/v1' && witness.status === 'PENDING_OFFICIAL_DATA'
    && phases.has(witness.phase) && witness.exit_code === record.exit_code
    && (witness.episode === target.episode || witness.episode === 'auto')
    && (witness.air_date === undefined || witness.air_date === target.date)
    && (witness.date === undefined || witness.date === target.date)
    // The shell writes started_at at second precision, updated_at at full precision.
    && witnessStart >= Math.floor(start / 1000) * 1000 && witnessStart <= updated
    && updated >= start && updated <= end
}
export function isExpectedAuthorBusy(record) {
  const evidence = record?.worker_lock_evidence
  const at = Date.parse(evidence?.observed_at)
  return record?.lane === 'author' && record.status === 'COMMAND_FAILED' && record.exit_code === 1
    && !record.signal && !record.error_code && evidence?.source === 'native-worker-flock/v1'
    && evidence.native_exit_code === 75 && evidence.lock === 'data/author-jobs/worker.lock'
    && Number.isSafeInteger(evidence.device) && Number.isSafeInteger(evidence.inode) && evidence.inode > 0
    && at >= Date.parse(record.started_at) && at <= Date.parse(record.finished_at)
}
export function isExpectedLaneWait(lane, record) {
  return (record.exit_code === 4 && ['cards','mainline-preflight','mainline-deadline'].includes(lane))
    || (lane === 'postclose' && isExpectedPostclosePending({ record, witness:record.postclose_witness, target:record.target }))
    || (lane === 'author' && isExpectedAuthorBusy(record))
}
