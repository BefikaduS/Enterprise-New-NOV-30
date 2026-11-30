import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, downloadCsvExport } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { SolarIcon } from '../../components/ui/SolarIcon';
import {
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
  formatDateTime,
} from '../../components/ui/Primitives';
import { LinkingReviewModal } from '../brands/MidrocHeadOfficeFeature';
import type {
  ActivityLogEntry,
  AuditLogEntry,
  EmailOutboxRecord,
  LinkingRequest,
} from '../../types/domain';

// ============================================================
// 1. SUPER ADMIN IMMUTABLE AUDIT LOGS
// ============================================================

export const AuditLogsPage: React.FC = () => {
  const { dataVersion, pushToast } = useApp();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'success' | 'denied' | 'failure'>('all');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (resultFilter !== 'all') qs.set('result', resultFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<{ items: AuditLogEntry[] }>(`/audit-logs?${qs.toString()}`);
      setLogs(res.items);
    } catch (err: any) {
      setError(err?.message || 'Unable to load platform audit logs.');
    } finally {
      setLoading(false);
    }
  }, [resultFilter, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, dataVersion]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsvExport('audit', 'meridian-audit-logs.csv');
      pushToast('success', 'Audit CSV exported', 'Download complete and recorded in audit trail.');
    } catch (err: any) {
      pushToast('error', 'Export failed', err?.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Immutable Governance Ledger"
        title="Platform Audit Logs"
        subtitle="Chronological, tamper-resistant record of administrative mutations, RBAC access denials, and security events across all enterprises."
        action={
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line bg-surface text-ink text-sm font-medium hover:bg-elevated transition-colors cursor-pointer"
          >
            <SolarIcon name="download-minimalistic" size={17} />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-5">
        <div className="relative flex-1 max-w-md">
          <SolarIcon
            name="magnifer"
            size={17}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, resource, or correlation ID..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-surface border border-line text-ink placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>
        <div className="flex items-center gap-2">
          {(['all', 'success', 'denied', 'failure'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setResultFilter(st)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                resultFilter === st
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface text-muted border-line hover:text-ink'
              }`}
            >
              {st === 'all' ? 'All Events' : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadLogs} />}

      {loading ? (
        <SkeletonRows rows={7} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon="shield-check"
          title="No audit events match your query"
          description="Clear your search filter to view the full immutable ledger."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Timestamp & Correlation</th>
                  <th className="py-3.5 px-4">Actor</th>
                  <th className="py-3.5 px-4">Action</th>
                  <th className="py-3.5 px-4">Resource & Scope</th>
                  <th className="py-3.5 px-4">Result</th>
                  <th className="py-3.5 px-5 text-right">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {logs.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => setSelectedLog(entry)}
                    className="hover:bg-elevated/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-5">
                      <div className="text-xs text-ink tabular-nums">{formatDateTime(entry.createdAt)}</div>
                      <div className="text-[11px] font-mono-data text-muted">{entry.correlationId}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-medium text-ink">{entry.actorName}</div>
                      <div className="text-[11px] text-muted">{entry.actorRole}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono-data text-xs text-ink">{entry.action}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs text-ink">
                        {entry.resource} <span className="text-muted font-mono-data">({entry.resourceId})</span>
                      </div>
                      <div className="text-[11px] text-muted">{entry.enterpriseName || 'Platform Scope'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={entry.result} />
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLog(entry);
                        }}
                        className="text-xs font-medium text-accent hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Detail JSON Diff Modal */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Audit Record · ${selectedLog?.action || ''}`}
        description={selectedLog ? `Correlation ID: ${selectedLog.correlationId}` : undefined}
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
          >
            Close
          </button>
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <p className="text-muted">Actor</p>
                <p className="mt-0.5 font-medium text-ink">{selectedLog.actorName}</p>
              </div>
              <div>
                <p className="text-muted">Role</p>
                <p className="mt-0.5 font-medium text-ink">{selectedLog.actorRole}</p>
              </div>
              <div>
                <p className="text-muted">Outcome</p>
                <div className="mt-0.5">
                  <StatusIndicator status={selectedLog.result} />
                </div>
              </div>
              <div>
                <p className="text-muted">Resource</p>
                <p className="mt-0.5 font-mono-data text-ink">
                  {selectedLog.resource} / {selectedLog.resourceId}
                </p>
              </div>
              <div>
                <p className="text-muted">Source IP</p>
                <p className="mt-0.5 font-mono-data text-ink">{selectedLog.ipAddress}</p>
              </div>
              <div>
                <p className="text-muted">Timestamp</p>
                <p className="mt-0.5 tabular-nums text-ink">{formatDateTime(selectedLog.createdAt)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="font-medium text-muted mb-1.5">Before State</p>
                <pre className="p-3.5 rounded-xl bg-canvas border border-line font-mono-data text-[11px] text-ink overflow-x-auto max-h-60">
                  {selectedLog.beforeJson
                    ? JSON.stringify(JSON.parse(selectedLog.beforeJson), null, 2)
                    : '— No prior state —'}
                </pre>
              </div>
              <div>
                <p className="font-medium text-muted mb-1.5">After State</p>
                <pre className="p-3.5 rounded-xl bg-canvas border border-line font-mono-data text-[11px] text-ink overflow-x-auto max-h-60">
                  {selectedLog.afterJson
                    ? JSON.stringify(JSON.parse(selectedLog.afterJson), null, 2)
                    : '— No mutation payload —'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

// ============================================================
// 2. SUPER ADMIN SECURITY CENTER & PLATFORM GOVERNANCE SETTINGS
// ============================================================

interface PlatformGovernanceSettings {
  platformName: string;
  tempCredentialExpiryHours: number;
  sessionTimeoutMinutes: number;
  enforceMfaForSuperAdmin: boolean;
  maxBrandsHardLimit: number;
  maxBranchesHardLimit: number;
  auditRetentionDays: number;
}

export const SecurityCenterPage: React.FC = () => {
  const { dataVersion, pushToast } = useApp();
  const [deniedLogs, setDeniedLogs] = useState<AuditLogEntry[]>([]);
  const [outbox, setOutbox] = useState<EmailOutboxRecord[]>([]);
  const [settings, setSettings] = useState<PlatformGovernanceSettings>({
    platformName: 'Meridian Enterprise',
    tempCredentialExpiryHours: 48,
    sessionTimeoutMinutes: 43200,
    enforceMfaForSuperAdmin: true,
    maxBrandsHardLimit: 50,
    maxBranchesHardLimit: 100,
    auditRetentionDays: 365,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [auditRes, setRes] = await Promise.all([
        apiRequest<{ items: AuditLogEntry[]; emailOutbox: EmailOutboxRecord[] }>('/audit-logs?result=denied'),
        apiRequest<{ settings: Partial<PlatformGovernanceSettings> }>('/platform/settings'),
      ]);
      setDeniedLogs(auditRes.items);
      setOutbox(auditRes.emailOutbox || []);
      if (setRes.settings && Object.keys(setRes.settings).length > 0) {
        setSettings((prev) => ({ ...prev, ...setRes.settings }));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load security center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity, dataVersion]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/platform/settings', { method: 'PATCH', body: settings });
      pushToast('success', 'Governance policy updated', 'Security defaults saved and audited.');
    } catch (err: any) {
      pushToast('error', 'Failed to update settings', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Security & Delivery Controls"
        title="Security Center"
        subtitle="Monitor blocked unauthorized access attempts, inspect transactional email delivery logs, and configure global governance ceilings."
      />

      {error && <ErrorBanner message={error} onRetry={loadSecurity} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="space-y-8">
          {/* Governance Policy Form */}
          <form onSubmit={handleSaveSettings} className="bg-surface border border-line rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 className="font-editorial text-2xl text-ink">Platform Security & Capacity Policy</h2>
                <p className="text-xs text-muted mt-0.5">
                  Controls onboarding expiry windows, session lifetime, and platform-wide enterprise ceilings.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Governance Policy'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Platform Name</label>
                <input
                  type="text"
                  value={settings.platformName}
                  onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Temp Credential Expiry (Hours)</label>
                <input
                  type="number"
                  min={4}
                  max={168}
                  value={settings.tempCredentialExpiryHours}
                  onChange={(e) => setSettings({ ...settings, tempCredentialExpiryHours: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink tabular-nums focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Session Inactivity Window</label>
                <select
                  value={settings.sessionTimeoutMinutes >= 10080 ? settings.sessionTimeoutMinutes : 43200}
                  onChange={(e) => setSettings({ ...settings, sessionTimeoutMinutes: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                >
                  <option value={10080}>7 days (10,080 mins)</option>
                  <option value={20160}>14 days (20,160 mins)</option>
                  <option value={43200}>30 days / 1 month (Recommended)</option>
                  <option value={86400}>60 days (2 months)</option>
                  <option value={129600}>90 days (3 months)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Max Brands Hard Ceiling</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={settings.maxBrandsHardLimit}
                  onChange={(e) => setSettings({ ...settings, maxBrandsHardLimit: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink tabular-nums focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Max Branches Hard Ceiling</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={settings.maxBranchesHardLimit}
                  onChange={(e) => setSettings({ ...settings, maxBranchesHardLimit: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink tabular-nums focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Audit Retention (Days)</label>
                <input
                  type="number"
                  min={90}
                  max={3650}
                  value={settings.auditRetentionDays}
                  onChange={(e) => setSettings({ ...settings, auditRetentionDays: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink tabular-nums focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <label className="flex items-center gap-3 pt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enforceMfaForSuperAdmin}
                onChange={(e) => setSettings({ ...settings, enforceMfaForSuperAdmin: e.target.checked })}
                className="w-4 h-4 accent-[#D65D38]"
              />
              <span className="text-xs font-medium text-ink">
                Require Multi-Factor Authentication (MFA) for Super Admin accounts
              </span>
            </label>
          </form>

          {/* Two columns: Denied Access Events + Transactional Email Outbox */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <h3 className="font-editorial text-xl text-ink">Blocked Access & Isolation Events</h3>
                <span className="text-xs text-muted tabular-nums">{deniedLogs.length} events</span>
              </div>
              {deniedLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted">
                  No denied cross-tenant access attempts recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {deniedLogs.slice(0, 10).map((d) => (
                    <div key={d.id} className="px-5 py-3.5 text-xs flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-ink">
                          {d.actorName} · <span className="font-mono-data">{d.action}</span>
                        </p>
                        <p className="text-muted mt-0.5">
                          Target: {d.resource} ({d.resourceId})
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusIndicator status="denied" />
                        <p className="text-[11px] text-muted mt-0.5 tabular-nums">{formatDateTime(d.createdAt)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                <h3 className="font-editorial text-xl text-ink">Transactional Email Outbox</h3>
                <span className="text-xs text-muted tabular-nums">{outbox.length} recent</span>
              </div>
              {outbox.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted">No outbound notifications queued.</div>
              ) : (
                <div className="divide-y divide-line">
                  {outbox.map((m) => (
                    <div key={m.id} className="px-5 py-3.5 text-xs flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{m.subject}</p>
                        <p className="text-muted font-mono-data mt-0.5 truncate">{m.recipientEmail}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusIndicator status={m.status} />
                        <p className="text-[11px] text-muted mt-0.5 tabular-nums">{formatDateTime(m.createdAt)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 3. SCOPED ACTIVITY LOGS (FOR MIDROC, SHERATON, HAILE, STAGIONI)
// ============================================================

export const ActivityLogPage: React.FC<{
  title?: string;
  subtitle?: string;
}> = ({
  title = 'Workspace Activity Log',
  subtitle = 'Scoped chronological record of operational updates, approvals, and governance changes within your assigned boundary.',
}) => {
  const { dataVersion } = useApp();
  const [items, setItems] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<ActivityLogEntry | null>(null);

  const loadActivity = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: ActivityLogEntry[] }>('/activity-logs');
      setItems(res.items);
    } catch (err: any) {
      setError(err?.message || 'Unable to load activity log.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActivity();
  }, [loadActivity, dataVersion]);

  return (
    <div>
      <PageHeader kicker="Scoped Audit Trail" title={title} subtitle={subtitle} />

      {error && <ErrorBanner message={error} onRetry={loadActivity} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="history"
          title="No activity recorded yet"
          description="Operational actions inside your workspace will appear here in chronological order."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Timestamp</th>
                  <th className="py-3.5 px-4">Actor</th>
                  <th className="py-3.5 px-4">Activity</th>
                  <th className="py-3.5 px-4">Affected Resource</th>
                  <th className="py-3.5 px-5 text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedActivity(item)}
                    className="hover:bg-elevated/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5 text-xs text-muted tabular-nums">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-ink">
                      {item.actorName}
                    </td>
                    <td className="py-3.5 px-4 text-sm text-ink">{item.activity}</td>
                    <td className="py-3.5 px-4 text-xs text-muted">{item.affectedResource}</td>
                    <td className="py-3.5 px-5 text-right">
                      <StatusIndicator status={item.outcome} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(selectedActivity)}
        onClose={() => setSelectedActivity(null)}
        title="Activity Record Details"
        description={selectedActivity ? formatDateTime(selectedActivity.createdAt) : undefined}
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => setSelectedActivity(null)}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
          >
            Close
          </button>
        }
      >
        {selectedActivity && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5">
              <div className="flex justify-between gap-4">
                <span className="text-muted">Actor</span>
                <span className="font-semibold text-ink">{selectedActivity.actorName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">Affected Resource</span>
                <span className="font-medium text-ink">{selectedActivity.affectedResource}</span>
              </div>
              <div className="flex justify-between gap-4 items-center">
                <span className="text-muted">Outcome</span>
                <StatusIndicator status={selectedActivity.outcome} />
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">Recorded At</span>
                <span className="tabular-nums text-ink">{formatDateTime(selectedActivity.createdAt)}</span>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface border border-line">
              <div className="text-muted mb-1">Description</div>
              <div className="text-sm text-ink leading-relaxed">{selectedActivity.activity}</div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

// ============================================================
// 4. SUPER ADMIN GLOBAL LINKING REQUESTS PAGE
// ============================================================

export const PlatformLinkingRequestsPage: React.FC = () => {
  const { navigate, dataVersion, bumpDataVersion } = useApp();
  const [activeTab, setActiveTab] = useState<'requests' | 'listings' | 'public_listings'>('requests');
  const [requests, setRequests] = useState<LinkingRequest[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [publicListings, setPublicListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'declined' | 'unlinked'>('all');
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');
  const [reviewReq, setReviewReq] = useState<LinkingRequest | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, listRes] = await Promise.all([
        apiRequest<{ items: LinkingRequest[] }>('/linking-requests'),
        apiRequest<{ listings: any[]; publicListings: any[] }>('/platform/listings').catch(() => ({
          listings: [],
          publicListings: [],
        })),
      ]);
      setRequests(reqRes.items);
      setListings(listRes.listings || []);
      setPublicListings(listRes.publicListings || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load linking requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests, dataVersion]);

  const filtered = requests.filter(
    (r) =>
      (statusFilter === 'all' || r.status === statusFilter) &&
      (enterpriseTypeFilter === 'all' || r.targetEnterpriseType === enterpriseTypeFilter)
  );
  const filteredListings = listings.filter(
    (l) => enterpriseTypeFilter === 'all' || l.enterpriseType === enterpriseTypeFilter
  );
  const filteredPublicListings = publicListings.filter(
    (p) => enterpriseTypeFilter === 'all' || p.enterpriseType === enterpriseTypeFilter
  );

  return (
    <div>
      <PageHeader
        kicker="Ownership-Preserving Partnerships & Listings"
        title="Listings & Linking Requests"
        subtitle="Review independent business affiliation requests, owned venues, and published brand public listings across enterprises."
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
          {[
            { id: 'requests' as const, label: `Linking Requests (${filtered.length})` },
            { id: 'listings' as const, label: `Owned & Partner Listings (${filteredListings.length})` },
            { id: 'public_listings' as const, label: `Brand Public Listings (${filteredPublicListings.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                activeTab === t.id ? 'bg-elevated text-ink font-semibold' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter listings and requests by enterprise type"
          value={enterpriseTypeFilter}
          onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
          className="h-10 px-3.5 text-xs rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-accent"
        >
          <option value="all">All Enterprise Types</option>
          <option value="holding_group">Holding Groups</option>
          <option value="single_enterprise">Single Enterprises</option>
        </select>
      </div>

      {activeTab === 'requests' && (
        <div className="flex items-center gap-2 overflow-x-auto mb-5">
          {(['all', 'pending', 'approved', 'declined', 'unlinked'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface text-muted border-line hover:text-ink'
              }`}
            >
              {st === 'all' ? 'All Requests' : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadRequests} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : activeTab === 'requests' ? (
        filtered.length === 0 ? (
          <EmptyState
            icon="link-round"
            title="No linking requests found"
            description="No independent business linking requests match the selected filters."
          />
        ) : (
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-5">Independent Business</th>
                    <th className="py-3.5 px-4">Legal Owner</th>
                    <th className="py-3.5 px-4">Target Brand & Enterprise</th>
                    <th className="py-3.5 px-4">Relationship</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {filtered.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => setReviewReq(req)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5 font-medium text-ink">{req.listingName}</td>
                      <td className="py-3.5 px-4 text-xs text-ink">{req.independentOwnerName}</td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-medium text-ink">{req.targetBrandName}</div>
                        <div className="text-[11px] text-muted">
                          {req.targetEnterpriseName}
                          {req.targetEnterpriseType
                            ? ` · ${req.targetEnterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted">{req.requestedRelationship}</td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={req.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setReviewReq(req)}
                          className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                        >
                          {req.status === 'pending' ? 'Review Decision' : 'View Record'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : activeTab === 'listings' ? (
        filteredListings.length === 0 ? (
          <EmptyState
            icon="shop-2"
            title="No listings match this enterprise type"
            description="Select All Enterprise Types or create a new owned venue."
          />
        ) : (
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-5">Listing Name</th>
                    <th className="py-3.5 px-4">Ownership</th>
                    <th className="py-3.5 px-4">Brand & Enterprise</th>
                    <th className="py-3.5 px-4">Manager</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {filteredListings.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => navigate(`/listing/${l.id}/dashboard`)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-ink">{l.name}</div>
                        <div className="text-[11px] text-muted">{l.category}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink capitalize">
                        {l.ownerType === 'independent' ? `Independent (${l.independentOwnerName})` : 'Owned'}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="text-ink font-medium">{l.brandName || 'Independent'}</div>
                        {l.enterpriseName && (
                          <div className="text-[11px] text-muted">
                            {l.enterpriseName} ·{' '}
                            {l.enterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">{l.managerName || 'Unassigned'}</td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={l.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <span className="text-xs font-medium text-accent">Workspace →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredPublicListings.length === 0 ? (
        <EmptyState
          icon="global"
          title="No brand public listings found"
          description="Create a brand public listing from any Brand or Head Office workspace."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Public Listing</th>
                  <th className="py-3.5 px-4">Brand & Enterprise</th>
                  <th className="py-3.5 px-4">Manager</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredPublicListings.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => navigate(`/brand/${p.brandId}/public-listing`)}
                    className="hover:bg-elevated/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-ink">{p.title}</div>
                      <div className="text-[11px] text-muted">{p.location}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-medium text-ink">{p.brandName}</div>
                      <div className="text-[11px] text-muted">
                        {p.enterpriseName} ·{' '}
                        {p.enterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-ink">{p.managerName || 'Unassigned'}</td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={p.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <span className="text-xs font-medium text-accent">View Page →</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <LinkingReviewModal
        request={reviewReq}
        onClose={() => setReviewReq(null)}
        onDecided={() => {
          setReviewReq(null);
          bumpDataVersion();
        }}
      />
    </div>
  );
};
