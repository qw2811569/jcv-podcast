// 數字與 11/24 行情全部是合成 fixture；真 collector/verifier 執行，HTTP 由拒絕未知 URL 的 transport 取代。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { resolveWindow, scorecardCodeFiles } from './run-weekly-scorecard.mjs'

const END = '2026-11-24'
const START = '2026-11-17'
const NOW = new Date(`${END}T16:00:00+08:00`)
// expected 不從產線的名單生成。
const ROSTER = [
  ['3037', '欣興', '2026-05-23', '2026-05-25', 1020],
  ['3711', '日月光投控', '2026-05-23', '2026-05-25', 598],
  ['8046', '南電', '2026-05-23', '2026-05-25', 940],
  ['3189', '景碩', '2026-05-23', '2026-05-25', 664],
  ['3231', '緯創', '2026-05-25', '2026-05-26', 149.5],
  ['6669', '緯穎', '2026-05-25', '2026-05-26', 5600],
  ['2356', '英業達', '2026-05-25', '2026-05-26', 69],
  ['2376', '技嘉', '2026-05-28', '2026-05-29', 350.5],
  ['8086', '宏捷科', '2026-05-28', '2026-05-29', 168.5],
]
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value))
const price = (basis, date, code) => basis * (date >= END ? 1.06 : date >= START ? 1.05 : 1) / (code === '6669' && date >= '2026-11-20' ? 2 : 1)
const cash = code => code === '3037' ? 2 : code === '8086' ? 1 : 0

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tuesday-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'podcast')
  const outDir = path.join(base, 'out')
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  fs.mkdirSync(path.join(base, 'docs/podcast'), { recursive: true })
  for (const name of [...new Set([...scorecardCodeFiles, 'prepare-tuesday-scorecard.mjs'])]) {
    const source = path.join(import.meta.dirname, name)
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(root, 'tools', name))
  }
  for (const ep of ['ep73', 'ep75']) fs.mkdirSync(path.join(root, ep))
  const entry = (episode, air_date, status) => ({ episode, air_date, status, weekday: 'wed', slot_type: 'wed', previous_published_episode: `ep${episode - 1}`, exception: null })
  write(path.join(root, 'episode-registry.json'), { schema_version: 1, active_episode: 'ep75', episodes: {
    ep73: entry(73, '2026-11-18', 'in_production'), ep75: entry(75, '2026-11-25', 'planned'),
  } })
  const universe = path.join(base, 'docs/podcast/tracking-universe.md')
  fs.writeFileSync(universe, [
    'universe_version: fixture-20261124',
    '| # | 代碼 | 名稱 | 來源 | 標籤 | 估值 | 狀態 | 事件 | 警訊 | 加入日 |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...ROSTER.map(([code, name, added], i) => `| ${i + 1} | ${code} | ${name} | 真重疊 | fixture | PE | 主攻 | 法說 | 無 | ${added} |`),
    '', '| 代碼 | 名稱 | 來源 | 加入日 | 結算日 | 進場基準 | 結算價 | 最終報酬 | removal_rationale | card_reason |',
    '|---|---|---|---|---|---|---|---|---|---|',
    '| 3693 | 營邦 | 真重疊 | 2026-05-25 | 2026-11-20 | 100 | 90 | -10% | fixture 結算 | fixture 退出 |', '',
  ].join('\n'))
  const ledger = path.join(root, 'holdings-disclosure-ledger.json')
  write(ledger, { states: ['持倉', '已下車'], events: [
    { code: '8046', state: '持倉', effective_date: '2026-05-25', episode: 'EP30', source: 'fixture owner' },
    { code: '2356', state: '已下車', effective_date: '2026-11-20', episode: 'EP75', source: 'fixture owner' },
  ] })
  const previous = path.join(root, 'ep73', `weekly-scorecard-${START}-data.json`)
  write(previous, {
    episode: 'EP73', window: { week_start: '2026-11-10', end: START, completeness: 'full' },
    universe: { count: 9, codes: ROSTER.map(r => r[0]) },
    rows: ROSTER.map(([code, name, added_date, start_date, start_open_raw]) => ({ code, name, added_date, start_date, start_open_raw, end_close_raw: price(start_open_raw, START, code) })),
  })
  const transport = path.join(base, 'transport.json')
  const routes = {}
  const dailyDates = [...new Set([...ROSTER.map(r => r[3]), '2026-11-10', START, END])]
  for (const date of dailyDates) {
    const twse = ROSTER.filter(r => r[0] !== '8086').map(([code, name, , , basis]) => [code, name, '', '', '', basis, '', '', price(basis, date, code)])
    const tpex = ROSTER.filter(r => r[0] === '8086').map(([code, name, , , basis]) => [code, name, price(basis, date, code), '', basis])
    routes[`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json`] = { tables: [{ title: '每日收盤行情', data: twse }] }
    routes[`https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`] = { tables: [{ title: '上櫃股票行情', data: tpex }] }
  }
  const twseFields = ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '權值+息值', '權/息']
  const twseEventRows = [
    ['115年11月12日', '3037', '欣興', 1020, 1018, 2, '息'],
    ['115年11月20日', '3037', '欣興', 1071, 1069, 2, '息'],
    ['115年11月20日', '6669', '緯穎', 5880, 2940, 2940, '權'],
  ]
  const tpexFields = ['除權息日期', '代號', '名稱', '除權息前收盤價', '除權息參考價', '權值', '息值', '權值+息值', '權/息', '現金股利', '每仟股無償配股', '現金增資股數']
  const policies = [{ '公司代號': '6669', '股利年度': '115', '決議（擬議）進度': '股東會確認',
    '股東配發-盈餘轉增資配股(元/股)': '10', '股東配發-法定盈餘公積轉增資配股(元/股)': '0', '股東配發-資本公積轉增資配股(元/股)': '0',
    '股東配發-盈餘分配之現金股利(元/股)': '0', '股東配發-法定盈餘公積發放之現金(元/股)': '0', '股東配發-資本公積發放之現金(元/股)': '0' }]
  const preload = path.join(base, 'fake-fetch.mjs')
  fs.writeFileSync(preload, `import fs from 'node:fs';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
const fixture=JSON.parse(fs.readFileSync(${JSON.stringify(transport)}));
const RealDate=Date;
let now=RealDate.parse(process.env.FIXTURE_CLOCK || ${JSON.stringify(NOW.toISOString())});
globalThis.Date=class extends RealDate { constructor(...args){super(...(args.length ? args : [now]))} static now(){return now} };
const reply=async input=>{
 const url=new URL(input); let body;
 if(process.env.FIXTURE_CALLS)fs.appendFileSync(process.env.FIXTURE_CALLS, url.hostname+'\\n');
 if(url.hostname==='api.finmindtrade.com') {
  const key=url.searchParams.get('dataset')+':'+url.searchParams.get('data_id');
  body={msg:'success',data:fixture.finmind[key]};
  if(!Array.isArray(body.data)) throw Error('UNKNOWN_FIXTURE '+key);
  body.data=body.data.filter(row=>row.date>=url.searchParams.get('start_date') && row.date<=url.searchParams.get('end_date'));
 } else if(url.pathname.endsWith('/TWT49U')) {
  const from=url.searchParams.get('startDate'), to=url.searchParams.get('endDate');
  body={...fixture.twseEvents,data:fixture.twseEvents.data.filter(row=>{
   const date=row[0].replace('115年','2026').replaceAll('月','').replaceAll('日','');
   return date>=from && date<=to;
  })};
 } else if(url.pathname.endsWith('/exDailyQ')) {
  const from=url.searchParams.get('startDate').replaceAll('/',''), to=url.searchParams.get('endDate').replaceAll('/','');
  body={tables:fixture.tpexEvents.tables.map(table=>({...table,data:table.data.filter(row=>{
   const date=row[0].replace('115/','2026').replaceAll('/','');
   return date>=from && date<=to;
  })}))};
 }
 else if(url.pathname.endsWith('/t187ap45_L')) body=fixture.policies;
 else if(url.pathname.endsWith('/t187ap03_L')) body=fixture.profiles;
 else body=fixture.routes[String(url)];
 if(!body) throw Error('UNKNOWN_FIXTURE_URL');
 return new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
};
const nativeFetch=globalThis.fetch;
if (process.env.FIXTURE_HOPS) {
 const redirects=JSON.parse(process.env.FIXTURE_REDIRECTS);
 // Keep native Fetch redirect handling. Only the terminal dispatcher is
 // replaced, and records each would-be HTTP request including redirects.
 const dispatcher={dispatch(options, handler) {
  let aborted=false;
  queueMicrotask(async()=>{
   try {
    handler.onConnect(()=>{aborted=true});
    const url=new URL(options.path, options.origin);
    const planned=redirects[url.href];
    fs.appendFileSync(process.env.FIXTURE_HOPS, JSON.stringify({host:url.hostname,path:url.pathname,at:new Date().toISOString()})+'\\n');
    if(planned?.clock)now=RealDate.parse(planned.clock);
    const response=planned?.status
      ? new Response(null,{status:planned.status,headers:planned.location?{location:planned.location}:{}})
      : await reply(planned?.alias ?? url);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(aborted)return;
    const headers=[...response.headers].flatMap(([key,value])=>[Buffer.from(key),Buffer.from(value)]);
    handler.onHeaders(response.status,headers,()=>{},response.statusText);
    if(bytes.length)handler.onData(bytes);
    handler.onComplete([]);
   } catch(error){handler.onError(error)}
  });
  return true;
 }};
 globalThis.fetch=(input,init)=>nativeFetch(input,{...init,dispatcher});
} else globalThis.fetch=reply;
https.request=(url,options,receive)=>{
 const req=new EventEmitter();
 req.setHeader=()=>{};
 req.destroy=()=>{req.destroyed=true};
 req.end=async()=>{
  try {
   const result=await globalThis.fetch(url);
   const stream=Readable.from([Buffer.from(await result.arrayBuffer())]);
   stream.headers=Object.fromEntries(result.headers);
   stream.statusCode=result.status;
   receive(stream);
  } catch(error){req.emit('error',error)}
 };
 queueMicrotask(()=>{ if(!req.destroyed) {
   const socket=new EventEmitter();
   socket.encrypted=true;
   req.emit('socket',socket);
   socket.emit('secureConnect');
 }});
 return req;
};`)
  const finmind = {}
  for (const [code, , , start, basis] of ROSTER) {
    const prices = []
    for (let d = new Date(`${start}T12:00:00Z`); d.toISOString().slice(0, 10) <= END; d.setUTCDate(d.getUTCDate() + 1)) {
      if ([0, 6].includes(d.getUTCDay())) continue
      const date = d.toISOString().slice(0, 10)
      prices.push({ date, stock_id: code, open: basis, close: price(basis, date, code) })
    }
    finmind[`TaiwanStockPrice:${code}`] = prices
    finmind[`TaiwanStockDividendResult:${code}`] = ['3037', '6669', '8086'].includes(code)
      ? [...(cash(code) ? [{ date: '2026-11-12', stock_id: code, stock_and_cache_dividend: cash(code) }] : []),
          { date: '2026-11-20', stock_id: code, stock_and_cache_dividend: code === '6669' ? 2940 : cash(code) }] : []
  }
  write(transport, { routes, finmind, twseEvents: { fields: twseFields, data: twseEventRows },
    tpexEvents: { tables: [{ fields: tpexFields, data: [
      ['115/11/12', '8086', '宏捷科', 168.5, 167.5, 0, 1, 1, '除息', 1, 0, 0],
      ['115/11/20', '8086', '宏捷科', 176.925, 175.925, 0, 1, 1, '除息', 1, 0, 0],
    ] }] },
    policies, profiles: [{ '公司代號': '6669', '普通股每股面額': '新台幣 10.0000元' }] })
  const envFile = path.join(base, 'synthetic.env')
  fs.writeFileSync(envFile, 'FINMIND_TOKEN=synthetic-fixture-only\n')
  const calls = []
  let afterCollect = () => {}
  const runTool = (targetRoot, script, args, extraEnv = {}) => spawnSync(process.execPath, ['--import', preload, path.join(targetRoot, 'tools', script), ...args], {
      encoding: 'utf8', timeout: 20_000, env: { ...process.env, PODCAST_WORKSPACE_ROOT: base, PODCAST_ENV_FILE: envFile, ...extraEnv },
    })
  const execute = async (targetRoot, script, args) => {
    calls.push(script)
    if (script === 'gen-weekly-scorecard.mjs') throw new Error('fixture renderer failed')
    const result = runTool(targetRoot, script, args)
    if (result.status !== 0) throw new Error(result.stderr + result.stdout + (result.error?.message ?? ''))
    if (script === 'collect-weekly-scorecard.mjs') afterCollect()
    return result.stdout
  }
  const run = async (options = {}) => {
    const { prepareTuesdayScorecard } = await import('./prepare-tuesday-scorecard.mjs')
    return prepareTuesdayScorecard({ root, workspaceRoot: base, outDir, now: () => NOW, execute, ...options })
  }
  const preparePreviousWindow = async () => {
    // 11/10 只作更早的 bootstrap；受驗的前週 11/10→11/17 必須真產製，不能用手填資料代替。
    fs.mkdirSync(path.join(root, 'ep71'))
    const seed = read(previous)
    seed.episode = 'EP71'
    seed.window = { week_start: '2026-11-03', end: '2026-11-10', completeness: 'full' }
    for (const row of seed.rows) row.end_close_raw = price(row.start_open_raw, '2026-11-10', row.code)
    write(path.join(root, 'ep71/weekly-scorecard-2026-11-10-data.json'), seed)
    fs.unlinkSync(previous)
    const registryFile = path.join(root, 'episode-registry.json')
    const registry = read(registryFile)
    registry.episodes.ep71 = entry(71, '2026-11-11', 'published')
    registry.active_episode = 'ep73'
    write(registryFile, registry)
    const result = await run({ now: () => new Date(`${START}T16:00:00+08:00`) })
    // 只在隔離 fixture 將本期真正的輸出交給下一期 collector；不重建或手改前窗 JSON。
    fs.copyFileSync(path.join(result.directory, `weekly-scorecard-${START}-data.json`), previous)
    registry.active_episode = 'ep75'
    write(registryFile, registry)
    return result
  }
  return { base, root, outDir, universe, ledger, previous, transport, calls, execute, runTool, run, preparePreviousWindow, setAfterCollect: fn => { afterCollect = fn } }
}

function assertFullBatch(f, end) {
  const weekStart = end === START ? '2026-11-10' : START
  const dataFile = path.join(f.outDir, end, `weekly-scorecard-${end}-data.json`)
  const data = read(dataFile)
  const csv = fs.readFileSync(dataFile.replace(/\.json$/, '.csv'), 'utf8')
  // 用不同語言的標準 parser 讀 CSV，逐列驗 endpoint／來源與完整 row_json。
  const parsed = spawnSync('python3', ['-c', 'import csv,json,sys; print(json.dumps(list(csv.DictReader(sys.stdin))))'], { input: csv, encoding: 'utf8' })
  assert.equal(parsed.status, 0, parsed.stderr)
  const csvRows = JSON.parse(parsed.stdout)
  assert.equal(csvRows.length, 9)
  assert.deepEqual(data.rows.map(r => r.code), ROSTER.map(r => r[0]))
  assert.equal(data.window.week_start, weekStart)
  assert.equal(data.window.end, end)
  assert.equal(data.window.completeness, 'full')
  assert.equal(data.official_source_documents.length, 4)
  assert.ok(data.official_price_documents.length >= 10)
  for (const [code, name, added, start, basis] of ROSTER) {
    const row = data.rows.find(r => r.code === code)
    const csvRow = csvRows.find(r => r.code === code)
    assert.equal(csvRow.start_open_raw, String(basis))
    assert.equal(csvRow.entry_basis_kind, 'tracking_first_open')
    assert.equal(csvRow.week_start_date, weekStart)
    assert.equal(csvRow.end_date, end)
    assert.deepEqual(JSON.parse(csvRow.row_json), row)
    assert.equal(Number(csvRow.weekly_published_return_pct), row.weekly.display_return_pct)
    assert.equal(Number(csvRow.cumulative_published_return_pct), row.cumulative.display_return_pct)
    assert.equal(row.name, name)
    assert.equal(row.start_open_raw, basis)
    assert.equal(row.entry_basis.kind, 'tracking_first_open')
    assert.equal(row.entry_basis.date, start)
    assert.equal(row.entry_basis.added_date, added)
    assert.equal(row.entry_basis.prior_snapshot.sha256, createHash('sha256').update(fs.readFileSync(row.entry_basis.prior_snapshot.path)).digest('hex'))
    const id = `${code === '8086' ? 'tpex' : 'twse'}_prices_${start}`
    assert.equal(row.entry_basis.official_document_id, id)
    assert.equal(data.official_price_documents.find(doc => doc.id === id).query.date, start)
    const endFactor = end === START ? 1.05 : 1.06
    const startFactor = end === START ? 1 : 1.05
    const cashCount = end === START ? 1 : 2
    assert.ok(Math.abs(row.weekly.published_return_pct - ((basis * endFactor + cash(code)) / (basis * startFactor) - 1) * 100) < 1e-6, `${end} ${code} weekly`)
    assert.ok(Math.abs(row.cumulative.published_return_pct - ((basis * endFactor + cash(code) * cashCount) / basis - 1) * 100) < 1e-6, `${end} ${code} cumulative`)
    assert.equal(row.week_start_date, weekStart)
    assert.equal(row.end_date, end)
    assert.equal(row.discipline_marker, code === '8046' ? '持倉' : code === '2356' && end === END ? '已下車' : '追蹤')
    const weeklyDates = (cash(code) || (code === '6669' && end === END)) ? [end === START ? '2026-11-12' : '2026-11-20'] : []
    assert.deepEqual(row.weekly.events.map(event => event.date), weeklyDates)
    assert.equal(row.cumulative.events.length, cash(code) ? cashCount : code === '6669' && end === END ? 1 : 0)
    assert.equal(row.weekly.cash_dividend_per_share, cash(code))
    assert.equal(row.cumulative.cash_dividend_per_share, cash(code) * cashCount)
    assert.equal(row.weekly.stock_dividend_ratio, code === '6669' && end === END ? 1 : 0)
    assert.ok(row.source_trace.length >= 3)
    assert.ok(row.source_trace.some(source => source.role === 'crosscheck'))
  }
  assert.equal(data.exited_this_week.length, end === START ? 0 : 1)
  if (end === END) assert.equal(data.exited_this_week[0].code, '3693')
  assert.ok(data.feed_contract.csv_omits.includes('exited_this_week'))
  assert.ok(csv.includes('exited_this_week'))
  return data
}

test('U1 時間門：11/24 收盤後且 18:30 前可產資料，舊卡門維持', t => {
  const f = fixture(t)
  for (const time of ['13:30:00', '16:00:00', '18:29:59']) {
    assert.equal(resolveWindow(f.root, 'auto', new Date(`${END}T${time}+08:00`), { productionMode: 'tuesday-data' }).end, END)
  }
  for (const time of ['13:29:59', '18:30:00', '19:00:00']) {
    assert.throws(() => resolveWindow(f.root, 'auto', new Date(`${END}T${time}+08:00`), { productionMode: 'tuesday-data' }), /13:30|18:30/)
  }
  assert.throws(() => resolveWindow(f.root, 'auto', NOW), /18:30/)
})

test('真資料產線：兩期逐九檔重算、官方原件、持倉下車與 JSON/CSV 同窗；不依賴 brief 或 renderer', async t => {
  const f = fixture(t)
  await assert.rejects(f.execute(f.root, 'gen-weekly-scorecard.mjs', []), /renderer failed/)
  assert.equal(fs.existsSync(path.join(f.root, 'ep75/cowork/brief.research.json')), false)
  const previous = await f.preparePreviousWindow()
  assert.equal(previous.status, 'TUESDAY_DATA_READY')
  assert.equal(previous.delivery, 'not_attempted')
  const previousData = assertFullBatch(f, START)
  assert.deepEqual(fs.readFileSync(f.previous), fs.readFileSync(path.join(previous.directory, `weekly-scorecard-${START}-data.json`)))
  const result = await f.run()
  assert.equal(result.status, 'TUESDAY_DATA_READY')
  assert.equal(result.delivery, 'not_attempted')
  const dir = path.join(f.outDir, END)
  const data = assertFullBatch(f, END)
  for (const row of data.rows) assert.equal(row.week_start_close_raw, previousData.rows.find(before => before.code === row.code).end_close_raw)
  assert.equal(f.calls.filter(x => x === 'gen-weekly-scorecard.mjs').length, 1, '僅測試預先注入的 renderer 故障')
  assert.equal(fs.existsSync(path.join(f.root, 'ep75', `weekly-scorecard-${END}-data.json`)), false)
  assert.equal(fs.existsSync(path.join(f.root, '.tmp')), false)
  const before = fs.readFileSync(path.join(dir, `weekly-scorecard-${END}-data.json`))
  assert.equal((await f.run()).disposition, 'EXISTING_VERIFIED')
  assert.deepEqual(fs.readFileSync(path.join(dir, `weekly-scorecard-${END}-data.json`)), before)
  assert.equal(f.calls.filter(x => x === 'collect-weekly-scorecard.mjs').length, 2)
  assert.equal(f.calls.filter(x => x === 'verify-weekly-scorecard.mjs').length, 3, '前窗、本窗及同 bytes 重跑都真驗證')
})

test('負件：九檔、起算與前窗缺件逐項拒絕，不退回舊窗', async t => {
  for (const fault of ['roster', 'basis', 'previous', 'partial']) {
    const f = fixture(t)
    if (fault === 'roster') fs.writeFileSync(f.universe, fs.readFileSync(f.universe, 'utf8').replace(/^\| 9 .*\n/m, ''))
    if (fault === 'basis') { const d = read(f.previous); delete d.rows[2].start_open_raw; write(f.previous, d) }
    if (fault === 'previous') { const d = read(f.previous); d.window.week_start = '2026-11-09'; write(f.previous, d) }
    if (fault === 'partial') { const d = read(f.previous); d.window.completeness = 'partial'; write(f.previous, d) }
    await assert.rejects(f.run(), /九檔|8046.*起算|不連續/)
    assert.equal(fs.existsSync(path.join(f.outDir, END)), false)
    assert.equal(f.calls.includes('collect-weekly-scorecard.mjs'), false)
  }
})

test('負件：期末行情或原始進場行情缺件，不能退舊日或改起算', async t => {
  for (const fault of ['end', 'entry']) {
    const f = fixture(t)
    const d = read(f.transport)
    d.finmind['TaiwanStockPrice:8046'] = d.finmind['TaiwanStockPrice:8046'].filter(r => r.date !== (fault === 'end' ? END : '2026-05-25'))
    write(f.transport, d)
    await assert.rejects(f.run(), /8046.*(缺|起算|來源|不一致)/)
    assert.equal(fs.existsSync(path.join(f.outDir, END)), false)
  }
})

test('負件：官方行情原件、起算來源或報酬端點被改，不能交付', async t => {
  for (const fault of ['archive', 'basis', 'endpoint', 'source']) {
    const f = fixture(t)
    const execute = async (root, script, args) => {
      const result = await f.execute(root, script, args)
      if (script === 'collect-weekly-scorecard.mjs') {
        const file = path.join(args[args.indexOf('--out-dir') + 1], `weekly-scorecard-${END}-data.json`)
        const d = read(file)
        if (fault === 'archive') d.official_price_documents[0].sha256 = '0'.repeat(64)
        if (fault === 'basis') d.rows[0].entry_basis.universe_sha256 = '0'.repeat(64)
        if (fault === 'endpoint') d.rows[0].cumulative.close_start += 1
        if (fault === 'source') d.rows[0].source_trace = []
        write(file, d)
      }
      return result
    }
    await assert.rejects(f.run({ execute }), /SHA|sha|起算|端點|來源/)
    assert.equal(fs.existsSync(path.join(f.outDir, END)), false)
  }
})

test('負件：產製期間來源漂移或跨過截止，不升格資料', async t => {
  for (const fault of ['ledger', 'registry', 'previous', 'code', 'deadline']) {
    const f = fixture(t)
    let current = NOW
    f.setAfterCollect(() => {
      if (fault === 'deadline') current = new Date(`${END}T18:30:00+08:00`)
      else fs.appendFileSync(fault === 'ledger' ? f.ledger : fault === 'registry' ? path.join(f.root, 'episode-registry.json') : fault === 'previous' ? f.previous : path.join(f.root, 'tools/collect-weekly-scorecard.mjs'), '\n')
    })
    await assert.rejects(f.run({ now: () => current }), /來源漂移|18:30/)
    assert.equal(fs.existsSync(path.join(f.outDir, END)), false)
  }
})

test('負件：交付後來源漂移、CSV 被改或既有不明批次，保留已交 bytes', async t => {
  for (const fault of ['source', 'csv', 'unknown']) {
    const f = fixture(t)
    const dir = path.join(f.outDir, END)
    if (fault === 'unknown') { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'keep'), 'original') }
    else await f.run()
    const target = path.join(dir, fault === 'unknown' ? 'keep' : `weekly-scorecard-${END}-data.csv`)
    if (fault === 'source') fs.appendFileSync(f.ledger, '\n')
    if (fault === 'csv') fs.appendFileSync(target, 'corrupt')
    const before = fs.readFileSync(target)
    await assert.rejects(f.run(), /來源漂移|SHA|既有批次|ENOENT/)
    assert.deepEqual(fs.readFileSync(target), before)
  }
})

test('R1 M5: real collector reads both official markets but produces nothing at 06:59:59.999', t => {
  const f = fixture(t)
  fs.mkdirSync(f.outDir)
  const visits = path.join(f.base, 'visited')
  const result = f.runTool(f.root, 'collect-weekly-scorecard.mjs', ['--episode', 'ep75', '--week-start', START, '--end', END, '--out-dir', f.outDir], {
    FIXTURE_CLOCK: '2026-11-29T06:59:59.999+08:00', FIXTURE_CALLS: visits,
  })
  assert.equal(result.status, 75, result.stderr)
  assert.match(result.stderr, /FINMIND_MAINTENANCE.*維護中/u)
  const seen = fs.existsSync(visits) ? fs.readFileSync(visits, 'utf8') : ''
  assert.match(seen, /www.twse.com.tw/u)
  assert.match(seen, /www.tpex.org.tw/u)
  assert.doesNotMatch(seen, /finmindtrade/u)
  assert.deepEqual(fs.readdirSync(f.outDir), [])
})

const FIRST_SUNDAY = '2026-11-29T00:00:00.000+08:00'
const LAST_MAINTENANCE_MS = '2026-11-29T06:59:59.999+08:00'
const REOPENED = '2026-11-29T07:00:00.000+08:00'
const TWSE_CLOSE = `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${END.replaceAll('-', '')}&type=ALLBUT0999&response=json`
const TPEX_CLOSE = `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(END.replaceAll('-', '/'))}&response=json`
const FINMIND_REDIRECT = 'https://API.FINMINDTRADE.COM./api/v4/data?dataset=TaiwanStockPrice'

function collectWithRedirects(f, { clock, redirects, directory }) {
  fs.mkdirSync(directory)
  const hops = `${directory}.hops.jsonl`
  const result = f.runTool(f.root, 'collect-weekly-scorecard.mjs',
    ['--episode', 'ep75', '--week-start', START, '--end', END, '--out-dir', directory],
    { FIXTURE_CLOCK: clock, FIXTURE_HOPS: hops, FIXTURE_REDIRECTS: JSON.stringify(redirects) })
  const requests = fs.existsSync(hops) ? fs.readFileSync(hops, 'utf8').trim().split('\n').map(JSON.parse) : []
  return { result, requests }
}

for (const chained of [false, true]) {
  test(`B2: real collector refuses ${chained ? 'TPEx official-to-FinMind chain at 06:59:59.999' : 'TWSE -> FinMind at midnight'}`, t => {
    const f = fixture(t)
    const marketUrl = chained ? TPEX_CLOSE : TWSE_CLOSE
    const intermediate = '/official-moved'
    const blockedHost = new URL(FINMIND_REDIRECT).hostname
    const { result, requests } = collectWithRedirects(f, {
      clock: chained ? LAST_MAINTENANCE_MS : '2026-11-28T23:59:59.999+08:00',
      redirects: {
        [marketUrl]: { status: 302, location: chained ? intermediate : FINMIND_REDIRECT, clock: chained ? undefined : FIRST_SUNDAY },
        ...(chained ? { [new URL(intermediate, marketUrl)]: { status: 307, location: FINMIND_REDIRECT } } : {}),
        // Old automatic follow reaches this retryable reply three times.
        [new URL(FINMIND_REDIRECT)]: { status: 503 },
      },
      directory: f.outDir,
    })
    const official = requests.filter(r => r.host === new URL(marketUrl).hostname)
    const leaked = requests.filter(r => r.host === blockedHost)
    t.diagnostic(JSON.stringify({ collector_exit: result.status, official: official.length, finmind: leaked.length,
      finmind_times: leaked.map(r => r.at), output_files: fs.readdirSync(f.outDir).length }))
    assert.equal(leaked.length, 0, 'native Fetch dispatched a FinMind redirect hop')
    assert.equal(official.length, chained ? 2 : 1, 'blocked redirect is not retryable')
    assert.match(result.stderr, /官方抽核拒絕轉址目的地/u)
    assert.equal(result.status, 2)
    assert.deepEqual(fs.readdirSync(f.outDir), [])
  })
}

test('B2: valid official redirects preserve maintenance result and complete scorecard at reopening', t => {
  const f = fixture(t)
  const relative = '/daily-moved'
  const movedAgain = 'https://www.twse.com.tw/daily-final'
  const redirects = {
    [TWSE_CLOSE]: { status: 301, location: relative },
    [new URL(relative, TWSE_CLOSE)]: { status: 308, location: movedAgain },
    [movedAgain]: { alias: TWSE_CLOSE },
  }
  for (const [clock, closed] of [[LAST_MAINTENANCE_MS, true], [REOPENED, false]]) {
    const directory = path.join(f.base, closed ? 'maintenance' : 'reopened')
    const { result, requests } = collectWithRedirects(f, { clock, redirects, directory })
    const finmind = requests.filter(r => r.host === 'api.finmindtrade.com').length
    assert.equal(requests.filter(r => r.path === '/daily-moved').length, 1)
    assert.equal(requests.filter(r => r.path === '/daily-final').length, 1)
    assert(requests.some(r => r.host === 'www.tpex.org.tw'))
    const files = fs.readdirSync(directory)
    t.diagnostic(JSON.stringify({ clock, collector_exit: result.status, finmind, output_files: files.length }))
    if (closed) {
      assert.equal(result.status, 75, result.stderr)
      assert.match(result.stderr, /FINMIND_MAINTENANCE.*維護中/u)
      assert.equal(finmind, 0)
      assert.deepEqual(files, [])
    } else {
      assert.equal(result.status, 0, result.stderr)
      assert.equal(finmind, 2 * ROSTER.length)
      const data = read(path.join(directory, `weekly-scorecard-${END}-data.json`))
      assert.equal(data.window.completeness, 'full')
      assert.equal(data.rows.length, ROSTER.length)
      const verify = f.runTool(f.root, 'verify-weekly-scorecard.mjs',
        ['--episode', 'ep75', '--end', END, '--artifact-dir', directory, '--data-only'])
      t.diagnostic(`data-only verifier exit=${verify.status}`)
      assert.equal(verify.status, 0, verify.stderr + verify.stdout)
    }
  }
})
