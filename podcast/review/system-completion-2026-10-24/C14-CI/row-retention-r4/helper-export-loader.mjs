import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
const paths=JSON.parse(process.env.C14_PROBE_PATHS)
const targets=new Set(paths.map(p=>pathToFileURL(p).href))
export async function resolve(specifier,context,nextResolve){
 if(targets.has(context.parentURL)&&specifier==='node:test')return {url:'data:text/javascript,export default function registerOriginalTestWithoutExecuting(){}',shortCircuit:true}
 return nextResolve(specifier,context)
}
export async function load(url,context,nextLoad){
 const result=await nextLoad(url,context)
 if(targets.has(url))return {...result,source:fs.readFileSync(new URL(url),'utf8')+'\nexport { sealedFutureResearch };\n'}
 return result
}
