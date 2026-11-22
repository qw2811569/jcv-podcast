import test from 'node:test'
import assert from 'node:assert/strict'
import { speechHasMarketAsOf, speechExcludesMarketDate } from './recording-market-asof.mjs'

export const HAS_CASES = [
  { name: 'has-prefix-截至', speech: '市場截至10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-prefix-資料到', speech: '市場資料到10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-prefix-數據到', speech: '市場數據到10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-prefix-行情到', speech: '市場行情到10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-prefix-盤勢到', speech: '市場盤勢到10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-iso-form', speech: '截至2026-10-08', iso: '2026-10-08', result: { value: true } },
  { name: 'has-ri-form', speech: '截至10月8日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-hao-form', speech: '截至10月8號', iso: '2026-10-08', result: { value: true } },
  { name: 'has-slash-form', speech: '截至10/8', iso: '2026-10-08', result: { value: true } },
  { name: 'has-suffix-weizhi', speech: '10月8日為止的資料', iso: '2026-10-08', result: { value: true } },
  { name: 'has-suffix-close-weizhi', speech: '10/8收盤為止', iso: '2026-10-08', result: { value: true } },
  { name: 'has-suffix-close-after-no', speech: '10月8日收盤後為止', iso: '2026-10-08', result: { value: false } },
  { name: 'has-prefix-gap-no', speech: '截至目前10月8日', iso: '2026-10-08', result: { value: false } },
  { name: 'has-wrong-date', speech: '截至10月9日', iso: '2026-10-08', result: { value: false } },
  { name: 'has-no-anchor', speech: '10月8日的資料', iso: '2026-10-08', result: { value: false } },
  { name: 'has-whitespace-compaction', speech: '資料 到 10 月 8 日', iso: '2026-10-08', result: { value: true } },
  { name: 'has-crlf-second-line', speech: '第一行\r\n截至10/8', iso: '2026-10-08', result: { value: true } },
  { name: 'has-multi-line-no-cross', speech: '截至\n10月8日', iso: '2026-10-08', result: { value: false } },
  { name: 'has-empty-speech', speech: '', iso: '2026-10-08', result: { value: false } },
  { name: 'has-single-digit', speech: '截至1月5日', iso: '2026-01-05', result: { value: true } },
  { name: 'has-zero-padded-spoken-no', speech: '截至01月05日', iso: '2026-01-05', result: { value: false } },
  { name: 'has-iso-regex-literal', speech: '截至2026-1.-08', iso: '2026-1.-08', result: { value: true } },
  { name: 'has-iso-regex-not-wildcard', speech: '截至2026-1x-08', iso: '2026-1.-08', result: { value: false } },
  { name: 'has-fullwidth-digit-no', speech: '截至１０月８日', iso: '2026-10-08', result: { value: false } },
  { name: 'has-speech-null', speech: null, iso: '2026-10-08', result: { throws: 'TypeError' } },
  { name: 'has-speech-number', speech: 123, iso: '2026-10-08', result: { throws: 'TypeError' } },
  { name: 'has-iso-null', speech: '截至10月8日', iso: null, result: { throws: 'TypeError' } },
  { name: 'has-prefix-fullwidth-colon-gap1-no', speech: '資料截至：10月8日', iso: '2026-10-08', result: { value: false } },
  { name: 'has-iso-plus-literal', speech: '截至2026-1+-08', iso: '2026-1+-08', result: { value: true } },
  { name: 'has-iso-plus-not-quantifier', speech: '截至2026-11-08', iso: '2026-1+-08', result: { value: false } },
  { name: 'has-iso-star-literal', speech: '截至2026-1*-08', iso: '2026-1*-08', result: { value: true } },
  { name: 'has-iso-two-metachars-literal', speech: '截至2026-1.+-08', iso: '2026-1.+-08', result: { value: true } },
]

export const EXCLUDES_CASES = [
  { name: 'ex-context-市場', speech: '市場不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-盤勢', speech: '盤勢不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-行情', speech: '行情不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-數據', speech: '數據不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-資料', speech: '資料不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-快照', speech: '快照不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-大盤', speech: '大盤不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-context-廣度', speech: '廣度不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-word-不含', speech: '市場資料不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-word-不包括', speech: '市場資料不包括10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-word-未含', speech: '市場資料未含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-word-未包含', speech: '市場資料未包含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-word-排除', speech: '市場資料排除10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-after-context', speech: '不含10月14日的盤勢', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-gap24-before', speech: '市場甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-gap25-before', speech: '市場甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-gap24-after', speech: '不含10月14日甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲市場', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-gap25-after', speech: '不含10月14日甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲甲市場', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-gap24-emoji-codepoints', speech: '市場😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-no-context', speech: '不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-word-not-adjacent', speech: '市場不含這一天10月14日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-today-include-true', speech: '市場快照不含今天', iso: '2026-10-14', options: 'includeToday-true', result: { value: true } },
  { name: 'ex-today-include-false', speech: '市場快照不含今天', iso: '2026-10-14', options: 'includeToday-false', result: { value: false } },
  { name: 'ex-today-absent-options', speech: '市場快照不含今天', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-today-empty-options', speech: '市場快照不含今天', iso: '2026-10-14', options: 'empty-object', result: { value: false } },
  { name: 'ex-episode-day-include-true', speech: '資料不含本集播出日', iso: '2026-10-14', options: 'includeToday-true', result: { value: true } },
  { name: 'ex-today-truthy-number', speech: '市場快照不含今天', iso: '2026-10-14', options: 'includeToday-1', result: { value: true } },
  { name: 'ex-today-options-true-primitive', speech: '市場快照不含今天', iso: '2026-10-14', options: 'options-true', result: { value: false } },
  { name: 'ex-options-null', speech: '市場快照不含今天', iso: '2026-10-14', options: 'options-null', result: { throws: 'TypeError' } },
  { name: 'ex-iso-form', speech: '資料不含2026-10-14', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-hao-form', speech: '資料不含10月14號', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-slash-form', speech: '資料不含10/14', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-wrong-date', speech: '資料不含10月15日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-whitespace-compaction', speech: '市場 資料 不含 10 月 14 日', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-multi-line-no-cross', speech: '市場資料\n不含10月14日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-crlf', speech: '第一行\r\n大盤不含10/14', iso: '2026-10-14', options: 'absent', result: { value: true } },
  { name: 'ex-empty-speech', speech: '', iso: '2026-10-14', options: 'includeToday-true', result: { value: false } },
  { name: 'ex-iso-regex-literal', speech: '資料不含2026-1.-14', iso: '2026-1.-14', options: 'absent', result: { value: true } },
  { name: 'ex-iso-regex-not-wildcard', speech: '資料不含2026-1x-14', iso: '2026-1.-14', options: 'absent', result: { value: false } },
  { name: 'ex-speech-null', speech: null, iso: '2026-10-14', options: 'absent', result: { throws: 'TypeError' } },
  { name: 'ex-iso-null', speech: '資料不含10月14日', iso: null, options: 'absent', result: { throws: 'TypeError' } },
  { name: 'ex-iso-null-include-today', speech: '資料不含今天', iso: null, options: 'includeToday-true', result: { throws: 'TypeError' } },
  { name: 'ex-word-fullwidth-colon-gap1-no', speech: '市場資料不含：10月14日', iso: '2026-10-14', options: 'absent', result: { value: false } },
  { name: 'ex-today-include-zero', speech: '市場快照不含今天', iso: '2026-10-14', options: 'includeToday-0', result: { value: false } },
  { name: 'ex-iso-plus-literal', speech: '資料不含2026-1+-14', iso: '2026-1+-14', options: 'absent', result: { value: true } },
  { name: 'ex-iso-plus-not-quantifier', speech: '資料不含2026-11-14', iso: '2026-1+-14', options: 'absent', result: { value: false } },
  { name: 'ex-iso-star-literal', speech: '資料不含2026-1*-14', iso: '2026-1*-14', options: 'absent', result: { value: true } },
  { name: 'ex-iso-two-metachars-literal', speech: '資料不含2026-1.+-14', iso: '2026-1.+-14', options: 'absent', result: { value: true } },
]

const OPTIONS = {
  'absent': undefined,
  'empty-object': {},
  'includeToday-true': { includeToday: true },
  'includeToday-false': { includeToday: false },
  'includeToday-1': { includeToday: 1 },
  'includeToday-0': { includeToday: 0 },
  'options-true': true,
  'options-null': null,
}

for (const { name, speech, iso, result } of HAS_CASES) {
  test(name, () => {
    if ('throws' in result) {
      assert.throws(() => speechHasMarketAsOf(speech, iso), TypeError)
    } else {
      assert.equal(speechHasMarketAsOf(speech, iso), result.value)
    }
  })
}

for (const { name, speech, iso, options, result } of EXCLUDES_CASES) {
  test(name, () => {
    const args = options === 'absent' ? [speech, iso] : [speech, iso, OPTIONS[options]]
    if ('throws' in result) {
      assert.throws(() => speechExcludesMarketDate(...args), TypeError)
    } else {
      assert.equal(speechExcludesMarketDate(...args), result.value)
    }
  })
}
