import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { logger } from '../../services/utils/LogService';

interface LensErrorBoundaryProps {
  lens: string;
  children: React.ReactNode;
}

interface LensErrorBoundaryState {
  error: Error | null;
  retryKey: number;
}

export class LensErrorBoundary extends React.Component<LensErrorBoundaryProps, LensErrorBoundaryState> {
  state: LensErrorBoundaryState = { error: null, retryKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<LensErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error('system', `Lens crashed: ${this.props.lens}`, {
      error: error.message,
      componentStack: info.componentStack,
    });
  }

  private handleRetry = () => {
    this.setState((prev) => ({ error: null, retryKey: prev.retryKey + 1 }));
  };

  render() {
    if (this.state.error) {
      return (
        <div className="h-full flex items-center justify-center bg-zinc-950">
          <div className="text-center max-w-sm px-6">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-zinc-200 mb-1">
              {this.props.lens} lens crashed
            </p>
            <p className="text-xs text-zinc-500 mb-4 break-words">
              {this.state.error.message || 'Unexpected render error'}
            </p>
            <button
              onClick={this.handleRetry}
              className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-200 transition-colors"
            >
              Retry {this.props.lens} lens
            </button>
          </div>
        </div>
      );
    }

    return (
      <React.Fragment key={`${this.props.lens}-${this.state.retryKey}`}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
