import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  resetKey: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Prevents any single feature module runtime error from white-screening the entire app.
 */
export class ModuleErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Module render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-xl pc-card p-6 max-w-lg mx-auto mt-10 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--pc-danger)' }}>
            <AlertTriangle className="w-4 h-4" />
            <span>该功能页面渲染出现异常</span>
          </div>
          <p className="pc-text-sec font-mono break-all">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="px-3 py-1.5 rounded-lg pc-btn-primary inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重试加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
