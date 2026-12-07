export const historyDays = 30
export const forecastDays = 7
const dayMs = 24 * 60 * 60 * 1000

export function recommendRestocks(products, sales, now = new Date()) {
  const end = now.getTime()
  const start = end - historyDays * dayMs
  const demandByProduct = new Map()

  for (const sale of sales) {
    if (sale.cancelled_at) continue
    const soldAt = Date.parse(sale.created_at)
    if (!(soldAt >= start && soldAt <= end)) continue
    const key = JSON.stringify([sale.product_id, sale.sku.toLowerCase()])
    demandByProduct.set(key, (demandByProduct.get(key) ?? 0) + sale.quantity)
  }

  return products.map(product => {
    const key = JSON.stringify([product.id, product.sku.toLowerCase()])
    const sold = demandByProduct.get(key) ?? 0
    const forecast = Math.ceil(sold * forecastDays / historyDays)
    const target = product.threshold + Math.max(1, forecast)
    const suggested = Math.max(0, target - product.quantity)
    return { ...product, sold, forecast, suggested }
  }).filter(product => product.suggested > 0)
    .sort((a, b) => {
      const aLow = a.quantity <= a.threshold
      const bLow = b.quantity <= b.threshold
      return Number(bLow) - Number(aLow) || b.suggested - a.suggested || a.name.localeCompare(b.name)
    })
}
