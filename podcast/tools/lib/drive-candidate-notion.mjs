import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { recordingProjection, syncRecordingNotion, readbackDigest } from './notion-recording-delivery.mjs'
import { fetchRecordingPage } from './notion-recording-resync.mjs'

const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const fail = reason => { throw Error(`NOTION_CANDIDATE_${reason}`) }
const key = id => String(id ?? '').replaceAll('-', '')
const textOf = values => (values ?? []).map(x => x.plain_text ?? x.text?.content ?? '').join('')
const titleOf = page => textOf(Object.values(page.properties ?? {}).find(p => p.type === 'title')?.title)
const payload = b => b.text === null ? { object: 'block', type: 'divider', divider: {} }
  : { object: 'block', type: b.type, [b.type]: { rich_text: [{ type: 'text', text: { content: b.text } }] } }
const plain = value => {
  if (Array.isArray(value)) return value.map(plain)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([k]) => !['created_time', 'created_by', 'last_edited_time', 'last_edited_by'].includes(k))
    .map(([k, v]) => [k, plain(v)]))
}
function unformattedText(values) {
  return Array.isArray(values) && values.every(r => r.type === 'text' && r.text && typeof r.text.content === 'string'
    && !r.text.link && !r.href && (r.plain_text === undefined || r.plain_text === r.text.content)
    && Object.keys(r).every(k => ['type', 'text', 'plain_text', 'annotations', 'href'].includes(k))
    && Object.keys(r.text).every(k => ['content', 'link'].includes(k))
    && Object.entries(r.annotations ?? {}).every(([k, v]) => k === 'color' ? v === 'default'
      : ['bold', 'italic', 'strikethrough', 'underline', 'code'].includes(k) && v === false))
}
function unformattedBlock(b) {
  if (b.has_children || b.archived || b.in_trash) return false
  if (b.type === 'divider') return b.divider && Object.keys(b.divider).length === 0
  if (!['paragraph', 'heading_1', 'heading_2', 'heading_3', 'bulleted_list_item', 'numbered_list_item'].includes(b.type)) return false
  const body = b[b.type]
  return body && Object.keys(body).every(k => ['rich_text', 'color', ...(b.type === 'paragraph' ? ['icon'] : []),
    ...(b.type.startsWith('heading_') ? ['is_toggleable'] : [])].includes(k))
    && (!body.color || body.color === 'default') && !body.icon && !body.is_toggleable && unformattedText(body.rich_text)
}
function validate(live, prior) {
  if (prior.status !== 'DELIVERED' || !prior.parent_id || !prior.readback_sha256 || !prior.managed_ids?.length
    || key(live.page.id) !== key(prior.page_id) || live.page.archived || live.page.in_trash
    || key(live.page.parent?.database_id ?? live.page.parent?.data_source_id) !== key(prior.parent_id)
    || titleOf(live.page) !== prior.page_title) fail('CONFLICT_PAGE_STATE')
  for (const [name, p] of Object.entries(live.page.properties ?? {})) {
    if (p.type === 'title' && !unformattedText(p.title)) fail('CONFLICT_TITLE_FORMAT')
    if ((p.type === 'status' || (p.type === 'select' && /^(?:製作狀態|狀態|status)$/iu.test(name)))
      && p[p.type]?.name && p[p.type].name !== '草稿') fail('CONFLICT_PAGE_STATUS')
  }
  const managed = live.blocks.slice(0, prior.managed_ids.length)
  if (!isDeepStrictEqual(managed.map(b => key(b.id)), prior.managed_ids.map(key))
    || managed.some(b => !unformattedBlock(b))
    || readbackDigest(managed) !== prior.readback_sha256) fail('CONFLICT_OWNER_EDIT')
}

// The checkpoint contains only this page operation; it is not a multi-revision
// history/recovery service. A pending mutation is read back, never blindly sent.
const view = live => {
  const result = plain(live)
  for (const p of Object.values(result.page.properties ?? {})) {
    if (p.type === 'title' && unformattedText(p.title)) p.title = textOf(p.title)
  }
  return result
}

export async function syncDriveCandidateNotion({ client, episode, revision, script, titleText, prior = null, save }) {
  if (!/^ep[1-9][0-9]*$/u.test(episode ?? '') || !Number.isSafeInteger(revision) || revision < 0) fail('IDENTITY_INVALID')
  const spoken = String(script).split(/^\s*(?:<!--\s*以下為來源對照[，,]\s*不念\s*-->|#{1,6}\s+來源對照[（(]不念[）)])\s*$/mu)[0]
  const projection = recordingProjection(spoken, String(titleText))
  const sourceVersion = { script_sha256: sha(script), title_sha256: sha(titleText) }
  if (projection.episode !== episode || (prior && prior.episode !== episode)) fail('IDENTITY_MISMATCH')
  if (!prior || (!prior.revision_intent && prior.status !== 'DELIVERED')) {
    if (prior && prior.revision !== revision) fail('CONFLICT_INITIAL_REVISION')
    const decorate = state => ({ ...state, revision, page_title: projection.title, source_version: sourceVersion })
    const result = await syncRecordingNotion({ client, episode, projection, prior,
      save: state => save(decorate(state)), sourceVersion })
    return decorate(result)
  }
  let state = structuredClone(prior)
  let tx = state.revision_intent
  let live = await fetchRecordingPage(client, state.page_id)
  if (!tx) {
    // Legacy receipts have no revision. Bind the explicit incoming revision only
    // when both original sources and the full public projection match exactly.
    if (state.revision === undefined) {
      if (state.projection_sha256 !== projection.sha256 || !isDeepStrictEqual(state.source_version, sourceVersion)) fail('LEGACY_BASELINE_REQUIRED')
      state.page_title = projection.title
      validate(live, state)
      state.revision = revision
      await save(state)
      return state
    }
    if (!Number.isSafeInteger(state.revision) || state.revision < 0) fail('IDENTITY_INVALID')
    validate(live, state)
    if (revision < state.revision) return state
    if (revision === state.revision) {
      if (state.projection_sha256 !== projection.sha256 || !isDeepStrictEqual(state.source_version, sourceVersion)) fail('CONFLICT_SAME_REVISION')
      return state
    }
    tx = { revision, projection_sha256: projection.sha256, source_version: sourceVersion,
      expected: view(live), old_ids: [...state.managed_ids], added: [], pending: null }
    state.status = 'REVISING'; state.revision_intent = tx
    await save(structuredClone(state))
  } else if (state.status !== 'REVISING' || tx.revision !== revision || tx.projection_sha256 !== projection.sha256
    || !isDeepStrictEqual(tx.source_version, sourceVersion)) fail('CONFLICT_PENDING_REVISION')

  const persist = () => save(structuredClone(state))
  const reconcile = async () => {
    const p = tx.pending
    const actual = view(live)
    let ok
    if (p.kind === 'append') {
      const inserted = live.blocks.slice(p.prefix_count, p.prefix_count + p.blocks.length)
      ok = isDeepStrictEqual(actual.page, tx.expected.page)
        && isDeepStrictEqual(actual.blocks.slice(0, p.prefix_count), tx.expected.blocks.slice(0, p.prefix_count))
        && isDeepStrictEqual(actual.blocks.slice(p.prefix_count + p.blocks.length), tx.expected.blocks.slice(p.prefix_count))
        && inserted.every(unformattedBlock)
        && isDeepStrictEqual(inserted.map(b => ({ type: b.type, text: b.type === 'divider' ? null : textOf(b[b.type]?.rich_text) })), p.blocks)
      if (ok) tx.added.push(...structuredClone(inserted))
    } else ok = isDeepStrictEqual(actual, p.after)
    if (!ok) fail(isDeepStrictEqual(actual, tx.expected) ? 'STOPPED_UNKNOWN_MUTATION' : 'CONFLICT_READBACK')
    tx.expected = actual; tx.pending = null
    await persist()
  }
  if (tx.pending) await reconcile()
  else if (!isDeepStrictEqual(view(live), tx.expected)) fail('CONFLICT_RESUME_DRIFT')

  const mutate = async pending => {
    tx.pending = pending
    await persist()
    // Notion has no CAS operation. Re-fetch after saving intent and immediately
    // before mutation; preserve the negative receipt on any observed drift.
    live = await fetchRecordingPage(client, state.page_id)
    if (!isDeepStrictEqual(view(live), tx.expected)) fail('CONFLICT_BEFORE_WRITE')
    await client.call(pending.name, pending.args)
    live = await fetchRecordingPage(client, state.page_id)
    await reconcile()
  }
  // Insert after the acknowledged body and ahead of every opaque tail block.
  // Only receipt-owned IDs are archived; unknown blocks are never adopted.
  while (tx.added.length < projection.blocks.length) {
    const next = projection.blocks.slice(tx.added.length, tx.added.length + 80)
    const after = tx.added.at(-1)?.id ?? tx.old_ids.at(-1)
    const prefixCount = live.blocks.findIndex(b => key(b.id) === key(after)) + 1
    if (!prefixCount) fail('CONFLICT_ANCHOR_MISSING')
    await mutate({ kind: 'append', prefix_count: prefixCount, blocks: next, name: 'API_patch_block_children',
      args: { block_id: state.page_id, after, children: next.map(payload) } })
  }
  for (const id of tx.old_ids) {
    if (!live.blocks.some(b => key(b.id) === key(id))) continue
    const after = view({ ...live, blocks: live.blocks.filter(b => key(b.id) !== key(id)) })
    await mutate({ kind: 'archive', after, name: 'API_delete_a_block', args: { block_id: id } })
  }
  if (titleOf(live.page) !== projection.title) {
    const titleKey = Object.entries(live.page.properties).find(([, p]) => p.type === 'title')?.[0]
    if (!titleKey) fail('CONFLICT_TITLE_MISSING')
    const after = structuredClone(tx.expected)
    after.page.properties[titleKey].title = projection.title
    await mutate({ kind: 'title', after, name: 'API_patch_page', args: { page_id: state.page_id,
      properties: { [titleKey]: { title: [{ type: 'text', text: { content: projection.title } }] } } } })
  }
  live = await fetchRecordingPage(client, state.page_id)
  if (!isDeepStrictEqual(view(live), tx.expected)) fail('CONFLICT_FINAL_READBACK')
  const managed = live.blocks.slice(0, tx.added.length)
  if (!isDeepStrictEqual(managed.map(b => key(b.id)), tx.added.map(b => key(b.id)))
    || !isDeepStrictEqual(managed.map(b => ({ type: b.type, text: b.type === 'divider' ? null : textOf(b[b.type]?.rich_text) })), projection.blocks)) fail('CONFLICT_FINAL_READBACK')
  const { revision_intent, ...receipt } = state
  const result = { ...receipt, status: 'DELIVERED', revision, page_title: projection.title, projection_sha256: projection.sha256,
    source_version: sourceVersion, managed_ids: managed.map(b => b.id), paragraphs: projection.paragraphs,
    layout_version: projection.layout_version, readback_at: new Date().toISOString(), readback_sha256: readbackDigest(managed) }
  await save(result)
  return result
}
