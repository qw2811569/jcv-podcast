// Read-only audit of frozen episode inputs. This is not a trading signal or backtest.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const episode=process.argv[2] ?? 'ep54';
assert.match(episode,/^ep\d+$/);
const sources=[];
function read(relative){
  const raw=fs.readFileSync(path.join(root,relative));
  sources.push({path:relative,bytes:raw.length,sha256:crypto.createHash('sha256').update(raw).digest('hex')});
  return JSON.parse(raw);
}
const scan=read(`${episode}/biaotai-scan.json`);
const asOf=scan.metadata.market_as_of_date;
const universe=read(`${episode}/research-mainline-candidate-universe-${asOf}.json`);
const history=read(`${episode}/editorial-intake-sources/research/market-history.json`);
const financials=read(`${episode}/editorial-intake-sources/research/candidate-financials.json`);
assert.equal(history.as_of_date,asOf);
assert.equal(financials.as_of_date,asOf);
assert.equal(universe.evidence_as_of,asOf);
assert.equal(new Set(scan.evidence.map(x=>x.stock_id)).size,scan.evidence.length);
const pool=new Set(universe.candidates.map(x=>x.stock_id));
// User-named cases plus incumbents and optical/cooling examples. Deliberately not a winner ranking.
const ids=['2330','2317','2454','8227','3026','3017','2383','3363','6442','3081'];
const rows=ids.map(stock_id=>{
  const row=scan.evidence.find(x=>x.stock_id===stock_id);
  assert(row,`missing ${stock_id}`);
  assert(Number.isFinite(row.price.adjusted_return_pct));
  assert.equal(row.source_dates.market_as_of_date,scan.metadata.market_as_of_date_label);
  const q12=row.gates.quadrant_1_2;
  const latest=history.candidates.find(x=>x.stock_id===stock_id)?.series.find(x=>x.date===asOf);
  if(latest?.price?.close!=null) assert.equal(latest.price.close,row.price.end_close);
  const f=financials.candidates.find(x=>x.stock_id===stock_id);
  return {stock_id,name:row.name,as_of:row.source_dates.market_as_of_date,
    price_start:row.source_dates.price_start,close:row.price.end_close,
    adjusted_week_return_pct:row.price.adjusted_return_pct,
    foreign_net_lots:row.metrics.foreign_lots,trust_net_lots:row.metrics.trust_lots,
    trigger:row.status.trigger,weekly_dual_buy:q12.weekly_dual_buy,
    q2_entry_class:q12.entry_class,q2_entry_rule:q12.q2_entry_gate.rule_id,
    q2_entry_pass:q12.q2_entry_gate_pass,q2_foreign_floor:q12.q2_foreign_at_least_500,
    q2_trust_floor:q12.q2_trust_at_least_500,
    regime_price_gate:q12.regime_price_gate,
    q4_opposite_sides:row.gates.quadrant_4_divergence.weekly_opposite_sides,
    q4_price_stuck:row.gates.quadrant_4_divergence.price_stuck_within_3pct,
    in_research_universe:pool.has(stock_id),financial_record_present:!!f,
    revenue_period:f?.monthly_revenue?.period_iso ?? null,
    pe:latest?.price?.pe ?? null,
    pe_implied_denominator:latest?.price?.pe>0?latest.price.close/latest.price.pe:null};
});
const limits=[
 '四象限是週頻訊號，Q2是已發動追高警語；未觸發不等於錯失可買進機會。',
 '研究池有自己的事件/同業來源，與四象限同時排除不證明兩者有程式依賴。',
 '具名案例由使用者及目前教材事後指定；不是無偏抽樣或預先挑出的贏家。',
 '只有當期資料與門檻稽核，不能宣稱證明半年漏選原因、季度勝率或未來最強股。',
 '原料as_of是製作截點，不是每個財務欄位都最新；營收期別另列。',
 'PE隱含分母由已四捨五入的行情倍數反推，不是獨立核閱EPS、預估EPS或合理價。'
];
// Verify this audit did not alter any frozen consumer inputs.
for(const source of sources) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,source.path))).digest('hex'),source.sha256);
console.log(JSON.stringify({type:'read_only_coverage_audit',episode,as_of:scan.metadata.market_as_of_date_label,
  scanned:scan.evidence.length,research_candidates:universe.candidates.length,rows,limits,sources,
  original_inputs_unchanged:true},null,2));
