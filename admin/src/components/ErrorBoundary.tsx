import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorMessage } from './ErrorMessage';

/** Last resort for render errors outside the router. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error', error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="p-4">
        <ErrorMessage
          title="Something went wrong"
          message="Please reload the page and try again."
          actionLabel="Reload page"
          onAction={() => window.location.reload()}
        />
      </main>
    );
  }
}
