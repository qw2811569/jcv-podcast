import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fixtureForEpisode } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch, serializeJson, generateWeeklyTaiwanWatchCalendar, hashText } from './lib/weekly-taiwan-watch.mjs'
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex')
test('actual renderer writes a private final-layout 1080/240 candidate while canonical approval and images stay untouched', { timeout:120_000 }, t => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'friday-candidate-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true})
 fs.mkdirSync(path.join(root,'data'),{recursive:true})
 fs.copyFileSync(path.resolve(import.meta.dirname,'../data/weekly-taiwan-watch-authorities.json'),path.join(root,'data/weekly-taiwan-watch-authorities.json'))
 fs.mkdirSync(path.join(root,'vendor'));fs.symlinkSync(path.resolve(import.meta.dirname,'../vendor/fonts'),path.join(root,'vendor/fonts'),'dir')
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 const write=(rel,raw)=>{fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true});fs.writeFileSync(path.join(root,rel),raw)}
 write('episode-registry.json',serializeJson({schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}}))
 const input=fixtureForEpisode('EP66'),shift=raw=>raw.replace(/2026-08-\d{2}/gu,day=>{const d=new Date(`${day}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+70);return d.toISOString().slice(0,10)})
 input.feed=JSON.parse(shift(JSON.stringify(input.feed)));input.feedRaw=serializeJson(input.feed)
 input.calendar=generateWeeklyTaiwanWatchCalendar(input.feed,input.feedRaw);input.calendarRaw=serializeJson(input.calendar)
 input.editorial=JSON.parse(shift(JSON.stringify(input.editorial)));input.editorial.calendar_sha256=hashText(input.calendarRaw);input.editorial.window={...input.calendar.window};input.editorial.review={status:'pending',reviewers:[],approved_at:null};input.editorialRaw=serializeJson(input.editorial)
 const series='ep66/每週台股大小事',sources={'calendar-feed.json':input.feedRaw,'calendar.json':input.calendarRaw,'editorial.json':input.editorialRaw,'card-data.json':serializeJson(buildWeeklyTaiwanWatch(input))}
 for(const [name,raw]of Object.entries(sources))write(`${series}/${name}`,raw)
 write(`${series}/original.png`,'preserved canonical placeholder')
 const before=Object.fromEntries([...Object.keys(sources),'original.png'].map(name=>[name,hash(fs.readFileSync(path.join(root,series,name)))]))
 const run=(extra=[])=>spawnSync(process.execPath,[path.join(root,'tools/render-weekly-taiwan-watch.mjs'),'--episode','ep66','--stage','review','--series-dir',path.join(root,series),'--layout','candidate-final',...extra],{cwd:root,encoding:'utf8',timeout:100_000})
 const made=run();assert.equal(made.status,0,(made.stderr+made.stdout).slice(-2500))
 const base=path.join(root,'data/friday-card-scopes/ep66/weekly_taiwan_watch/candidates')
 const directories=fs.readdirSync(base);assert.equal(directories.length,1)
 const candidate=path.join(base,directories[0]),manifest=JSON.parse(fs.readFileSync(path.join(candidate,'candidate-manifest.json')))
 assert.equal(manifest.formal,false);assert.equal(manifest.review_status,'pending')
 const outputs=Object.entries(manifest.outputs)
 const full=outputs.filter(([rel])=>rel.endsWith('.png')&&!rel.startsWith('240/')),small=outputs.filter(([rel])=>rel.startsWith('240/')&&rel.endsWith('.png'))
 assert.equal(full.length,5);assert.equal(small.length,5)
 for(const [rel,ref]of outputs){const bytes=fs.readFileSync(path.join(candidate,rel));assert.equal(hash(bytes),ref.sha256);if(rel.endsWith('.png')){const size=rel.startsWith('240/')?240:1080;assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size)}}
 for(const [name,sha]of Object.entries(before))assert.equal(hash(fs.readFileSync(path.join(root,series,name))),sha)
 assert.match(outputs.find(([rel])=>rel.endsWith('.html'))[0],/EP66/u)
 const rerun=run();assert.equal(rerun.status,0,rerun.stderr);assert.match(rerun.stdout,/CANDIDATE_ALREADY_COMPLETE/u)
 const first=full[0][0];fs.appendFileSync(path.join(candidate,first),'drift');assert.notEqual(run().status,0)
 assert.notEqual(run(['--out-dir',path.join(root,series)]).status,0,'candidate cannot overwrite canonical outputs')
})
