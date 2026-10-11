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
