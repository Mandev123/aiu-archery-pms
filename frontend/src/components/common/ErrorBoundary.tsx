import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../ui/primitives';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-red-50 p-8 text-center dark:border-red-900 dark:bg-red-950/40">
          <AlertTriangle className="h-10 w-10 text-[#DC2626]" />
          <h2 className="font-heading text-lg font-semibold text-slate-900 dark:text-slate-100">
            Something went wrong
          </h2>
          <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">{this.state.message}</p>
          <Button
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
          >
            Reload Page
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
