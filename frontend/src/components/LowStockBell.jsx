import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import Icon from './Icon';

export default function LowStockBell() {
  const [count, setCount] = useState(0);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const summary = await api.dashboard.summary();
      setCount(summary.low_stock_count || 0);
      setItems(summary.low_stock_items || []);
    } catch {
      // Notification polling should never interrupt the page.
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 60000);
    const onStockUpdated = () => load();
    window.addEventListener('stock:updated', onStockUpdated);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('stock:updated', onStockUpdated);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  return (
    <div className="bell-wrapper" ref={containerRef}>
      <button
        type="button"
        className={`icon-button bell-button ${count > 0 ? 'has-alerts' : ''}`}
        onClick={toggle}
        aria-label={`Low-stock notifications: ${count}`}
        aria-expanded={open}
      >
        <Icon name="bell" size={20} />
        {count > 0 ? <span className="bell-badge">{count > 99 ? '99+' : count}</span> : null}
      </button>
      {open ? (
        <div className="bell-popover" role="dialog" aria-label="Low-stock notifications">
          <div className="bell-header">
            <div>
              <strong>Low-stock alerts</strong>
              <span>{count === 0 ? 'All levels healthy' : `${count} product${count === 1 ? '' : 's'} need attention`}</span>
            </div>
          </div>
          <div className="bell-body">
            {loading ? (
              <p className="bell-empty">Checking stock levels…</p>
            ) : items.length === 0 ? (
              <p className="bell-empty">Every active product is above its reorder level.</p>
            ) : (
              <ul className="bell-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <div className="bell-item-main">
                      <span className="bell-item-name">{item.name}</span>
                      <span className="bell-item-sku">{item.sku}</span>
                    </div>
                    <span className={`badge ${item.quantity_on_hand === 0 ? 'badge-danger' : 'badge-warning'}`}>
                      {item.quantity_on_hand} / {item.reorder_level} {item.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link to="/products?low_stock=1" className="bell-footer" onClick={() => setOpen(false)}>
            View all low-stock products
            <Icon name="chevronRight" size={15} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}
