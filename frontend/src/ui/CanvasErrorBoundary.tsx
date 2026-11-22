import { Component, Fragment, type ReactNode } from 'react';
import { frameLive } from '../lib/firstFrame';

interface State {
  failed: boolean;
  /** Bumped by "Try again" so the 3D view starts from scratch instead of reusing the broken one. */
  attempt: number;
}

// Isolates the 3D <Canvas> so a WebGL failure (context couldn't start, driver crash, a bad model)
// no longer blanks the entire app; the rest of the page keeps working.
// Error boundaries must be class components; this is the one class in the codebase for that reason.
export class CanvasErrorBoundary extends Component<{ children: ReactNode; phone?: boolean }, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('3D view failed:', error);
    // The last visit's picture must not sit over the message.
    frameLive();
  }

  private retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (this.state.failed) {
      return (
        <div className="canvas-fallback" role="alert">
          <div className="canvas-fallback-card">
            <h2>3D view unavailable</h2>
            <p>
              {this.props.phone
                ? 'This phone couldn’t start the 3D view just now. Your designs are safe.'
                : 'This browser couldn’t start the 3D view. Your designs are safe, and the furniture library and shopping list still work.'}
            </p>
            <button type="button" className="canvas-fallback-retry" onClick={this.retry}>
              Try again
            </button>
          </div>
        </div>
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
