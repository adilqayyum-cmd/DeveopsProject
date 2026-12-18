import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDateTime, formatNumber } from '../utils/format';

const CONFIG = {
  in: {
    type: 'IN',
    title: 'Receive stock',
    eyebrow: 'Stock In',
    description: 'Record incoming inventory from suppliers or returns. Quantities and weighted-average cost update immediately.',
    submitLabel: 'Receive stock',
    successVerb: 'received',
    action: (payload) => api.stock.stockIn(payload),
    notes: [
      'Stock on hand increases by the received quantity.',
      'If you enter a unit cost, the product cost price becomes the weighted average of old and new stock.',
      'Every receipt creates an immutable transaction with your username and timestamp.',
    ],
  },
  out: {
    type: 'OUT',
    title: 'Issue stock',
    eyebrow: 'Stock Out',
    description: 'Record stock leaving the warehouse for orders, transfers or internal use. Inventory can never drop below zero.',
    submitLabel: 'Issue stock',
    successVerb: 'issued',
    action: (payload) => api.stock.stockOut(payload),
    notes: [
      'Stock on hand decreases by the issued quantity.',
      'The product row is locked during the update, so simultaneous requests cannot oversell.',
      'A request larger than the available quantity is rejected with HTTP 409 and nothing is changed.',
    ],
  },
};

export default function StockMovementPage({ mode }) {
  const config = CONFIG[mode];
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ product_id: '', quantity: '', unit_cost: '', reference_number: '', note: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [options, transactions] = await Promise.all([
        api.products.options(),
        api.transactions.list({ transaction_type: config.type, page: 1, page_size: 6 }),
      ]);
      setProducts(options);
      setRecent(transactions.items);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message || 'Unable to load stock data.');
    } finally {
      setLoading(false);
    }
  }, [config.type]);

  useEffect(() => {
    setResult(null);
    setError('');
    setForm({ product_id: '', quantity: '', unit_cost: '', reference_number: '', note: '' });
    setLoading(true);
    loadData();
  }, [loadData]);

  const selected = useMemo(
    () => products.find((product) => String(product.id) === String(form.product_id)) || null,
    [products, form.product_id],
  );

  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const quantityNumber = Number(form.quantity);
  const outTooLarge =
    mode === 'out' && selected && Number.isFinite(quantityNumber) && quantityNumber > selected.quantity_on_hand;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!selected) {
      setError('Select a product first.');
      return;
    }
    if (!Number.isInteger(quantityNumber) || quantityNumber <= 0) {
      setError('Quantity must be a positive whole number.');
      return;
    }
    if (outTooLarge) {
      setError(`Only ${formatNumber(selected.quantity_on_hand)} ${selected.unit} available for ${selected.sku}.`);
      return;
    }
    if (mode === 'in' && form.unit_cost !== '' && (Number.isNaN(Number(form.unit_cost)) || Number(form.unit_cost) < 0)) {
      setError('Unit cost must be zero or a positive number.');
      return;
    }

    const payload = {
      product_id: selected.id,
      quantity: quantityNumber,
      reference_number: form.reference_number.trim() || null,
      note: form.note.trim() || null,
    };
    if (mode === 'in' && form.unit_cost !== '') payload.unit_cost = form.unit_cost;

    setSubmitting(true);
    try {
      const transaction = await config.action(payload);
      setResult(transaction);
      toast.success(
        `${formatNumber(transaction.quantity)} ${selected.unit} of ${selected.name} ${config.successVerb}. New stock: ${formatNumber(transaction.new_quantity)}.`,
      );
      setForm((current) => ({ ...current, quantity: '', unit_cost: '', reference_number: '', note: '' }));
      window.dispatchEvent(new Event('stock:updated'));
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to record the stock movement.');
      toast.error(err.message || 'Unable to record the stock movement.');
      if (err.status === 409) await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const otherLink = mode === 'in' ? '/stock-out' : '/stock-in';

  const resetForm = () => {
    setForm({ product_id: '', quantity: '', unit_cost: '', reference_number: '', note: '' });
    setError('');
    setResult(null);
  };

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>{config.title}</h2>
          <p>{config.description}</p>
        </div>
        <Link to={otherLink} className="btn btn-secondary">
          <Icon name={mode === 'in' ? 'stockOut' : 'stockIn'} size={16} />
          Switch to {mode === 'in' ? 'Stock Out' : 'Stock In'}
        </Link>
      </div>

      {loadError ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{loadError}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>Retry</button>
        </div>
      ) : null}

      {result ? (
        <div className="success-panel" role="status">
          <span className="success-icon"><Icon name="check" size={22} /></span>
          <div className="success-content">
            <strong>
              {formatNumber(result.quantity)} {result.product_sku ? 'units' : ''} of {result.product_name} {config.successVerb}
            </strong>
            <span>
              Stock moved from {formatNumber(result.previous_quantity)} to {formatNumber(result.new_quantity)} ·{' '}
              {result.reference_number ? `Reference ${result.reference_number} · ` : ''}
              Transaction #{result.id}
            </span>
          </div>
          <button type="button" className="icon-button" onClick={() => setResult(null)} aria-label="Dismiss confirmation">
            <Icon name="close" size={17} />
          </button>
        </div>
      ) : null}

      <div className="stock-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h3>{config.eyebrow} details</h3>
              <p>Fields marked with * are required.</p>
            </div>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={17} />
              <span>{error}</span>
            </div>
          ) : null}

          {!loading && products.length === 0 ? (
            <EmptyState
              icon={<Icon name="products" size={26} />}
              title="No active products available"
              message="Create a product first, then return here to record stock movements."
              action={<Link to="/products" className="btn btn-primary">Go to products</Link>}
            />
          ) : (
            <form onSubmit={handleSubmit} className="form-stack">
              <div className="field">
                <label htmlFor="stock-product">Product <span className="required">*</span></label>
                <select id="stock-product" name="product_id" value={form.product_id} onChange={update} disabled={loading} required>
                  <option value="">{loading ? 'Loading products…' : 'Select a product'}</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.sku} — {product.name} ({formatNumber(product.quantity_on_hand)} {product.unit} on hand)
                    </option>
                  ))}
                </select>
              </div>

              {selected ? (
                <div className="product-snapshot">
                  <div>
                    <span>Available stock</span>
                    <strong className={selected.quantity_on_hand === 0 ? 'text-danger' : selected.is_low_stock ? 'text-warning' : ''}>
                      {formatNumber(selected.quantity_on_hand)} {selected.unit}
                    </strong>
                  </div>
                  <div>
                    <span>Reorder level</span>
                    <strong>{formatNumber(selected.reorder_level)} {selected.unit}</strong>
                  </div>
                  <div>
                    <span>Category</span>
                    <strong>{selected.category_name || '—'}</strong>
                  </div>
                </div>
              ) : null}

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="stock-quantity">Quantity <span className="required">*</span></label>
                  <input
                    id="stock-quantity"
                    name="quantity"
                    type="number"
                    min="1"
                    step="1"
                    value={form.quantity}
                    onChange={update}
                    placeholder="0"
                    required
                  />
                  {outTooLarge ? (
                    <small className="field-error">
                      Only {formatNumber(selected.quantity_on_hand)} {selected.unit} available.
                    </small>
                  ) : null}
                </div>

                {mode === 'in' ? (
                  <div className="field">
                    <label htmlFor="stock-unit-cost">Unit cost (USD)</label>
                    <input
                      id="stock-unit-cost"
                      name="unit_cost"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.unit_cost}
                      onChange={update}
                      placeholder="Optional"
                    />
                    <small>Leave empty to keep the current cost price.</small>
                  </div>
                ) : (
                  <div className="field">
                    <label>Stock after issue</label>
                    <div className="computed-value">
                      {selected && Number.isFinite(quantityNumber) && quantityNumber > 0 && !outTooLarge
                        ? `${formatNumber(selected.quantity_on_hand - quantityNumber)} ${selected.unit}`
                        : '—'}
                    </div>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="stock-reference">Reference number</label>
                  <input
                    id="stock-reference"
                    name="reference_number"
                    value={form.reference_number}
                    onChange={update}
                    placeholder={mode === 'in' ? 'e.g. PO-2026-014' : 'e.g. SO-2026-108'}
                    maxLength={80}
                  />
                </div>

                <div className="field field-full">
                  <label htmlFor="stock-note">Note</label>
                  <textarea
                    id="stock-note"
                    name="note"
                    rows="2"
                    value={form.note}
                    onChange={update}
                    placeholder={mode === 'in' ? 'Supplier delivery, batch, condition…' : 'Customer order, transfer, reason…'}
                    maxLength={500}
                  />
                </div>
              </div>

              <div className="form-actions">
                <button type="submit" className={`btn ${mode === 'in' ? 'btn-success' : 'btn-danger'}`} disabled={submitting || loading || products.length === 0}>
                  <Icon name={mode === 'in' ? 'stockIn' : 'stockOut'} size={17} />
                  {submitting ? 'Recording…' : config.submitLabel}
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetForm}>
                  Reset
                </button>
              </div>
            </form>
          )}
        </section>

        <div className="stock-side">
          <section className="card info-card">
            <h3>How {config.eyebrow.toLowerCase()} works</h3>
            <ul className="info-list">
              {config.notes.map((note) => (
                <li key={note}>
                  <Icon name="check" size={15} />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Recent {config.type === 'IN' ? 'receipts' : 'issues'}</h3>
                <p>Latest six {config.type === 'IN' ? 'stock-in' : 'stock-out'} transactions.</p>
              </div>
            </div>
            {loading ? (
              <div className="table-loading">Loading transactions…</div>
            ) : recent.length === 0 ? (
              <EmptyState
                icon={<Icon name="transactions" size={24} />}
                title={`No ${config.type === 'IN' ? 'receipts' : 'issues'} yet`}
                message="Recorded movements will appear here."
              />
            ) : (
              <ul className="mini-txn-list">
                {recent.map((txn) => (
                  <li key={txn.id}>
                    <div className="mini-txn-main">
                      <strong>{txn.product_name}</strong>
                      <span>
                        {formatNumber(txn.previous_quantity)} → {formatNumber(txn.new_quantity)} · {formatDateTime(txn.created_at)}
                      </span>
                    </div>
                    <div className="mini-txn-side">
                      <span className={`qty-change ${txn.transaction_type === 'IN' ? 'text-success' : 'text-danger'}`}>
                        {txn.transaction_type === 'IN' ? '+' : '−'}{formatNumber(txn.quantity)}
                      </span>
                      {txn.reference_number ? <span className="mini-ref">{txn.reference_number}</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
