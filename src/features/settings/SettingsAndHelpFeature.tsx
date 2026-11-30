import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { SolarIcon } from '../../components/ui/SolarIcon';
import {
  ErrorBanner,
  PageHeader,
  RoleIconLabel,
  SkeletonRows,
  StatusIndicator,
  formatDateTime,
} from '../../components/ui/Primitives';
import type { AccentPalette, FontPairing, ThemePreference, UserSessionInfo } from '../../types/domain';

type SettingsTab = 'profile' | 'security' | 'appearance' | 'notifications' | 'preferences';

const ACCENT_PALETTES: Array<{
  id: AccentPalette;
  name: string;
  tagline: string;
  lightHex: string;
  darkHex: string;
}> = [
  { id: 'terracotta', name: 'Terracotta', tagline: 'Warm editorial clay', lightHex: '#D65D38', darkHex: '#E06B47' },
  { id: 'emerald', name: 'Emerald', tagline: 'Sovereign botanical green', lightHex: '#1F7A54', darkHex: '#34A876' },
  { id: 'cobalt', name: 'Cobalt', tagline: 'Executive institutional blue', lightHex: '#2B5EA7', darkHex: '#578EE0' },
  { id: 'burgundy', name: 'Burgundy', tagline: 'Luxury hospitality wine', lightHex: '#8C2D46', darkHex: '#CC5877' },
  { id: 'amber', name: 'Amber Gold', tagline: 'Architectural bronze', lightHex: '#B46917', darkHex: '#DE923B' },
  { id: 'slate', name: 'Slate Graphite', tagline: 'Monochrome precision', lightHex: '#3C4A57', darkHex: '#8BA0B5' },
];

const FONT_PAIRINGS: Array<{
  id: FontPairing;
  name: string;
  headingFont: string;
  bodyFont: string;
  headingFamily: string;
  bodyFamily: string;
  vibe: string;
}> = [
  {
    id: 'editorial',
    name: 'Editorial Classic',
    headingFont: 'Instrument Serif',
    bodyFont: 'Manrope',
    headingFamily: '"Instrument Serif", Georgia, serif',
    bodyFamily: '"Manrope", sans-serif',
    vibe: 'Warm magazine headlines with crisp geometric UI copy.',
  },
  {
    id: 'executive',
    name: 'Executive Modern',
    headingFont: 'Playfair Display',
    bodyFont: 'Plus Jakarta Sans',
    headingFamily: '"Playfair Display", Georgia, serif',
    bodyFamily: '"Plus Jakarta Sans", sans-serif',
    vibe: 'High-contrast heritage serif paired with refined corporate sans.',
  },
  {
    id: 'architectural',
    name: 'Architectural Minimal',
    headingFont: 'Fraunces',
    bodyFont: 'Inter',
    headingFamily: '"Fraunces", Georgia, serif',
    bodyFamily: '"Inter", sans-serif',
    vibe: 'Soft sculptural display headings with ultra-legible data tables.',
  },
  {
    id: 'contemporary',
    name: 'Contemporary Sans',
    headingFont: 'Space Grotesk',
    bodyFont: 'DM Sans',
    headingFamily: '"Space Grotesk", sans-serif',
    bodyFamily: '"DM Sans", sans-serif',
    vibe: 'Clean modern sans-serif pairing for high-density operations.',
  },
];

export const AccountSettingsPage: React.FC<{ initialTab?: SettingsTab }> = ({ initialTab = 'profile' }) => {
  const {
    user,
    theme,
    setTheme,
    accentPalette,
    setAccentPalette,
    fontPairing,
    setFontPairing,
    refreshUser,
    pushToast,
    resetDemoData,
    clearDemoData,
    workspaceDataMode,
  } = useApp();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [dataActionBusy, setDataActionBusy] = useState<'clear' | 'load' | null>(null);

  // Profile fields
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Security fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);
  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // Notification prefs
  const [notifPrefs, setNotifPrefs] = useState(
    user?.notificationPrefs || { email: true, security: true, operational: true, assignments: true }
  );

  // Regional preferences
  const [language, setLanguage] = useState(user?.language || 'English (US)');
  const [timezone, setTimezone] = useState(user?.timezone || 'Africa/Addis_Ababa (EAT)');
  const [dateFormat, setDateFormat] = useState(user?.dateFormat || 'MMM D, YYYY');
  const [numberFormat, setNumberFormat] = useState(user?.numberFormat || '1,234.56');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPhone(user.phone || '');
    setJobTitle(user.jobTitle || '');
    setNotifPrefs(user.notificationPrefs);
    setLanguage(user.language || 'English (US)');
    setTimezone(user.timezone || 'Africa/Addis_Ababa (EAT)');
    setDateFormat(user.dateFormat || 'MMM D, YYYY');
    setNumberFormat(user.numberFormat || '1,234.56');
  }, [user]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await apiRequest<{ items: UserSessionInfo[] }>('/account/sessions');
      setSessions(res.items);
    } catch {
      // ignore
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'security') loadSessions();
  }, [tab, loadSessions]);

  const saveProfileFields = async (payload: Record<string, any>, successMsg: string) => {
    setSavingProfile(true);
    try {
      await apiRequest('/account/profile', { method: 'PATCH', body: payload });
      await refreshUser();
      pushToast('success', successMsg);
    } catch (err: any) {
      pushToast('error', 'Could not save changes', err?.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPassword.length < 12) {
      setPwError('Your new password needs at least 12 characters, including uppercase, lowercase, a number, and a symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('The two new password fields do not match. Please re-enter them carefully.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/account/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast('success', 'Password updated', 'Your permanent password has been changed safely.');
    } catch (err: any) {
      setPwError(err?.message || 'We could not update your password right now.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      await apiRequest('/account/sessions/revoke-others', { method: 'POST' });
      pushToast('success', 'Other sessions signed out', 'Every other browser or device has been disconnected.');
      loadSessions();
    } catch (err: any) {
      pushToast('error', 'Could not sign out other devices', err?.message);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: string }> = [
    { id: 'profile', label: 'Profile', icon: 'user-circle' },
    { id: 'security', label: 'Security', icon: 'shield-keyhole' },
    { id: 'appearance', label: 'Personalization', icon: 'pallete-2' },
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'preferences', label: 'Preferences', icon: 'tuning-2' },
  ];

  return (
    <div>
      <PageHeader
        kicker="Personal Account"
        title="Account & Personalization"
        subtitle="Customize your theme, color palette, typography pairing, security settings, and notification preferences."
      />

      <div className="flex flex-col lg:flex-row gap-6">
        <nav className="lg:w-56 shrink-0 flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-surface border border-line text-ink'
                    : 'text-muted hover:text-ink hover:bg-surface/60 border border-transparent'
                }`}
              >
                <SolarIcon name={t.icon} active={active} size={18} className={active ? 'text-accent' : ''} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0">
          {tab === 'profile' && user && (
            <div className="bg-surface border border-line rounded-2xl p-6 space-y-6">
              <div>
                <h2 className="font-editorial text-2xl text-ink">Identity & Assigned Role</h2>
                <p className="text-xs text-muted mt-0.5">
                  Your role and workspace access boundaries are managed by your organization administrator.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">Work Email (Read-only)</label>
                  <input
                    type="email"
                    readOnly
                    value={user.email}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-elevated border border-line text-muted font-mono-data"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">Job Title</label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">Phone Number</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5">
                <p className="text-xs font-medium text-muted">Active Scope Assignment</p>
                {user.assignments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 text-xs">
                    <RoleIconLabel role={a.role} />
                    <span className="text-muted truncate">{a.scopeName}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => saveProfileFields({ fullName, phone, jobTitle }, 'Profile updated')}
                  className="px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </div>
          )}

          {tab === 'security' && user && (
            <div className="space-y-6">
              <div className="bg-surface border border-line rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Multi-Factor Authentication</h2>
                  <p className="text-xs text-muted mt-1">
                    Add an extra verification step for administrative logins and high-impact changes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    saveProfileFields(
                      { mfaEnabled: !user.mfaEnabled },
                      !user.mfaEnabled ? 'MFA enabled for your account' : 'MFA disabled'
                    )
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                    user.mfaEnabled
                      ? 'bg-success/10 border-success/30 text-success'
                      : 'bg-elevated border-line text-ink hover:border-accent'
                  }`}
                >
                  {user.mfaEnabled ? 'MFA Enabled · Click to Disable' : 'Enable MFA Protection'}
                </button>
              </div>

              <form onSubmit={handlePasswordChange} className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div>
                  <h3 className="font-editorial text-2xl text-ink">Change Permanent Password</h3>
                  <p className="text-xs text-muted mt-0.5">
                    Use at least 12 characters with uppercase, lowercase, a number, and a symbol.
                  </p>
                </div>
                {pwError && <ErrorBanner message={pwError} />}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Current Password</label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">New Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Confirm New Password</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    {pwSaving ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>

              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-editorial text-2xl text-ink">Active Sessions</h3>
                    <p className="text-xs text-muted mt-0.5">Devices currently signed in to your account.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRevokeOtherSessions}
                    className="px-3.5 py-2 rounded-xl border border-line text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                  >
                    Sign Out Other Devices
                  </button>
                </div>

                {loadingSessions ? (
                  <SkeletonRows rows={3} />
                ) : (
                  <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                    {sessions.map((s) => (
                      <div key={s.id} className="p-3.5 flex items-center justify-between gap-3 bg-canvas text-xs">
                        <div>
                          <p className="font-medium text-ink">
                            {s.deviceLabel}{' '}
                            {s.current && <span className="text-accent font-semibold ml-1.5">(This Device)</span>}
                          </p>
                          <p className="text-muted font-mono-data mt-0.5">
                            {s.ipAddress} · Last seen {formatDateTime(s.lastSeenAt)}
                          </p>
                        </div>
                        <StatusIndicator status="active" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-6">
              {/* 1. Theme Mode */}
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Surface Theme</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Switch between warm daylight parchment, calibrated charcoal dark mode, or your device default.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(
                    [
                      { id: 'light', label: 'Light Canvas', desc: 'Warm stone surface with crisp editorial contrast.', icon: 'sun-2' },
                      { id: 'dark', label: 'Dark Obsidian', desc: 'Low-glare charcoal palette crafted for night work.', icon: 'moon' },
                      { id: 'system', label: 'Match System', desc: 'Automatically follows your operating system theme.', icon: 'monitor' },
                    ] as Array<{ id: ThemePreference; label: string; desc: string; icon: string }>
                  ).map((opt) => {
                    const selected = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id);
                          pushToast('info', `Surface theme switched to ${opt.label}`);
                        }}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-accent bg-accent/[0.06] shadow-xs'
                            : 'border-line bg-canvas hover:bg-elevated'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <SolarIcon name={opt.icon} active={selected} size={22} className={selected ? 'text-accent' : 'text-muted'} />
                          {selected && <SolarIcon name="check-circle" active size={16} className="text-accent" />}
                        </div>
                        <p className="mt-3 font-medium text-sm text-ink">{opt.label}</p>
                        <p className="mt-1 text-xs text-muted leading-relaxed">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Accent Color Palettes */}
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Accent Color Palette</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Personalize buttons, active navigation highlights, charts, and focus accents across every workspace.
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {ACCENT_PALETTES.map((pal) => {
                    const selected = accentPalette === pal.id;
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => {
                          setAccentPalette(pal.id);
                          pushToast('info', `Accent color updated to ${pal.name}`);
                        }}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-accent bg-accent/[0.06] shadow-xs'
                            : 'border-line bg-canvas hover:bg-elevated'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-6 h-6 rounded-full border border-black/10 shadow-xs"
                              style={{ backgroundColor: pal.lightHex }}
                            />
                            <span
                              className="w-4 h-4 rounded-full border border-white/15 -ml-2.5"
                              style={{ backgroundColor: pal.darkHex }}
                            />
                          </div>
                          {selected && <SolarIcon name="check-circle" active size={16} className="text-accent" />}
                        </div>
                        <p className="mt-3 text-sm font-semibold text-ink">{pal.name}</p>
                        <p className="text-[11px] text-muted mt-0.5">{pal.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Font Pairing */}
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Typography & Font Pairing</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Choose a curated display and interface typeface pair tailored to your reading comfort.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {FONT_PAIRINGS.map((fp) => {
                    const selected = fontPairing === fp.id;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => {
                          setFontPairing(fp.id);
                          pushToast('info', `Font pairing set to ${fp.name}`);
                        }}
                        className={`p-5 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-accent bg-accent/[0.06] shadow-xs'
                            : 'border-line bg-canvas hover:bg-elevated'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-semibold text-accent">{fp.name}</span>
                          {selected && <SolarIcon name="check-circle" active size={16} className="text-accent" />}
                        </div>
                        <p
                          className="text-2xl text-ink leading-tight"
                          style={{ fontFamily: fp.headingFamily }}
                        >
                          Meridian Governance
                        </p>
                        <p
                          className="text-xs text-muted mt-1.5 leading-relaxed"
                          style={{ fontFamily: fp.bodyFamily }}
                        >
                          {fp.headingFont} + {fp.bodyFont} — {fp.vibe}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Preview Card */}
              <div className="bg-surface border border-line rounded-2xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-muted">Live Personalization Preview</p>
                    <h3 className="font-editorial text-3xl text-ink mt-1">Executive Portfolio Snapshot</h3>
                    <p className="text-xs text-muted mt-1">
                      Changes apply instantly across every dashboard, table, chart, and dialog.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium">
                      Primary Action
                    </span>
                    <span className="px-4 py-2 rounded-xl border border-line bg-elevated text-ink text-xs font-medium">
                      Secondary
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="bg-surface border border-line rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-editorial text-2xl text-ink">Notification Preferences</h2>
                <p className="text-xs text-muted mt-0.5">
                  Control which contract renewals, approvals, and security alerts appear in your workspace.
                </p>
              </div>
              <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                {(
                  [
                    { key: 'email', label: 'Transactional Email Alerts', desc: 'Invitations, contract renewals, and linking decisions.' },
                    { key: 'security', label: 'Security & Sign-in Alerts', desc: 'Password updates, MFA changes, and blocked access alerts.' },
                    { key: 'operational', label: 'Operational Updates', desc: 'Branch capacity notices, menu changes, and reservations.' },
                    { key: 'assignments', label: 'Role & Scope Assignments', desc: 'Notifications when your administrative scope changes.' },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="p-4 flex items-center justify-between gap-4 bg-canvas cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-ink">{item.label}</p>
                      <p className="text-xs text-muted mt-0.5">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifPrefs[item.key]}
                      onChange={(e) => setNotifPrefs({ ...notifPrefs, [item.key]: e.target.checked })}
                      className="w-4 h-4 accent-current text-accent"
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() =>
                    saveProfileFields({ notificationPrefs: notifPrefs }, 'Notification preferences updated')
                  }
                  className="px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  Save Notification Settings
                </button>
              </div>
            </div>
          )}

          {tab === 'preferences' && (
            <div className="space-y-6">
              <div className="bg-surface border border-line rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Regional & Formatting Preferences</h2>
                  <p className="text-xs text-muted mt-0.5">Customize display conventions for timestamps and numbers.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Language</label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    >
                      <option value="English (US)">English (US)</option>
                      <option value="English (UK)">English (UK)</option>
                      <option value="Amharic (ET)">Amharic (ET)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Timezone</label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    >
                      <option value="Africa/Addis_Ababa (EAT)">Africa/Addis_Ababa (EAT, UTC+3)</option>
                      <option value="UTC">UTC</option>
                      <option value="Europe/London">Europe/London</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Date Format</label>
                    <select
                      value={dateFormat}
                      onChange={(e) => setDateFormat(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    >
                      <option value="MMM D, YYYY">Nov 29, 2026</option>
                      <option value="YYYY-MM-DD">2026-11-29</option>
                      <option value="DD/MM/YYYY">29/11/2026</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Number Format</label>
                    <select
                      value={numberFormat}
                      onChange={(e) => setNumberFormat(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                    >
                      <option value="1,234.56">1,234.56</option>
                      <option value="1.234,56">1.234,56</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() =>
                      saveProfileFields(
                        { language, timezone, dateFormat, numberFormat },
                        'Regional preferences updated'
                      )
                    }
                    className="px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    Save Preferences
                  </button>
                </div>
              </div>

              <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-editorial text-2xl text-ink">Workspace Data Mode</h2>
                    <p className="text-xs text-muted mt-0.5">
                      Switch between a completely clean empty workspace (0 demo records) or the full sample dataset anytime.
                    </p>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-elevated border border-line text-ink">
                    Current: {workspaceDataMode === 'clean' ? 'Clean Empty Workspace' : 'Full Demo Data'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="p-4 rounded-xl bg-elevated border border-line flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">Clean Empty State (0 Demo Data)</div>
                      <p className="text-xs text-muted mt-1 leading-relaxed">
                        Clears all sample enterprises, brands, branches, contracts, linking requests, and logs while keeping your Super Admin access, plans, and industry categories ready so you can create each one yourself.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={dataActionBusy !== null}
                      onClick={async () => {
                        setDataActionBusy('clear');
                        try {
                          await clearDemoData();
                        } finally {
                          setDataActionBusy(null);
                        }
                      }}
                      className="w-full py-2.5 rounded-xl border border-danger/35 bg-danger/5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {dataActionBusy === 'clear' ? 'Clearing Demo Data...' : 'Clear All Demo Data (Start Clean)'}
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-elevated border border-line flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">Full Demo Dataset</div>
                      <p className="text-xs text-muted mt-1 leading-relaxed">
                        Loads all 16 sample enterprises (MIDROC, Haile Resort, Awash Capital, and more), brands, branches, Version 1 &amp; 2 contracts, Stagioni menus, and demo roles.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={dataActionBusy !== null}
                      onClick={async () => {
                        setDataActionBusy('load');
                        try {
                          await resetDemoData();
                        } finally {
                          setDataActionBusy(null);
                        }
                      }}
                      className="w-full py-2.5 rounded-xl border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent/15 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {dataActionBusy === 'load' ? 'Loading Full Demo Data...' : 'Load Full Demo Data'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================
// HELP & DOCUMENTATION PAGE
// ============================================================

export const HelpDocumentationPage: React.FC = () => {
  const { user, setTutorialOpen, setCommandOpen, resetDemoData, clearDemoData, workspaceDataMode } = useApp();
  const [resetting, setResetting] = useState(false);
  const [clearing, setClearing] = useState(false);

  const role = user?.primaryAssignment?.role || 'super_admin';
  const scopeName = user?.primaryAssignment?.scopeName || 'Platform';

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetDemoData();
    } finally {
      setResetting(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await clearDemoData();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Workspace Guidance"
        title="Help & Documentation"
        subtitle={`Role-tailored operational handbook for ${scopeName}.`}
        action={
          <button
            type="button"
            onClick={() => setTutorialOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
          >
            <SolarIcon name="play-circle" active size={18} />
            <span>Replay Workspace Tutorial</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-2xl text-ink">Domain & Governance Guide</h2>
              <RoleIconLabel role={role} />
            </div>
            <div className="space-y-4 text-sm text-muted leading-relaxed">
              <div className="pb-4 border-b border-line">
                <h3 className="text-ink font-semibold mb-1">Holding Groups vs. Single Enterprises</h3>
                <p>
                  Holding Groups (such as MIDROC) oversee multiple primary brands under one Head Office. Single Enterprises (such as Haile Resort) operate one primary brand expanded across physical branches with exactly one active Headquarters.
                </p>
              </div>
              <div className="pb-4 border-b border-line">
                <h3 className="text-ink font-semibold mb-1">Owned Brands vs. Approved Linked Businesses</h3>
                <p>
                  Owned brands (such as Aqua Spa and Club under Sheraton) belong directly to their parent brand. Independently owned businesses (such as Stagioni) submit linking requests that authorized administrators review and approve or decline without ever transferring ownership.
                </p>
              </div>
              <div>
                <h3 className="text-ink font-semibold mb-1">Enterprise Contracts & Renewals (v1 → v2)</h3>
                <p>
                  Every new enterprise starts with a Version 1 Master Enterprise Contract stored automatically in the Document Center. When a contract approaches expiry or ends, upload the renewed agreement to advance it to Version 2 while preserving Version 1 in the contract history.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
            <h2 className="font-editorial text-2xl text-ink">Keyboard Shortcuts</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-center justify-between">
                <span className="text-ink font-medium">Scoped Command Search</span>
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="font-mono-data px-2 py-1 rounded bg-surface border border-line text-muted cursor-pointer"
                >
                  ⌘K / Ctrl+K
                </button>
              </div>
              <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-center justify-between">
                <span className="text-ink font-medium">Close Modal or Drawer</span>
                <span className="font-mono-data px-2 py-1 rounded bg-surface border border-line text-muted">
                  Esc
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
            <h3 className="font-editorial text-xl text-ink">Interactive Walkthrough</h3>
            <p className="text-xs text-muted leading-relaxed">
              Revisit the 5-step guided tour customized for your current workspace role.
            </p>
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              className="w-full py-2.5 rounded-xl border border-line bg-elevated text-xs font-medium text-ink hover:border-accent transition-colors cursor-pointer"
            >
              Launch Role Walkthrough
            </button>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-editorial text-xl text-ink">Workspace Data Controls</h3>
              <span className="text-[11px] font-medium text-muted">
                {workspaceDataMode === 'clean' ? 'Empty State' : 'Demo Loaded'}
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Clear all sample records to 0 for a clean blank workspace, or load the full demo dataset anytime.
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={clearing || resetting}
                onClick={handleClear}
                className="w-full py-2.5 rounded-xl border border-danger/40 bg-danger/5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {clearing ? 'Clearing Demo Data...' : 'Clear All Demo Data (0 Records)'}
              </button>
              <button
                type="button"
                disabled={resetting || clearing}
                onClick={handleReset}
                className="w-full py-2.5 rounded-xl border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent/15 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {resetting ? 'Loading Full Demo Data...' : 'Load Full Demo Data'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
