import test from 'node:test'
import assert from 'node:assert/strict'
import { AIR_DATE_BREADTH_CONTEXT, airDateBreadthMentionLines, airDateBreadthClaimLines } from './recording-air-date-breadth.mjs'

export const CONTEXT_REGEX = {
  source: '(?:廣度|漲跌家數|(?:上漲|收紅|紅盤)(?:的)?(?:家數|檔數|比例|普通股|股票)|(?:普通股|股票).{0,4}(?:上漲|收紅))',
  flags: 'u',
}

export const CASES = [
  {
    name: 'empty-speech',
    speech: '',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'iso-breadth-close',
    speech: '2026-10-14收盤上漲家數過半',
    airDate: '2026-10-14',
    mention: { value: ['2026-10-14收盤上漲家數過半'] },
    claim: { value: ['2026-10-14收盤上漲家數過半'] },
  },
  {
    name: 'md-ri-breadth-close',
    speech: '10月14日收盤漲跌家數',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤漲跌家數'] },
    claim: { value: ['10月14日收盤漲跌家數'] },
  },
  {
    name: 'md-hao-breadth-close',
    speech: '10月14號收盤廣度',
    airDate: '2026-10-14',
    mention: { value: ['10月14號收盤廣度'] },
    claim: { value: ['10月14號收盤廣度'] },
  },
  {
    name: 'slash-breadth-close',
    speech: '10/14收盤上漲比例四成',
    airDate: '2026-10-14',
    mention: { value: ['10/14收盤上漲比例四成'] },
    claim: { value: ['10/14收盤上漲比例四成'] },
  },
  {
    name: 'today-breadth',
    speech: '今天上漲家數比較多',
    airDate: '2026-10-14',
    mention: { value: ['今天上漲家數比較多'] },
    claim: { value: [] },
  },
  {
    name: 'episode-day-breadth',
    speech: '本集播出日的廣度',
    airDate: '2026-10-14',
    mention: { value: ['本集播出日的廣度'] },
    claim: { value: [] },
  },
  {
    name: 'today-close-no-exact',
    speech: '今天收盤廣度偏弱',
    airDate: '2026-10-14',
    mention: { value: ['今天收盤廣度偏弱'] },
    claim: { value: [] },
  },
  {
    name: 'exact-no-close',
    speech: '10月14日廣度偏弱',
    airDate: '2026-10-14',
    mention: { value: ['10月14日廣度偏弱'] },
    claim: { value: [] },
  },
  {
    name: 'excluded-today',
    speech: '不含今天的廣度',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'excluded-exact-other-form-positive',
    speech: '不含10/14，10月14日收盤上漲家數',
    airDate: '2026-10-14',
    mention: { value: ['不含10/14，10月14日收盤上漲家數'] },
    claim: { value: ['不含10/14，10月14日收盤上漲家數'] },
  },
  {
    name: 'excluded-only-exact-with-close',
    speech: '資料不含10月14日，收盤上漲家數',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'excluded-gap-four',
    speech: '排除這一天的10月14日收盤廣度',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'wrong-date',
    speech: '10月15日收盤上漲家數',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'no-context',
    speech: '10月14日收盤指數上漲',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'ctx-rise-of-count',
    speech: '10月14日收盤上漲的家數',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤上漲的家數'] },
    claim: { value: ['10月14日收盤上漲的家數'] },
  },
  {
    name: 'ctx-red-stocks-count',
    speech: '10月14日收盤收紅檔數',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤收紅檔數'] },
    claim: { value: ['10月14日收盤收紅檔數'] },
  },
  {
    name: 'ctx-red-board-ratio',
    speech: '10月14日收盤紅盤比例',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤紅盤比例'] },
    claim: { value: ['10月14日收盤紅盤比例'] },
  },
  {
    name: 'ctx-common-stock-rise',
    speech: '10月14日收盤普通股上漲',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤普通股上漲'] },
    claim: { value: ['10月14日收盤普通股上漲'] },
  },
  {
    name: 'ctx-stock-gap3-red',
    speech: '10月14日收盤股票有一半收紅',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤股票有一半收紅'] },
    claim: { value: ['10月14日收盤股票有一半收紅'] },
  },
  {
    name: 'ctx-stock-gap5-red',
    speech: '10月14日收盤股票裡面有一半收紅',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'whitespace-compaction',
    speech: '10 月 14 日 收盤 上漲 家數',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤上漲家數'] },
    claim: { value: ['10月14日收盤上漲家數'] },
  },
  {
    name: 'crlf-lines',
    speech: '第一行\r\n10/14收盤廣度\r\n今天上漲家數',
    airDate: '2026-10-14',
    mention: { value: ['10/14收盤廣度', '今天上漲家數'] },
    claim: { value: ['10/14收盤廣度'] },
  },
  {
    name: 'multi-line-order-dupes',
    speech: '今天廣度\n無關\n今天廣度\n10/14收盤漲跌家數',
    airDate: '2026-10-14',
    mention: { value: ['今天廣度', '今天廣度', '10/14收盤漲跌家數'] },
    claim: { value: ['10/14收盤漲跌家數'] },
  },
  {
    name: 'single-digit-date',
    speech: '1月5日收盤上漲家數',
    airDate: '2026-01-05',
    mention: { value: ['1月5日收盤上漲家數'] },
    claim: { value: ['1月5日收盤上漲家數'] },
  },
  {
    name: 'single-digit-iso-zero',
    speech: '01月05日收盤上漲家數',
    airDate: '2026-01-05',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'unicode-ideographic-space',
    speech: '10月14日　收盤　廣度',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤廣度'] },
    claim: { value: ['10月14日收盤廣度'] },
  },
  {
    name: 'airdate-malformed',
    speech: '今天廣度',
    airDate: 'x',
    mention: { value: ['今天廣度'] },
    claim: { value: [] },
  },
  {
    name: 'speech-null',
    speech: null,
    airDate: '2026-10-14',
    mention: { throws: 'TypeError' },
    claim: { throws: 'TypeError' },
  },
  {
    name: 'speech-number',
    speech: 123,
    airDate: '2026-10-14',
    mention: { throws: 'TypeError' },
    claim: { throws: 'TypeError' },
  },
  {
    name: 'airdate-null',
    speech: '今天廣度',
    airDate: null,
    mention: { throws: 'TypeError' },
    claim: { throws: 'TypeError' },
  },
  {
    name: 'ctx-stock-gap4-red',
    speech: '10月14日收盤股票裡有一半收紅',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤股票裡有一半收紅'] },
    claim: { value: ['10月14日收盤股票裡有一半收紅'] },
  },
  {
    name: 'ctx-stock-gap4-emoji-codepoints',
    speech: '10月14日收盤股票😀😀😀😀收紅',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤股票😀😀😀😀收紅'] },
    claim: { value: ['10月14日收盤股票😀😀😀😀收紅'] },
  },
  {
    name: 'ctx-rise-stocks-suffix',
    speech: '10月14日收盤上漲股票有六成',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤上漲股票有六成'] },
    claim: { value: ['10月14日收盤上漲股票有六成'] },
  },
  {
    name: 'ctx-red-common-stock-suffix',
    speech: '10月14日收盤收紅普通股過半',
    airDate: '2026-10-14',
    mention: { value: ['10月14日收盤收紅普通股過半'] },
    claim: { value: ['10月14日收盤收紅普通股過半'] },
  },
  {
    name: 'excluded-bubaokuo',
    speech: '不包括今天的上漲家數',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'excluded-weihan',
    speech: '未含今天的上漲家數',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'excluded-weibaohan',
    speech: '未包含今天的上漲家數',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
  {
    name: 'excluded-gap-five-positive',
    speech: '排除這個交易日10月14日收盤廣度',
    airDate: '2026-10-14',
    mention: { value: ['排除這個交易日10月14日收盤廣度'] },
    claim: { value: ['排除這個交易日10月14日收盤廣度'] },
  },
  {
    name: 'claim-raw-includes-after-exclusion',
    speech: '不含10月14日，今天收盤上漲家數',
    airDate: '2026-10-14',
    mention: { value: ['不含10月14日，今天收盤上漲家數'] },
    claim: { value: ['不含10月14日，今天收盤上漲家數'] },
  },
  {
    name: 'airdate-null-no-context',
    speech: '無關',
    airDate: null,
    mention: { throws: 'TypeError' },
    claim: { throws: 'TypeError' },
  },
  {
    name: 'airdate-null-empty-speech',
    speech: '',
    airDate: null,
    mention: { throws: 'TypeError' },
    claim: { throws: 'TypeError' },
  },
  {
    name: 'fullwidth-digit-date',
    speech: '１０月１４日收盤廣度',
    airDate: '2026-10-14',
    mention: { value: [] },
    claim: { value: [] },
  },
]

test('AIR_DATE_BREADTH_CONTEXT matches oracle source and flags', () => {
  assert.equal(AIR_DATE_BREADTH_CONTEXT.source, CONTEXT_REGEX.source)
  assert.equal(AIR_DATE_BREADTH_CONTEXT.flags, CONTEXT_REGEX.flags)
})

for (const { name, speech, airDate, mention, claim } of CASES) {
  test(`${name}: mention`, () => {
    if (mention.throws === 'TypeError') {
      assert.throws(() => airDateBreadthMentionLines(speech, airDate), TypeError)
    } else {
      assert.deepEqual(airDateBreadthMentionLines(speech, airDate), mention.value)
    }
  })
  test(`${name}: claim`, () => {
    if (claim.throws === 'TypeError') {
      assert.throws(() => airDateBreadthClaimLines(speech, airDate), TypeError)
    } else {
      assert.deepEqual(airDateBreadthClaimLines(speech, airDate), claim.value)
    }
  })
}
