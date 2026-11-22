import fs from 'node:fs'
import path from 'node:path'
const root=path.join(import.meta.dirname,`bugfix-cards-r3-full-fast-${process.env.R3_RUN_ID}`),source=path.resolve(import.meta.dirname,'../../tools')
fs.cpSync(path.join(import.meta.dirname,'bugfix-cards-r3-scope-only'),root,{recursive:true})
fs.cpSync(source,path.join(root,'tools'),{recursive:true})
const {exerciseFullContinuation}=await import(path.join(source,'testlib/research-card-full-fixture.mjs'))
await exerciseFullContinuation({diagnostic:console.log},root)
console.log('PASS: adopted exact version -> inherited two-round ceiling -> manual both-model confirmation -> all real three-role gates; original research receipt/output unchanged')
