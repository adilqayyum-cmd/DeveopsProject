import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import StatCard from '../components/StatCard';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatNumber, formatShortDate } from '../utils/format';

export default function ReportsPage() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (periodDays, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      setData(await api.reports.overview(periodDays));
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load the inventory report.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['StockFlow Inventory Report'],
      ['Generated at', data.generated_at],
      ['Period (days)', data.days],
      [],
      ['Metric', 'Value'],
      ['Total units on hand', data.total_units],
      ['Inventory value at cost (USD)', data.inventory_value_cost.toFixed(2)],
      ['Inventory value at retail (USD)', data.inventory_value_retail.toFixed(2)],
      ['Low-stock products', data.low_stock_count],
      ['Out-of-stock products', data.out_of_stock_count],
      ['Stock received in period', data.period_stock_in],
      ['Stock issued in period', data.period_stock_out],
      [],
      ['Category', 'Active products', 'Units', 'Value at cost (USD)', 'Value at retail (USD)'],
      ...data.category_breakdown.map((row) => [
        row.category_name,
        row.product_count,
        row.units,
        row.stock_value_cost.toFixed(2),
        row.stock_value_retail.toFixed(2),
      ]),
      [],
      ['Top moving products', 'SKU', 'Stock in', 'Stock out', 'Total moved'],
      ...data.top_moving_products.map((row) => [row.name, row.sku, row.stock_in, row.stock_out, row.total_moved]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stockflow-inventory-report-${data.days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success('Inventory report exported as CSV.');
  };

  const maxMovement = data
    ? Math.max(1, ...data.movement_series.flatMap((point) => [point.stock_in, point.stock_out]))
    : 1;
  const tickEvery = data ? Math.max(1, Math.ceil(data.movement_series.length / 8)) : 1;
  const totalCost = data ? data.category_breakdown.reduce((sum, row) => sum + row.stock_value_cost, 0) : 0;
  const maxTopMoved = data?.top_moving_products?.length
    ? Math.max(1, ...data.top_moving_products.map((item) => item.total_moved))
    : 1;

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Inventory reports</h2>
          <p>Valuation, stock movement trends and reorder exposure for the selected period.</p>
        </div>
        <div className="heading-actions">
          <div className="select-inline">
            <label htmlFor="report-days">Period</label>
            <select id="report-days" value={days} onChange={(event) => setDays(Number(event.target.value))}>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => load(days, true)} disabled={refreshing || loading}>
            <Icon name="refresh" size={16} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-primary" onClick={exportCsv} disabled={!data || loading}>
            <Icon name="download" size={16} /> Export CSV
          </button>
        </div>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(days)}>Retry</button>
        </div>
      ) : null}

      <div className="stats-grid">
        <StatCard
          label="Inventory value at cost"
          value={data ? formatCurrency(data.inventory_value_cost) : '—'}
          hint={data ? `${formatNumber(data.total_units)} units on hand` : ' '}
          icon="trendUp"
          tone="teal"
          loading={loading}
        />
        <StatCard
          label="Inventory value at retail"
          value={data ? formatCurrency(data.inventory_value_retail) : '—'}
          hint={data ? `Potential margin ${formatCurrency(data.inventory_value_retail - data.inventory_value_cost)}` : ' '}
          icon="reports"
          tone="indigo"
          loading={loading}
        />
        <StatCard
          label={`Received (${days} days)`}
          value={data ? `${formatNumber(data.period_stock_in)} units` : '—'}
          hint="Total stock-in quantity"
          icon="stockIn"
          tone="blue"
          loading={loading}
        />
        <StatCard
          label={`Issued (${days} days)`}
          value={data ? `${formatNumber(data.period_stock_out)} units` : '—'}
          hint="Total stock-out quantity"
          icon="stockOut"
          tone="amber"
          loading={loading}
        />
      </div>

      <div className="dashboard-grid report-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Stock movement trend</h3>
              <p>Daily quantities received and issued over the last {days} days.</p>
            </div>
            <div className="chart-legend">
              <span><i className="legend-dot legend-in" /> Stock In</span>
              <span><i className="legend-dot legend-out" /> Stock Out</span>
            </div>
          </div>
          {loading || !data ? (
            <div className="chart-skeleton" />
          ) : data.period_stock_in === 0 && data.period_stock_out === 0 ? (
            <EmptyState
              icon={<Icon name="reports" size={24} />}
              title="No stock movements in this period"
              message="Receive or issue stock to populate the movement trend."
            />
          ) : (
            <div className="chart">
              <div className="chart-y-axis" aria-hidden="true">
                <span>{formatNumber(maxMovement)}</span>
                <span>{formatNumber(Math.round(maxMovement / 2))}</span>
                <span>0</span>
              </div>
              <div className="chart-plot">
                <div className="chart-gridlines" aria-hidden="true"><span /><span /><span /></div>
                <div className="chart-bars" role="img" aria-label={`Daily stock in and stock out for the last ${days} days`}>
                  {data.movement_series.map((point, index) => (
                    <div
                      className="chart-day"
                      key={point.date}
                      title={`${formatShortDate(point.date)} — In: ${formatNumber(point.stock_in)}, Out: ${formatNumber(point.stock_out)}`}
                    >
                      <div className="bar-pair">
                        <div className="bar bar-in" style={{ height: `${(point.stock_in / maxMovement) * 100}%` }} />
                        <div className="bar bar-out" style={{ height: `${(point.stock_out / maxMovement) * 100}%` }} />
                      </div>
                      <span className="chart-tick">
                        {index % tickEvery === 0 || index === data.movement_series.length - 1
                          ? formatShortDate(point.date)
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Valuation by category</h3>
              <p>Share of inventory value at cost across active products.</p>
            </div>
          </div>
          {loading || !data ? (
            <div className="table-loading">Loading report…</div>
          ) : data.category_breakdown.length === 0 ? (
            <EmptyState icon={<Icon name="categories" size={24} />} title="No categories to report" message="Add categories and products to see valuation." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="align-right">Products</th>
                    <th className="align-right">Units</th>
                    <th className="align-right">Value at cost</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data.category_breakdown.map((row) => {
                    const share = totalCost > 0 ? (row.stock_value_cost / totalCost) * 100 : 0;
                    return (
                      <tr key={row.category_id}>
                        <td className="cell-primary">{row.category_name}</td>
                        <td className="align-right">{formatNumber(row.product_count)}</td>
                        <td className="align-right">{formatNumber(row.units)}</td>
                        <td className="align-right cell-strong">{formatCurrency(row.stock_value_cost)}</td>
                        <td>
                          <div className="share-cell">
                            <div className="share-track"><div className="share-fill" style={{ width: `${share}%` }} /></div>
                            <span>{share.toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-grid report-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Top moving products</h3>
              <p>Highest combined stock-in and stock-out quantities in the period.</p>
            </div>
          </div>
          {loading || !data ? (
            <div className="table-loading">Loading report…</div>
          ) : data.top_moving_products.length === 0 ? (
            <EmptyState icon={<Icon name="products" size={24} />} title="No movement to rank" message="Stock movements in the selected period will be ranked here." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Product</th>
                    <th className="align-right">In</th>
                    <th className="align-right">Out</th>
                    <th>Total moved</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_moving_products.map((item, index) => (
                    <tr key={item.product_id}>
                      <td><span className="rank-pill">{index + 1}</span></td>
                      <td>
                        <div className="cell-primary">{item.name}</div>
                        <div className="cell-secondary mono">{item.sku}</div>
                      </td>
                      <td className="align-right text-success cell-strong">+{formatNumber(item.stock_in)}</td>
                      <td className="align-right text-danger cell-strong">−{formatNumber(item.stock_out)}</td>
                      <td>
                        <div className="share-cell">
                          <div className="share-track"><div className="share-fill share-fill-alt" style={{ width: `${(item.total_moved / maxTopMoved) * 100}%` }} /></div>
                          <span>{formatNumber(item.total_moved)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Low-stock exposure</h3>
              <p>
                {data
                  ? `${formatNumber(data.low_stock_count)} low-stock item${data.low_stock_count === 1 ? '' : 's'}, ${formatNumber(data.out_of_stock_count)} out of stock.`
                  : 'Active products at or below their reorder level.'}
              </p>
            </div>
            <Link to="/products?low_stock=1" className="text-link">
              Manage <Icon name="chevronRight" size={15} />
            </Link>
          </div>
          {loading || !data ? (
            <div className="table-loading">Loading report…</div>
          ) : data.low_stock_items.length === 0 ? (
            <EmptyState icon={<Icon name="check" size={24} />} title="No low-stock products" message="All active products are above their reorder levels." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="align-right">On hand</th>
                    <th className="align-right">Reorder at</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.low_stock_items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="cell-primary">{item.name}</div>
                        <div className="cell-secondary mono">{item.sku}</div>
                      </td>
                      <td className="align-right cell-strong">{formatNumber(item.quantity_on_hand)} {item.unit}</td>
                      <td className="align-right">{formatNumber(item.reorder_level)}</td>
                      <td>
                        <span className={`badge ${item.quantity_on_hand === 0 ? 'badge-danger' : 'badge-warning'}`}>
                          {item.quantity_on_hand === 0 ? 'Out of stock' : 'Low stock'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
