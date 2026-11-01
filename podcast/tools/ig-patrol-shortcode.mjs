// Use #76's actual publication binding authority; never write a publication.
import { assertUniquePublicationShortcode } from './lib/instagram-publication.mjs'
try {
  console.log(JSON.stringify(assertUniquePublicationShortcode(process.argv[2], process.argv[3], process.argv[4])))
} catch (error) {
  if (error.code !== 'IG_BINDING_RAW_SHORTCODE_HIT') throw error
  console.log(JSON.stringify({ incomplete: true, gaps: [error.bindingGap] }))
  process.exitCode = 3
}
