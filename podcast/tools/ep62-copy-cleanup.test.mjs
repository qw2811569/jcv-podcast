import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { cleanupFridayCopy, verifyCopyDataTokens } from './lib/friday-copy-cleanup-text.mjs'
const fixture=new URL('./testlib/r067-copy/',import.meta.url)
const before=fs.readFileSync(new URL('before.html',fixture),'utf8')
const card=fs.readFileSync(new URL('card-data.json',fixture))
test('R067 removes internal/repeated copy, retains one conclusion and factual history',()=>{
 const after=cleanupFridayCopy(before)
 assert.equal((after.match(/本週研究結論：不選股/gu)??[]).length,1)
 for(const s of ['公開 URL 待補','以下為已發生資料','圖卡名單更新','下集逐檔回看','格內百分比為','四象限看位置','四象限觀察','埋伏格本週未發行'])assert(!after.includes(s),s)
 assert(after.includes('④ 歷史 24 筆：14 中、3 平手、7 失準。'))
 assert(after.includes('2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤'))
 assert(after.includes('還原總報酬 · 加權報酬指數'))
 assert.deepEqual(verifyCopyDataTokens(before,after,card,card).status,'PASS')
})
for(const [label,mutate] of [
 ['stock code',h=>h.replace('6488','6489')],['lots',h=>h.replace('−1,972','−1,973')],
 ['verdict',h=>h.replace('失準</span>','中</span>')],['date',h=>h.replace('2026-10-12(Mon)','2026-10-13(Tue)')],
 ['history',h=>h.replace('24 筆','25 筆')],['CSS',h=>h.replace('font-size:140px','font-size:139px')],
 ['metadata',h=>h.replace('data-source-status="流出要避"','data-source-status="新訊號"')],
 ['arbitrary copy',h=>h.replace('谁','誰').replace('誰先表態','明牌推薦')],
])test(`R067 BLOCK ${label} mutation`,()=>assert.throws(()=>verifyCopyDataTokens(before,mutate(cleanupFridayCopy(before)),card,card),/BLOCK/))
test('R067 BLOCK changed card JSON even if visible rounded numbers are unchanged',()=>{
 const next=JSON.parse(card);next.ranking[0].adjusted_return_pct+=0.00001
 assert.throws(()=>verifyCopyDataTokens(before,cleanupFridayCopy(before),card,Buffer.from(JSON.stringify(next))),/BLOCK/)
})
test('R067 cleanup is idempotent',()=>assert.equal(cleanupFridayCopy(cleanupFridayCopy(before)),cleanupFridayCopy(before)))
test('R067 final copy removes Q1 process parenthesis and ranking question filler',()=>{
 const after=cleanupFridayCopy(before)
 assert(after.includes('<h3>本週研究結論：不選股</h3>'))
 assert(!after.includes('看哪裡？'));assert(!after.includes('看發動與風險'))
})
test('R067 disclaimer appears exactly once across the four pages',()=>assert.equal((cleanupFridayCopy(before).match(/觀念分享 · 非投資建議/gu)??[]).length,1))

// R068 always starts from the retained R067 projection, never the live card.
import { stripFridayExplanations } from './lib/friday-copy-cleanup-text.mjs'
test('R068 closed text projection removes all explanations, retains dates and stock data',()=>{
 const base=cleanupFridayCopy(before),after=stripFridayExplanations(base)
 for(const s of ['歷史 24','共 5 個交易日','還原總報酬','加權報酬指數','上市／上櫃普通股','① 未發行 · ②','上漲之後','指數四天','本週研究結論','收盤'])assert(!after.includes(s),s)
 assert(after.includes('2026-10-02(Fri) → 2026-10-08(Thu)'))
 assert(after.includes('<h3>不選股</h3>'));assert(after.includes('單位：張'))
 assert.equal(verifyCopyDataTokens(base,after,card,card,{ruling:'R068'}).status,'PASS')
 assert.equal(stripFridayExplanations(after),after)
})
for(const [label,mutate] of [['code',h=>h.replace('6488','6489')],['lots',h=>h.replace('−1,972','−1,973')],['verdict',h=>h.replace('失準</span>','中</span>')],['date',h=>h.replace('2026-10-12(Mon)','2026-10-13(Tue)')],['CSS',h=>h.replace('font-size:140px','font-size:139px')],['explanation',h=>h.replace('不選股</h3>','不選股：這是研究結論</h3>')]])test(`R068 BLOCK ${label}`,()=>{
 const base=cleanupFridayCopy(before)
 assert.throws(()=>verifyCopyDataTokens(base,mutate(stripFridayExplanations(base)),card,card,{ruling:'R068'}),/BLOCK/)
})

import { q4DisclosureCoverageError } from './lib/biaotai-disclosure.mjs'
test('R068 history face is optional, JSON disclosure is required',()=>{
 const scan={divergence_ranking:[{stock_id:'5434'}],q4_disclosure:{card_copy:'④ 歷史 7 筆：4 中、1 平手、2 失準。'}}
 assert.equal(q4DisclosureCoverageError(scan,['只有股票和數字'],{facePolicy:'R068'}),null)
 assert.match(q4DisclosureCoverageError({...scan,q4_disclosure:null},[],{facePolicy:'R068'}),/缺失/)
 assert.match(q4DisclosureCoverageError(scan,['只有股票和數字']),/缺 disclosure/)
})
