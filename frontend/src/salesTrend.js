export const salesPeriods = { '7 days': 7, '30 days': 30, '90 days': 90 }

const dayLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

function dayKey(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function salesTrend(sales, periodDays, today = new Date()) {
  const days = new Map()
  for (let offset = periodDays - 1; offset >= 0; offset--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    days.set(date.getTime(), { day: dayLabel.format(date), cents: 0, orders: 0 })
  }

  let totalCents = 0
  let count = 0
  for (const sale of sales) {
    if (sale.cancelled_at) continue
    const day = days.get(dayKey(new Date(sale.created_at)))
    if (!day) continue
    day.cents += sale.total_cents
    day.orders++
    totalCents += sale.total_cents
    count++
  }

  return {
    days: [...days.values()].map(({ day, cents, orders }) => ({ day, sales: cents / 100, orders })),
    totalCents,
    count,
  }
}
