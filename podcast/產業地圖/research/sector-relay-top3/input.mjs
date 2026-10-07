import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {sha, dateLabel} from './collect.mjs'

const names = ['水泥','食品','塑膠','紡織纖維','電機機械','電器電纜','玻璃陶瓷','造紙','鋼鐵','橡膠','汽車','建材營造','航運','觀光餐旅','金融保險','貿易百貨','其他','化學','生技醫療','油電燃氣','半導體','電腦及週邊設備','光電','通信網路','電子零組件','電子通路','資訊服務','其他電子','文化創意','綠能環保','數位雲端','運動休閒','居家生活']
const aliases = {'觀光':'觀光餐旅','觀光事業':'觀光餐旅','鋼鐵工業':'鋼鐵','化學工業':'化學'}
const excluded = new Set(['電子工業','化學生技醫療','線上遊戲'])
export function cleanName(value, market) {
  let raw = String(value).replace(/<[^>]*>/g,'').replace(/\s+/g,'').replace(/報酬指數$/,'')
  if(market==='twse') raw=raw.replace(/類$/,'')
  if(market==='tpex' && !raw.endsWith('工業') && raw!=='觀光事業') raw=raw.replace(/業$/,'')
  return aliases[raw] ?? raw
}
export function rocDate(value) {
  const s=String(value)
  if(!/^\d{7}$/.test(s)) return null
  const d=`${Number(s.slice(0,3))+1911}-${s.slice(3,5)}-${s.slice(5,7)}`
  dateLabel(d)
  return d
}
export function indexNumber(value) {
  if(typeof value!=='number' && (typeof value!=='string' || !/^[\d,.]+$/.test(value.trim()))) return null
  const n=Number(String(value).replaceAll(',',''))
  return Number.isFinite(n) && n>0?n:null
}
export function normalizePackets(manifest, read) {
  const dates=manifest.calendar_dates
  if(!Array.isArray(dates) || !dates.length || dates.some((d,i)=>{dateLabel(d);return i>0 && d<=dates[i-1]})) throw Error('CALENDAR_SORT_OR_DUPLICATE')
  const datesSet=new Set(dates), seriesMap=new Map(), audit=[], benchmark={}
  const map=(market,name)=>{
    const id=`${market}:${String(names.indexOf(name)+1).padStart(2,'0')}`
    if(!seriesMap.has(id)) seriesMap.set(id,{id,market,name,values:{},raw_names:[]})
    return seriesMap.get(id)
  }
  const seenDays=new Set(), seenMonths=new Set(), seenTpexDays=new Set()
  function put(market,rawName,date,value) {
    const name=cleanName(rawName,market)
    if(excluded.has(name)) return
    if(!names.includes(name)) throw Error(`UNKNOWN_SECTOR ${market} ${rawName}`)
    const s=map(market,name), n=indexNumber(value)
    if(Object.hasOwn(s.values,date)) throw Error(`DUPLICATE_INDEX ${s.id} ${date}`)
    if(!s.raw_names.includes(rawName)) s.raw_names.push(rawName)
    if(n!==null) s.values[date]=n
    else audit.push({market,name,date,date_label:dateLabel(date),reason:'MISSING_OR_INVALID_INDEX'})
  }
  for(const rec of manifest.records) {
    const j=read(rec)
    if(rec.file.startsWith('calendar-')) continue
    if(rec.file.startsWith('twse-')) {
      const date=rec.file.slice(5,15)
      if(!datesSet.has(date) || j.date!==date.replaceAll('-','') || j.stat!=='OK' || seenDays.has(date)) throw Error(`TWSE_DATE ${date}`)
      seenDays.add(date)
      const table=j.tables?.find(t=>t.title==='報酬指數(臺灣證券交易所)')
      if(!table?.fields?.includes('收盤指數') || !table.data?.length) throw Error(`TWSE_TR_TABLE ${date}`)
      const valueCol=table.fields.indexOf('收盤指數')
      for(const row of table.data) {
        if(row[0]==='發行量加權股價報酬指數') benchmark[date]=indexNumber(row[valueCol])
        if(/類報酬指數$/.test(row[0])) put('twse',row[0],date,row[valueCol])
      }
    } else if(rec.file.startsWith('tpex-')) {
      const month=rec.file.slice(5,12)
      if(j.date!==`${month.replace('-','')}01` || String(j.stat).toLowerCase()!=='ok' || seenMonths.has(month)) throw Error(`TPEX_MONTH ${month}`)
      seenMonths.add(month)
      const table=j.tables?.find(t=>t.title==='上櫃各產業類報酬指數')
      if(!table?.data?.length || table.fields?.[0]!=='日期') throw Error(`TPEX_TR_TABLE ${month}`)
      for(const row of table.data) {
        const date=rocDate(row[0]); if(!date) continue
        if(date.slice(0,7)!==month) throw Error(`TPEX_ROW_MONTH ${date}`)
        if(!datesSet.has(date)) {if(date>=manifest.start_date && date<=manifest.end_date) throw Error(`TPEX_CALENDAR_GAP ${date}`);continue}
        if(row.length!==table.fields.length) throw Error(`TPEX_ROW_WIDTH ${date}`)
        if(seenTpexDays.has(date)) throw Error(`TPEX_DUPLICATE_DAY ${date}`)
        seenTpexDays.add(date)
        for(let k=1;k<table.fields.length;k++) put('tpex',table.fields[k],date,row[k])
      }
    } else throw Error(`UNEXPECTED_PACKET ${rec.file}`)
  }
  const missingTwse=dates.filter(d=>!seenDays.has(d))
  const declaredTwseGaps=new Set((manifest.gaps??[]).filter(g=>g.market==='twse').map(g=>g.date))
  if(missingTwse.some(d=>!declaredTwseGaps.has(d)) || [...declaredTwseGaps].some(d=>seenDays.has(d)||!datesSet.has(d))) throw Error('UNDECLARED_OR_FALSE_TWSE_GAP')
  if([...seenDays].some(d=>!(benchmark[d]>0))) throw Error('TWSE_OR_BENCHMARK_DAY_GAP')
  for(const m of new Set(dates.map(d=>d.slice(0,7)))) if(!seenMonths.has(m)) throw Error(`TPEX_MONTH_GAP ${m}`)
  for(const date of dates) if(!seenTpexDays.has(date)) throw Error(`TPEX_DAY_GAP ${date}`)
  // Calendar transport values serve as a second provider cross-check, not as silently mixed returns.
  const c=manifest.records.find(r=>r.file.startsWith('calendar-'))
  if(!c) throw Error('CALENDAR_PACKET_MISSING')
  const providerRows=read(c).data
  if(providerRows.length!==dates.length || providerRows.some(r=>r.stock_id!=='TAIEX'||!datesSet.has(r.date)||!(Number(r.price)>0)) || new Set(providerRows.map(r=>r.date)).size!==dates.length) throw Error('CALENDAR_PROVIDER_SHAPE')
  const provider=new Map(providerRows.map(r=>[r.date,Number(r.price)]))
  const crossCheck=[...seenDays].sort().map(date=>({date,official:benchmark[date],finmind:provider.get(date),difference:Math.abs(benchmark[date]-provider.get(date))}))
  if(crossCheck.some(r=>!Number.isFinite(r.difference)||r.difference>0.011)) throw Error('BENCHMARK_SECOND_SOURCE_MISMATCH')
  const availableScopes=missingTwse.length?['tpex']:['twse','tpex','pooled']
  const benchmarkValues=Object.fromEntries(dates.map(date=>[date,provider.get(date)]))
  return {dates,benchmark:benchmarkValues,series:[...seriesMap.values()].filter(s=>availableScopes.includes(s.market)).sort((a,b)=>a.id.localeCompare(b.id)),audit,available_scopes:availableScopes,source_gaps:manifest.gaps??[],benchmark_cross_check:{n:crossCheck.length,total_sessions:dates.length,max_difference:crossCheck.length?Math.max(...crossCheck.map(r=>r.difference)):null,first:crossCheck[0]??null,last:crossCheck.at(-1)??null,benchmark_source:'FinMind TaiwanStockTotalReturnIndex/TAIEX; consistency check against available original TWSE dates (same-origin republication, not independent economic observations)'}}
}
export function loadInput(directory) {
  const manifestBytes=fs.readFileSync(path.join(directory,'manifest.json'))
  const manifest=JSON.parse(manifestBytes)
  if(manifest.records.some(r=>!/^(twse-\d{4}-\d{2}-\d{2}|tpex-\d{4}-\d{2}|calendar-\d{4}-\d{2}-\d{2}-\d{4}-\d{2}-\d{2})\.json\.gz$/.test(r.file))) throw Error('UNSAFE_PACKET_PATH')
  const read=record=>{
    const file=path.join(directory,record.file)
    if(fs.lstatSync(file).isSymbolicLink()) throw Error('SOURCE_SYMLINK')
    const bytes=zlib.gunzipSync(fs.readFileSync(file))
    if(sha(bytes)!==record.sha256_raw || bytes.length!==record.bytes_raw) throw Error(`SOURCE_HASH ${record.file}`)
    return JSON.parse(bytes)
  }
  return {...normalizePackets(manifest,read),manifest,manifest_sha256:sha(manifestBytes)}
}
