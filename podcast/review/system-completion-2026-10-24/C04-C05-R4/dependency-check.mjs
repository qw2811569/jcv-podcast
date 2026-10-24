import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
const main='/home/chenkuichen/app/jcv-podcast'
const root=process.cwd()
const req=createRequire(main+'/node_modules/ajv/package.json')
const pin=file=>{const data=fs.readFileSync(file);return {path:file,realpath:fs.realpathSync(file),bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')}}
const names=['ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string']
const locks=[root,main].map(p=>({root:p,package:pin(p+'/package.json'),lock:pin(p+'/package-lock.json'),value:JSON.parse(fs.readFileSync(p+'/package-lock.json'))}))
const hidden=JSON.parse(fs.readFileSync(main+'/node_modules/.package-lock.json'))
const packages=names.map(name=>{const file=req.resolve(name+'/package.json');const value=JSON.parse(fs.readFileSync(file));const versions=locks.map(l=>l.value.packages['node_modules/'+name].version);return {name,version:value.version,package:pin(file),entry:pin(req.resolve(name)),locked_versions:versions,hidden_version:hidden.packages['node_modules/'+name].version,match:versions.every(v=>v===value.version)&&hidden.packages['node_modules/'+name].version===value.version}})
const ajv2020=pin(req.resolve('ajv/dist/2020.js'))
const result={node:process.version,execPath:process.execPath,hook:pin(path.join(import.meta.dirname,'dependencies.mjs')),locks:locks.map(({value,...l})=>l),packages,hidden_lock:pin(main+'/node_modules/.package-lock.json'),ajv2020}
result.pass=packages.every(p=>p.match)&&packages.find(p=>p.name==='ajv').version==='8.20.0'&&locks[0].lock.sha256===locks[1].lock.sha256&&ajv2020.sha256==='908e9670b478b2ba126802a221b7e47006f50cf467e2c5dd7935d3dbef10a20a'
console.log(JSON.stringify(result,null,2));if(!result.pass)process.exitCode=1
