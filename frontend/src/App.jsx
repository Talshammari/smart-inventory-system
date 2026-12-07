import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownRight, ArrowUpRight, BarChart3, Bell, Boxes, CalendarDays,
  Check, CircleAlert, DollarSign, Layers3, LayoutDashboard, LogOut, Menu,
  Moon, Package, Pencil, Plus, Search, Settings, ShoppingBag, Sparkles, Sun, Trash2, X,
} from 'lucide-react'
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { salesPeriods } from './salesTrend.js'
import { dashboardData } from './dashboardData.js'
import { forecastDays, historyDays, recommendRestocks } from './restock.js'
import './App.css'
import './Workspace.css'

const nav = [
  { heading: 'WORKSPACE', items: [
    { name: 'Overview', icon: LayoutDashboard },
    { name: 'Products', icon: Package },
    { name: 'Inventory', icon: Boxes },
    { name: 'Sales', icon: ShoppingBag },
    { name: 'AI Insights', icon: Sparkles },
  ] },
  { heading: 'MANAGE', items: [
    { name: 'Reports', icon: BarChart3 },
    { name: 'Settings', icon: Settings },
  ] },
]

const primaryPages = nav.flatMap(section => section.items).filter(item => item.name !== 'Settings')
const pageDescriptions = {
  Overview: 'Track sales, inventory, and products that need your attention.',
  Products: 'Manage your catalog and keep product details organized.',
  Inventory: 'Check stock levels and see what needs replenishing.',
  Sales: 'Record sales and review your transaction history.',
  'AI Insights': 'Find what to restock based on recent sales and current stock.',
  Reports: 'Review sales trends and current stock levels.',
  Settings: 'Manage appearance and inventory defaults.',
}

const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n)
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 })
const rangeFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const stored = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return value ?? fallback
  } catch { return fallback }
}

const productUrl = '/api/products'
const legacyProductsKey = 'smart-inventory-demo-products'
const legacyImportKey = 'smart-inventory-products-imported'

async function productRequest(url, method = 'GET', data) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(method !== 'GET' && { 'X-Smartstock-Request': '1' }),
      ...(data && { 'Content-Type': 'application/json' }),
    },
    ...(data && { body: JSON.stringify(data) }),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const error = new Error(body?.error || 'Could not reach the service. Try again.')
    error.product = body?.product
    error.status = response.status
    error.retryAfter = Number(response.headers.get('Retry-After'))
    if (response.status === 401 && !url.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('smartstock-session-ended'))
    }
    throw error
  }
  return response.status === 204 ? null : response.json()
}

function displayProduct(product) {
  return {
    ...product,
    price: product.price_cents / 100,
    threshold: product.low_stock_threshold,
  }
}

function productPayload(product, sku = product.sku) {
  return {
    sku,
    name: product.name,
    category: product.category,
    price_cents: Math.round(Number(product.price) * 100),
    quantity: Number(product.quantity),
    low_stock_threshold: Number(product.threshold),
    image_data: product.image_data,
    version: product.version,
  }
}

function ProductTable({ products, search, onEdit, onDelete, compact = false }) {
  const canEdit = Boolean(onEdit && onDelete)
  const filtered = products.filter(p => `${p.name} ${p.category} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE</th><th>STOCK</th><th>STATUS</th>{canEdit && <th aria-label="Actions" />}</tr></thead>
        <tbody>
          {filtered.slice(0, compact ? 5 : undefined).map(p => {
            const low = p.quantity <= p.threshold
            return <tr key={p.id}>
              <td><div className="product-cell">{p.image_data ? <img className="product-emoji product-image" src={p.image_data} alt="" loading="lazy" /> : <span className="product-emoji product-placeholder" aria-hidden="true"><Package size={17} strokeWidth={1.8} /></span>}<div><strong>{p.name}</strong><small>{p.sku}</small></div></div></td>
              <td className="muted-cell">{p.category}</td>
              <td className="price-cell">{money(p.price)}</td>
              <td><span className="stock-count">{p.quantity}</span> <span className="stock-units">units</span></td>
              <td><span className={`status ${low ? 'low' : 'good'}`}><span className="status-dot" />{low ? 'Low stock' : 'In stock'}</span></td>
              {canEdit && <td><div className="row-actions"><button className="icon-button" title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`} onClick={() => onEdit(p)}><Pencil size={15} /></button><button className="icon-button danger-action" title={`Delete ${p.name}`} aria-label={`Delete ${p.name}`} onClick={() => onDelete(p)}><Trash2 size={15} /></button></div></td>}
            </tr>
          })}
          {!filtered.length && <tr><td colSpan={canEdit ? 6 : 5} className="empty-row">No products found.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

const blankProduct = { sku: '', name: '', category: 'Electronics', price: '', quantity: '', threshold: '', image_data: null }

function ChartTooltip({ active, payload, label, metric }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip">
      <span>{label}</span>
      {payload.map(({ dataKey, name, value, payload: day }) => (
        <strong key={dataKey}>
          {name}{dataKey.startsWith('previous') ? ` (${day.previousDay})` : ''}: {metric === 'revenue' ? money(value) : value.toLocaleString()}
        </strong>
      ))}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, tone, detail, current, previous, points }) {
  const change = previous > 0 ? (current - previous) / previous : null
  const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
  const ChangeIcon = direction === 'up' ? ArrowUpRight : ArrowDownRight
  const peak = points ? Math.max(...points, 1) : 1

  return (
    <section className="kpi-card" data-tone={tone}>
      <div className="kpi-top">
        <h2 className="kpi-label">{label}</h2>
        <span className="kpi-icon"><Icon size={16} strokeWidth={1.9} aria-hidden="true" /></span>
      </div>
      <div className="kpi-body">
        <strong className="kpi-value">{value}</strong>
        {points && <span className="kpi-spark" aria-hidden="true">{points.map((point, index) => (
          <span key={index} style={{ '--spark-height': `${point / peak * 100}%` }} />
        ))}</span>}
      </div>
      <div className="kpi-foot">
        {change !== null && (
          <span className="kpi-change" data-direction={direction}>
            {direction !== 'flat' && <ChangeIcon size={13} aria-hidden="true" />}
            {change > 0 ? '+' : ''}{(change * 100).toFixed(1)}%
          </span>
        )}
        <span>{detail}</span>
      </div>
    </section>
  )
}

function RevenueChart({ trend, metric, onMetricChange }) {
  const revenue = metric === 'revenue'
  return (
    <section className="panel revenue-panel" aria-labelledby="revenue-heading">
      <div className="panel-head">
        <div>
          <h2 id="revenue-heading">Sales performance</h2>
          <p>Daily activity vs. the previous period</p>
        </div>
        <div className="period-tabs chart-view-toggle" role="group" aria-label="Chart metric">
          {[['revenue', 'Revenue'], ['transactions', 'Transactions']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={key === metric} className={key === metric ? 'selected' : ''} onClick={() => onMetricChange(key)}>{label}</button>
          ))}
        </div>
      </div>

      {trend && <>
        <div className="revenue-total">
          <strong>{revenue ? money(trend.totalCents / 100) : trend.count.toLocaleString()}</strong>
          <div className="chart-legend">
            <span><i className="legend-dot" data-series="current" />Current period</span>
            <span><i className="legend-dot" data-series="previous" />Previous period</span>
          </div>
        </div>
        <div className="revenue-chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={trend.days} margin={{ top: 9, right: 12, bottom: 3, left: 0 }}>
              <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickMargin={11} minTickGap={18} />
              <YAxis width={revenue ? 55 : 32} axisLine={false} tickLine={false} allowDecimals={revenue} domain={[0, 'auto']}
                tickFormatter={revenue ? value => compactMoney.format(value) : undefined} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <Tooltip content={<ChartTooltip metric={metric} />} cursor={{ stroke: 'var(--chart-grid)', strokeDasharray: '4 4' }} />
              {revenue ? <>
                <Line type="monotone" dataKey="previousSales" name="Previous period"
                  stroke="var(--chart-orders)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} animationDuration={420} />
                <Area type="monotone" dataKey="sales" name="Current period" fill="var(--chart-fill)"
                  stroke="var(--chart-revenue)" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} animationDuration={420} />
              </> : <>
                <Bar dataKey="orders" name="Current period" fill="var(--chart-revenue)" radius={[3, 3, 0, 0]} maxBarSize={22} animationDuration={420} />
                <Bar dataKey="previousOrders" name="Previous period" fill="var(--chart-orders)" radius={[3, 3, 0, 0]} maxBarSize={22} animationDuration={420} />
              </>}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {trend.count === 0 && <p className="analytics-feedback">No sales recorded in this period.</p>}
      </>}
    </section>
  )
}

function SalesLeaders({ trend, onProducts }) {
  return (
    <section className="panel leaders-panel" aria-labelledby="leaders-heading">
      <div className="panel-head">
        <div><h2 id="leaders-heading">Top products</h2><p>Ranked by sales revenue</p></div>
        <span className="panel-small-icon"><BarChart3 size={17} aria-hidden="true" /></span>
      </div>
      {trend?.topProducts.length > 0 ? (
        <ol className="leader-list">
          {trend.topProducts.map((product, index) => (
            <li key={`${product.id}:${product.sku}`} className="leader-row">
              <span className="leader-rank" aria-hidden="true">
                {product.image ? <img src={product.image} alt="" loading="lazy" /> : index + 1}
              </span>
              <span className="leader-name"><strong>{product.name}</strong><small>{product.units.toLocaleString()} sold</small></span>
              <strong className="leader-value">{money(product.totalCents / 100)}</strong>
              <span className="leader-track" aria-hidden="true"><span style={{ width: `${trend.topProducts[0].totalCents ? product.totalCents / trend.topProducts[0].totalCents * 100 : 0}%` }} /></span>
            </li>
          ))}
        </ol>
      ) : trend && <p className="analytics-feedback">Product rankings appear once there are sales in this period.</p>}
      <button className="panel-link" type="button" onClick={onProducts}>Browse products</button>
    </section>
  )
}

function SalesOverview({ products = [], lowProducts, onProducts, onInventory, snapshot }) {
  const [period, setPeriod] = useState('7 days')
  const [metric, setMetric] = useState('revenue')
  const [sales, setSales] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const overview = Boolean(onProducts)
  const lowStock = lowProducts?.length

  useEffect(() => {
    let active = true
    productRequest('/api/sales').then(items => {
      if (active) setSales(items)
    }).catch(error => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [attempt])

  const today = new Date()
  const daysInPeriod = salesPeriods[period]
  const rangeStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysInPeriod + 1)
  const trend = sales ? dashboardData(sales, products, daysInPeriod, today) : null
  const spark = key => trend && Array.from({ length: 7 }, (_, index) =>
    trend.days.slice(Math.floor(index * daysInPeriod / 7), Math.floor((index + 1) * daysInPeriod / 7))
      .reduce((sum, day) => sum + day[key], 0),
  )
  const comparison = previous => trend ? (previous > 0 ? 'vs. previous period' : 'No prior activity') : 'Selected date range'

  return (
    <div className={`analytics-workspace${overview ? '' : ' analytics-report'}`}>
      <div className="analytics-toolbar">
        <div className="analytics-date"><CalendarDays size={16} aria-hidden="true" />{rangeFormat.formatRange(rangeStart, today)}</div>
        <div className="period-tabs" role="group" aria-label="Sales chart period">
          {Object.keys(salesPeriods).map(option => (
            <button key={option} type="button" aria-pressed={option === period} className={option === period ? 'selected' : ''} onClick={() => setPeriod(option)}>{option}</button>
          ))}
        </div>
      </div>
      {!sales && !error && <p className="analytics-feedback" role="status">Loading sales...</p>}
      {error && <div className="catalog-alert" role="alert"><p>{error}</p><button className="secondary-btn" type="button" onClick={() => {
        setError('')
        setAttempt(value => value + 1)
      }}>Retry</button></div>}
      {overview && <div className="kpi-grid">
        <MetricCard icon={DollarSign} label="Sales revenue" value={trend ? money(trend.totalCents / 100) : '\u2014'} tone="blue"
          current={trend?.totalCents} previous={trend?.previousTotalCents} detail={comparison(trend?.previousTotalCents)} points={spark('sales')} />
        <MetricCard icon={ShoppingBag} label="Transactions" value={trend ? trend.count.toLocaleString() : '\u2014'} tone="amber"
          current={trend?.count} previous={trend?.previousCount} detail={comparison(trend?.previousCount)} points={spark('orders')} />
        <MetricCard icon={Boxes} label="Units sold" value={trend ? trend.units.toLocaleString() : '\u2014'} tone="teal"
          current={trend?.units} previous={trend?.previousUnits} detail={comparison(trend?.previousUnits)} points={spark('units')} />
        <MetricCard icon={CircleAlert} label="Low stock" value={lowStock?.toLocaleString() ?? '\u2014'} tone="slate" detail="Products at or below threshold" />
      </div>}
      <div className="analytics-grid">
        <RevenueChart trend={trend} metric={metric} onMetricChange={setMetric} />
        {overview && <>
          <InventoryHealth total={products.length} low={lowStock} onInventory={onInventory} />
          <StockWatch products={lowProducts} onInventory={onInventory} />
        </>}
      </div>
      {overview && <div className="analytics-grid overview-secondary">
        {snapshot}
        <SalesLeaders trend={trend} onProducts={onProducts} />
      </div>}
    </div>
  )
}

function InventoryHealth({ total, low, onInventory }) {
  const healthy = low === undefined ? null : total - low
  const percent = healthy === null || total === 0 ? null : Math.round(healthy / total * 100)

  return (
    <section className="panel inventory-health" aria-labelledby="inventory-health-heading">
      <div className="panel-head">
        <div><h2 id="inventory-health-heading">Inventory health</h2><p>Products above their stock threshold</p></div>
        <span className="panel-small-icon"><Boxes size={17} aria-hidden="true" /></span>
      </div>
      <div className="health-gauge">
        <div className="health-dial" style={{ '--gauge-sweep': (percent ?? 0) * 2.4 + 'deg' }} aria-hidden="true" />
        <div className="health-reading"><strong>{percent !== null ? percent + '%' : '—'}</strong><span>Healthy stock</span></div>
      </div>
      <div className="health-summary">
        <div><span><i /> Above threshold</span><strong>{healthy?.toLocaleString() ?? '—'}</strong></div>
        <button type="button" onClick={() => onInventory({ lowOnly: true })}><span><i /> Low stock</span><strong>{low?.toLocaleString() ?? '—'}</strong></button>
      </div>
    </section>
  )
}

function StockWatch({ products, onInventory }) {
  const visible = [...(products ?? [])].sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name)).slice(0, 4)
  return (
    <section className="panel stock-watch" aria-labelledby="stock-watch-heading">
      <div className="panel-head">
        <div><h2 id="stock-watch-heading">Stock watch</h2><p>Products that need your attention</p></div>
        <span className="panel-small-icon"><CircleAlert size={17} aria-hidden="true" /></span>
      </div>
      {products && (visible.length ? <ul className="stock-watch-list">
        {visible.map(product => (
          <li key={product.id}>
            <button className="stock-watch-row" type="button" onClick={() => onInventory({ lowOnly: true, query: product.sku })}>
              <span className="stock-watch-icon"><Package size={16} aria-hidden="true" /></span>
              <span className="stock-watch-name"><strong>{product.name}</strong><small>Minimum: {product.threshold} units</small></span>
              <strong className="stock-watch-value">{product.quantity} left</strong>
            </button>
          </li>
        ))}
      </ul> : <p className="analytics-feedback">No products are running low.</p>)}
      <button className="panel-link" type="button" onClick={() => onInventory({ lowOnly: true })}>Review low stock</button>
    </section>
  )
}

function RestockInsights({ products, catalogStatus }) {
  const [sales, setSales] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    productRequest('/api/sales').then(items => {
      if (active) setSales(items)
    }).catch(error => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [attempt])

  const recommendations = sales ? recommendRestocks(products, sales) : []
  const ready = sales !== null && !catalogStatus.loading && !catalogStatus.error

  return (
    <section className="panel sales-panel rise">
      <div className="panel-head">
        <div>
          <h2>Restocking recommendations</h2>
          <p>Estimates the next {forecastDays} days from the last {historyDays} days of sales and uses your low-stock threshold as a buffer.</p>
        </div>
        <span className="panel-small-icon"><Sparkles size={19} /></span>
      </div>
      {!sales && !error && <p role="status">Loading sales history...</p>}
      {error && <div role="alert"><p>{error}</p><button type="button" className="secondary-btn" onClick={() => {
        setError('')
        setAttempt(value => value + 1)
      }}>Retry</button></div>}
      {ready && !products.length && <p>Add products to get restocking recommendations.</p>}
      {ready && products.length > 0 && !recommendations.length && <p>Current stock covers the estimated demand and stock thresholds.</p>}
      {ready && recommendations.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead><tr><th>PRODUCT</th><th>IN STOCK</th><th>LOW-STOCK THRESHOLD</th><th>{forecastDays}-DAY FORECAST</th><th>ADD TO STOCK</th><th>WHY</th></tr></thead>
            <tbody>
              {recommendations.map(product => (
                <tr key={product.id}>
                  <td><strong>{product.name}</strong> <span className="muted-cell">{product.sku}</span></td>
                  <td>{product.quantity}</td>
                  <td>{product.threshold}</td>
                  <td>{product.sold ? product.forecast : 'No recent sales'}</td>
                  <td><strong>{product.suggested} units</strong></td>
                  <td className="muted-cell">{product.sold
                    ? `${product.sold} units sold in the last ${historyDays} days.`
                    : 'Stock is at or below the low-stock threshold.'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ReportsWorkspace({ products, totalUnits, inventoryValue, lowProducts, catalogReady }) {
  return (
    <div className="sales-workspace">
      <SalesOverview />
      {catalogReady && <section className="panel sales-panel rise">
        <div className="panel-head">
          <div>
            <h2>Inventory report</h2>
            <p>{products.length} products · {totalUnits.toLocaleString()} units · {money(inventoryValue)} estimated retail value</p>
          </div>
          <span className="panel-small-icon"><Boxes size={19} /></span>
        </div>
        {lowProducts.length ? (
          <div className="table-scroll">
            <table>
              <caption>Products at or below their stock threshold</caption>
              <thead><tr><th>PRODUCT</th><th>SKU</th><th>IN STOCK</th><th>LOW-STOCK THRESHOLD</th></tr></thead>
              <tbody>
                {[...lowProducts].sort((a, b) => a.quantity - b.quantity).map(product => (
                  <tr key={product.id}>
                    <td><strong>{product.name}</strong></td>
                    <td>{product.sku}</td>
                    <td>{product.quantity}</td>
                    <td>{product.threshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>{products.length ? 'All products are above their stock thresholds.' : 'No products in inventory yet.'}</p>}
      </section>}
    </div>
  )
}

function WorkspaceSettings({ theme, onThemeChange, defaultThreshold, onThresholdChange }) {
  const [threshold, setThreshold] = useState(String(defaultThreshold))
  const [feedback, setFeedback] = useState({ error: '', message: '' })

  function saveThreshold(event) {
    event.preventDefault()
    const value = Number(threshold)
    if (!threshold.trim() || !Number.isSafeInteger(value) || value < 0) {
      setFeedback({ error: 'Enter a nonnegative whole number within the supported range.', message: '' })
      return
    }
    onThresholdChange(value)
    setThreshold(String(value))
    setFeedback({ error: '', message: 'Default threshold saved.' })
  }

  return (
    <div className="sales-workspace">
      <section className="panel sales-panel rise">
        <div className="panel-head"><h2>Appearance</h2></div>
        <div className="sale-form">
          <label>Color theme
            <select value={theme} onChange={event => onThemeChange(event.target.value)}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </section>
      <section className="panel sales-panel rise">
        <div className="panel-head"><h2>Inventory defaults</h2></div>
        <form className="sale-form" onSubmit={saveThreshold}>
          <label>Default low-stock threshold
            <input required type="number" min="0" step="1" value={threshold} onChange={event => {
              setThreshold(event.target.value)
              setFeedback({ error: '', message: '' })
            }} />
          </label>
          <p>Prefills the threshold when you add a product in this browser.</p>
          <button className="primary-btn" type="submit">Save threshold</button>
          {feedback.error && <p role="alert">{feedback.error}</p>}
          {feedback.message && <p role="status">{feedback.message}</p>}
        </form>
      </section>
    </div>
  )
}

function localSaleDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

function compareSales(a, b) {
  return Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id
}

function SalesWorkspace({ products, onStockChange, onStockReload, catalogReady, canManage }) {
  const [sales, setSales] = useState([])
  const [history, setHistory] = useState({ loading: true, error: '' })
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [saleDate, setSaleDate] = useState(() => localSaleDate())
  const [result, setResult] = useState({ error: '', message: '' })
  const [pending, setPending] = useState(false)
  const submission = useRef(null)
  const [dateEdit, setDateEdit] = useState(null)
  const [datePending, setDatePending] = useState(false)
  const [dateError, setDateError] = useState('')
  const [dateMessage, setDateMessage] = useState('')
  const [cancellingId, setCancellingId] = useState(null)
  const [cancelResult, setCancelResult] = useState({ error: '', message: '' })
  const selected = products.find(product => String(product.id) === productId)
  const units = Number(quantity)

  useEffect(() => {
    let active = true
    productRequest('/api/sales').then(items => {
      if (!active) return
      setSales(current => {
        const byId = new Map(items.map(sale => [sale.id, sale]))
        for (const sale of current) byId.set(sale.id, sale)
        return [...byId.values()].sort(compareSales)
      })
      setHistory({ loading: false, error: '' })
    }).catch(error => {
      if (active) setHistory({ loading: false, error: error.message })
    })
    return () => { active = false }
  }, [historyAttempt])

  async function recordSale(event) {
    event.preventDefault()
    if (pending || cancellingId !== null || !selected || !Number.isSafeInteger(units) || units < 1) return
    const draft = submission.current ?? {
      product_id: selected.id,
      quantity: units,
      request_id: crypto.randomUUID(),
      ...(saleDate !== localSaleDate() && { sold_at: new Date(saleDate + 'T12:00:00').toISOString() }),
    }
    submission.current = draft
    setPending(true)
    setResult({ error: '', message: '' })
    try {
      const { sale, product } = await productRequest('/api/sales', 'POST', draft)
      if (product) onStockChange(product)
      else onStockReload()
      setSales(items => [sale, ...items.filter(item => item.id !== sale.id)].sort(compareSales))
      setResult({ error: '', message: 'Sale recorded.' })
      setQuantity('1')
      submission.current = null
    } catch (error) {
      if (error.product) onStockChange(error.product)
      setResult({ error: error.message, message: '' })
    } finally {
      setPending(false)
    }
  }

  function openDateEdit(sale) {
    setDateError('')
    setDateMessage('')
    setDateEdit({ sale, date: localSaleDate(new Date(sale.created_at)) })
  }

  async function saveSaleDate(event) {
    event.preventDefault()
    if (!dateEdit || datePending || cancellingId !== null) return
    const original = new Date(dateEdit.sale.created_at)
    if (dateEdit.date === localSaleDate(original)) {
      setDateEdit(null)
      return
    }
    setDatePending(true)
    setDateError('')
    try {
      const date = dateEdit.date === localSaleDate() ? new Date() : new Date(dateEdit.date + 'T12:00:00')
      const sale = await productRequest('/api/sales/' + dateEdit.sale.id, 'PATCH', { sold_at: date.toISOString() })
      setSales(items => items.map(item => item.id === sale.id ? sale : item).sort(compareSales))
      setDateEdit(null)
      setDateMessage('Sale date updated.')
    } catch (error) {
      setDateError(error.message)
    } finally {
      setDatePending(false)
    }
  }

  async function cancelSale(sale) {
    if (pending || datePending || cancellingId !== null || !window.confirm(
      `Cancel this sale and return ${sale.quantity} units of ${sale.product_name} to stock?`,
    )) return
    setCancellingId(sale.id)
    setCancelResult({ error: '', message: '' })
    setDateMessage('')
    if (dateEdit?.sale.id === sale.id) setDateEdit(null)
    try {
      const { sale: cancelled, product } = await productRequest('/api/sales/' + sale.id + '/cancel', 'POST')
      if (product) onStockChange(product)
      else onStockReload()
      setSales(items => items.map(item => item.id === cancelled.id ? cancelled : item))
      setCancelResult({ error: '', message: 'Sale cancelled. Quantity returned to stock.' })
    } catch (error) {
      setCancelResult({ error: error.message, message: '' })
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <div className="sales-workspace">
      <section className="panel sales-panel">
        <div className="panel-head"><h2>Record a sale</h2></div>
        <form className="sale-form" onSubmit={recordSale}>
          <label>Product
            <select required value={productId} disabled={pending || !catalogReady} onChange={event => {
              submission.current = null
              setProductId(event.target.value)
            }}>
              <option value="">Select a product</option>
              {products.map(product => <option key={product.id} value={product.id}>{product.name} ({product.sku}) · {product.quantity} available</option>)}
            </select>
          </label>
          <label>Quantity
            <input required type="number" min="1" step="1" value={quantity} disabled={pending} onChange={event => {
              submission.current = null
              setQuantity(event.target.value)
            }} />
          </label>
          <label>Sale date
            <input required type="date" value={saleDate} max={localSaleDate()} disabled={pending} onChange={event => {
              submission.current = null
              setSaleDate(event.target.value)
            }} />
          </label>
          {selected && <p>Estimated total: <strong>{money(selected.price * units)}</strong></p>}
          <button className="primary-btn" disabled={pending || cancellingId !== null || !catalogReady || !selected} type="submit">{pending ? 'Recording...' : 'Record sale'}</button>
          {result.error && <p role="alert">{result.error}</p>}
          {result.message && <p role="status">{result.message}</p>}
        </form>
      </section>
      <section className="panel sales-panel">
        <div className="panel-head"><h2>Sales history</h2></div>
        {dateEdit && <form className="sale-form sale-date-editor" onSubmit={saveSaleDate}>
          <label>New sale date
            <input type="date" required autoFocus max={localSaleDate()} disabled={datePending} value={dateEdit.date} onChange={event => {
              setDateError('')
              setDateEdit({ ...dateEdit, date: event.target.value })
            }} />
          </label>
          <div className="sale-date-actions">
            <button className="primary-btn" type="submit" disabled={datePending || cancellingId !== null}>Save date</button>
            <button className="secondary-btn" type="button" disabled={datePending} onClick={() => setDateEdit(null)}>Cancel</button>
          </div>
          {dateError && <p role="alert">{dateError}</p>}
        </form>}
        {dateMessage && <p role="status">{dateMessage}</p>}
        {cancelResult.error && <p role="alert">{cancelResult.error}</p>}
        {cancelResult.message && <p role="status">{cancelResult.message}</p>}
        {history.loading && <p role="status">Loading sales...</p>}
        {history.error && <div role="alert"><p>{history.error}</p><button className="secondary-btn" type="button" onClick={() => {
          setHistory({ loading: true, error: '' })
          setHistoryAttempt(attempt => attempt + 1)
        }}>Retry</button></div>}
        {!history.loading && !history.error && (
          <div className="table-scroll">
            <table>
              <thead><tr><th>PRODUCT</th><th>DATE</th><th>QUANTITY</th><th>UNIT PRICE</th><th>TOTAL</th><th>ACTIONS</th></tr></thead>
              <tbody>
                {sales.map(sale => <tr key={sale.id}>
                  <td><strong>{sale.product_name}</strong> <span className="muted-cell">{sale.sku}</span></td>
                  <td>{new Date(sale.created_at).toLocaleDateString()}</td>
                  <td>{sale.quantity}</td>
                  <td>{money(sale.unit_price_cents / 100)}</td>
                  <td>{money(sale.total_cents / 100)}</td>
                  <td>{sale.cancelled_at ? <span className="status low">Cancelled</span> : canManage && (
                    <div className="sale-date-actions">
                      <button className="secondary-btn" type="button" disabled={datePending || cancellingId !== null} onClick={() => openDateEdit(sale)}>Edit date</button>
                      <button className="secondary-btn" type="button" disabled={pending || datePending || cancellingId !== null} onClick={() => cancelSale(sale)}>
                        {cancellingId === sale.id ? 'Cancelling...' : 'Cancel sale'}
                      </button>
                    </div>
                  )}</td>
                </tr>)}
                {!sales.length && <tr><td colSpan="6" className="empty-row">No sales recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function Login({ onLogin, initialError }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)
  const theme = stored('smart-inventory-theme', 'light')

  async function signIn(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const { user } = await productRequest('/api/auth/login', 'POST', {
        username: fields.get('username'),
        password: fields.get('password'),
      })
      onLogin(user)
    } catch (failure) {
      setError(failure.status === 429 && failure.retryAfter
        ? 'Too many attempts. Try again in ' + Math.ceil(failure.retryAfter / 60) + ' minutes.'
        : failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className={'app-shell auth-shell theme-' + theme}>
      <section className="panel auth-card" aria-labelledby="login-heading">
        <div className="auth-brand"><span><Layers3 size={23} aria-hidden="true" /></span>Smartstock</div>
        <h1 id="login-heading">Sign in to Smartstock</h1>
        <p>Access your store inventory and sales workspace.</p>
        <form className="sale-form" onSubmit={signIn}>
          <label>Username<input name="username" autoComplete="username" maxLength={64} required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
          {error && <p role="alert">{error}</p>}
          <button className="primary-btn" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  )
}

export default function App() {
  const [user, setUser] = useState(undefined)
  const [sessionError, setSessionError] = useState('')

  useEffect(() => {
    let active = true
    const expire = () => {
      setSessionError('Your session ended. Sign in again.')
      setUser(null)
    }
    window.addEventListener('smartstock-session-ended', expire)
    productRequest('/api/auth/session').then(result => {
      if (active) setUser(result.user)
    }).catch(error => {
      if (!active) return
      if (error.status !== 401) setSessionError(error.message)
      setUser(null)
    })
    return () => {
      active = false
      window.removeEventListener('smartstock-session-ended', expire)
    }
  }, [])

  useEffect(() => {
    if (!user?.expires_at) return
    const timeout = setTimeout(() => {
      setSessionError('Your session ended. Sign in again.')
      setUser(null)
    }, Math.max(0, user.expires_at * 1000 - Date.now()))
    return () => clearTimeout(timeout)
  }, [user])

  if (user === undefined) return <main className="app-shell auth-shell"><p role="status">Checking your session…</p></main>
  if (!user) return <Login onLogin={setUser} initialError={sessionError} />
  return <Workspace key={user.id} user={user} onLogout={() => { setSessionError(''); setUser(null) }} />
}

function Workspace({ user, onLogout }) {
  const canManage = user.role === 'manager'
  const [signingOut, setSigningOut] = useState(false)

  async function signOut() {
    setSigningOut(true)
    try {
      await productRequest('/api/auth/logout', 'POST')
      onLogout()
    } catch (error) {
      if (error.status === 401) onLogout()
      else setToast(error.message)
    } finally {
      setSigningOut(false)
    }
  }

  const [products, setProducts] = useState([])
  const [legacyProducts, setLegacyProducts] = useState(() => stored(legacyImportKey, false) ? [] : stored(legacyProductsKey, []))
  const [catalogStatus, setCatalogStatus] = useState({ loading: true, error: '' })
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [theme, setTheme] = useState(() => stored('smart-inventory-theme', 'light'))
  const [defaultThreshold, setDefaultThreshold] = useState(() => stored('smart-inventory-default-threshold', 10))
  const [page, setPage] = useState('Overview')
  const [search, setSearch] = useState('')
  const [headerSearch, setHeaderSearch] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [modal, setModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(blankProduct)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuButton = useRef(null)
  const pageHeading = useRef(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    let active = true
    productRequest(productUrl).then(items => {
      if (!active) return
      setProducts(items.map(displayProduct))
      setCatalogStatus({ loading: false, error: '' })
    }).catch(() => {
      if (active) setCatalogStatus({ loading: false, error: 'Could not load products. Check that Flask is running.' })
    })
    return () => { active = false }
  }, [reload])
  useEffect(() => { localStorage.setItem('smart-inventory-default-threshold', JSON.stringify(defaultThreshold)) }, [defaultThreshold])
  useEffect(() => { localStorage.setItem('smart-inventory-theme', JSON.stringify(theme)) }, [theme])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(timeout)
  }, [toast])
  useEffect(() => {
    function onKey(event) {
      if (event.key !== 'Escape') return
      if (!busy) setModal(false)
      setNotificationOpen(false)
      if (mobileOpen) {
        setMobileOpen(false)
        menuButton.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, mobileOpen])

  const totalUnits = products.reduce((sum, p) => sum + p.quantity, 0)
  const inventoryValue = products.reduce((sum, p) => sum + p.price * p.quantity, 0)
  const lowProducts = products.filter(p => p.quantity <= p.threshold)
  function openNewProduct() {
    if (busy) return
    setEditingId(null)
    setForm({ ...blankProduct, threshold: String(defaultThreshold) })
    setFormError('')
    setModal(true)
  }

  function openEditProduct(product) {
    if (busy) return
    setEditingId(product.id)
    setForm({ sku: product.sku, name: product.name, category: product.category, price: String(product.price), quantity: String(product.quantity), threshold: String(product.threshold), version: product.version, image_data: product.image_data ?? null })
    setFormError('')
    setModal(true)
  }

  function selectProductImage(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file || busy) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 512 * 1024) {
      setFormError('Choose a JPEG, PNG, or WebP image up to 512 KB.')
      return
    }
    setFormError('')
    setBusy(true)
    const reader = new FileReader()
    reader.onload = () => setForm(current => ({ ...current, image_data: reader.result }))
    reader.onerror = () => setFormError('Could not read the image. Try another file.')
    reader.onloadend = () => setBusy(false)
    reader.readAsDataURL(file)
  }

  async function saveProduct(event) {
    event.preventDefault()
    if (busy) return
    const data = productPayload(form)
    if (![data.price_cents, data.quantity, data.low_stock_threshold].every(Number.isSafeInteger)) {
      setFormError('Price, quantity, and threshold must be within the supported range.')
      return
    }
    setBusy(true)
    setFormError('')
    try {
      const item = displayProduct(await productRequest(
        editingId ? `${productUrl}/${editingId}` : productUrl,
        editingId ? 'PUT' : 'POST',
        data,
      ))
      setProducts(items => editingId ? items.map(product => product.id === item.id ? item : product) : [item, ...items])
      setToast(editingId ? 'Product updated successfully' : 'New product added successfully')
      setModal(false)
    } catch (error) {
      if (editingId && (error.status === 404 || error.status === 409)) {
        setReload(value => value + 1)
      }
      setFormError(error.product ? error.message + ' Close this form and reopen the product.' : error.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeProduct(product) {
    if (busy || !window.confirm(`Remove "${product.name}" from the catalog? Products with sales will be archived.`)) return
    setBusy(true)
    try {
      const result = await productRequest(`${productUrl}/${product.id}`, 'DELETE', { version: product.version })
      setProducts(items => items.filter(item => item.id !== product.id))
      setToast(result?.archived ? 'Product archived. Sales history was kept.' : 'Product deleted')
    } catch (error) {
      if (error.status === 404 || error.status === 409) setReload(value => value + 1)
      setToast(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function importBrowserProducts() {
    if (busy) return
    setBusy(true)
    try {
      const existing = new Set((await productRequest(productUrl)).map(item => item.sku.toLowerCase()))
      for (const product of legacyProducts) {
        const sku = product.id
        if (existing.has(sku.toLowerCase())) continue
        const item = displayProduct(await productRequest(productUrl, 'POST', productPayload(product, sku)))
        existing.add(sku.toLowerCase())
        setProducts(items => [item, ...items])
      }
      localStorage.setItem(legacyImportKey, 'true')
      setLegacyProducts([])
      setToast('Browser products imported. Existing SKUs were kept.')
    } catch (error) {
      setToast(error.message)
    } finally {
      setBusy(false)
    }
  }

  function navigate(next, { query = '', lowOnly: showLow = false } = {}) {
    if (!canManage && ['Reports', 'Settings'].includes(next)) return
    setPage(next)
    setSearch(query)
    setLowOnly(showLow)
    setMobileOpen(false)
    setNotificationOpen(false)
    if (mobileOpen) requestAnimationFrame(() => pageHeading.current?.focus())
  }

  function closeMobileNavigation() {
    setMobileOpen(false)
    menuButton.current?.focus()
  }

  function searchCatalog(event) {
    event.preventDefault()
    const query = headerSearch.trim()
    if (!query) return
    navigate('Products', { query })
    setHeaderSearch('')
  }

  const catalogReady = !catalogStatus.loading && !catalogStatus.error
  const inventoryProducts = page === 'Inventory'
    ? [...(lowOnly ? lowProducts : products)].sort((a, b) => (a.quantity - a.threshold) - (b.quantity - b.threshold))
    : products
  const displayProducts = inventoryProducts.filter(p => `${p.name} ${p.category} ${p.sku}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <div className={`app-shell theme-${theme}`}>
      {mobileOpen && <>
        <button className="mobile-backdrop" type="button" aria-hidden="true" tabIndex={-1} onClick={closeMobileNavigation} />
        <aside className="sidebar sidebar-open" id="mobile-navigation">
          <button className="icon-button drawer-close" type="button" aria-label="Close navigation" onClick={closeMobileNavigation}>
            <X size={20} aria-hidden="true" />
          </button>
          <nav className="sidebar-nav" aria-label="Mobile navigation">
            {nav.filter(section => canManage || section.heading !== 'MANAGE').map(section => <div className="nav-section" key={section.heading}>
              <div className="nav-heading">{section.heading}</div>
              {section.items.map(item => (
                <button key={item.name} type="button" onClick={() => navigate(item.name)} autoFocus={page === item.name}
                  aria-current={page === item.name ? 'page' : undefined} className={`nav-link ${page === item.name ? 'active' : ''}`}>
                  <item.icon size={18} aria-hidden="true" /><span>{item.name}</span>
                </button>
              ))}
            </div>)}
          </nav>
        </aside>
      </>}

      <main className="main-content">
        <header className="topbar">
          <div className="top-left">
            <button ref={menuButton} className="icon-button mobile-menu" type="button" aria-label="Open navigation"
              aria-expanded={mobileOpen} aria-controls={mobileOpen ? 'mobile-navigation' : undefined}
              onClick={() => setMobileOpen(open => !open)}><Menu size={21} aria-hidden="true" /></button>
            <button className="brand" type="button" aria-label="Smartstock overview" onClick={() => navigate('Overview')}>
              <span className="brand-mark"><Layers3 size={20} strokeWidth={2.05} aria-hidden="true" /></span>
              <span className="brand-text"><strong>Smartstock</strong><small>Inventory workspace</small></span>
            </button>
          </div>
          <nav className="top-nav" aria-label="Main navigation">
            {primaryPages.filter(item => canManage || item.name !== 'Reports').map(item => (
              <button type="button" key={item.name} onClick={() => navigate(item.name)}
                aria-current={page === item.name ? 'page' : undefined}>
                <item.icon size={15} aria-hidden="true" /><span>{item.name}</span>
              </button>
            ))}
          </nav>
          <div className="top-actions">
            <form className="header-search" role="search" onSubmit={searchCatalog}>
              <button type="submit" aria-label="Search catalog" title="Search catalog"><Search size={16} aria-hidden="true" /></button>
              <input type="search" aria-label="Search catalog products" placeholder="Find a product…" value={headerSearch}
                onChange={event => setHeaderSearch(event.target.value)} />
            </form>
            <button className="icon-button theme-button" type="button" title="Toggle theme" aria-label="Toggle theme"
              aria-pressed={theme === 'dark'} onClick={() => setTheme(current => current === 'light' ? 'dark' : 'light')}>
              {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
            </button>
            <div className="notification-wrap">
              <button className="icon-button notification-button" type="button" aria-label="Notifications" title="Notifications"
                aria-expanded={notificationOpen} onClick={() => setNotificationOpen(open => !open)}>
                <Bell size={18} aria-hidden="true" />{lowProducts.length > 0 && <i />}
              </button>
              {notificationOpen && <div className="notification-popover">
                <div className="popover-title">Stock alerts <span>{catalogReady ? lowProducts.length : '—'}</span></div>
                {catalogReady ? (lowProducts.length ? lowProducts.map(p => (
                  <button key={p.id} type="button" onClick={() => navigate('Inventory', { lowOnly: true, query: p.sku })}>
                    <span className="alert-circle"><Bell size={14} aria-hidden="true" /></span>
                    <span><strong>{p.name}</strong><small>Only {p.quantity} units left · minimum {p.threshold}</small></span>
                  </button>
                )) : <p>No products are running low.</p>) : <p>Stock alerts are currently unavailable.</p>}
              </div>}
            </div>
            {canManage && <button className="icon-button settings-button" type="button" aria-label="Settings" title="Settings"
              aria-current={page === 'Settings' ? 'page' : undefined} onClick={() => navigate('Settings')}>
              <Settings size={18} aria-hidden="true" />
            </button>}
            <button className="icon-button" type="button" aria-label="Sign out" title="Sign out"
              disabled={signingOut} onClick={signOut}><LogOut size={18} aria-hidden="true" /></button>
          </div>
        </header>

        <div className={`content-area${page === 'Overview' ? ' overview-content' : ''}`}>
          {catalogStatus.loading && <p role="status">Loading products...</p>}
          {catalogStatus.error && <div className="catalog-alert" role="alert"><p>{catalogStatus.error}</p><button className="secondary-btn" onClick={() => { setCatalogStatus({ loading: true, error: '' }); setReload(value => value + 1) }}>Retry</button></div>}
          {canManage && !catalogStatus.loading && !catalogStatus.error && Array.isArray(legacyProducts) && legacyProducts.length > 0 && (
            <button className="secondary-btn import-products" disabled={busy} onClick={importBrowserProducts}>Import saved browser products</button>
          )}
          <div className="page-intro rise">
            <div><h1 ref={pageHeading} tabIndex={-1}>{page === 'Overview' ? 'Inventory overview' : page}</h1><p className="intro-subtitle">{pageDescriptions[page]}</p></div>
            <div className="intro-actions">
              {page === 'Overview' && <button className="secondary-btn hero-secondary" type="button" onClick={() => navigate('Sales')}>
                <ShoppingBag size={16} aria-hidden="true" /> Record sale
              </button>}
              {canManage && ['Overview', 'Products', 'Inventory'].includes(page) && (
                <button className="primary-btn hero-primary" type="button" aria-label="Add product" disabled={busy || !catalogReady} onClick={openNewProduct}>
                  <Plus size={17} aria-hidden="true" /> Add product
                </button>
              )}
            </div>
          </div>

          {page === 'Overview' && (
            <SalesOverview products={products} lowProducts={catalogReady ? lowProducts : undefined}
              onProducts={() => navigate('Products')} onInventory={options => navigate('Inventory', options)}
              snapshot={
                <section className="panel products-panel">
                  <div className="panel-head">
                    <div><h2>Inventory snapshot</h2><p>{products.length.toLocaleString()} products · {totalUnits.toLocaleString()} units in stock</p></div>
                    <button className="panel-link" type="button" onClick={() => navigate('Products')}>View catalog</button>
                  </div>
                  <ProductTable products={products} search={search} onEdit={canManage ? openEditProduct : undefined} onDelete={canManage ? removeProduct : undefined} compact />
                </section>
              }
            />
          )}

          {(page === 'Products' || page === 'Inventory') && (
            <section className="panel full-panel rise">
              <div className="panel-head">
                <div>
                  <h2>{page === 'Products' ? 'All products' : 'Inventory levels'}</h2>
                  <p>{displayProducts.length} products {search ? 'match your search' : lowOnly ? 'at or below threshold' : 'in your store'}</p>
                </div>
                <div className="catalog-controls">
                  {page === 'Inventory' && (
                    <button type="button" className="secondary-btn stock-filter" aria-pressed={lowOnly} onClick={() => setLowOnly(value => !value)}>
                      <CircleAlert size={15} aria-hidden="true" /> Low stock only
                    </button>
                  )}
                  <div className="search-field"><Search size={17} aria-hidden="true" />
                    <input type="search" aria-label="Search products" placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                </div>
              </div>
              <ProductTable products={inventoryProducts} search={search} onEdit={canManage ? openEditProduct : undefined} onDelete={canManage ? removeProduct : undefined} />
            </section>
          )}

          {page === 'Sales' && <SalesWorkspace
            products={products}
            canManage={canManage}
            catalogReady={!catalogStatus.loading && !catalogStatus.error && !busy}
            onStockChange={item => setProducts(items => items.map(product => product.id === item.id ? displayProduct(item) : product))}
            onStockReload={() => setReload(value => value + 1)}
          />}

          {page === 'AI Insights' && <RestockInsights products={products} catalogStatus={catalogStatus} />}

          {canManage && page === 'Reports' && <ReportsWorkspace
            products={products}
            totalUnits={totalUnits}
            inventoryValue={inventoryValue}
            lowProducts={lowProducts}
            catalogReady={!catalogStatus.loading && !catalogStatus.error}
          />}
          {canManage && page === 'Settings' && <WorkspaceSettings
            theme={theme}
            onThemeChange={setTheme}
            defaultThreshold={defaultThreshold}
            onThresholdChange={setDefaultThreshold}
          />}

          <footer className="footer"><span>Smartstock <span className="footer-dot">·</span> Smart Inventory System</span><span>Local workspace</span></footer>
        </div>
      </main>

      {toast && <div className="toast" role="status"><span><Check size={17} /></span>{toast}</div>}

      {modal && <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setModal(false) }}><form className="product-modal" onSubmit={saveProduct}><div className="modal-head"><div><span className="section-kicker">PRODUCT CATALOG</span><h2>{editingId ? 'Edit product' : 'Add a new product'}</h2><p>Keep your inventory organized.</p></div><button type="button" className="icon-button" disabled={busy} onClick={() => setModal(false)} aria-label="Close"><X size={20} /></button></div><label>Product name<input required autoFocus placeholder="e.g. Wireless Keyboard" maxLength="70" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label><label>SKU<input required placeholder="e.g. P-107" value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} /></label><label>Category<select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{[...new Set(["Electronics", "Home & Living", "Accessories", "Clothing", "Other", form.category])].map(category => <option key={category}>{category}</option>)}</select></label><div className="form-grid"><label>Price ($)<input required type="number" min="0" step="0.01" placeholder="0.00" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} /></label><label>Stock quantity<input required type="number" min="0" step="1" placeholder="0" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} /></label></div><label>Low stock alert threshold<input required type="number" min="0" step="1" placeholder="10" value={form.threshold} onChange={e => setForm(f => ({ ...f, threshold: e.target.value }))} /></label><div className="product-image-field">
        <label>Product photo (optional)
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={selectProductImage} />
        </label>
        {form.image_data && <div className="product-image-preview">
          <img className="product-image" src={form.image_data} alt="Product photo preview" />
          <button type="button" className="secondary-btn" disabled={busy} onClick={() => {
            setForm(current => ({ ...current, image_data: null }))
            setFormError('')
          }}>Remove photo</button>
        </div>}
      </div>{formError && <p role="alert">{formError}</p>}<div className="modal-footer"><button type="button" className="secondary-btn" disabled={busy} onClick={() => setModal(false)}>Cancel</button><button type="submit" className="primary-btn" disabled={busy}><Check size={17} /> {editingId ? 'Save changes' : 'Add product'}</button></div></form></div>}
    </div>
  )
}
