import { useState } from 'react';
import { Button, Card, Field, Input, PersonRegular } from '../components/ui';

type AuthMode = 'signin' | 'signup';

export function SignInPage() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // Mock authentication for local development
    if (username && password) {
      // In production, this would call an actual auth endpoint
      // For local dev, we just set a cookie and redirect
      document.cookie = 'auth=local; Path=/; Max-Age=86400';
      const redirectUri = new URLSearchParams(window.location.search).get('post_login_redirect_uri') || '/admin/media';
      window.location.href = redirectUri;
    } else {
      setError('Please enter both username and password.');
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // Mock registration for local development
    if (!username || !email || !password) {
      setError('Please fill in all fields.');
      setLoading(false);
      return;
    }

    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      setLoading(false);
      return;
    }

    // In production, this would call an actual signup endpoint
    // For local dev, we set the cookie and redirect
    document.cookie = 'auth=local; Path=/; Max-Age=86400';
    const redirectUri = new URLSearchParams(window.location.search).get('post_login_redirect_uri') || '/admin/media';
    window.location.href = redirectUri;
  };

  const isSignin = mode === 'signin';

  return (
    <div className="app-shell">
      <div className="auth-page">
        <Card className="auth-card" appearance="outline">
          <div className="auth-icon">
            <PersonRegular aria-hidden="true" />
          </div>
          <h2>{isSignin ? 'Team Sign-In' : 'Create Team Account'}</h2>
          <p>
            {isSignin
              ? 'Sign in to access the MBCT Marine Biodiversity Platform.'
              : 'Join the MBCT Marine Biodiversity Platform.'}
          </p>
          {error && <p className="inline-error">{error}</p>}
          <form onSubmit={isSignin ? handleSignIn : handleSignUp} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Field label="Username" required>
              <Input
                value={username}
                onChange={(_, data) => setUsername(data.value)}
                placeholder="Enter your username"
                disabled={loading}
              />
            </Field>

            {!isSignin && (
              <Field label="Email Address" required>
                <Input
                  type="email"
                  value={email}
                  onChange={(_, data) => setEmail(data.value)}
                  placeholder="Enter your email"
                  disabled={loading}
                />
              </Field>
            )}

            <Field label="Password" required>
              <Input
                type="password"
                value={password}
                onChange={(_, data) => setPassword(data.value)}
                placeholder="Enter your password"
                disabled={loading}
              />
            </Field>

            {!isSignin && (
              <Field label="Confirm Password" required>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(_, data) => setConfirmPassword(data.value)}
                  placeholder="Confirm your password"
                  disabled={loading}
                />
              </Field>
            )}

            <Button appearance="primary" size="large" type="submit" disabled={loading}>
              {loading ? 'Processing...' : isSignin ? 'Sign In' : 'Create Account'}
            </Button>

            <p className="auth-toggle" style={{ margin: 0, textAlign: 'center', fontSize: '14px' }}>
              {isSignin
                ? `Don't have an account? `
                : `Already have an account? `}
              <button
                type="button"
                onClick={() => {
                  setMode(isSignin ? 'signup' : 'signin');
                  setError('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--fui-color-primary, #2563eb)',
                  cursor: 'pointer',
                  fontWeight: 600,
                  padding: 0,
                  textDecoration: 'underline',
                }}
              >
                {isSignin ? 'Sign up' : 'Sign in'}
              </button>
            </p>
          </form>
        </Card>
      </div>
    </div>
  );
}
