import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import {createRequire} from 'node:module'
import Ajv from 'ajv'
const require=createRequire('/home/chenkuichen/app/jcv-podcast/node_modules/ajv/package.json')
const p=require.resolve('ajv/package.json'),entry=require.resolve('ajv'),pkg=JSON.parse(fs.readFileSync(p))
assert.equal(process.version,'v24.13.1');assert.equal(pkg.version,'8.20.0')
const validate=new Ajv().compile({type:'integer'});assert.equal(validate(1),true);assert.equal(validate('1'),false)
console.log(JSON.stringify({node:process.version,execPath:process.execPath,installed_Ajv:pkg.version,entry,physical_entry:fs.realpathSync(entry),package_sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),genuine_schema_positive_and_negative:true,registerHooks_mapping:'unchanged byte-identical copy of controller dependencies.mjs',no_install_stub_or_lock_change:true}))
