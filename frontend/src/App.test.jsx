import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { TOKEN_KEY } from './api/client';

const admin = {
  id: 1,
  username: 'admin',
  email: 'admin@example.com',
  full_name: 'Warehouse Administrator',
  role: 'admin',
  is_active: true,
  created_at: '2026-12-16T10:00:00Z',
};

const summary = {
  total_products: 2,
  active_products: 2,
  total_categories: 1,
  total_suppliers: 1,
  total_units: 20,
  inventory_value_cost: 1000,
  inventory_value_retail: 1500,
  low_stock_count: 1,
  out_of_stock_count: 0,
  today_stock_in: 20,
  today_stock_out: 0,
  low_stock_items: [
    {
      id: 1,
      sku: 'ELC-001',
      name: 'Barcode Scanner',
      unit: 'pcs',
      quantity_on_hand: 4,
      reorder_level: 10,
      warehouse_location: 'A-01-01',
    },
  ],
  recent_transactions: [],
};

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

describe('App login flow', () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = vi.fn(async (url, options = {}) => {
      const path = String(url);
      if (path.endsWith('/api/v1/auth/login')) {
        return jsonResponse({ access_token: 'test-token', token_type: 'bearer', user: admin });
      }
      if (path.endsWith('/api/v1/auth/me')) return jsonResponse(admin);
      if (path.endsWith('/api/v1/dashboard/summary')) return jsonResponse(summary);
      return jsonResponse({ detail: `Unexpected request: ${path} ${options.method || 'GET'}` }, 404);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('signs in and renders the inventory dashboard', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Administrator sign in' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'ChangeMe123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to StockFlow' }));

    expect(await screen.findByRole('heading', { name: 'Inventory overview' })).toBeInTheDocument();
    expect(screen.getByText('Barcode Scanner')).toBeInTheDocument();
    expect(screen.getByText('$1,000.00')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('test-token');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/auth/login'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('shows the API error when login fails', async () => {
    global.fetch = vi.fn(async () => jsonResponse({ detail: 'Incorrect username or password.' }, 401));

    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to StockFlow' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect username or password.');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});
