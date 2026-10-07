// Compatibility entry for the historical 90-minute private coach only.
// The former six-page 90-minute assertion predates the public 150-minute event
// and must never certify the current 9/20 curriculum.
const unsupported = process.argv.slice(2).filter(arg => arg !== '--private-only');
if (unsupported.length) throw new Error(`Unsupported arguments: ${unsupported.join(' ')}`);
console.error('Historical coach verification only; current 9/20 preparation and public 150-minute course are outside this check.');
process.argv = process.argv.slice(0, 2);
await import('../../lecture/新手投資講座/verify-private-coach.mjs');
