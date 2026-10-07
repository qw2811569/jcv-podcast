import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {parseMopsRevenue,sourceUrl,periodParts,combinePages,sha256,collectMembership} from './mops-membership.mjs'

const here=path.dirname(fileURLToPath(import.meta.url))
function table(industry,rows) {
  return `<table><tr><th>產業別：${industry}</th><th>單位：千元</th></tr><tr><td colspan="2"><table><tr><th>公司代號</th><th>公司名称</th></tr>${rows.map(([id,name='測試',revenue='1,200'])=>`<tr><td>${id}</td><td>${name}</td><td>${revenue}</td>${Array.from({length:8},()=>'<td>0</td>').join('')}</tr>`).join('')}<tr><th>合計</th><td>1200</td></tr></table></td></tr></table>`
}
// ASCII entities keep the synthetic fixture valid Big5 without a new encoder dependency.
const big5Fixture=html=>Buffer.from([...html].map(c=>c.codePointAt(0)>127?`&#${c.codePointAt(0)};`:c).join(''),'ascii')
function fixture(body,head='上市公司112年1月份',date='115/09/07') {
  return big5Fixture(`<html><head><meta charset="big5"></head><body>${head}<div>出表日期：${date}</div><table><tr><td>${body}</td></tr></table></body></html>`)
}
const args={period:'2023-01',market:'sii',part:0}

test('source identity validates period, market, part and historical URL',()=>{
  assert.equal(sourceUrl('2022-11','otc',1),'https://mopsov.twse.com.tw/nas/t21/otc/t21sc03_111_11_1.html')
  for(const p of ['2022-13','2022-00','2022-1','x'])assert.throws(()=>periodParts(p))
  assert.throws(()=>sourceUrl('2023-01','tpex',0))
  assert.throws(()=>sourceUrl('2023-01','sii',2))
})
test('nested layout tables do not duplicate rows and every member retains provenance',()=>{
  const bytes=fixture(table('水泥工業',[['1101','台泥'],['1102','亞泥']])+table('其他',[['1234','測試']]))
  const result=parseMopsRevenue(bytes,args)
  assert.equal(result.rows.length,3)
  assert.equal(result.rows[0].stock_id,'1101')
  assert.equal(result.rows[0].industry,'水泥工業')
  assert.equal(result.rows[0].source_sha256,sha256(bytes))
  assert.equal(result.rows[0].revenue_current_thousand_ntd,1200)
  assert.equal(result.report_generated_date_label,'2026-09-07(Mon)')
  assert.equal(result.publication_vintage_verified,false)
  assert.equal(result.historical_classification_verified,false)
})
test('empty later-category heading is not a nonempty classification counterexample',()=>{
  let result=parseMopsRevenue(fixture(table('綠能環保',[])+table('其他',[['1234']])),args)
  assert.equal(result.taxonomy_timing_flags.length,0)
  result=parseMopsRevenue(fixture(table('綠能環保',[['1234']])),args)
  assert.equal(result.taxonomy_timing_flags[0].stock_id,'1234')
  assert.equal(result.taxonomy_timing_flags[0].reason,'NONEMPTY_POST_2023_07_CATEGORY_IN_EARLIER_REVENUE_PERIOD')
})
test('wrong period, market, missing generation date and malformed bytes fail closed',()=>{
  assert.throws(()=>parseMopsRevenue(fixture(table('其他',[['1234']]),'上市公司111年1月份'),args),/MOPS_PERIOD/)
  assert.throws(()=>parseMopsRevenue(fixture(table('其他',[['1234']]),'上櫃公司112年1月份'),args),/MOPS_PERIOD/)
  assert.throws(()=>parseMopsRevenue(fixture(table('其他',[['1234']]),undefined,'bad'),args),/GENERATED_DATE/)
  assert.throws(()=>parseMopsRevenue(Buffer.from([0x81]),args))
  assert.throws(()=>parseMopsRevenue(Buffer.from('FOR SECURITY REASONS'),args),/SECURITY/)
})
test('unclassified companies, malformed rows and conflicting repeated classification fail closed',()=>{
  const bare='<tr><td>1234</td><td>測試</td>'+Array.from({length:9},()=>'<td>0</td>').join('')+'</tr>'
  assert.throws(()=>parseMopsRevenue(fixture(`<table>${bare}</table>`),args),/UNCLASSIFIED/)
  assert.throws(()=>parseMopsRevenue(fixture(table('其他',[['1234']])+table('綠能環保',[['1234']])),args),/CONFLICTING_DUPLICATE/)
  const malformed=table('其他',[['1234']]).replace('<td>1,200</td>','')
  assert.throws(()=>parseMopsRevenue(fixture(malformed),args),/ROW_WIDTH/)
  const same=parseMopsRevenue(fixture(table('其他',[['1234'],['1234']])),args)
  assert.equal(same.rows.length,1);assert.equal(same.duplicate_rows.length,1)
})
test('depositary receipts stay in exclusions and absent revenue stays null',()=>{
  const result=parseMopsRevenue(fixture(table('其他',[['1234','測試','--']])+table('存託憑證',[['910322','康師傅']])) ,args)
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].revenue_current_thousand_ntd,null)
  assert.equal(result.excluded[0].stock_id,'910322')
})
test('combination requires all four page identities and rejects cross-market duplicates',()=>{
  const pages=[]
  for(const market of ['sii','otc'])for(const part of [0,1])pages.push({period:'2023-01',market,part,rows:[]})
  pages[0].rows=[{period:'2023-01',market:'sii',stock_id:'1234',industry:'其他',name:'測試',revenue_current_thousand_ntd:1}]
  assert.equal(combinePages(pages).rows.length,1)
  assert.throws(()=>combinePages(pages.slice(1)),/PAGE_COVERAGE/)
  pages[2].rows=[{...pages[0].rows[0],market:'otc'}]
  assert.throws(()=>combinePages(pages),/CROSS_PAGE_CONFLICT/)
})
test('available frozen real pages reparse with exact raw hash and period checks',()=>{
  const directory=path.join(here,'data','mops')
  const names=fs.readdirSync(directory).filter(n=>/^(sii|otc)-(2022-11|2023-01)-[01]\.json\.gz$/.test(n))
  assert.equal(names.length,8,'Both audited periods require all four frozen pages')
  for(const name of names) {
    const packet=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(directory,name))))
    const raw=Buffer.from(packet.raw_base64,'base64'),match=/^(sii|otc)-(\d{4}-\d{2})-([01])/.exec(name)
    assert.equal(sha256(raw),packet.sha256_raw)
    const parsed=parseMopsRevenue(raw,{market:match[1],period:match[2],part:Number(match[3])})
    assert.equal(parsed.source_sha256,packet.sha256_raw)
    assert.ok(parsed.industries.length>0)
  }
})
test('frozen pre-July-2023 sources put actual companies in later categories, not empty headings',()=>{
  for(const period of ['2022-11','2023-01']) {
    const packet=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(here,'data','mops',`sii-${period}-0.json.gz`))))
    const parsed=parseMopsRevenue(Buffer.from(packet.raw_base64,'base64'),{period,market:'sii',part:0})
    for(const [id,observedCategory] of [['8422','綠能環保'],['3708','綠能環保'],['8454','數位雲端']]) {
      // Expected values are independently read from the frozen raw HTML. The
      // historical originals are in the TWSE 2023-05-22 notice, PDF page 5.
      assert.equal(parsed.rows.find(r=>r.stock_id===id)?.industry,observedCategory)
      assert.ok(parsed.taxonomy_timing_flags.some(f=>f.stock_id===id))
    }
    assert.ok(parsed.report_generated_date>'2023-07-03')
    assert.equal(parsed.historical_classification_verified,false)
  }
})
test('cached full replay is network-free and byte-equivalent',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mops-membership-replay-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const target=path.join(dir,'evidence.json.gz')
  const options={output:path.join(here,'data','mops'),evidenceFile:target,transport:()=>{throw Error('UNEXPECTED_NETWORK')}}
  const a=await collectMembership(options), before=fs.readFileSync(target)
  const b=await collectMembership(options), after=fs.readFileSync(target)
  assert.equal(a.page_count,8);assert.equal(b.row_count,3743)
  assert.deepEqual(before,after)
})
test('security redirect stops after one call and writes no packet',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mops-membership-security-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  let calls=0
  await assert.rejects(collectMembership({output:dir,evidenceFile:path.join(dir,'evidence.json.gz'),transport:async()=>{calls++;return new Response('FOR SECURITY REASONS',{status:307})}}),/MOPS_HTTP_307/)
  assert.equal(calls,1);assert.deepEqual(fs.readdirSync(dir),[])
})
test('corrupted cached source cannot trigger fallback fetch or produce evidence',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mops-membership-corrupt-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const name='sii-2022-11-0.json.gz',raw=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(here,'data','mops',name))))
  raw.sha256_raw='0'.repeat(64)
  fs.writeFileSync(path.join(dir,name),zlib.gzipSync(JSON.stringify(raw)))
  await assert.rejects(collectMembership({output:dir,evidenceFile:path.join(dir,'evidence.json.gz'),transport:()=>{throw Error('UNEXPECTED_NETWORK')}}),/MOPS_CACHE_IDENTITY/)
  assert.equal(fs.existsSync(path.join(dir,'evidence.json.gz')),false)
})
