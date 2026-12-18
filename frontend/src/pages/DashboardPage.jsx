import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import StatCard from '../components/StatCard';
import { formatCurrency, formatDateTime, formatNumber } from '../utils/format';

function TransactionTypeBadge({ type }) {
  return (
    <span className={`badge ${type === 'IN' ? 'badge-success' : 'badge-danger'}`}>
      {type === 'IN' ? 'Stock In' : 'Stock Out'}
    </span>
  );
}

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const data = await api.dashboard.summary();
      setSummary(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load the dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onStockUpdated = () => load();
    window.addEventListener('stock:updated', onStockUpdated);
    return () => window.removeEventListener('stock:updated', onStockUpdated);
  }, [load]);

  if (error && !summary) {
    return (
      <div className="alert alert-error" role="alert">
        <Icon name="alert" size={18} />
        <span>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => load()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Inventory overview</h2>
          <p>Live snapshot of stock levels, valuation and recent warehouse activity.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => load(true)} disabled={refreshing}>
          <Icon name="refresh" size={16} className={refreshing ? 'spin' : ''} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="stats-grid">
        <StatCard
          label="Active products"
          value={summary ? formatNumber(summary.active_products) : '—'}
          hint={summary ? `${formatNumber(summary.total_products)} total including inactive` : ' '}
          icon="products"
          tone="indigo"
          loading={loading}
        />
        <StatCard
          label="Inventory value (cost)"
          value={summary ? formatCurrency(summary.inventory_value_cost) : '—'}
          hint={summary ? `${formatCurrency(summary.inventory_value_retail)} at retail price` : ' '}
          icon="trendUp"
          tone="teal"
          loading={loading}
        />
        <StatCard
          label="Units on hand"
          value={summary ? formatNumber(summary.total_units) : '—'}
          hint={summary ? `${formatNumber(summary.total_categories)} categories · ${formatNumber(summary.total_suppliers)} suppliers` : ' '}
          icon="products"
          tone="blue"
          loading={loading}
        />
        <StatCard
          label="Low-stock alerts"
          value={summary ? formatNumber(summary.low_stock_count) : '—'}
          hint={summary ? `${formatNumber(summary.out_of_stock_count)} out of stock` : ' '}
          icon="alert"
          tone={summary && summary.low_stock_count > 0 ? 'amber' : 'default'}
          loading={loading}
        />
      </div>

      <div className="movement-strip">
        <div className="movement-item">
          <span className="movement-icon movement-in"><Icon name="stockIn" size={20} /></span>
          <div>
            <span className="movement-label">Stock received today</span>
            <strong>{summary ? `${formatNumber(summary.today_stock_in)} units` : '—'}</strong>
          </div>
        </div>
        <div className="movement-divider" />
        <div className="movement-item">
          <span className="movement-icon movement-out"><Icon name="stockOut" size={20} /></span>
          <div>
            <span className="movement-label">Stock issued today</span>
            <strong>{summary ? `${formatNumber(summary.today_stock_out)} units` : '—'}</strong>
          </div>
        </div>
        <div className="movement-divider" />
        <div className="movement-item movement-actions">
          <Link to="/stock-in" className="btn btn-secondary btn-sm">
            <Icon name="stockIn" size={15} /> Receive stock
          </Link>
          <Link to="/stock-out" className="btn btn-secondary btn-sm">
            <Icon name="stockOut" size={15} /> Issue stock
          </Link>
        </div>
      </div>

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Low-stock products</h3>
              <p>Active items at or below their reorder level.</p>
            </div>
            <Link to="/products?low_stock=1" className="text-link">
              View all <Icon name="chevronRight" size={15} />
            </Link>
          </div>
          {loading ? (
            <div className="table-loading">Loading stock levels…</div>
          ) : summary?.low_stock_items?.length ? (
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
                  {summary.low_stock_items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="cell-primary">{item.name}</div>
                        <div className="cell-secondary">{item.sku} · {item.warehouse_location || 'No location'}</div>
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
          ) : (
            <EmptyState
              icon={<Icon name="check" size={24} />}
              title="Stock levels are healthy"
              message="No active product is at or below its reorder level."
            />
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Recent transactions</h3>
              <p>Latest stock movements across the warehouse.</p>
            </div>
            <Link to="/transactions" className="text-link">
              View all <Icon name="chevronRight" size={15} />
            </Link>
          </div>
          {loading ? (
            <div className="table-loading">Loading transactions…</div>
          ) : summary?.recent_transactions?.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Product</th>
                    <th className="align-right">Qty</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.recent_transactions.map((txn) => (
                    <tr key={txn.id}>
                      <td><TransactionTypeBadge type={txn.transaction_type} /></td>
                      <td>
                        <div className="cell-primary">{txn.product_name}</div>
                        <div className="cell-secondary">{txn.product_sku}</div>
                      </td>
                      <td className="align-right cell-strong">
                        <span className={txn.transaction_type === 'IN' ? 'text-success' : 'text-danger'}>
                          {txn.transaction_type === 'IN' ? '+' : '−'}{formatNumber(txn.quantity)}
                        </span>
                      </td>
                      <td className="cell-secondary">{formatDateTime(txn.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<Icon name="transactions" size={24} />}
              title="No stock movements yet"
              message="Receive or issue stock to see transactions here."
            />
          )}
        </section>
      </div>
    </div>
  );
}
