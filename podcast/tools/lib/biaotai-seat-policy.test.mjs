import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { rankPublicSeats, auditPublicSeatPolicy, policyPathForEpisode, seatSnapshotBindings, legacySeatRankings } from './biaotai-seat-policy.mjs'
const ROOT = new URL('../../', import.meta.url)
const scan62 = () => ({
 metadata: { episode: 62, selection_slot_date: '2026-10-09', selection_week_end: '2026-10-09', policy_version: 'q34-r6-2026-08-09' },
 policy: { policy_version: 'q34-r6-2026-08-09' },
 evidence: [],
 quadrant_34_raw_rankings: { flow_out: [], divergence: [] },
 same_quadrant_cooldown: [],
})
const policy = () => JSON.parse(fs.readFileSync(new URL('data/biaotai-policy-q34-r7-2026-10-11.json', ROOT)))
const r = (stock_id, d, ret=0, excess=0) => ({stock_id,price:{end_close:d===null?null:100+d,ma20:100},metrics:{adjusted_return_pct:ret,excess_pct_points:excess}})
test('MA20 sort uses primitive close/MA20, signed distance absolute, stable tie and null last',()=>{
 assert.deepEqual(rankPublicSeats([r('1003',1),r('1002',-1),r('1001',null)],2).map(x=>x.stock_id),['1003','1002','1001'])
 assert.deepEqual(rankPublicSeats([r('1001',0.1,1),r('1002',4,-1,-1),r('1003',0.2,-1,0)],3).map(x=>x.stock_id),['1003','1002','1001'])
})
test('new policies route by episode and old frozen EP62 needs no extra binding',()=>{
 assert.match(policyPathForEpisode(62),/q34-r6/); assert.match(policyPathForEpisode(64),/q34-r7/)
 assert.deepEqual(seatSnapshotBindings(scan62()),{})
 assert.deepEqual(auditPublicSeatPolicy(scan62()),{legacy_rankings:null,errors:[]})
})
test('R065 policy before EP64 and old policy after EP64 fail closed',()=>{
 const s=scan62();s.policy=policy()
 assert.ok(auditPublicSeatPolicy(s).errors.length)
 const old=scan62();old.metadata.episode=64;old.metadata.selection_slot_date='2026-10-16';old.metadata.selection_week_end='2026-10-16'
 assert.ok(auditPublicSeatPolicy(old).errors.length)
})
test('legacy Q34 retains full-precision producer order when displayed scores round to a tie',()=>{
 const rows=[{stock_id:'2002',ranking_score:0.123457,original_rank:1,public_eligibility:'eligible'},{stock_id:'1001',ranking_score:0.123457,original_rank:2,public_eligibility:'eligible'}]
 const scan={evidence:[],quadrant_34_raw_rankings:{flow_out:rows,divergence:rows},same_quadrant_cooldown:[]}
 assert.deepEqual(legacySeatRankings(scan).q3,['2002','1001'])
 assert.deepEqual(legacySeatRankings(scan).q4,['2002','1001'])
})
