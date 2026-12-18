import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Icon from './Icon';
import LowStockBell from './LowStockBell';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true, title: 'Dashboard' },
  { to: '/products', label: 'Products', icon: 'products', title: 'Products' },
  { to: '/categories', label: 'Categories', icon: 'categories', title: 'Categories' },
  { to: '/suppliers', label: 'Suppliers', icon: 'suppliers', title: 'Suppliers' },
  { to: '/stock-in', label: 'Stock In', icon: 'stockIn', title: 'Stock In' },
  { to: '/stock-out', label: 'Stock Out', icon: 'stockOut', title: 'Stock Out' },
  { to: '/transactions', label: 'Transactions', icon: 'transactions', title: 'Transaction History' },
  { to: '/reports', label: 'Reports', icon: 'reports', title: 'Inventory Reports' },
];

const SECTION_LABELS = {
  inventory: 'Inventory',
  operations: 'Operations',
  insights: 'Insights',
};

function navGroups() {
  return [
    { key: 'inventory', items: NAV_ITEMS.slice(0, 4) },
    { key: 'operations', items: NAV_ITEMS.slice(4, 7) },
    { key: 'insights', items: NAV_ITEMS.slice(7) },
  ];
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const activeItem =
    NAV_ITEMS.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to))) ||
    NAV_ITEMS[0];

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.full_name || user?.username || 'A')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="app-shell">
      {sidebarOpen ? (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Icon name="products" size={22} />
          </div>
          <div>
            <div className="brand-name">StockFlow</div>
            <div className="brand-sub">Warehouse Management</div>
          </div>
        </div>

        <nav className="nav" aria-label="Main navigation">
          {navGroups().map((group) => (
            <div className="nav-group" key={group.key}>
              <div className="nav-group-label">{SECTION_LABELS[group.key]}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="avatar">{initials}</div>
            <div className="sidebar-user-info">
              <strong>{user?.full_name || user?.username}</strong>
              <span>{user?.role || 'admin'}</span>
            </div>
          </div>
          <button type="button" className="sidebar-logout" onClick={handleLogout}>
            <Icon name="logout" size={17} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Icon name="menu" size={21} />
            </button>
            <div>
              <div className="topbar-eyebrow">Warehouse operations</div>
              <h1 className="topbar-title">{activeItem.title}</h1>
            </div>
          </div>
          <div className="topbar-right">
            <LowStockBell />
            <div className="topbar-divider" />
            <div className="topbar-user">
              <div className="avatar avatar-sm">{initials}</div>
              <span className="topbar-username">{user?.username}</span>
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
