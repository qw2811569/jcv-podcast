// Controlled replacement is separate from ordinary same-version delivery. Every
// mutation has a durable before/after intent, so a lost response is reconciled
// from the whole live page rather than blindly replayed.
import { readbackDigest } from './notion-recording-delivery.mjs'
import crypto from 'node:crypto'
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex')
const textOf = xs => (xs ?? []).map(x => x.plain_text ?? x.text?.content ?? '').join('')
const titleOf = page => textOf(Object.values(page.properties ?? {}).find(p => p.type === 'title')?.title)
const key = x => String(x ?? '').replaceAll('-', '')
const fail = reason => { throw Error(`NOTION_RESYNC_${reason}`) }
const allowed = ['paragraph', 'divider', 'heading_1', 'heading_2', 'heading_3', 'bulleted_list_item', 'numbered_list_item']
function plainBlock(b) {
  if (!b.id || !allowed.includes(b.type) || b.has_children || b.archived || b.in_trash) fail('UNKNOWN_BLOCK')
  const body = b[b.type]
  if (!body || Object.keys(body).some(k => !['rich_text', 'color', ...(b.type === 'paragraph' ? ['icon'] : []), ...(b.type.startsWith('heading_') ? ['is_toggleable'] : [])].includes(k)) || (body.icon !== undefined && body.icon !== null) || (body.is_toggleable !== undefined && body.is_toggleable !== false) || (body.color && body.color !== 'default')) fail('FORMATTING_DRIFT')
  if (b.type === 'divider') {
    if (Object.keys(body).length) fail('UNKNOWN_BLOCK')
    return { id: b.id, type: b.type, text: null }
  }
  if (!Array.isArray(body.rich_text)) fail('UNKNOWN_BLOCK')
  for (const r of body.rich_text) {
    if (r.type !== 'text' || !r.text || r.text.link || r.href || typeof r.text.content !== 'string'
      || (r.plain_text !== undefined && r.plain_text !== r.text.content)
      || Object.keys(r).some(k => !['type', 'text', 'plain_text', 'annotations', 'href'].includes(k))
      || Object.keys(r.text).some(k => !['content', 'link'].includes(k))
      || Object.entries(r.annotations ?? {}).some(([k, v]) => k === 'color' ? v !== 'default'
        : !['bold', 'italic', 'strikethrough', 'underline', 'code'].includes(k) || v !== false)) fail('FORMATTING_DRIFT')
  }
  return { id: b.id, type: b.type, text: textOf(body.rich_text) }
}
export async function fetchRecordingPage(client, pageId) {
  const page = await client.call('API_retrieve_a_page', { page_id: pageId })
  const blocks = [], cursors = new Set()
  let cursor
  do {
    const response = await client.call('API_get_block_children', { block_id: pageId, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) })
    if (!Array.isArray(response.results) || typeof response.has_more !== 'boolean') fail('INCOMPLETE_FETCH')
    blocks.push(...response.results)
    if (response.has_more && (!response.next_cursor || cursors.has(response.next_cursor))) fail('INCOMPLETE_FETCH')
    cursor = response.has_more ? response.next_cursor : null
    if (cursor) cursors.add(cursor)
  } while (cursor)
  if (new Set(blocks.map(b => b.id)).size !== blocks.length) fail('DUPLICATE_BLOCK')
  return { page, blocks }
}
export function recordingPageVersion(snapshot, prior) {
  const { page, blocks } = snapshot
  if (key(page.id) !== key(prior.page_id) || page.archived || page.in_trash ||
    key(page.parent?.database_id ?? page.parent?.data_source_id) !== key(prior.parent_id)) fail('PAGE_STATE')
  const typedStatuses = Object.values(page.properties ?? {}).filter(p => p.type === 'status')
  const lifecycleSelects = Object.entries(page.properties ?? {}).filter(([name, p]) => p.type === 'select' && /^(?:製作狀態|狀態|status)$/iu.test(name)).map(([, p]) => p)
  const statuses = typedStatuses.length ? typedStatuses : lifecycleSelects
  // Empty legacy selects are not evidence of a draft. An explicit typed status
  // takes priority, while any conflicting lifecycle select still blocks writes.
  if (statuses.length !== 1 || statuses[0][statuses[0].type]?.name !== '草稿' ||
    lifecycleSelects.some(p => p.select?.name && p.select.name !== '草稿')) fail('DRAFT_STATUS_REQUIRED')
  // Compare editable properties; derived values can change after our own writes.
  const properties = structuredClone(Object.fromEntries(Object.entries(page.properties).filter(([, p]) => !['last_edited_time', 'last_edited_by', 'formula', 'rollup'].includes(p.type))))
  for (const property of Object.values(properties)) {
    if (property.type === 'title') {
      plainBlock({ id: 'page-title', type: 'paragraph', paragraph: { rich_text: property.title } })
      property.title = textOf(property.title)
    }
  }
  return { properties, blocks: blocks.map(plainBlock) }
}
const same = (a, b) => digest(a) === digest(b)
const payload = b => b.text === null ? { object: 'block', type: 'divider', divider: {} }
  : { object: 'block', type: b.type, [b.type]: { rich_text: [{ type: 'text', text: { content: b.text } }] } }
function validateInitial(snapshot, prior, oldProjection) {
  const actual = recordingPageVersion(snapshot, prior)
  if (prior.status !== 'DELIVERED' || !prior.readback_at || !prior.parent_id ||
    titleOf(snapshot.page) !== oldProjection.title || prior.projection_sha256 !== oldProjection.sha256 ||
    !same(prior.paragraphs, oldProjection.paragraphs) || !same(actual.blocks.map(b => b.id), prior.managed_ids) ||
    readbackDigest(snapshot.blocks) !== prior.readback_sha256 ||
    actual.blocks.length !== oldProjection.paragraphs.length || actual.blocks.some((b, i) => b.text !== oldProjection.paragraphs[i]
      || (oldProjection.layout_version === 2 && b.type !== oldProjection.blocks[i].type))) fail('OLD_RECEIPT_PARITY')
  return actual
}
function afterPending(actual, transaction) {
  const { pending, expected } = transaction
  if (pending.kind === 'append') {
    const prefix = actual.blocks.slice(0, expected.blocks.length)
    const added = actual.blocks.slice(expected.blocks.length)
    return same(actual.properties, expected.properties) && same(prefix, expected.blocks)
      && added.length === pending.blocks.length && added.every((b, i) => b.type === pending.blocks[i].type && b.text === pending.blocks[i].text)
  }
  return same(actual, pending.after)
}
export async function resyncRecordingNotion({ client, prior, oldProjection, projection, transaction, persist,
  snapshot, archive, checkLocal = () => {} }) {
  // archive() must fsync the complete immutable old version before the first write.
  if (!transaction) {
    checkLocal()
    snapshot = await fetchRecordingPage(client, prior.page_id)
    const expected = validateInitial(snapshot, prior, oldProjection)
    await archive(snapshot)
    transaction = { schema_version: 'notion-recording-resync-transaction/v1', expected, pending: null, phase: oldProjection.sha256 === projection.sha256 ? 'append' : 'archive', status: 'IN_PROGRESS' }
    await persist(transaction)
  }
  while (true) {
    checkLocal()
    const live = await fetchRecordingPage(client, prior.page_id)
    const actual = recordingPageVersion(live, prior)
    if (transaction.pending) {
      if (afterPending(actual, transaction)) {
        transaction.expected = actual; transaction.pending = null
        await persist(transaction)
      } else if (!same(actual, transaction.expected)) fail('PARTIAL_DRIFT_PRESERVED')
    } else if (!same(actual, transaction.expected)) fail('DRIFT_PRESERVED')
    if (!transaction.pending) {
      if (transaction.phase === 'archive' && actual.blocks.length) {
        transaction.pending = { kind: 'archive', id: actual.blocks[0].id,
          after: { ...actual, blocks: actual.blocks.slice(1) } }
      } else {
        transaction.phase = 'append'
        const target = projection.layout_version === 2 ? projection.blocks : projection.paragraphs.map(text => ({ type: text === null ? 'divider' : 'paragraph', text }))
        if (actual.blocks.length < target.length) {
          transaction.pending = { kind: 'append', blocks: target.slice(actual.blocks.length, actual.blocks.length + 80) }
        } else if (titleOf(live.page) !== projection.title) {
          const titleKey = Object.entries(live.page.properties).find(([, p]) => p.type === 'title')?.[0]
          if (!titleKey) fail('TITLE_PROPERTY_MISSING')
          const properties = { ...actual.properties, [titleKey]: { ...actual.properties[titleKey], title: projection.title } }
          transaction.pending = { kind: 'title', titleKey, after: { ...actual, properties } }
        } else {
          if (actual.blocks.length !== target.length || actual.blocks.some((b, i) => b.text !== target[i].text || b.type !== target[i].type)) fail('FINAL_READBACK')
          if (transaction.status === 'DELIVERED') {
            const receipt = transaction.receipt
            if (!receipt || receipt.projection_sha256 !== projection.sha256 || receipt.readback_sha256 !== readbackDigest(live.blocks) ||
              !same(receipt.managed_ids, actual.blocks.map(b => b.id)) || !same(receipt.paragraphs, projection.paragraphs)) fail('COMPLETED_RECEIPT_DRIFT')
            return receipt
          }
          transaction.status = 'DELIVERED'
          transaction.receipt = { ...prior, projection_sha256: projection.sha256, paragraphs: projection.paragraphs,
            layout_version: projection.layout_version, managed_ids: actual.blocks.map(b => b.id), readback_sha256: readbackDigest(live.blocks), readback_at: new Date().toISOString() }
          await persist(transaction)
          return transaction.receipt
        }
      }
      await persist(transaction)
    }
    // A separate full fetch immediately before each mutation catches edits made
    // after intent persistence; Notion itself offers no conditional/CAS writes.
    checkLocal()
    const before = recordingPageVersion(await fetchRecordingPage(client, prior.page_id), prior)
    if (!same(before, transaction.expected)) fail('DRIFT_BEFORE_WRITE')
    const p = transaction.pending
    if (p.kind === 'archive') await client.call('API_delete_a_block', { block_id: p.id })
    else if (p.kind === 'append') await client.call('API_patch_block_children', { block_id: prior.page_id, children: p.blocks.map(payload) })
    else await client.call('API_patch_page', { page_id: prior.page_id, properties: { [p.titleKey]: { title: [{ text: { content: projection.title } }] } } })
    // Always reconcile by a full readback, including when a response was lost.
  }
}
