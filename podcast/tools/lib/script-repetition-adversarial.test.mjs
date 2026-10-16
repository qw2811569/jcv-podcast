import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { inspectScriptRepetition as inspect } from './script-repetition.mjs'

test('兩次相同短回扣仍是重播，不能因每次40字以內免檢', () => {
  assert.ok(inspect('回到剛才，鴻海比較便宜。\n\n回到剛才，鴻海比較便宜。').length)
})

test('群組後跨句出現另一公司，不把便宜判斷綁到下一句', () => {
  assert.deepEqual(inspect('組裝比較便宜。台積電法說是明天。\n\n台積電本益比偏低。'), [])
})

test('比較對象不是被判便宜的主體', () => {
  assert.deepEqual(inspect('鴻海比台達電便宜。\n\n台達電本益比偏低。'), [])
})

test('便宜只用短句承接，後面真的新增具體日期與營運驗證，可以跨段引用', () => {
  assert.deepEqual(inspect(`鴻海現在比較便宜，因為市場價格要求的成長不高，所以先說清楚目前已賺多少與市場期待的差距。

鴻海比較便宜，但這次的新事件不是估值，十一月二十號法說會要驗證的是機櫃出貨量有沒有超過公司原先承諾的目標。`), [])
})

test('EP64只留下97至101連續說明時可過，不能把同一處計成兩次', () => {
  const source = fs.readFileSync(new URL('../fixtures/script-repetition/ep64-recorded.md', import.meta.url), 'utf8').split('\n')
  assert.deepEqual(inspect(source.slice(96, 101).join('\n')), [])
})

test('一句短回扣可在長開場段裡，剛剛說過與就像剛才講的都是自然短引', () => {
  const main = '鴻海比較便宜，價格要求低，這裡完整解釋股價與已賺獲利的差距，最後講清楚市場期待和撤回條件。'
  for (const callback of ['剛剛說過，鴻海便宜，等法說。', '就像剛才講的，鴻海便宜，等法說。', '今天第二段要講為什麼鴻海比較便宜。接下來先講大盤，收盤指數下跌，外資賣了不少股票，成交量也縮小，所以必須先交代市場發生了什麼事。']) {
    assert.deepEqual(inspect(`${main}\n\n## 另一單元\n\n${callback}`), [])
  }
})

test('沒有便宜屬否定；不只和不但便宜屬肯定', () => {
  assert.deepEqual(inspect('鴻海沒有便宜，本益比已經十六倍。\n\n鴻海一點也沒便宜到哪裡。'), [])
  for (const positive of ['不只便宜', '不但便宜', '股價不高、本益比也便宜']) {
    assert.ok(inspect(`鴻海${positive}。\n\n## 另一單元\n\n鴻海${positive}。`).length)
  }
})

test('商品與電價不是公司估值，EP41原稿不誤判', () => {
  assert.deepEqual(inspect('台積電在美國設廠，那邊電價比較便宜。\n\n台積電的美國電價比較便宜。'), [])
  const source = fs.readFileSync(new URL('../fixtures/script-repetition/ep41-draft.md', import.meta.url), 'utf8')
  assert.deepEqual(inspect(source), [])
})

test('常見後段預告可用，含排名前面或股價回到的完整理由不能冒充短引', () => {
  const main = '最接近現金的是鴻海，理由只有一個，它的本益比偏低，價格要求低，只要再多賺一點就撐得住現價，所以新錢先看它。'
  for (const preview of ['鴻海為什麼比較便宜，第二段細講。', '今天第二段就來講，鴻海為什麼比較便宜。', '鴻海比較便宜，後面我會把原因講清楚。']) {
    assert.deepEqual(inspect(`${preview}\n\n## 完整說明\n\n${main}`), [])
  }
  assert.deepEqual(inspect('組裝廠為什麼本益比偏低，第三段再講。\n\n## 完整說明\n\n組裝廠本益比偏低，所以這裡算一次現價要它們賺多少。'), [])
  for (const explanation of ['鴻海本益比偏低，價格要求低，所以排在材料前面，因為它過去一年已經賺到現價要求的大部分。', '鴻海股價回到上車站下面，本益比偏低，因為過去一年賺到的錢已足以支持股價。']) {
    assert.ok(inspect(`${explanation}\n\n## 另一處完整說明\n\n${main}`).length)
  }
})

test('跨逗號承接比較主體，群組比較也不能把B當便宜主體', () => {
  assert.deepEqual(inspect('鴻海本益比十六倍，比台達電便宜很多。\n\n## 另一個比較\n\n緯創十五倍，也比台達電便宜。'), [])
  assert.deepEqual(inspect('組裝廠比載板廠便宜，所以先看組裝。\n\n## 另一個比較\n\n散熱股也比載板廠便宜，可是散熱這週沒有新訂單。'), [])
})
