// Use #76's actual publication binding authority; never write a publication.
import { assertUniquePublicationShortcode } from './lib/instagram-publication.mjs'
console.log(JSON.stringify(assertUniquePublicationShortcode(process.argv[2], process.argv[3], process.argv[4])))
