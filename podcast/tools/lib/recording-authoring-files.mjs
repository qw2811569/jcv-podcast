const REQUIRED_AUTHORING_FILES = Object.freeze([
  { rel: 'audience-brief.json', kind: 'json' },
  { rel: 'research.md', kind: 'text' },
  { rel: 'rundown.md', kind: 'text' },
  { rel: 'draft.md', kind: 'text' },
])

export const RESEARCH_MEMO_MAX_CHARS = 1800

const EDITORIAL_RESEARCH_FILES = Object.freeze([
  { rel: 'research-codex.md', kind: 'text', minChars: 600, maxChars: RESEARCH_MEMO_MAX_CHARS },
  { rel: 'research-claude.md', kind: 'text', minChars: 600, maxChars: RESEARCH_MEMO_MAX_CHARS },
  { rel: 'editorial-debate.md', kind: 'text', minChars: 200 },
  { rel: 'editorial-thesis.md', kind: 'text', minChars: 150 },
])

const FRIDAY_EVENT_FILES = Object.freeze([
  { rel: 'event-review-verdicts.json', kind: 'json' },
  { rel: 'event-forward-register.json', kind: 'json' },
])

export function authoringFilesFor(contract) {
  return [
    ...REQUIRED_AUTHORING_FILES,
    ...(contract.episode >= 50 ? EDITORIAL_RESEARCH_FILES : []),
    ...(contract.episode >= 50 && contract.slotType === 'fri' ? FRIDAY_EVENT_FILES : []),
  ]
}
