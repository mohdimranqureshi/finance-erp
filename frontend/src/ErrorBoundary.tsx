import { Component, type ReactNode } from 'react';
import { Button, Result } from 'antd';

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('Unhandled UI error', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <Result status="error" title="Something went wrong"
      subTitle="The page hit an unexpected error. Your data is safe on the server. Reload to continue."
      extra={<Button type="primary" onClick={() => window.location.reload()}>Reload</Button>} />;
  }
}
