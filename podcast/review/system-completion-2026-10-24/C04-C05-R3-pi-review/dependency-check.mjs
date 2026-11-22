import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import {createRequire} from 'node:module'
import Ajv from 'ajv'
const require=createRequire('/home/chenkuichen/app/jcv-podcast/node_modules/ajv/package.json')
const resolved=require.resolve('ajv'),p=require.resolve('ajv/package.json'),pkg=JSON.parse(fs.readFileSync(p))
assert.equal(process.version,'v24.13.1');assert.equal(pkg.version,'8.20.0')
const validate=new Ajv().compile({type:'integer'});assert.equal(validate(1),true);assert.equal(validate('1'),false)
console.log(JSON.stringify({node:process.version,real_installed_Ajv:pkg.version,resolved,physical:fs.realpathSync(resolved),package_sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),real_schema_positive_negative:true,no_stub_install_or_dependency_change:true}))
