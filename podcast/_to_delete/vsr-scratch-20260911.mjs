import fs from 'node:fs'
import { validateCoworkSelfReview } from './tools/lib/cowork-editorial-review.mjs'
const review = fs.readFileSync('ep54/cowork/review.md','utf8')
const sources = {
  research: fs.readFileSync('ep54/cowork/staged/research-pack.md','utf8'),
  script: fs.readFileSync('ep54/cowork/staged/broadcast-script.md','utf8'),
  title: fs.readFileSync('ep54/cowork/staged/title-and-description.md','utf8'),
}
const r = validateCoworkSelfReview({ reviewText: review, episode: 'ep54', sources })
console.log('ok =', r.ok)
console.log('errors =', JSON.stringify(r.errors, null, 1))
