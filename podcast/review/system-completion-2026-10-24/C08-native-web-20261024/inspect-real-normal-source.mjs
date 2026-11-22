import { pathToFileURL } from 'node:url'
const [repoRoot,podcastDir]=process.argv.slice(2)
if (!repoRoot || !podcastDir) throw Error('usage: inspect-real-normal-source.mjs <accepted repo source> <real podcast dir>')
const modulePath=repoRoot+'/podcast/tools/lib/podcast-web-session.mjs'
const {inspectWebNormalSource,resolveLineageAuthority}=await import(pathToFileURL(modulePath).href)
const result={schema:'c08-current-real-source-readonly-inspection/v1',at:new Date().toISOString(),sourceModule:modulePath,podcastDir,node:process.version,mode:'normal',explicitNowOverride:false,sourceWrites:0,providerCalls:0}
for (const [key,read] of Object.entries({source:()=>inspectWebNormalSource({podcastDir}),authority:()=>resolveLineageAuthority({podcastDir})})) {
 try { result[key]=read() } catch(error) {result[key]={status:'THREW',name:error.name,code:error.code??null,message:error.message}}
}
console.log(JSON.stringify(result,null,2))
