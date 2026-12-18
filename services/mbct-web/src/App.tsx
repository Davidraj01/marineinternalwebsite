import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, Icon, Spinner } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { HomePage } from './pages/HomePage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { SignInPage } from './pages/SignInPage';
import {
  ADMIN_ROLES,
  STAFF_ROLES,
  fetchCurrentUser,
  hasAnyRole,
  type AuthUser,
} from './services/api';

function AccessDenied({ message }: { message: string }) {
  return (
    <div className="auth-page">
      <Card className="auth-card" appearance="outline">
        <div className="auth-icon">
          <Icon name="shield" />
        </div>
        <h2>Access Restricted</h2>
        <p>{message}</p>
        <Button as="a" href="/.auth/logout?post_logout_redirect_uri=/" appearance="secondary">
          Sign out
        </Button>
      </Card>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((current) => {
        if (active) setUser(current);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const pathname = window.location.pathname;
  const isMediaPage = pathname.startsWith('/admin/media');
  const isAIPage = pathname.startsWith('/ai/assistant');
  const isSignInPage = pathname.startsWith('/.auth/login');

  let content: ReactNode;
  if (checking) {
    content = (
      <div className="auth-page">
        <Spinner size="small" label="Checking sign-in…" />
      </div>
    );
  } else if (isSignInPage || !user) {
    content = <SignInPage />;
  } else if (!hasAnyRole(user, STAFF_ROLES)) {
    content = (
      <AccessDenied message="The MBCT website is for the Management and Administrator roles only. Your account does not have one of these roles." />
    );
  } else if (isMediaPage && !hasAnyRole(user, ADMIN_ROLES)) {
    content = (
      <AccessDenied message="The Admin dashboard is for the Administrator role only. Your account does not have permission to open it." />
    );
  } else if (isMediaPage) {
    content = <MediaLibraryPage />;
  } else if (isAIPage) {
    content = <AIAssistantPage />;
  } else {
    content = <HomePage />;
  }

  return (
    <ErrorBoundary>
      <div className="app-shell">{content}</div>
    </ErrorBoundary>
  );
}
