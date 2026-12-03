import { Component, type ErrorInfo, type ReactNode } from 'react';

/** A section that cannot be drawn disappears; the rest of the page stays. */
export class SectionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Home section error', error, info.componentStack);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
