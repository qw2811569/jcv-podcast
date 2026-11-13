import assert from 'node:assert/strict'
import test from 'node:test'
import { resolvePostrecordPage, POSTRECORD_DATABASE } from './sync-transcript-to-notion.mjs'

const ids = { ep65: '40041c31-5276-80b6-95f2-cd14d14e6f00', ep66: '40241c31-5276-805e-92be-e25666a9424a', ep69: '40e41c31-5276-8168-a384-d3d380d208b6' }
const page = (episode, db = POSTRECORD_DATABASE, title = `EP.${episode.slice(2)}｜Notion title independent of RSS`) => ({
  id: ids[episode], parent: { type: 'database_id', database_id: db }, properties: { Name: { type: 'title', title: [{ plain_text: title }] } },
})
function request(pages, seen = []) {
  let index = 0
  return async (_headers, method, endpoint, body) => {
    seen.push({ method, endpoint, body })
    assert.ok(endpoint.startsWith(`/databases/${POSTRECORD_DATABASE}`))
    if (method === 'GET') return { properties: { Name: { type: 'title' } } }
    assert.equal(endpoint, `/databases/${POSTRECORD_DATABASE}/query`)
    assert.equal(method, 'POST')
    return pages[index++]
  }
}
// Synthetic auth is only consumed by the shared header reader; no fetch occurs.
const env = process.env.NOTION_TOKEN
process.env.NOTION_TOKEN = 'SYNTHETIC_TEST_ONLY'
process.on('exit', () => { if (env === undefined) delete process.env.NOTION_TOKEN; else process.env.NOTION_TOKEN = env })
for (const episode of Object.keys(ids)) test(`${episode}: resolve only 主題與內容, never IG headquarters`, async () => {
  const seen = []
  const result = await resolvePostrecordPage({ episode, config: '/nonexistent', request: request([{ results: [page(episode)], has_more: false }], seen) })
  assert.equal(result.page_id, ids[episode])
  assert.equal(result.title_prefix, `EP.${episode.slice(2)}｜`)
  assert.deepEqual(seen[1].body.filter, { property: 'Name', title: { starts_with: result.title_prefix } })
  assert.ok(seen.every(call => !call.endpoint.includes('/search')))
})
for (const count of [0, 2]) test(`resolver ${count} matches blocks`, async () => {
  await assert.rejects(resolvePostrecordPage({ episode: 'ep65', request: request([{ results: Array.from({ length: count }, () => page('ep65')), has_more: false }]) }), new RegExp(`PAGE_MATCHES_${count}`))
})
test('resolver second matching page across pagination blocks', async () => {
  const seen=[]
  await assert.rejects(resolvePostrecordPage({ episode: 'ep65', request: request([
    { results: [page('ep65')], has_more: true, next_cursor: 'next' },
    { results: [page('ep65')], has_more: false },
  ], seen) }), /PAGE_MATCHES_2/u)
  assert.equal(seen[2].body.start_cursor, 'next')
})
test('IG database result or different prefix is rejected', async () => {
  await assert.rejects(resolvePostrecordPage({ episode: 'ep65', request: request([{ results: [page('ep65', 'ig-headquarters')], has_more: false }]) }), /PARENT_MISMATCH/u)
  await assert.rejects(resolvePostrecordPage({ episode: 'ep65', request: request([{ results: [page('ep65', POSTRECORD_DATABASE, 'EP.650｜wrong')], has_more: false }]) }), /PAGE_MATCHES_0/u)
})
