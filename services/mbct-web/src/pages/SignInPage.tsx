import { useState } from 'react';
import { Button, Card, Field, Input, PersonRegular } from '../components/ui';

const ADMIN_USERNAME = 'admin';
const ADMIN_PASSWORD = 'Mbct@Admin2026!';
const SESSION_COOKIE = 'auth=local-admin; Path=/; Max-Age=86400';

export function SignInPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // Local development sign-in. In production, EasyAuth handles the sign-in
    // and assigns the roles.
    if (!username || !password) {
      setError('Please enter both username and password.');
      setLoading(false);
      return;
    }

    if (username.trim() !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
      setError('Invalid username or password.');
      setLoading(false);
      return;
    }

    document.cookie = SESSION_COOKIE;
    const redirectUri = new URLSearchParams(window.location.search).get('post_login_redirect_uri') || '/';
    window.location.href = redirectUri;
  };

  return (
    <div className="app-shell">
      <div className="auth-page">
        <Card className="auth-card" appearance="outline">
          <div className="auth-icon">
            <PersonRegular aria-hidden="true" />
          </div>
          <h2>Team Sign-In</h2>
          <p>Sign in as Administrator to access the MBCT Marine Biodiversity Platform.</p>
          {error && <p className="inline-error">{error}</p>}
          <form onSubmit={handleSignIn} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Field label="Username" required>
              <Input
                value={username}
                onChange={(_, data) => setUsername(data.value)}
                placeholder="Enter your username"
                disabled={loading}
              />
            </Field>

            <Field label="Password" required>
              <Input
                type="password"
                value={password}
                onChange={(_, data) => setPassword(data.value)}
                placeholder="Enter your password"
                disabled={loading}
              />
            </Field>

            <Button appearance="primary" size="large" type="submit" disabled={loading}>
              {loading ? 'Processing...' : 'Sign In'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
