import { authorContext } from '../../../../../tools/lib/podcast-author-context.mjs'

const root = new URL('../../../../../', import.meta.url).pathname.replace(/\/$/u, '')
const context = authorContext(root, 'ep60', 'research')
const inputs = context.contract.required_inputs
const select = predicate => inputs.filter(predicate).map(({ role, path, consumable = true }) => ({ role, path, consumable }))
console.log(JSON.stringify({
  probe: 'real authorContext over frozen ep60 research brief',
  news: context.supplemental_news_index,
  research_news_inputs: select(input => input.role.startsWith('research_news')),
  mops_roster_inputs: select(input => /mops_conferences/u.test(input.role)),
  official_document_manifest: context.document_index && {
    manifest_path: context.document_index.manifest_path,
    complete: context.document_index.complete,
    documents: context.document_index.documents.map(({ title, source_url, pdf_path, reading_status, warning }) => ({ title, source_url, pdf_path, reading_status, warning })),
    gaps: context.document_index.gaps,
  },
  boundary: 'This is one frozen real episode. complete is copied from its news manifest and is not an assertion of unknown-event coverage.',
}, null, 2))
