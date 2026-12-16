import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Card } from './ui';

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="library-main">
          <Card className="auth-card" appearance="outline">
            <h2>Something went wrong</h2>
            <p>{this.state.message}</p>
            <Button appearance="primary" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </Card>
        </main>
      );
    }
    return this.props.children;
  }
}
