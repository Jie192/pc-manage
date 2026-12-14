import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Result } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';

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
        <div className="flex-1 min-h-0 overflow-y-auto px-5 md:px-6 py-5">
          <div className="rounded-2xl pc-card max-w-lg mx-auto mt-10 p-2">
            <Result
              status="error"
              title="该功能页面渲染出现异常"
              subTitle={
                <span className="font-mono text-xs break-all">{this.state.error.message}</span>
              }
              extra={
                <Button
                  type="primary"
                  icon={<ReloadOutlined />}
                  onClick={() => this.setState({ error: null })}
                >
                  重试加载
                </Button>
              }
            />
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
