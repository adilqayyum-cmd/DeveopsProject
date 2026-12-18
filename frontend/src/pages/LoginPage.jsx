import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Enter both your username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const profile = await login(username.trim(), password);
      toast.success(`Signed in as ${profile.full_name || profile.username}.`);
      const destination = location.state?.from?.pathname || '/';
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-brand">
          <div className="brand-mark brand-mark-light">
            <Icon name="products" size={24} />
          </div>
          <span>StockFlow</span>
        </div>
        <div className="login-hero-content">
          <span className="login-kicker">Inventory &amp; Warehouse Management</span>
          <h1>Know exactly what is in your warehouse, down to the last unit.</h1>
          <p>
            A cloud-ready three-tier platform for receiving, issuing and reporting stock with a
            complete audit trail and automated delivery pipeline.
          </p>
          <ul className="login-features">
            <li>
              <span className="login-feature-icon"><Icon name="stockIn" size={18} /></span>
              <div>
                <strong>Consistent stock movements</strong>
                <span>Stock-in and stock-out are atomic; inventory can never drop below zero.</span>
              </div>
            </li>
            <li>
              <span className="login-feature-icon"><Icon name="bell" size={18} /></span>
              <div>
                <strong>Low-stock visibility</strong>
                <span>Reorder alerts appear in real time as quantities cross their thresholds.</span>
              </div>
            </li>
            <li>
              <span className="login-feature-icon"><Icon name="reports" size={18} /></span>
              <div>
                <strong>Reports that answer questions</strong>
                <span>Valuation, category breakdown, movement trends and top-moving products.</span>
              </div>
            </li>
          </ul>
        </div>
        <div className="login-stack">
          <span>React + Nginx</span>
          <span>FastAPI</span>
          <span>PostgreSQL</span>
          <span>Docker + K3s</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-head">
            <span className="login-lock"><Icon name="lock" size={20} /></span>
            <h2>Administrator sign in</h2>
            <p>Use the administrator account configured for this environment.</p>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={17} />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="form-stack" noValidate>
            <div className="field">
              <label htmlFor="username">Username</label>
              <div className="input-with-icon">
                <Icon name="user" size={17} />
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="admin"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoFocus
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="input-with-icon">
                <Icon name="lock" size={17} />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={17} />
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in to StockFlow'}
            </button>
          </form>

          <p className="login-help">
            <Icon name="info" size={15} />
            <span>Credentials are defined by <code>ADMIN_USERNAME</code> and <code>ADMIN_PASSWORD</code> in the backend environment.</span>
          </p>
        </div>
        <p className="login-copyright">StockFlow Warehouse Management · DevOps University Project</p>
      </section>
    </div>
  );
}
