import { StrictMode, Component, useState, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Dashboard from './Dashboard.jsx'
import LoginScreen from './LoginScreen.jsx'

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Sprint 3: React Error Boundary
 *  Prevents White Screen of Death on runtime errors.
 *  Catches rendering errors anywhere in the component tree
 *  and displays a MIL-spec themed fallback UI.
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null, timestamp: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error, timestamp: new Date().toISOString() }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    console.error('[GCS ERROR BOUNDARY] CRITICAL UI FAILURE:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      const { error, errorInfo, timestamp } = this.state
      const stackTrace = errorInfo?.componentStack
        ? errorInfo.componentStack.trim().split('\n').slice(0, 5).join('\n')
        : null

      return (
        <div className="eb-fallback">
          <div className="eb-card">
            <div className="eb-hazard-icon">⛔</div>
            <p className="eb-label">Critical UI Failure</p>
            <h1 className="eb-title">Interface Render Halted</h1>
            <p className="eb-desc">
              A fatal rendering error crashed the dashboard interface.
              The drone's onboard autopilot and failsafe systems remain
              independently active. Reload to restore ground station control.
            </p>
            <code className="eb-error-box">
              {error?.message || 'Unknown error'}
              {stackTrace && (
                <>
                  {'\n\n'}— Component Stack —{'\n'}
                  {stackTrace}
                </>
              )}
            </code>
            <button
              className="eb-reload-btn"
              onClick={() => window.location.reload()}
            >
              ↻ Reload Interface
            </button>
            <div className="eb-status-bar">
              <span className="eb-status-dot" />
              <span>Fault captured at {timestamp || 'unknown'}</span>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 *  Sprint 4: App — Authentication State Manager
 *  Gates the Dashboard behind JWT login.
 *  Checks localStorage for existing token on mount.
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('gcs_jwt'));

  const handleAuthenticated = useCallback((jwt) => {
    setToken(jwt);
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('gcs_jwt');
    setToken(null);
  }, []);

  if (!token) {
    return <LoginScreen onAuthenticated={handleAuthenticated} />;
  }

  return <Dashboard token={token} onLogout={handleLogout} />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
