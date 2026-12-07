const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

function localDay(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
}

function productKey(id, sku) {
  return `${id}:${sku.toLowerCase()}`
}

export function dashboardData(sales, products, periodDays, today = new Date()) {
  const totals = { totalCents: 0, previousTotalCents: 0, count: 0, previousCount: 0, units: 0, previousUnits: 0 }
  const daysByTime = new Map()
  const rankings = new Map()
  const catalog = new Map(products.map(product => [productKey(product.id, product.sku), product]))
  const days = Array.from({ length: periodDays }, (_, index) => {
    const current = localDay(today, 1 - periodDays + index)
    const previous = localDay(current, -periodDays)
    const point = { day: dateLabel.format(current), previousDay: dateLabel.format(previous), cents: 0, previousCents: 0, orders: 0, previousOrders: 0, units: 0 }
    daysByTime.set(current.getTime(), { point, isPrevious: false })
    daysByTime.set(previous.getTime(), { point, isPrevious: true })
    return point
  })

  for (const sale of sales) {
    if (sale.cancelled_at) continue
    const bucket = daysByTime.get(localDay(new Date(sale.created_at)).getTime())
    if (!bucket) continue

    const { point, isPrevious } = bucket
    if (isPrevious) {
      point.previousCents += sale.total_cents
      point.previousOrders++
      totals.previousTotalCents += sale.total_cents
      totals.previousCount++
      totals.previousUnits += sale.quantity
      continue
    }

    point.cents += sale.total_cents
    point.orders++
    point.units += sale.quantity
    totals.totalCents += sale.total_cents
    totals.count++
    totals.units += sale.quantity

    const key = productKey(sale.product_id, sale.sku)
    const product = catalog.get(key)
    const ranking = rankings.get(key) ?? {
      id: sale.product_id,
      sku: sale.sku,
      name: product?.name ?? sale.product_name,
      image: product?.image_data,
      totalCents: 0,
      units: 0,
    }
    ranking.totalCents += sale.total_cents
    ranking.units += sale.quantity
    rankings.set(key, ranking)
  }

  const topProducts = [...rankings.values()]
    .sort((a, b) => b.totalCents - a.totalCents || b.units - a.units || a.name.localeCompare(b.name))
    .slice(0, 4)

  return {
    ...totals,
    days: days.map(({ cents, previousCents, ...day }) => ({ ...day, sales: cents / 100, previousSales: previousCents / 100 })),
    topProducts,
  }
}
