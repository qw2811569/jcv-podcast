import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanName,indexNumber,rocDate,normalizePackets} from './input.mjs'
import {dateLabel} from './collect.mjs'

test('官方更名合併、母類與細類分清楚',()=>{
  assert.equal(cleanName('觀光類報酬指數','twse'),'觀光餐旅')
  assert.equal(cleanName('觀光事業<br>報酬指數','tpex'),'觀光餐旅')
  assert.equal(cleanName('鋼鐵工業<br>報酬指數','tpex'),'鋼鐵')
  assert.equal(cleanName('電子工業類報酬指數','twse'),'電子工業')
  assert.equal(cleanName('其他電子業<br>報酬指數','tpex'),'其他電子')
})
test('數字不把空值轉成0，民國日期不能手算epoch',()=>{
  for(const v of [null,undefined,'','--','x',0,-2,NaN]) assert.equal(indexNumber(v),null)
  assert.equal(indexNumber('1,234.56'),1234.56)
  assert.equal(rocDate('1120103'),'2023-01-03')
  assert.equal(rocDate('平均'),null)
  assert.throws(()=>dateLabel('2023-02-30'))
  assert.equal(dateLabel('2026-09-08'),'2026-09-08(Tue)')
})
function fixture() {
  const date='2023-01-03'
  const manifest={start_date:date,end_date:date,calendar_dates:[date],records:[{file:'twse-2023-01-03.json.gz'},{file:'tpex-2023-01.json.gz'},{file:'calendar-2023-01-03-2023-01-03.json.gz'}]}
  const data={
    'twse-2023-01-03.json.gz':{date:'20230103',stat:'OK',tables:[{title:'價格指數(臺灣證券交易所)',fields:['指數','收盤指數'],data:[['半導體類指數','999']]},{title:'報酬指數(臺灣證券交易所)',fields:['報酬指數','收盤指數'],data:[['發行量加權股價報酬指數','100'],['半導體類報酬指數','150'],['電子工業類報酬指數','300'],['化學生技醫療類報酬指數','200'],['其他類報酬指數','80']]}]},
    'tpex-2023-01.json.gz':{date:'20230101',stat:'ok',tables:[{title:'上櫃各產業類報酬指數',fields:['日期','半導體業<br>報酬指數','電子工業<br>報酬指數','其他<br>報酬指數'],data:[['1120103','60','99','70']]}]},
    'calendar-2023-01-03-2023-01-03.json.gz':{data:[{date,stock_id:'TAIEX',price:100}]},
  }
  return {manifest,data,run:()=>normalizePackets(manifest,r=>data[r.file])}
}
test('不同市場同名產業不合併；價格表不能污染TR；其他保留',()=>{
  const result=fixture().run()
  assert.equal(result.series.length,4)
  assert.deepEqual(result.series.filter(s=>s.name==='半導體').map(s=>s.values['2023-01-03']).sort((a,b)=>a-b),[60,150])
  assert.equal(result.benchmark_cross_check.n,1)
})
test('日期錯誤、未知分類與來源價差都fail closed',()=>{
  let f=fixture();f.data['twse-2023-01-03.json.gz'].date='20220103';assert.throws(f.run,/TWSE_DATE/)
  f=fixture();f.data['twse-2023-01-03.json.gz'].tables[1].data.push(['測試新類報酬指數','3']);assert.throws(f.run,/UNKNOWN_SECTOR/)
  f=fixture();f.data['calendar-2023-01-03-2023-01-03.json.gz'].data[0].price=101;assert.throws(f.run,/SECOND_SOURCE_MISMATCH/)
  f=fixture();f.manifest.records.pop();assert.throws(f.run,/CALENDAR_PACKET_MISSING/)
})
test('缺上市資料須明確宣告，限定上櫃來源而非假全市場',()=>{
  const f=fixture()
  f.manifest.records=f.manifest.records.filter(r=>!r.file.startsWith('twse-'))
  assert.throws(f.run,/UNDECLARED_OR_FALSE_TWSE_GAP/)
  f.manifest.gaps=[{market:'twse',date:'2023-01-03'}]
  const result=f.run()
  assert.deepEqual(result.available_scopes,['tpex'])
  assert.equal(result.series.length,2)
  assert.ok(result.series.every(s=>s.market==='tpex'))
  assert.equal(result.benchmark_cross_check.n,0)
  assert.equal(result.benchmark['2023-01-03'],100)
})
test('不得虛報來源缺口，壞格與新產業分開記錄',()=>{
  const f=fixture()
  f.manifest.gaps=[{market:'twse',date:'2023-01-03'}]
  assert.throws(f.run,/UNDECLARED_OR_FALSE_TWSE_GAP/)
  f.manifest.gaps=[]
  f.data['tpex-2023-01.json.gz'].tables[0].data[0][1]='--'
  const result=f.run()
  assert.equal(result.audit.length,1)
  assert.equal(result.audit[0].name,'半導體')
  assert.deepEqual(result.series.find(s=>s.id==='tpex:21').values,{})
})
test('整月存在也要檢查每日列完整，不能把漏日當交易所未發布',()=>{
  let f=fixture()
  f.data['tpex-2023-01.json.gz'].tables[0].data[0][0]='1120104'
  assert.throws(f.run,/TPEX_DAY_GAP/)
  f=fixture()
  f.data['tpex-2023-01.json.gz'].tables[0].data.push([...f.data['tpex-2023-01.json.gz'].tables[0].data[0]])
  assert.throws(f.run,/TPEX_DUPLICATE_DAY/)
})
