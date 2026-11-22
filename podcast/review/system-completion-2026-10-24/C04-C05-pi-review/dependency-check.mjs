import fs from 'node:fs'
import crypto from 'node:crypto'
import {createRequire} from 'node:module'
const main='/home/chenkuichen/app/jcv-podcast'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024'
const req=createRequire(main+'/node_modules/ajv/package.json')
const pin=p=>{const b=fs.readFileSync(p);return {path:p,realpath:fs.realpathSync(p),bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')}}
const roots=[main,C],locks=roots.map(r=>JSON.parse(fs.readFileSync(r+'/package-lock.json')))
const hidden=JSON.parse(fs.readFileSync(main+'/node_modules/.package-lock.json'))
const packages=['ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string'].map(n=>{
 const p=req.resolve(n+'/package.json'),v=JSON.parse(fs.readFileSync(p)).version
 return {name:n,version:v,package:pin(p),entry:pin(req.resolve(n)),match:locks.every(l=>l.packages['node_modules/'+n].version===v)&&hidden.packages['node_modules/'+n].version===v}
})
const hook=pin(import.meta.dirname+'/dependencies.mjs'),mapping='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05/dependencies.mjs'
const record={node:process.version,execPath:process.execPath,packages,roots:roots.map(r=>({package:pin(r+'/package.json'),lock:pin(r+'/package-lock.json')})),hidden_lock:pin(main+'/node_modules/.package-lock.json'),ajv2020:pin(req.resolve('ajv/dist/2020.js')),hook,controller_mapping:pin(mapping)}
record.pass=packages.every(p=>p.match)&&record.roots[0].lock.sha256===record.roots[1].lock.sha256&&hook.sha256===record.controller_mapping.sha256
console.log(JSON.stringify(record,null,2));if(!record.pass)process.exitCode=1
