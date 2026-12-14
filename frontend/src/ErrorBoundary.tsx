import { Component, type ReactNode } from 'react';
import { Button } from './components/ui';

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('Unhandled UI error', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">Something went wrong</h1>
      <p className="max-w-md text-theme-sm text-gray-500 dark:text-gray-400">The page hit an unexpected error. Your data is safe on the server. Reload to continue.</p>
      <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
    </div>;
  }
}
