import { ErrorBoundary } from './components/ErrorBoundary';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { HomePage } from './pages/HomePage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { SignInPage } from './pages/SignInPage';

export default function App() {
  const pathname = window.location.pathname;
  const isMediaPage = pathname.startsWith('/admin/media');
  const isAIPage = pathname.startsWith('/ai/assistant');
  const isSignInPage = pathname.startsWith('/.auth/login');

  return (
    <ErrorBoundary>
      <div className="app-shell">
        {isSignInPage ? (
          <SignInPage />
        ) : isMediaPage ? (
          <MediaLibraryPage />
        ) : isAIPage ? (
          <AIAssistantPage />
        ) : (
          <HomePage />
        )}
      </div>
    </ErrorBoundary>
  );
}
