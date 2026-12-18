import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import Pagination from '../components/Pagination';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatDateTime, formatNumber } from '../utils/format';

const EMPTY_FILTERS = { type: '', product_id: '', q: '', date_from: '', date_to: '' };
const EMPTY_PAGE = { items: [], total: 0, page: 1, page_size: 15, pages: 0 };

export default function TransactionsPage() {
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const debouncedQ = useDebouncedValue(filters.q, 350);

  useEffect(() => {
    api.products
      .options()
      .then(setProducts)
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.transactions.list({
        transaction_type: filters.type,
        product_id: filters.product_id,
        q: debouncedQ,
        date_from: filters.date_from,
        date_to: filters.date_to,
        page,
        page_size: 15,
      });
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load transactions.');
    } finally {
      setLoading(false);
    }
  }, [filters.type, filters.product_id, filters.date_from, filters.date_to, debouncedQ, page]);

  useEffect(() => {
    load();
    const onStockUpdated = () => load();
    window.addEventListener('stock:updated', onStockUpdated);
    return () => window.removeEventListener('stock:updated', onStockUpdated);
  }, [load]);

  const setFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const reset = () => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const filtersActive = Object.values(filters).some(Boolean);

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Inventory transaction history</h2>
          <p>Every stock movement is recorded permanently with quantity, user, reference and timestamp.</p>
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="search-box">
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search reference, note, product or SKU…"
              value={filters.q}
              onChange={(event) => setFilter('q', event.target.value)}
              aria-label="Search transactions"
            />
          </div>
          <select value={filters.type} onChange={(event) => setFilter('type', event.target.value)} aria-label="Filter by transaction type">
            <option value="">All movements</option>
            <option value="IN">Stock In</option>
            <option value="OUT">Stock Out</option>
          </select>
          <select value={filters.product_id} onChange={(event) => setFilter('product_id', event.target.value)} aria-label="Filter by product">
            <option value="">All products</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>
            ))}
          </select>
          <div className="date-filter">
            <label htmlFor="txn-from">From</label>
            <input id="txn-from" type="date" value={filters.date_from} onChange={(event) => setFilter('date_from', event.target.value)} />
          </div>
          <div className="date-filter">
            <label htmlFor="txn-to">To</label>
            <input id="txn-to" type="date" value={filters.date_to} onChange={(event) => setFilter('date_to', event.target.value)} />
          </div>
          {filtersActive ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Clear filters</button>
          ) : null}
        </div>

        {error ? (
          <div className="alert alert-error alert-inline" role="alert">
            <Icon name="alert" size={17} />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <div className="table-loading">Loading transactions…</div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Icon name="transactions" size={26} />}
            title={filtersActive ? 'No transactions match these filters' : 'No transactions yet'}
            message={
              filtersActive
                ? 'Try widening the date range or clearing the filters.'
                : 'Stock-in and stock-out operations will appear here as soon as they are recorded.'
            }
            action={filtersActive ? <button type="button" className="btn btn-secondary" onClick={reset}>Clear filters</button> : null}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date &amp; time</th>
                    <th>Type</th>
                    <th>Product</th>
                    <th className="align-right">Quantity</th>
                    <th>Stock change</th>
                    <th>Reference</th>
                    <th>Recorded by</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((txn) => (
                    <tr key={txn.id}>
                      <td className="cell-nowrap">{formatDateTime(txn.created_at)}</td>
                      <td>
                        <span className={`badge ${txn.transaction_type === 'IN' ? 'badge-success' : 'badge-danger'}`}>
                          {txn.transaction_type === 'IN' ? 'Stock In' : 'Stock Out'}
                        </span>
                      </td>
                      <td>
                        <div className="cell-primary">{txn.product_name}</div>
                        <div className="cell-secondary mono">{txn.product_sku}</div>
                      </td>
                      <td className="align-right cell-strong">
                        <span className={txn.transaction_type === 'IN' ? 'text-success' : 'text-danger'}>
                          {txn.transaction_type === 'IN' ? '+' : '−'}{formatNumber(txn.quantity)}
                        </span>
                      </td>
                      <td className="cell-nowrap">
                        {formatNumber(txn.previous_quantity)} <span className="text-muted">→</span> <strong>{formatNumber(txn.new_quantity)}</strong>
                      </td>
                      <td>{txn.reference_number || <span className="text-muted">—</span>}</td>
                      <td>{txn.created_by_username || 'system'}</td>
                      <td className="cell-wrap cell-secondary">{txn.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.page_size} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
