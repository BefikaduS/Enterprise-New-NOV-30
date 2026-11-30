import React, { useState } from 'react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, ApiError } from '../../services/api';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { getRoleIcon, RoleIconLabel } from '../../components/ui/Primitives';
import type { RoleType, UserProfile } from '../../types/domain';

function inferRole(label: string): RoleType {
  const l = label.toLowerCase();
  if (l.includes('super')) return 'super_admin';
  if (l.includes('head office') || l.includes('single enterprise')) return 'enterprise_head_office_admin';
  if (l.includes('brand')) return 'brand_admin';
  if (l.includes('branch')) return 'branch_manager';
  return 'listing_manager';
}

export const AuthScreens: React.FC = () => {
  const {
    authViewMode,
    setAuthViewMode,
    demoAccounts,
    switchDemoRole,
    loginWithCredentials,
    completeSessionLogin,
    onboardingEmailPrefill,
    setTutorialOpen,
    pushToast,
  } = useApp();

  // Sign-in state
  const [email, setEmail] = useState(onboardingEmailPrefill || '');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Onboarding 5-step state
  const [onbStep, setOnbStep] = useState<1 | 2 | 3 | 4>(1);
  const [onbEmail, setOnbEmail] = useState(onboardingEmailPrefill || 'moha.brand@demo.enterprise.local');
  const [tempCred, setTempCred] = useState('MRD-TEMP-DEMO-2026');
  const [validatedMeta, setValidatedMeta] = useState<{ fullName: string; role: string; scopeName: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [enableMfa, setEnableMfa] = useState(true);

  // Password reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetRequestedMsg, setResetRequestedMsg] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetDone, setResetDone] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await loginWithCredentials(email, password);
      if (res.requiresOnboarding) {
        setOnbEmail(res.email || email);
        setTempCred(password);
        setOnbStep(2);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleValidateTemp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ valid: boolean; fullName: string; role: string; scopeName: string }>(
        '/auth/first-login/validate',
        { method: 'POST', body: { email: onbEmail, temporaryPassword: tempCred } }
      );
      setValidatedMeta({ fullName: res.fullName, role: res.role, scopeName: res.scopeName });
      setOnbStep(2);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Temporary credential validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async () => {
    setError(null);
    if (newPassword.length < 12) {
      setError('Permanent password must be at least 12 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile; landingRoute: string }>(
        '/auth/first-login/complete',
        {
          method: 'POST',
          body: {
            email: onbEmail,
            temporaryPassword: tempCred,
            newPassword,
            enableMfa,
          },
        }
      );
      completeSessionLogin(res.token, res.user, res.landingRoute);
      pushToast('success', 'Account activated', 'Temporary credential invalidated and permanent password secured.');
      setTutorialOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Activation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string; demoResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email: resetEmail },
      });
      setResetRequestedMsg(res.message);
      if (res.demoResetToken) {
        setResetToken(res.demoResetToken);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not process reset request.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { token: resetToken, newPassword: resetNewPw },
      });
      setResetDone(true);
      pushToast('success', 'Password reset completed', 'All previous sessions were revoked.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col lg:flex-row">
      {/* Left editorial panel */}
      <div className="lg:w-[44%] bg-surface border-b lg:border-b-0 lg:border-r border-line p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white">
              <SolarIcon name="buildings-2" active size={18} />
            </div>
            <span className="font-semibold tracking-tight text-ink">Meridian Enterprise</span>
          </div>

          <div className="mt-12 max-w-md">
            <p className="text-xs font-medium text-muted mb-3">Multi-Enterprise Governance Platform</p>
            <h1 className="font-editorial text-4xl lg:text-5xl text-ink leading-[1.08]">
              Structured clarity across every holding group, brand, and venue.
            </h1>
            <p className="mt-4 text-sm text-muted leading-relaxed">
              Role-isolated workspaces for platform governance, head offices, primary brands, regional branches, and independently owned hospitality partners.
            </p>
          </div>
        </div>

        {/* Demo & Created Identities Launcher inside Auth screen */}
        <div className="mt-10 pt-8 border-t border-line">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-ink">Quick Sign-In Identities</span>
            <span className="text-xs text-muted tabular-nums">{demoAccounts.length} available</span>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {demoAccounts.map((acc) => {
              const roleKey = inferRole(acc.roleLabel);
              return (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => switchDemoRole(acc.email)}
                  className="w-full text-left p-3 rounded-xl border border-line bg-elevated hover:border-accent/50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-surface border border-line flex items-center justify-center text-accent shrink-0">
                        <SolarIcon name={getRoleIcon(roleKey)} active size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-ink group-hover:text-accent transition-colors block truncate">
                            {acc.roleLabel} · {acc.scopeLabel}
                          </span>
                          {acc.isCustom && (
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-accent shrink-0">
                              Created
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted truncate">{acc.email}</p>
                      </div>
                    </div>
                    <SolarIcon name="arrow-right" size={15} className="text-muted group-hover:text-accent shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right auth workflow column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line mb-8">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthViewMode('login');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                authViewMode === 'login' ? 'bg-elevated text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setOnbStep(1);
                setAuthViewMode('onboarding');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                authViewMode === 'onboarding' ? 'bg-elevated text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              First Login Activation
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setResetRequestedMsg(null);
                setResetDone(false);
                setAuthViewMode('forgot');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                authViewMode === 'forgot' ? 'bg-elevated text-ink shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              Reset Password
            </button>
          </div>

          {error && (
            <div role="alert" className="mb-5 p-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-xs flex items-start gap-2">
              <SolarIcon name="danger-circle" active size={16} className="mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {authViewMode === 'login' && (
            <form onSubmit={handleSignIn} className="space-y-4 bg-surface p-7 rounded-2xl border border-line">
              <div>
                <h2 className="font-editorial text-3xl text-ink">Sign in to Meridian</h2>
                <p className="text-xs text-muted mt-1">
                  Enter your administrator credentials or pick a demo identity on the left.
                </p>
              </div>
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-ink mb-1.5">
                  Work email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@demo.enterprise.local"
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink placeholder:text-muted"
                />
              </div>
              <div>
                <label htmlFor="login-pw" className="block text-xs font-medium text-ink mb-1.5">
                  Password or temporary credential
                </label>
                <div className="relative">
                  <input
                    id="login-pw"
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-elevated border border-line text-sm text-ink placeholder:text-muted"
                  />
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1.5 w-8 h-8 flex items-center justify-center text-muted hover:text-ink cursor-pointer"
                  >
                    <SolarIcon name={showPw ? 'eye-closed' : 'eye'} size={17} />
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-muted">
                Demo account password: <code className="font-mono text-ink">MeridianDemo!2026</code>
              </p>
              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busy ? 'Authenticating...' : 'Sign in to workspace'}
              </button>
            </form>
          )}

          {authViewMode === 'onboarding' && (
            <div className="bg-surface p-7 rounded-2xl border border-line space-y-5">
              <div>
                <p className="text-xs text-muted">Step {onbStep} of 4 · Secure Administrator Onboarding</p>
                <h2 className="font-editorial text-3xl text-ink mt-1">
                  {onbStep === 1 && 'Verify temporary credential'}
                  {onbStep === 2 && 'Temporary credential verified'}
                  {onbStep === 3 && 'Create permanent password'}
                  {onbStep === 4 && 'Configure security preferences'}
                </h2>
              </div>

              {onbStep === 1 && (
                <form onSubmit={handleValidateTemp} className="space-y-4">
                  <p className="text-xs text-muted leading-relaxed">
                    Enter the invited email and one-time temporary credential provided by your Super Admin. You can test with pending MOHA invite <code className="font-mono text-ink">moha.brand@demo.enterprise.local</code> / <code className="font-mono text-ink">MRD-TEMP-DEMO-2026</code>.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Invited email</label>
                    <input
                      type="email"
                      required
                      value={onbEmail}
                      onChange={(e) => setOnbEmail(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">One-time temporary credential</label>
                    <input
                      type="text"
                      required
                      value={tempCred}
                      onChange={(e) => setTempCred(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm font-mono text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    {busy ? 'Validating credential...' : 'Validate temporary credential'}
                  </button>
                </form>
              )}

              {onbStep === 2 && validatedMeta && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-elevated border border-line space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">Administrator</span>
                      <span className="font-medium text-ink">{validatedMeta.fullName}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted">Assigned Role</span>
                      <RoleIconLabel role={validatedMeta.role} size={14} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Authorized Scope</span>
                      <span className="font-medium text-ink">{validatedMeta.scopeName}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted">
                    Next, set a permanent password (minimum 12 characters). Your temporary credential will be permanently invalidated immediately after activation.
                  </p>
                  <button
                    type="button"
                    onClick={() => setOnbStep(3)}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    Continue to permanent password
                  </button>
                </div>
              )}

              {onbStep === 3 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">
                      Permanent password (min 12 characters)
                    </label>
                    <input
                      type={showPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 12 characters with letters & numbers"
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Confirm permanent password</label>
                    <input
                      type={showPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                    <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
                    Show password characters
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (newPassword.length < 12) {
                        setError('Password must be at least 12 characters.');
                        return;
                      }
                      if (newPassword !== confirmPassword) {
                        setError('Passwords do not match.');
                        return;
                      }
                      setError(null);
                      setOnbStep(4);
                    }}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    Continue to security preferences
                  </button>
                </div>
              )}

              {onbStep === 4 && (
                <div className="space-y-4">
                  <label className="flex items-start gap-3 p-4 rounded-xl bg-elevated border border-line cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableMfa}
                      onChange={(e) => setEnableMfa(e.target.checked)}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm font-medium text-ink">Enable Multi-Factor Authentication</div>
                      <div className="text-xs text-muted mt-0.5">
                        Protect administrative actions and enterprise approvals with authenticator verification.
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCompleteOnboarding}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    {busy ? 'Activating account...' : 'Activate account & enter workspace'}
                  </button>
                </div>
              )}
            </div>
          )}

          {authViewMode === 'forgot' && (
            <div className="bg-surface p-7 rounded-2xl border border-line space-y-5">
              <div>
                <h2 className="font-editorial text-3xl text-ink">Reset your password</h2>
                <p className="text-xs text-muted mt-1">
                  Request a single-use short-lived reset link. Resetting revokes all active sessions.
                </p>
              </div>

              {resetDone ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-success/10 border border-success/30 text-success text-xs">
                    Password updated. All previous sessions have been revoked and a security email notification was recorded.
                  </div>
                  <button
                    type="button"
                    onClick={() => setAuthViewMode('login')}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : !resetRequestedMsg ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Account email</label>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="sheraton.admin@demo.enterprise.local"
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    {busy ? 'Sending link...' : 'Send reset instructions'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-elevated border border-line text-xs text-ink">
                    {resetRequestedMsg}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Single-use reset token</label>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">New permanent password (12+ chars)</label>
                    <input
                      type="password"
                      required
                      value={resetNewPw}
                      onChange={(e) => setResetNewPw(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    {busy ? 'Updating password...' : 'Set new password & revoke sessions'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
