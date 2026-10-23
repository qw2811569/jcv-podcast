import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {createRequire} from 'node:module'
const main='/home/chenkuichen/app/jcv-podcast'
const out=import.meta.dirname
const pkg=JSON.parse(fs.readFileSync(path.join(out,'../C04-C05-event-runtime-R1/review-package.json')))
const req=createRequire(main+'/node_modules/ajv/package.json')
const pin=f=>{const b=fs.readFileSync(f);return {path:f,realpath:fs.realpathSync(f),bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')}}
const names=['ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string']
const roots=[main,path.resolve(out,'../../../../..'),pkg.candidate_root]
const locks=roots.map(root=>({root,package:pin(root+'/package.json'),lock:pin(root+'/package-lock.json'),value:JSON.parse(fs.readFileSync(root+'/package-lock.json')),declared:JSON.parse(fs.readFileSync(root+'/package.json')).dependencies.ajv}))
const hidden=JSON.parse(fs.readFileSync(main+'/node_modules/.package-lock.json'))
const packages=names.map(name=>{const f=req.resolve(name+'/package.json');const entry=req.resolve(name);const installed=JSON.parse(fs.readFileSync(f));const versions=locks.map(l=>l.value.packages['node_modules/'+name].version);return {name,version:installed.version,package:pin(f),entry:pin(entry),locked_versions:versions,hidden_version:hidden.packages['node_modules/'+name].version,match:versions.every(v=>v===installed.version)&&hidden.packages['node_modules/'+name].version===installed.version}})
const hook=pin(out+'/dependencies.mjs')
const result={node:process.version,execPath:process.execPath,hook,locks:locks.map(({value,...r})=>r),packages,ajv2020:pin(req.resolve('ajv/dist/2020.js')),hidden_lock:pin(main+'/node_modules/.package-lock.json')}
result.pass=packages.every(p=>p.match)&&hook.sha256===pkg.ajv_hook.sha256&&locks.every(l=>l.lock.sha256===pkg.ajv_lock_sha256)&&result.ajv2020.sha256==='908e9670b478b2ba126802a221b7e47006f50cf467e2c5dd7935d3dbef10a20a'
console.log(JSON.stringify(result,null,2));if(!result.pass)process.exitCode=1
