import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import path from 'node:path'
import { safeArtifactPath } from './recording-artifact-path.mjs'
import { nearMissPairs, nearMissKind } from './recording-artifact-path.near-miss.mjs'

export const relFromSpec = (spec) => 's' in spec ? spec.s : 'null' in spec ? null : 'undef' in spec ? undefined : 'num' in spec ? spec.num : 'obj' in spec ? {} : 'bool' in spec ? spec.bool : 'arr' in spec ? spec.arr : 'sym' in spec ? Symbol('rel') : (() => { throw Error('bad spec') })()

export const CASES = [
  { name: 'plain-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'published-calls.json' }, result: { value: '/srv/podcast/ep62/published-calls.json' } },
  { name: 'nested-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'cowork/brief.writing.json' }, result: { value: '/srv/podcast/ep62/cowork/brief.writing.json' } },
  { name: 'dot-self', episodeDir: '/srv/podcast/ep62', relSpec: { s: '.' }, result: { value: '/srv/podcast/ep62' } },
  { name: 'dot-slash-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: './a.json' }, result: { value: '/srv/podcast/ep62/a.json' } },
  { name: 'inner-dotdot-stays', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a/../b.json' }, result: { value: '/srv/podcast/ep62/b.json' } },
  { name: 'double-slash', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a//b.json' }, result: { value: '/srv/podcast/ep62/a/b.json' } },
  { name: 'trailing-slash', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'sub/' }, result: { value: '/srv/podcast/ep62/sub' } },
  { name: 'unicode-name', episodeDir: '/srv/podcast/ep62', relSpec: { s: '\u4e0b\u9031\u65cf\u7fa4\u98a8\u5411/card-data.json' }, result: { value: '/srv/podcast/ep62/\u4e0b\u9031\u65cf\u7fa4\u98a8\u5411/card-data.json' } },
  { name: 'backslash-is-filename', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a\\b.json' }, result: { value: '/srv/podcast/ep62/a\\b.json' } },
  { name: 'space-name', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a b.json' }, result: { value: '/srv/podcast/ep62/a b.json' } },
  { name: 'leading-dash', episodeDir: '/srv/podcast/ep62', relSpec: { s: '-x.json' }, result: { value: '/srv/podcast/ep62/-x.json' } },
  { name: 'escape-parent', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../x.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../x.json\u300d' } },
  { name: 'escape-deep', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a/../../x.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300ca/../../x.json\u300d' } },
  { name: 'escape-absolute', episodeDir: '/srv/podcast/ep62', relSpec: { s: '/etc/passwd' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c/etc/passwd\u300d' } },
  { name: 'absolute-inside', episodeDir: '/srv/podcast/ep62', relSpec: { s: '/srv/podcast/ep62/a.json' }, result: { value: '/srv/podcast/ep62/a.json' } },
  { name: 'sibling-prefix-attack', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep62x/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep62x/a.json\u300d' } },
  { name: 'dotdot-only', episodeDir: '/srv/podcast/ep62', relSpec: { s: '..' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c..\u300d' } },
  { name: 'dotdot-to-self', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep62' }, result: { value: '/srv/podcast/ep62' } },
  { name: 'dotdot-to-self-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep62/a.json' }, result: { value: '/srv/podcast/ep62/a.json' } },
  { name: 'glob-star', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a*.json' }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ca*.json\u300d' } },
  { name: 'glob-question', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a?.json' }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ca?.json\u300d' } },
  { name: 'glob-lbracket', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a[.json' }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ca[.json\u300d' } },
  { name: 'glob-rbracket', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a].json' }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ca].json\u300d' } },
  { name: 'empty-string', episodeDir: '/srv/podcast/ep62', relSpec: { s: '' }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300c\u300d' } },
  { name: 'null', episodeDir: '/srv/podcast/ep62', relSpec: { null: 1 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300cnull\u300d' } },
  { name: 'undefined', episodeDir: '/srv/podcast/ep62', relSpec: { undef: 1 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300cundefined\u300d' } },
  { name: 'number-zero', episodeDir: '/srv/podcast/ep62', relSpec: { num: 0 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300c0\u300d' } },
  { name: 'number', episodeDir: '/srv/podcast/ep62', relSpec: { num: 12 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300c12\u300d' } },
  { name: 'object', episodeDir: '/srv/podcast/ep62', relSpec: { obj: 1 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300c[object Object]\u300d' } },
  { name: 'boolean-true', episodeDir: '/srv/podcast/ep62', relSpec: { bool: true }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ctrue\u300d' } },
  { name: 'array', episodeDir: '/srv/podcast/ep62', relSpec: { arr: ['a.json'] }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300ca.json\u300d' } },
  { name: 'symbol', episodeDir: '/srv/podcast/ep62', relSpec: { sym: 1 }, result: { throws: 'Error', message: 'canonical_files \u53ea\u80fd\u662f\u660e\u78ba\u6a94\u540d\uff0c\u6536\u5230\u300cSymbol(rel)\u300d' } },
  { name: 'episode-trailing-slash', episodeDir: '/srv/podcast/ep62/', relSpec: { s: 'a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300ca.json\u300d' } },
  { name: 'episode-trailing-slash-self', episodeDir: '/srv/podcast/ep62/', relSpec: { s: '.' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c.\u300d' } },
  { name: 'episode-relative', episodeDir: 'podcast/ep62', relSpec: { s: 'a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300ca.json\u300d' } },
  { name: 'episode-root', episodeDir: '/', relSpec: { s: 'etc/passwd' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300cetc/passwd\u300d' } },
  { name: 'case-sibling-uppercase', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../EP62/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../EP62/a.json\u300d' } },
  { name: 'absolute-contains-episode-midway', episodeDir: '/srv/podcast/ep62', relSpec: { s: '/tmp/srv/podcast/ep62/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c/tmp/srv/podcast/ep62/a.json\u300d' } },
  { name: 'leading-space-name', episodeDir: '/srv/podcast/ep62', relSpec: { s: ' a.json' }, result: { value: '/srv/podcast/ep62/ a.json' } },
  { name: 'percent-encoded-dotdot-literal', episodeDir: '/srv/podcast/ep62', relSpec: { s: '%2e%2e/x.json' }, result: { value: '/srv/podcast/ep62/%2e%2e/x.json' } },
  { name: 'nul-byte-name', episodeDir: '/srv/podcast/ep62', relSpec: { s: 'a\u0000b.json' }, result: { value: '/srv/podcast/ep62/a\u0000b.json' } },
  { name: 'episode-root-self', episodeDir: '/', relSpec: { s: '.' }, result: { value: '/' } },
  { name: 'episode-root-dotdot', episodeDir: '/', relSpec: { s: '..' }, result: { value: '/' } },
  { name: 'episode-root-slash', episodeDir: '/', relSpec: { s: '/' }, result: { value: '/' } },
  { name: 'episode-empty-absolute-escape-allowed', episodeDir: '', relSpec: { s: '/etc/passwd' }, result: { value: '/etc/passwd' } },
  { name: 'episode-empty-deep-dotdot-allowed', episodeDir: '', relSpec: { s: '../../../../../../../../../../../../../../../../../../../../etc/passwd' }, result: { value: '/etc/passwd' } },
  { name: 'dot-slash-then-escape', episodeDir: '/srv/podcast/ep62', relSpec: { s: './../../etc/passwd' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c./../../etc/passwd\u300d' } },
  { name: 'dot-chain-sibling-escape', episodeDir: '/srv/podcast/ep62', relSpec: { s: '././../ep62x/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c././../ep62x/a.json\u300d' } },
  { name: 'episode-dot-not-regex-wildcard', episodeDir: '/srv/podcast.v1/ep62', relSpec: { s: '../../podcastXv1/ep62/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../../podcastXv1/ep62/a.json\u300d' } },
  { name: 'episode-dot-literal-inside', episodeDir: '/srv/podcast.v1/ep62', relSpec: { s: 'a.json' }, result: { value: '/srv/podcast.v1/ep62/a.json' } },
  { name: 'episode-plus-literal-inside', episodeDir: '/srv/p+d/ep62', relSpec: { s: 'a.json' }, result: { value: '/srv/p+d/ep62/a.json' } },
  { name: 'episode-bracket-literal-inside', episodeDir: '/srv/p[1]/ep62', relSpec: { s: 'a.json' }, result: { value: '/srv/p[1]/ep62/a.json' } },
  { name: 'episode-paren-literal-inside', episodeDir: '/srv/p(x)/ep62', relSpec: { s: 'a.json' }, result: { value: '/srv/p(x)/ep62/a.json' } },
  { name: 'sibling-same-length', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep72' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep72\u300d' } },
  { name: 'sibling-same-length-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep72/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep72/a.json\u300d' } },
  { name: 'self-uppercase', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../EP62' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../EP62\u300d' } },
  { name: 'self-absolute-suffix-match', episodeDir: '/srv/podcast/ep62', relSpec: { s: '/tmp/srv/podcast/ep62' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c/tmp/srv/podcast/ep62\u300d' } },
  { name: 'self-last-char-differs', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep63' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep63\u300d' } },
  { name: 'self-trailing-space', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep62 ' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep62 \u300d' } },
  { name: 'self-shorter', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep6' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep6\u300d' } },
  { name: 'self-longer', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../ep621' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../ep621\u300d' } },
  { name: 'self-fullwidth-lookalike', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../\uff45\uff5062' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../\uff45\uff5062\u300d' } },
  { name: 'self-then-parent', episodeDir: '/srv/podcast/ep62', relSpec: { s: '/srv/podcast/ep62/..' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c/srv/podcast/ep62/..\u300d' } },
  { name: 'prefix-fullwidth-lookalike-file', episodeDir: '/srv/podcast/ep62', relSpec: { s: '../\uff45\uff5062/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../\uff45\uff5062/a.json\u300d' } },
  { name: 'nfd-equivalent-self-not-equal', episodeDir: '/srv/podcast/\u00e9pisode', relSpec: { s: '../e\u0301pisode' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../e\u0301pisode\u300d' } },
  { name: 'nfd-equivalent-prefix-not-inside', episodeDir: '/srv/podcast/\u00e9pisode', relSpec: { s: '../e\u0301pisode/a.json' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../e\u0301pisode/a.json\u300d' } },
  { name: 'precomposed-self-equal', episodeDir: '/srv/podcast/\u00e9pisode', relSpec: { s: '../\u00e9pisode' }, result: { value: '/srv/podcast/\u00e9pisode' } },
  { name: 'regex-dir-self-unescaped-equality', episodeDir: '/srv/podcast.v1/ep62', relSpec: { s: '../../podcastXv1/ep62' }, result: { throws: 'Error', message: 'canonical_files \u9003\u51fa\u672c\u96c6\u76ee\u9304\uff1a\u300c../../podcastXv1/ep62\u300d' } },
  { name: 'episode-undefined', episodeDir: null, relSpec: { s: 'a.json' }, result: { throws: 'TypeError' } },
]

const UNICODE_VERSION = '17.0'
const NEAR_MISS_COUNT = 1036818
const NEAR_MISS_PAIRS_SHA256 = '77cb082a20fa6ab148a3227f8b529d1de1c822442801e2a96dd7fb36a4a443aa'
const NEAR_MISS_KINDS_SHA256 = '246a2ee31d45d0119801a0bcd5135872ea6bd9494ac9a446df64d3195c48a9e2'
const NEAR_MISS_KIND_COUNTS = { A: 149826, X: 884948, G: 2044 }
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')

for (const { name, episodeDir, relSpec, result } of CASES) {
  test(name, () => {
    const ep = episodeDir === null ? undefined : episodeDir
    const rel = relFromSpec(relSpec)
    if ('value' in result) {
      const { value } = result
      assert.equal(safeArtifactPath(ep, rel), value)
    } else if (result.throws === 'Error') {
      const { message } = result
      assert.throws(() => safeArtifactPath(ep, rel), (err) => err.constructor === Error && err.message === message)
    } else if (result.throws === 'TypeError') {
      assert.throws(() => safeArtifactPath(ep, rel), TypeError)
    }
  })
}

test('near-miss generator is pinned', () => {
  assert.equal(process.versions.unicode, UNICODE_VERSION)
  const pairs = nearMissPairs()
  assert.equal(pairs.length, NEAR_MISS_COUNT)
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(pairs)).digest('hex'), NEAR_MISS_PAIRS_SHA256)
})

test('near-miss kinds match the original', () => {
  let kinds = ''
  for (const [dir, rel] of nearMissPairs()) kinds += nearMissKind(safeArtifactPath, path, dir, rel)
  const counts = {}
  for (const kind of kinds) counts[kind] = (counts[kind] ?? 0) + 1
  assert.deepEqual(counts, NEAR_MISS_KIND_COUNTS)
  assert.equal(sha256(kinds), NEAR_MISS_KINDS_SHA256)
})
