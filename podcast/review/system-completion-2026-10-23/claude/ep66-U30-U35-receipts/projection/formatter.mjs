import fs from 'node:fs'
import { visibleLines } from '/home/user/jcv-podcast/podcast/tools/lib/recording-draft-parser.mjs'
const src = fs.readFileSync(process.argv[2], 'utf8')
const kept = visibleLines(src).map(l => l.text).filter(t => !/^\s*#{1,6}\s/u.test(t))
const paras = []; let cur = []
for (const t of kept) { if (t.trim() === '') { if (cur.length) { paras.push(cur.join('\n')); cur = [] } } else cur.push(t.trimEnd()) }
if (cur.length) paras.push(cur.join('\n'))
process.stdout.write(paras.join('\n\n') + '\n')
