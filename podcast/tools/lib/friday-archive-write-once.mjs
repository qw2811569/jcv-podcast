// Atomic evidence writes without importing any runner or async module.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_ARCHIVE_${code}`)}
export function writeFridayArchiveOnce(root,relative,bytes,{allowEmpty=false}={}) {
 insist(Buffer.isBuffer(bytes)&&(bytes.length>0||allowEmpty===true),'RAW')
 insist(typeof relative==='string'&&!path.isAbsolute(relative)&&!relative.includes('\\')&&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'PATH')
 const descriptors=[]
 try {
  insist(fs.realpathSync(path.resolve(root))===path.resolve(root),'ROOT_ALIAS')
  let parent=fs.openSync(path.resolve(root),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
  const parts=relative.split('/')
  for(const part of parts.slice(0,-1)){
   const contained=`/proc/self/fd/${parent}/${part}`
   try{fs.mkdirSync(contained,{mode:0o700});fs.fsyncSync(parent)}catch(error){if(error.code!=='EEXIST')throw error}
   parent=fs.openSync(contained,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);descriptors.push(parent)
  }
  const parentPath=`/proc/self/fd/${parent}`,name=`${parentPath}/${parts.at(-1)}`
  // Same-directory staging names bind both the destination and complete bytes.
  // Partial unpublished files remain evidence; only our exact linked inode is
  // eligible for removal after a crash between link and unlink.
  const prefix=`.friday-archive-${hash(Buffer.from(parts.at(-1)))}-${hash(bytes)}-`
  if(!fs.existsSync(name)) {
   const temporary=`${parentPath}/${prefix}${crypto.randomBytes(16).toString('hex')}.tmp`
   const fd=fs.openSync(temporary,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600)
   try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   try{fs.linkSync(temporary,name)}catch(error){if(error.code!=='EEXIST')throw error}
   fs.fsyncSync(parent)
   fs.unlinkSync(temporary);fs.fsyncSync(parent)
  }
  const fd=fs.openSync(name,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);descriptors.push(fd)
  let before=fs.fstatSync(fd);insist(before.isFile(),'FILE')
  const value=fs.readFileSync(fd),after=fs.fstatSync(fd)
  insist(before.ino===after.ino&&before.dev===after.dev&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs,'DRIFT')
  insist(value.equals(bytes),'DIFFERENT_ORIGINAL')
  if(before.nlink===2){
   const owned=fs.readdirSync(parentPath).filter(entry=>entry.startsWith(prefix)&&/^[a-f0-9]{32}\.tmp$/u.test(entry.slice(prefix.length))).filter(entry=>{
    const st=fs.lstatSync(`${parentPath}/${entry}`)
    return st.isFile()&&!st.isSymbolicLink()&&st.ino===before.ino&&st.dev===before.dev&&st.nlink===2
   })
   insist(owned.length===1,'FILE')
   const staging=`${parentPath}/${owned[0]}`
   const stagingFd=fs.openSync(staging,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);descriptors.push(stagingFd)
   const st=fs.fstatSync(stagingFd)
   insist(st.isFile()&&st.ino===before.ino&&st.dev===before.dev&&st.nlink===2
     &&st.uid===process.getuid()&&(st.mode&0o777)===0o600&&fs.readFileSync(stagingFd).equals(bytes),'FILE')
   fs.fsyncSync(parent)
   const current=fs.lstatSync(staging)
   insist(current.isFile()&&current.ino===st.ino&&current.dev===st.dev&&current.nlink===2,'FILE')
   fs.unlinkSync(staging);fs.fsyncSync(parent)
   before=fs.fstatSync(fd)
  }
  insist(before.nlink===1,'FILE');fs.fsyncSync(parent)
  return {path:relative,sha256:hash(bytes),bytes:bytes.length}
 }catch(error){if(error.message.startsWith('FRIDAY_ARCHIVE_'))throw error;throw Error(`FRIDAY_ARCHIVE_PATH_OR_WRITE ${error.code??error.message}`)}
 finally{for(const fd of descriptors.reverse())fs.closeSync(fd)}
}
