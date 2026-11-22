import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync,spawn} from 'node:child_process'
import {writeFridayArchiveOnce} from './friday-signed-draft.mjs'
const moduleUrl=new URL('./friday-signed-draft.mjs',import.meta.url).href
const bytes=Buffer.alloc(1048576,65)
function fixture(t){const root=fs.mkdtempSync(path.join(process.env.TMPDIR??os.tmpdir(),'friday-atomic-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root}
function crash(root,phase){return spawnSync(process.execPath,['--input-type=module','-e',`
import fs from 'node:fs';import {writeFridayArchiveOnce} from ${JSON.stringify(moduleUrl)};
const write=fs.writeFileSync,link=fs.linkSync;
if(${JSON.stringify(phase)}==='partial')fs.writeFileSync=(fd,b,...args)=>{if(typeof fd==='number'){write(fd,b.subarray(0,31));process.kill(process.pid,'SIGKILL')}return write(fd,b,...args)};
if(${JSON.stringify(phase)}==='linked')fs.linkSync=(...args)=>{link(...args);process.kill(process.pid,'SIGKILL')};
writeFridayArchiveOnce(${JSON.stringify(root)},'final',Buffer.alloc(1048576,65));`],{encoding:'utf8'})}
test('child death during partial write never publishes a torn final; reentry/idempotence/different bytes',t=>{const root=fixture(t),r=crash(root,'partial');assert.equal(r.signal,'SIGKILL');assert.equal(fs.existsSync(path.join(root,'final')),false);writeFridayArchiveOnce(root,'final',bytes);assert.deepEqual(fs.readFileSync(path.join(root,'final')),bytes);writeFridayArchiveOnce(root,'final',bytes);assert.throws(()=>writeFridayArchiveOnce(root,'final',Buffer.from('different')),/DIFFERENT_ORIGINAL/);assert.deepEqual(fs.readFileSync(path.join(root,'final')),bytes)})
test('child death after no-clobber link recovers only its exact owned staging inode',t=>{const root=fixture(t),r=crash(root,'linked');assert.equal(r.signal,'SIGKILL');assert.equal(fs.statSync(path.join(root,'final')).nlink,2);writeFridayArchiveOnce(root,'final',bytes);assert.equal(fs.statSync(path.join(root,'final')).nlink,1);assert.deepEqual(fs.readFileSync(path.join(root,'final')),bytes)})
test('unknown hardlink, symlink and old torn final are preserved and rejected',t=>{for(const type of ['hard','sym','torn']){const root=fixture(t);fs.writeFileSync(path.join(root,'other'),bytes);if(type==='hard')fs.linkSync(path.join(root,'other'),path.join(root,'final'));if(type==='sym')fs.symlinkSync('other',path.join(root,'final'));if(type==='torn')fs.writeFileSync(path.join(root,'final'),'partial');assert.throws(()=>writeFridayArchiveOnce(root,'final',bytes));assert.ok(fs.lstatSync(path.join(root,'final')));assert.deepEqual(fs.readFileSync(path.join(root,'other')),bytes)}})
test('competing children with different bytes never replace the winning final',async t=>{const root=fixture(t);const jobs=[65,66].map(value=>new Promise(resolve=>{const child=spawn(process.execPath,['--input-type=module','-e',`import {writeFridayArchiveOnce} from ${JSON.stringify(moduleUrl)};try{writeFridayArchiveOnce(${JSON.stringify(root)},'final',Buffer.alloc(1048576,${value}))}catch{process.exitCode=2}`]);child.on('exit',code=>resolve(code))}));assert.deepEqual((await Promise.all(jobs)).sort(),[0,2]);const result=fs.readFileSync(path.join(root,'final'));assert.ok(result.equals(bytes)||result.equals(Buffer.alloc(1048576,66)));assert.equal(fs.statSync(path.join(root,'final')).nlink,1)})
