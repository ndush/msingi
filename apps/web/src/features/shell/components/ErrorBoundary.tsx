import { Button } from '@msingi/ui';
import { LayoutDashboard, RotateCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/**
 * One malformed record must not blank the whole office app. Mounted around the page outlet,
 * so the navigation stays usable; keyed by path in AppShell so moving to another page clears it.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // The component stack names the screen that failed. No record data is logged.
    console.error('Unhandled UI error:', error.message, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="panel panel-alert relative mx-auto mt-16 max-w-lg overflow-hidden rounded-xl border border-line p-8 text-center shadow-[var(--shadow-2)]"
      >
        <div className="site-tape absolute inset-x-0 top-0" aria-hidden="true" />
        <p className="label-mono text-danger-text">Display error</p>
        <h1 className="mt-2 text-2xl">This page could not be shown</h1>
        <p className="mt-2 text-fg-muted">
          Some of the data it received was not in the shape it expected. Other pages still work. Reload to try
          again.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={() => window.location.reload()} icon={<RotateCw size={18} />}>
            Reload
          </Button>
          <Button
            variant="secondary"
            onClick={() => window.location.assign('/')}
            icon={<LayoutDashboard size={18} />}
          >
            Go to portfolio
          </Button>
        </div>
      </div>
    );
  }
}
