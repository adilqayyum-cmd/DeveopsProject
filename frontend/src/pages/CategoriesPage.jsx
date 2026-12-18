import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/format';

export default function CategoriesPage() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', description: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCategories(await api.categories.list());
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '' });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (category) => {
    setEditing(category);
    setForm({ name: category.name, description: category.description || '' });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const payload = { name: form.name.trim(), description: form.description.trim() || null };
    if (!payload.name) {
      setFormError('Category name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.categories.update(editing.id, payload);
        toast.success(`Category "${payload.name}" was updated.`);
      } else {
        await api.categories.create(payload);
        toast.success(`Category "${payload.name}" was created.`);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setFormError(err.message || 'Unable to save the category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await api.categories.remove(deleting.id);
      toast.success(`Category "${deleting.name}" was deleted.`);
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err.message || 'Unable to delete the category.');
      setDeleting(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Product categories</h2>
          <p>Group products into logical categories for filtering and reporting.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Icon name="plus" size={17} /> Add category
        </button>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{error}</span>
        </div>
      ) : null}

      <section className="card">
        {loading ? (
          <div className="table-loading">Loading categories…</div>
        ) : categories.length === 0 ? (
          <EmptyState
            icon={<Icon name="categories" size={26} />}
            title="No categories yet"
            message="Create categories such as Electronics, Furniture or Office Supplies before adding products."
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={16} /> Add category
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                  <th className="align-right">Products</th>
                  <th>Created</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td>
                      <div className="cell-primary">{category.name}</div>
                      <div className="cell-secondary">ID #{category.id}</div>
                    </td>
                    <td className="cell-wrap">{category.description || <span className="text-muted">No description</span>}</td>
                    <td className="align-right">
                      <span className="count-pill">{category.product_count}</span>
                    </td>
                    <td className="cell-secondary">{formatDate(category.created_at)}</td>
                    <td className="align-right">
                      <div className="row-actions">
                        <button type="button" className="icon-button" onClick={() => openEdit(category)} aria-label={`Edit ${category.name}`} title="Edit category">
                          <Icon name="edit" size={16} />
                        </button>
                        <button type="button" className="icon-button icon-button-danger" onClick={() => setDeleting(category)} aria-label={`Delete ${category.name}`} title="Delete category">
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen ? (
        <Modal
          title={editing ? 'Edit category' : 'Add category'}
          subtitle={editing ? 'Update the category name or description.' : 'Create a category to organize your products.'}
          onClose={saving ? () => {} : () => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
              <button type="submit" form="category-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
              </button>
            </>
          }
        >
          {formError ? (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={17} />
              <span>{formError}</span>
            </div>
          ) : null}
          <form id="category-form" onSubmit={handleSubmit} className="form-stack">
            <div className="field">
              <label htmlFor="category-name">Name <span className="required">*</span></label>
              <input
                id="category-name"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="e.g. Networking"
                maxLength={100}
                required
                autoFocus
              />
            </div>
            <div className="field">
              <label htmlFor="category-description">Description</label>
              <textarea
                id="category-description"
                rows="3"
                value={form.description}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                placeholder="What belongs in this category?"
                maxLength={500}
              />
            </div>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Delete category"
          message={`Delete category "${deleting.name}"? Categories that still have products cannot be deleted.`}
          confirmLabel="Delete category"
          loading={deletingBusy}
          onConfirm={handleDelete}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
