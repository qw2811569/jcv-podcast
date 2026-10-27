import { isDeepStrictEqual } from 'node:util'

export const QUALITATIVE_SCHEMA = 'friday-reviewed-qualitative-v1'
const fail = (message) => { throw new Error(`friday reviewed qualitative: ${message}`) }
const keys = (obj, expected, name) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !isDeepStrictEqual(Object.keys(obj).sort(), [...expected].sort())) fail(`${name} keys differ`)
}
const date = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) fail('invalid ISO date')
  return value
}
export function validateFridayQualitative(card, revealWindows) {
  if (card.episode !== 'EP64') fail('bounded EP64 review profile only')
  const view = card.reviewed_presentation
  if (!view?.evaluation_disposition) fail('evaluation_disposition missing')
  const disposition = view.evaluation_disposition
  keys(disposition, ['schema_version', 'mode', 'evaluation_eligible'], 'evaluation_disposition')
  const formal = disposition.schema_version === 'ep64-reviewed-evaluation-v2' && disposition.mode === 'formal_scoring' && disposition.evaluation_eligible === true
  const legacy = disposition.schema_version === 'ep64-reviewed-evaluation-v1' && disposition.mode === 'disclosure_only' && disposition.evaluation_eligible === false
  if (!formal && !legacy) fail('unsupported evaluation_disposition')
  keys(view, ['schema_version', 'original_card_ref', 'publication', 'evidence_refs', 'attention', 'roster_codes', 'evaluation_disposition'], 'projection')
  if (view.schema_version !== QUALITATIVE_SCHEMA) fail('unsupported schema')
  if (card.q1_research_issuance?.state !== 'CASH') fail('qualitative projection requires verified CASH; no invented stock selection')
  if (!isDeepStrictEqual(view.roster_codes, card.ranking.map(row => row.code))) fail('original roster exact order differs')
  if (Object.keys(card.generated_from).filter(key => key === view.original_card_ref).length !== 1) fail('original card must be SHA-bound')
  keys(view.evidence_refs, ['owner', 'ig_posts', 'public_card3', 'public_card4', 'official', 'news'], 'evidence_refs')
  for (const ref of Object.values(view.evidence_refs)) if (!/^[a-zA-Z0-9_./-]+$/u.test(ref) || !card.generated_from[ref]) fail('evidence not bound in generated_from')
  keys(view.publication, ['source_episode', 'published_at', 'post_url', 'disposition'], 'publication')
  const pub = view.publication
  if (pub.source_episode !== 'EP62' || pub.source_episode !== card.score.source_episode || pub.disposition !== (formal ? 'scored_per_owner' : 'not_scored_late_publication')) fail('publication disposition differs')
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/u.test(pub.published_at) || !Number.isFinite(Date.parse(pub.published_at))) fail('publication must have explicit Taipei offset')
  if (legacy && Date.parse(pub.published_at) <= Date.parse(`${date(revealWindows.evaluation.start)}T09:00:00+08:00`)) fail('publication is not after original observation opening')
  if (legacy && Date.parse(pub.published_at) > Date.parse(`${date(revealWindows.evaluation.end)}T23:59:59+08:00`)) fail('publication after evaluation end')
  if (pub.post_url !== 'https://www.instagram.com/p/DeZuj6fIyn1/') fail('post outside bounded EP62 provenance')
  if (!/^https:\/\/www\.instagram\.com\/p\/[A-Za-z0-9_-]+\/$/u.test(pub.post_url)) fail('invalid public post URL')
  keys(view.attention, ['code', 'event_date', 'news_date', 'kind'], 'attention')
  if (view.attention.kind !== 'twse_attention' || !view.roster_codes.includes(view.attention.code)) fail('unsupported fact or stock')
  date(view.attention.event_date); date(view.attention.news_date)
  if (view.attention.code !== '6278' || view.attention.event_date !== '2026-10-15' || view.attention.news_date !== '2026-10-16') fail('attention fact outside bounded profile')
  if (view.attention.event_date > view.attention.news_date || view.attention.news_date > card.dates.as_of) fail('attention dates outside as-of')
  return view
}

// Source bytes have already been checked by verifySources. This second gate checks their contents,
// and the immutable baseline, so a projection cannot turn a metadata label into a market claim.
export function verifyFridayQualitativeSources(card, view, load) {
  const baseline = JSON.parse(load(view.original_card_ref).toString('utf8'))
  const current = structuredClone(card)
  delete current.reviewed_presentation
  for (const key of [view.original_card_ref, ...Object.values(view.evidence_refs)]) delete current.generated_from[key]
  if (!isDeepStrictEqual(current, baseline)) fail('original card values changed; qualitative projection only appends provenance')
  const issuance = JSON.parse(load('research-mainline-shadow-issuance.json').toString('utf8'))
  if (issuance.episode !== 'ep64' || issuance.status !== 'FROZEN' || issuance.selection_date !== card.dates.selection_slot_date || issuance.calls?.length !== 1 || issuance.calls[0].kind !== 'CASH') fail('frozen issuance does not establish CASH')
  const owner = load(view.evidence_refs.owner).toString('utf8')
  if (!owner.includes('沒有 2026-10-12(Mon) 開盤前的其他公開版本') || !owner.includes('## 本人回答')) fail('owner chronology not established')
  const posts = JSON.parse(load(view.evidence_refs.ig_posts).toString('utf8'))
  const post = posts.find(row => row.url === view.publication.post_url)
  const pubDay = view.publication.published_at.slice(0,10)
  const pubTime = view.publication.published_at.slice(11,19)
  if (!post || !post.published_at_taipei?.startsWith(pubDay) || !post.published_at_taipei.includes(pubTime) || post.children?.length !== 4) fail('IG publication metadata differs')
  for (const key of ['public_card3', 'public_card4']) {
    const raw = load(view.evidence_refs[key])
    if (raw.length < 10000 || raw[0] !== 0xff || raw[1] !== 0xd8) fail('public original JPEG missing')
  }
  const official = JSON.parse(load(view.evidence_refs.official).toString('utf8'))
  const day = view.attention.event_date
  const roc = `${Number(day.slice(0,4))-1911}.${day.slice(5,7)}.${day.slice(8,10)}`
  const row = official.data?.find(row => row[1] === view.attention.code && row[5] === roc)
  if (official.stat !== 'OK' || !row || !official.fields?.includes('注意交易資訊')) fail('official attention row or year differs')
  const news = load(view.evidence_refs.news).toString('utf8')
  if (!news.includes(view.attention.news_date) || !news.includes('時報新聞') || !news.includes(`台表科(${view.attention.code})於15日遭證交所列入注意股`)) fail('same dated news does not support attention fact')
}
