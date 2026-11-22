#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { amendFridayCopy } from './lib/friday-copy-amendment.mjs'
const [episodeArg, flag, acceptedPath, ...extra] = process.argv.slice(2)
if (!/^ep\d+$/u.test(episodeArg ?? '') || flag !== '--accepted' || !acceptedPath || extra.length) {
 console.error('用法：node tools/amend-friday-copy.mjs ep<N> --accepted data/card-jobs/ep<N>/<acceptance>.json'); process.exit(2)
}
const result=amendFridayCopy({podcastDir:path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),episodeArg,acceptedPath})
console.log(JSON.stringify(result,null,2))
if(result.status==='BLOCKED')process.exitCode=1
