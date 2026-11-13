// Synthetic price-only test registry; no P1 data or runtime configuration.
export function getFinMindDatasetConfig(key) {
  if (key !== 'price') throw Error('UNEXPECTED_FIXTURE_DATASET')
  return { finmindDataset: 'TaiwanStockPrice' }
}
