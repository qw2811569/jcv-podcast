// Real receive-only consumer, real temporary files. The only injection is a
// deliberate process exit after its durable acknowledgement (unknown outcome).
import fs from 'node:fs'
import path from 'node:path'
import { deliverDriveCandidate } from '../../../tools/lib/drive-candidate-delivery.mjs'

const [selectionPath, podcastDir, candidateRoot, fault] = process.argv.slice(2)
const selection = JSON.parse(fs.readFileSync(selectionPath))
const selected = selection.revisions.find(row => row.revision === selection.selected_revision)
const receipt = JSON.parse(fs.readFileSync(selected.receipt))
const result = await deliverDriveCandidate({
  receipt, receiptPath: selected.receipt, selection,
  episode: receipt.episode, revision: receipt.revision, podcastDir, candidateRoot,
  readIdentity: async () => {
    const registry = JSON.parse(fs.readFileSync(path.join(podcastDir, 'episode-registry.json')))
    return { episode: registry.active_episode, entry: registry.episodes[registry.active_episode] }
  },
  save: async () => {
    if (fault === 'exit-after-ack') process.exit(73)
    if (fault === 'throw-after-ack') throw Error('synthetic transport interruption after durable ack')
  },
})
console.log(JSON.stringify(result))
