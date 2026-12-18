import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatCurrency, formatNumber } from '../utils/format';

const EMPTY_PAGE = { items: [], total: 0, page: 1, page_size: 10, pages: 0 };

function stockBadge(product) {
  if (!product.is_active) return <span className="badge badge-muted">Inactive</span>;
  if (product.is_out_of_stock) return <span className="badge badge-danger">Out of stock</span>;
  if (product.is_low_stock) return <span className="badge badge-warning">Low stock</span>;
  return <span className="badge badge-success">In stock</span>;
}

function ProductFormModal({ product, categories, suppliers, onClose, onSaved }) {
  const isEdit = Boolean(product?.id);
  const [form, setForm] = useState(() => ({
    sku: product?.sku || '',
    name: product?.name || '',
    description: product?.description || '',
    category_id: product?.category_id ? String(product.category_id) : categories[0] ? String(categories[0].id) : '',
    supplier_id: product?.supplier_id ? String(product.supplier_id) : '',
    unit: product?.unit || 'pcs',
    unit_price: product ? String(product.unit_price) : '',
    cost_price: product ? String(product.cost_price) : '',
    reorder_level: product ? String(product.reorder_level) : '10',
    warehouse_location: product?.warehouse_location || '',
  }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.category_id) {
      setError('Select a category for this product.');
      return;
    }
    const payload = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      description: form.description.trim() || null,
      category_id: Number(form.category_id),
      supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
      unit: form.unit.trim(),
      unit_price: form.unit_price === '' ? '0' : form.unit_price,
      cost_price: form.cost_price === '' ? '0' : form.cost_price,
      reorder_level: Number(form.reorder_level || 0),
      warehouse_location: form.warehouse_location.trim() || null,
    };
    setSaving(true);
    try {
      const result = isEdit
        ? await api.products.update(product.id, payload)
        : await api.products.create(payload);
      onSaved(result, isEdit);
    } catch (err) {
      setError(err.message || 'Unable to save the product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Edit product' : 'Add product'}
      subtitle={isEdit ? `Update details for ${product.sku}. Stock levels change only through stock movements.` : 'New products start with zero stock. Use Stock In to record the opening quantity.'}
      onClose={saving ? () => {} : onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="product-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'}
          </button>
        </>
      }
    >
      {error ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      ) : null}
      <form id="product-form" onSubmit={handleSubmit} className="form-grid">
        <div className="field">
          <label htmlFor="product-sku">SKU <span className="required">*</span></label>
          <input id="product-sku" name="sku" value={form.sku} onChange={update} placeholder="e.g. ELC-1005" maxLength={50} required />
          <small>Letters, numbers, dots, dashes and underscores. Stored in uppercase.</small>
        </div>
        <div className="field">
          <label htmlFor="product-name">Product name <span className="required">*</span></label>
          <input id="product-name" name="name" value={form.name} onChange={update} placeholder="e.g. Handheld Barcode Scanner" maxLength={150} required />
        </div>
        <div className="field">
          <label htmlFor="product-category">Category <span className="required">*</span></label>
          <select id="product-category" name="category_id" value={form.category_id} onChange={update} required>
            <option value="" disabled>Select a category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="product-supplier">Supplier</label>
          <select id="product-supplier" name="supplier_id" value={form.supplier_id} onChange={update}>
            <option value="">No supplier</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="product-unit">Unit of measure <span className="required">*</span></label>
          <input id="product-unit" name="unit" value={form.unit} onChange={update} placeholder="pcs, box, kg" maxLength={20} required />
        </div>
        <div className="field">
          <label htmlFor="product-location">Warehouse location</label>
          <input id="product-location" name="warehouse_location" value={form.warehouse_location} onChange={update} placeholder="e.g. A-01-03" maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="product-cost">Cost price (USD) <span className="required">*</span></label>
          <input id="product-cost" name="cost_price" type="number" min="0" step="0.01" value={form.cost_price} onChange={update} placeholder="0.00" required />
          <small>Weighted-average cost; updated automatically by Stock In.</small>
        </div>
        <div className="field">
          <label htmlFor="product-price">Selling price (USD) <span className="required">*</span></label>
          <input id="product-price" name="unit_price" type="number" min="0" step="0.01" value={form.unit_price} onChange={update} placeholder="0.00" required />
        </div>
        <div className="field">
          <label htmlFor="product-reorder">Reorder level <span className="required">*</span></label>
          <input id="product-reorder" name="reorder_level" type="number" min="0" step="1" value={form.reorder_level} onChange={update} required />
          <small>An alert is raised when stock on hand is at or below this quantity.</small>
        </div>
        <div className="field field-full">
          <label htmlFor="product-description">Description</label>
          <textarea id="product-description" name="description" rows="3" value={form.description} onChange={update} placeholder="Short description of the product" maxLength={2000} />
        </div>
      </form>
    </Modal>
  );
}

export default function ProductsPage() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [data, setData] = useState(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    q: '',
    category_id: '',
    supplier_id: '',
    status: 'active',
    low_stock: searchParams.get('low_stock') === '1',
    sort: 'name:asc',
    page: 1,
    page_size: 10,
  });
  const [formProduct, setFormProduct] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [reactivatingId, setReactivatingId] = useState(null);
  const debouncedQ = useDebouncedValue(filters.q, 350);

  useEffect(() => {
    if (searchParams.get('low_stock') === '1') {
      setFilters((current) => ({ ...current, low_stock: true, page: 1 }));
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.categories.list(), api.suppliers.list()])
      .then(([categoryList, supplierList]) => {
        if (cancelled) return;
        setCategories(categoryList);
        setSuppliers(supplierList);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to load categories and suppliers.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    const [sort_by, sort_order] = filters.sort.split(':');
    try {
      const result = await api.products.list({
        q: debouncedQ,
        category_id: filters.category_id,
        supplier_id: filters.supplier_id,
        low_stock: filters.low_stock ? true : undefined,
        is_active: filters.status === 'all' ? undefined : filters.status === 'active',
        include_inactive: filters.status === 'all' ? true : undefined,
        sort_by,
        sort_order,
        page: filters.page,
        page_size: filters.page_size,
      });
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [
    debouncedQ,
    filters.category_id,
    filters.supplier_id,
    filters.low_stock,
    filters.status,
    filters.sort,
    filters.page,
    filters.page_size,
  ]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const setFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };

  const clearFilters = () => {
    setFilters({
      q: '',
      category_id: '',
      supplier_id: '',
      status: 'active',
      low_stock: false,
      sort: 'name:asc',
      page: 1,
      page_size: 10,
    });
  };

  const openCreate = () => {
    setFormProduct(null);
    setFormOpen(true);
  };

  const openEdit = (product) => {
    setFormProduct(product);
    setFormOpen(true);
  };

  const handleSaved = (product, wasEdit) => {
    setFormOpen(false);
    setFormProduct(null);
    toast.success(wasEdit ? `${product.name} was updated.` : `${product.name} was created. Record opening stock with Stock In.`);
    window.dispatchEvent(new Event('stock:updated'));
    loadProducts();
  };

  const handleDeactivate = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await api.products.remove(deleting.id);
      toast.success(`${deleting.name} was deactivated. Its transaction history is preserved.`);
      setDeleting(null);
      window.dispatchEvent(new Event('stock:updated'));
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Unable to deactivate the product.');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleReactivate = async (product) => {
    setReactivatingId(product.id);
    try {
      await api.products.update(product.id, { is_active: true });
      toast.success(`${product.name} is active again.`);
      window.dispatchEvent(new Event('stock:updated'));
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Unable to reactivate the product.');
    } finally {
      setReactivatingId(null);
    }
  };

  const filtersActive =
    filters.q || filters.category_id || filters.supplier_id || filters.status !== 'active' || filters.low_stock;

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Product catalogue</h2>
          <p>Manage SKUs, pricing, reorder thresholds and warehouse locations.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={openCreate}
          disabled={categories.length === 0}
          title={categories.length === 0 ? 'Create a category first' : undefined}
        >
          <Icon name="plus" size={17} />
          Add product
        </button>
      </div>

      {categories.length === 0 ? (
        <div className="alert alert-info">
          <Icon name="info" size={17} />
          <span>
            Products need a category. <Link to="/categories" className="text-link">Create your first category</Link> to get started.
          </span>
        </div>
      ) : null}

      <section className="card">
        <div className="filter-bar">
          <div className="search-box">
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search by name, SKU or description…"
              value={filters.q}
              onChange={(event) => setFilter('q', event.target.value)}
              aria-label="Search products"
            />
          </div>
          <select value={filters.category_id} onChange={(event) => setFilter('category_id', event.target.value)} aria-label="Filter by category">
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
          <select value={filters.supplier_id} onChange={(event) => setFilter('supplier_id', event.target.value)} aria-label="Filter by supplier">
            <option value="">All suppliers</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
            ))}
          </select>
          <select value={filters.status} onChange={(event) => setFilter('status', event.target.value)} aria-label="Filter by status">
            <option value="active">Active products</option>
            <option value="inactive">Inactive products</option>
            <option value="all">All statuses</option>
          </select>
          <select value={filters.sort} onChange={(event) => setFilter('sort', event.target.value)} aria-label="Sort products">
            <option value="name:asc">Name A–Z</option>
            <option value="name:desc">Name Z–A</option>
            <option value="quantity_on_hand:asc">Stock: low to high</option>
            <option value="quantity_on_hand:desc">Stock: high to low</option>
            <option value="updated_at:desc">Recently updated</option>
          </select>
          <label className="checkbox-chip">
            <input
              type="checkbox"
              checked={filters.low_stock}
              onChange={(event) => setFilter('low_stock', event.target.checked)}
            />
            <span>Low stock only</span>
          </label>
          {filtersActive ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="alert alert-error alert-inline" role="alert">
            <Icon name="alert" size={17} />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <div className="table-loading">Loading products…</div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Icon name="products" size={26} />}
            title={filtersActive ? 'No products match these filters' : 'No products yet'}
            message={
              filtersActive
                ? 'Try a different search term or clear the filters.'
                : 'Add your first product, then receive stock to set its opening quantity.'
            }
            action={
              filtersActive ? (
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>
              ) : categories.length > 0 ? (
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <Icon name="plus" size={16} /> Add product
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="align-right">On hand</th>
                    <th>Status</th>
                    <th className="align-right">Cost</th>
                    <th className="align-right">Selling price</th>
                    <th className="align-right">Stock value</th>
                    <th className="align-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((product) => (
                    <tr key={product.id} className={!product.is_active ? 'row-muted' : ''}>
                      <td>
                        <div className="cell-primary">{product.name}</div>
                        <div className="cell-secondary">
                          <span className="mono">{product.sku}</span>
                          {product.warehouse_location ? ` · ${product.warehouse_location}` : ''}
                        </div>
                      </td>
                      <td>
                        <div>{product.category_name}</div>
                        <div className="cell-secondary">{product.supplier_name || 'No supplier'}</div>
                      </td>
                      <td className="align-right">
                        <div className="cell-strong">{formatNumber(product.quantity_on_hand)} {product.unit}</div>
                        <div className="cell-secondary">Reorder at {formatNumber(product.reorder_level)}</div>
                      </td>
                      <td>{stockBadge(product)}</td>
                      <td className="align-right">{formatCurrency(product.cost_price)}</td>
                      <td className="align-right">{formatCurrency(product.unit_price)}</td>
                      <td className="align-right cell-strong">{formatCurrency(product.stock_value)}</td>
                      <td className="align-right">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => openEdit(product)}
                            aria-label={`Edit ${product.name}`}
                            title="Edit product"
                          >
                            <Icon name="edit" size={16} />
                          </button>
                          {product.is_active ? (
                            <button
                              type="button"
                              className="icon-button icon-button-danger"
                              onClick={() => setDeleting(product)}
                              aria-label={`Deactivate ${product.name}`}
                              title="Deactivate product"
                            >
                              <Icon name="trash" size={16} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleReactivate(product)}
                              disabled={reactivatingId === product.id}
                            >
                              <Icon name="refresh" size={14} />
                              {reactivatingId === product.id ? 'Working…' : 'Reactivate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              pages={data.pages}
              total={data.total}
              pageSize={data.page_size}
              onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
            />
          </>
        )}
      </section>

      {formOpen ? (
        <ProductFormModal
          product={formProduct}
          categories={categories}
          suppliers={suppliers}
          onClose={() => setFormOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Deactivate product"
          message={`Deactivate "${deleting.name}" (${deleting.sku})? It will be hidden from stock operations, but its transaction history is kept and you can reactivate it later.`}
          confirmLabel="Deactivate product"
          loading={deletingBusy}
          onConfirm={handleDeactivate}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
