// Current-version evidence mechanics. IO and projection are trusted caller ports,
// not producer authentication or a filesystem/network sandbox.
import { SUPPORT, COPIES } from './delivery-proposal-files.mjs'
import { podcastAuthorRole } from './podcast-author-policy.mjs'

export function evaluateDeliveryEvidence(root, ep, {
  fs, safeFile, json, deliveryInputs, digest, scriptSnapshotPath, signed,
  loadEpisodeContract, fingerprint, marketProjection,
}) {
  const file = safeFile(root, `data/delivery-jobs/${ep}/latest.json`)
  if (!fs.existsSync(file) || Number(ep.slice(2)) < 55) return null
  try {
    const state = json(file)
    if (state.schema_version !== 'podcast-delivery/v1' || state.episode !== ep || !state.accepted) throw Error('缺當版採用收據')
    const inputs = deliveryInputs(root, ep); delete inputs[`${ep}/cowork/review.md`]
    const accepted = state.accepted
    if (state.accepted_sha256 !== digest(accepted)) throw Error('採用收據內容改動，包含模型執行紀錄')
    if (digest(inputs) !== state.input_sha256 || digest({ inputs, proposal: accepted.proposal }) !== accepted.subject) throw Error('來源或提案與雙簽版本不同')
    const scriptPath = scriptSnapshotPath(accepted.snapshot)
    const needsVoiceLedger = Number(ep.slice(2)) >= 59
    const candidateReceipt = accepted.voice_candidates && { file: safeFile(root, accepted.voice_candidates.path), sha256: accepted.voice_candidates.sha256 }
    if (accepted.review_mode !== 'post-writing-mutual-review' || accepted.reviews?.length !== 2 ||
      (needsVoiceLedger && (!scriptPath || !candidateReceipt)) ||
      !accepted.reviews.every(p => signed(safeFile(root,p), accepted.subject, ep, scriptPath && safeFile(root, scriptPath), candidateReceipt, accepted.review_scope))) throw Error('缺同版雙方接受原文')
    const entry = loadEpisodeContract({ podcastDir: root, episodeArg: ep }).registry
    if (podcastAuthorRole(entry) === 'claude-code' &&
      (accepted.review_roles?.author !== 'claude-code' || accepted.review_roles?.claude !== 'same-model-second-read' || accepted.review_roles?.codex !== 'cross-model-independent-review')) {
      throw Error('週五主筆／第二讀／跨模型反證角色紀錄不符')
    }
    const steps = accepted.model_steps
    if (steps?.length !== 3 || JSON.stringify(steps.map(s => s.label)) !== JSON.stringify(['claude-review','codex-review','claude-final-review'])) throw Error('缺三階段實際執行紀錄')
    let previous = -Infinity
    for (const step of steps) {
      const start = Date.parse(step.started_at), end = Date.parse(step.finished_at)
      if (step.code !== 0 || !Number.isFinite(start) || !Number.isFinite(end) || start < previous || end < start) throw Error('互審執行時序或退出碼不符')
      previous = end
    }
    const expected = [...SUPPORT, ...Object.keys(COPIES)].sort()
    if (JSON.stringify(Object.keys(accepted.proposal).sort()) !== JSON.stringify(expected)) throw Error('採用檔案集合漂移')
    for (const [name,item] of Object.entries(accepted.proposal)) {
      if (fingerprint(root, `${ep}/${name}`) !== item.after || fingerprint(root,item.source) !== item.after) throw Error(`成品或採用原件改動：${name}`)
    }
    if (accepted.review_scope?.diff && fingerprint(root, accepted.review_scope.diff) !== accepted.review_scope.diff_sha256) throw Error('修訂差異審查依據被改動')
    if (Number(ep.slice(2)) >= 58 && !accepted.reviewer_context) throw Error('缺互審讀入契約')
    if (accepted.reviewer_context && fingerprint(root, accepted.reviewer_context.path) !== accepted.reviewer_context.sha256) throw Error('互審讀入契約被改動')
    if (Number(ep.slice(2)) >= 58 && !accepted.snapshot) throw Error('缺當輪互審快照')
    if (accepted.snapshot && (Object.keys(accepted.snapshot).length !== Object.keys(COPIES).length ||
      Object.entries(accepted.snapshot).some(([file, hash]) => fingerprint(root, file) !== hash))) throw Error('當輪互審快照被改動')
    if (accepted.proposal['research-claude.md'].before === null && fingerprint(root,accepted.claude_memo) !== accepted.proposal['research-claude.md'].after) throw Error('Claude原文被代寫')
    // true = research-claude.md 是寫稿後 Claude 審查原文的 exact 採用，不是寫稿前研究 memo。
    // R059: delivered evidence for a Wednesday EP62+ version also needs a READY market projection.
    const projection = marketProjection({ contract: loadEpisodeContract({ podcastDir: root, episodeArg: ep }), podcastDir: root })
    if (!['READY', 'NOT_APPLICABLE'].includes(projection.status)) throw Error(`第一段市場投影 ${projection.status}：${projection.issues.join('；')}`)
    return { ok: true, mode: accepted.review_mode, subject_sha256: accepted.subject, review_memo_adopted: accepted.proposal['research-claude.md'].before === null }
  } catch (error) { return { ok: false, issues: [`Code錄前互審證據：${error.message}`] } }
}
