import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { useToast } from '../context/ToastContext';

const EMPTY_FORM = {
  name: '',
  contact_person: '',
  email: '',
  phone: '',
  address: '',
  is_active: true,
};

export default function SuppliersPage() {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSuppliers(await api.suppliers.list());
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (supplier) => {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      contact_person: supplier.contact_person || '',
      email: supplier.email || '',
      phone: supplier.phone || '',
      address: supplier.address || '',
      is_active: supplier.is_active,
    });
    setFormError('');
    setModalOpen(true);
  };

  const update = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const payload = {
      name: form.name.trim(),
      contact_person: form.contact_person.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      address: form.address.trim() || null,
      is_active: form.is_active,
    };
    if (!payload.name) {
      setFormError('Supplier name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.suppliers.update(editing.id, payload);
        toast.success(`Supplier "${payload.name}" was updated.`);
      } else {
        await api.suppliers.create(payload);
        toast.success(`Supplier "${payload.name}" was created.`);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setFormError(err.message || 'Unable to save the supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await api.suppliers.remove(deleting.id);
      toast.success(`Supplier "${deleting.name}" was deleted.`);
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err.message || 'Unable to delete the supplier.');
      setDeleting(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <h2>Supplier directory</h2>
          <p>Keep contact details for the vendors that supply your products.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Icon name="plus" size={17} /> Add supplier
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
          <div className="table-loading">Loading suppliers…</div>
        ) : suppliers.length === 0 ? (
          <EmptyState
            icon={<Icon name="suppliers" size={26} />}
            title="No suppliers yet"
            message="Add the companies you purchase stock from so products can be linked to them."
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={16} /> Add supplier
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th className="align-right">Products</th>
                  <th>Status</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr key={supplier.id}>
                    <td>
                      <div className="cell-primary">{supplier.name}</div>
                      <div className="cell-secondary cell-wrap">{supplier.address || 'No address'}</div>
                    </td>
                    <td>
                      <div>{supplier.contact_person || <span className="text-muted">No contact person</span>}</div>
                      <div className="cell-secondary">
                        {supplier.email || 'No email'}
                        {supplier.phone ? ` · ${supplier.phone}` : ''}
                      </div>
                    </td>
                    <td className="align-right"><span className="count-pill">{supplier.product_count}</span></td>
                    <td>
                      <span className={`badge ${supplier.is_active ? 'badge-success' : 'badge-muted'}`}>
                        {supplier.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="align-right">
                      <div className="row-actions">
                        <button type="button" className="icon-button" onClick={() => openEdit(supplier)} aria-label={`Edit ${supplier.name}`} title="Edit supplier">
                          <Icon name="edit" size={16} />
                        </button>
                        <button type="button" className="icon-button icon-button-danger" onClick={() => setDeleting(supplier)} aria-label={`Delete ${supplier.name}`} title="Delete supplier">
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
          title={editing ? 'Edit supplier' : 'Add supplier'}
          subtitle="Contact details are optional except for the supplier name."
          onClose={saving ? () => {} : () => setModalOpen(false)}
          size="lg"
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
              <button type="submit" form="supplier-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create supplier'}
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
          <form id="supplier-form" onSubmit={handleSubmit} className="form-grid">
            <div className="field">
              <label htmlFor="supplier-name">Company name <span className="required">*</span></label>
              <input id="supplier-name" name="name" value={form.name} onChange={update} placeholder="e.g. Acme Components" maxLength={150} required autoFocus />
            </div>
            <div className="field">
              <label htmlFor="supplier-contact">Contact person</label>
              <input id="supplier-contact" name="contact_person" value={form.contact_person} onChange={update} placeholder="Full name" maxLength={150} />
            </div>
            <div className="field">
              <label htmlFor="supplier-email">Email</label>
              <input id="supplier-email" name="email" type="email" value={form.email} onChange={update} placeholder="sales@supplier.com" maxLength={255} />
            </div>
            <div className="field">
              <label htmlFor="supplier-phone">Phone</label>
              <input id="supplier-phone" name="phone" value={form.phone} onChange={update} placeholder="+1-555-0100" maxLength={40} />
            </div>
            <div className="field field-full">
              <label htmlFor="supplier-address">Address</label>
              <textarea id="supplier-address" name="address" rows="2" value={form.address} onChange={update} placeholder="Street, city, state" maxLength={500} />
            </div>
            <div className="field field-full">
              <label className="checkbox-inline">
                <input type="checkbox" name="is_active" checked={form.is_active} onChange={update} />
                <span>Supplier is active</span>
              </label>
            </div>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Delete supplier"
          message={`Delete supplier "${deleting.name}"? Suppliers referenced by products cannot be deleted; mark them inactive instead.`}
          confirmLabel="Delete supplier"
          loading={deletingBusy}
          onConfirm={handleDelete}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}
