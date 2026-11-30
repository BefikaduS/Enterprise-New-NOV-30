import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest } from '../../services/api';
import {
  ErrorBanner,
  formatCurrency,
  formatDateTime,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';

interface PlatformDashboardData {
  metrics: {
    activeEnterprises: number;
    activePrimaryBrands: number;
    totalPrimaryBrands: number;
    totalListings: number;
    pendingInvitations: number;
    pendingLinkingRequests: number;
    suspendedEnterprises: number;
  };
  distribution: Array<{ name: string; count: number }>;
  planDistribution: Array<{ name: string; count: number; annualRevenue: number }>;
  attention: {
    suspendedEnterprises: Array<{
      id: string;
      display_name: string;
      type: string;
      suspension_reason: string;
      updated_at: string;
    }>;
    capacityAlerts: Array<{
      id: string;
      displayName: string;
      type: string;
      used: number;
      max: number;
    }>;
    subscriptionIssues: Array<{
      enterpriseId: string;
      enterpriseName: string;
      planName: string;
      status: string;
      renewalDate: string;
    }>;
  };
  recentChanges: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    resource: string;
    resourceId: string;
    enterpriseName: string | null;
    result: string;
    createdAt: string;
  }>;
  lastUpdatedAt: string;
}

export interface OperationalAttentionItem {
  id: string;
  category:
    | 'suspension'
    | 'capacity'
    | 'billing'
    | 'unassigned'
    | 'design_approval'
    | 'linking_request'
    | 'invitation'
    | 'venue_branch';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  enterpriseId: string | null;
  enterpriseName: string | null;
  enterpriseType: 'holding_group' | 'single_enterprise' | null;
  status: string;
  actionLabel: string;
  actionRoute: string;
  createdAt: string;
}

export const SuperAdminDashboard: React.FC<{ onOpenCreateEnterprise: () => void }> = ({
  onOpenCreateEnterprise,
}) => {
  const { navigate, dataVersion, resetDemoData, clearDemoData } = useApp();
  const [data, setData] = useState<PlatformDashboardData | null>(null);
  const [totalAttentionCount, setTotalAttentionCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyMode, setBusyMode] = useState<'clear' | 'load' | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, attRes] = await Promise.all([
        apiRequest<PlatformDashboardData>('/platform/dashboard'),
        apiRequest<{ totalCount: number }>('/platform/operational-attention').catch(() => null),
      ]);
      setData(res);
      if (attRes) setTotalAttentionCount(attRes.totalCount);
    } catch (err: any) {
      setError(err.message || 'Unable to load platform overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [dataVersion]);

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Good evening"
          subtitle="Here's what needs your attention across the platform."
        />
        <SkeletonRows rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader
          title="Good evening"
          subtitle="Here's what needs your attention across the platform."
        />
        <ErrorBanner message={error || 'Unable to load dashboard.'} onRetry={load} />
      </div>
    );
  }

  const m = data.metrics;
  const metricCards = [
    {
      label: 'Active enterprises',
      value: m.activeEnterprises,
      meta: `${m.totalListings} total listings`,
      route: '/platform/enterprises',
    },
    {
      label: 'Active primary brands',
      value: m.activePrimaryBrands,
      meta: `${m.totalPrimaryBrands} total registered`,
      route: '/platform/enterprises',
    },
    {
      label: 'Pending invitations',
      value: m.pendingInvitations,
      meta: 'Awaiting first-login activation',
      route: '/platform/administrators',
    },
    {
      label: 'Pending linking requests',
      value: m.pendingLinkingRequests,
      meta: 'Independent partners awaiting review',
      route: '/platform/linking-requests',
    },
    {
      label: 'Suspended enterprises',
      value: m.suspendedEnterprises,
      meta: 'Compliance review required',
      route: '/platform/enterprises',
      alert: m.suspendedEnterprises > 0,
    },
  ];

  const PIE_COLORS = ['#D65D38', '#426C9C'];

  const totalDistCount = data.distribution.reduce((sum, item) => sum + item.count, 0);
  const attentionCount =
    data.attention.suspendedEnterprises.length +
    data.attention.capacityAlerts.length +
    data.attention.subscriptionIssues.length;
  const isCleanEmpty = m.activeEnterprises === 0 && m.suspendedEnterprises === 0 && m.totalPrimaryBrands === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Good evening"
        subtitle="Here's what needs your attention across the platform."
        action={
          <div className="flex items-center gap-2.5 flex-wrap">
            {isCleanEmpty ? (
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={async () => {
                  setBusyMode('load');
                  try {
                    await resetDemoData();
                  } finally {
                    setBusyMode(null);
                  }
                }}
                className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-line bg-surface text-ink text-xs font-medium hover:border-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <SolarIcon name="restart" size={16} />
                {busyMode === 'load' ? 'Loading demo data...' : 'Load full demo data'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={async () => {
                  setBusyMode('clear');
                  try {
                    await clearDemoData();
                  } finally {
                    setBusyMode(null);
                  }
                }}
                className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-line bg-surface text-muted hover:text-danger hover:border-danger/40 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <SolarIcon name="trash-bin-trash" size={16} />
                {busyMode === 'clear' ? 'Clearing...' : 'Start clean (0 demo data)'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateEnterprise}
              className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SolarIcon name="add-circle" active size={18} />
              Create enterprise
            </button>
          </div>
        }
      />

      {/* Primary KPI Strip */}
      <section aria-label="Platform key metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {metricCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => navigate(card.route)}
            className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer group"
          >
            <div className="text-xs font-medium text-muted">{card.label}</div>
            <div
              className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${
                card.alert ? 'text-danger' : 'text-ink'
              }`}
            >
              {card.value}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
              <span className="truncate">{card.meta}</span>
              <SolarIcon
                name="arrow-right"
                size={14}
                className="opacity-0 group-hover:opacity-100 text-accent transition-opacity"
              />
            </div>
          </button>
        ))}
      </section>

      {/* Operational Attention + Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Operational Attention Queue */}
        <section className="lg:col-span-7 bg-surface border border-line rounded-2xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-editorial text-2xl text-ink">Operational attention</h2>
                {(totalAttentionCount || attentionCount) > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-warning/15 text-warning text-[11px] font-semibold tabular-nums">
                    {totalAttentionCount || attentionCount} total
                  </span>
                )}
              </div>
              <p className="text-xs text-muted mt-0.5">
                Suspensions, capacity ceilings, and subscription renewals needing review.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden sm:inline text-xs text-muted tabular-nums">
                Updated {formatDateTime(data.lastUpdatedAt)}
              </span>
              <button
                type="button"
                onClick={() => navigate('/platform/attention')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-accent hover:border-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>See all</span>
                <SolarIcon name="arrow-right" size={14} />
              </button>
            </div>
          </div>

          {attentionCount === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
              <div className="w-11 h-11 rounded-2xl bg-elevated border border-line flex items-center justify-center text-success mb-3">
                <SolarIcon name="check-circle" active size={22} />
              </div>
              <p className="text-sm font-semibold text-ink">All clear — nothing needs attention</p>
              <p className="text-xs text-muted mt-1 max-w-sm">
                {isCleanEmpty
                  ? 'Your workspace is starting clean. Create your first enterprise to begin tracking capacity, contracts, and renewals.'
                  : 'No suspended enterprises, capacity ceilings, or subscription issues are currently flagged.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line mt-2">
              {data.attention.suspendedEnterprises.map((s) => (
                <div key={s.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-ink">{s.display_name}</span>
                      <StatusIndicator status="suspended" />
                    </div>
                    <p className="text-xs text-muted mt-1">{s.suspension_reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/platform/enterprises/${s.id}`)}
                    className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Review enterprise
                  </button>
                </div>
              ))}

              {data.attention.capacityAlerts.map((c) => (
                <div key={c.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-ink">{c.displayName}</span>
                      <span className="text-xs text-warning font-medium tabular-nums">
                        {c.used} / {c.max} {c.type === 'holding_group' ? 'brands' : 'branches'}
                      </span>
                    </div>
                    <p className="text-xs text-muted mt-1">
                      {c.used >= c.max
                        ? 'Capacity limit reached. New creations are blocked by server policy.'
                        : 'Approaching configured operational capacity ceiling.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/platform/enterprises/${c.id}`)}
                    className="text-xs font-medium text-ink hover:text-accent whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Manage capacity
                  </button>
                </div>
              ))}

              {data.attention.subscriptionIssues.map((sub) => (
                <div key={sub.enterpriseId} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-semibold text-ink">{sub.enterpriseName}</span>
                      <StatusIndicator status={sub.status} />
                    </div>
                    <p className="text-xs text-muted mt-1">
                      {sub.planName} · Renewal {formatDateTime(sub.renewalDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/platform/subscriptions')}
                    className="text-xs font-medium text-ink hover:text-accent whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    View billing
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-auto pt-4 border-t border-line flex items-center justify-between gap-3">
            <span className="text-xs text-muted">
              {totalAttentionCount > attentionCount
                ? `${totalAttentionCount - attentionCount} more items (unassigned roles, designs, linking & invitations) in full queue`
                : 'View all suspensions, unassigned roles, brand designs, billing & linking reviews'}
            </span>
            <button
              type="button"
              onClick={() => navigate('/platform/attention')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              See all operational attention
              <SolarIcon name="arrow-right" size={14} />
            </button>
          </div>
        </section>

        {/* Distribution & Subscription Charts */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-surface border border-line rounded-2xl p-6">
            <h2 className="font-editorial text-2xl text-ink">Enterprise distribution</h2>
            <p className="text-xs text-muted mt-0.5">
              Holding Groups managing multiple primary brands vs. Single Enterprises with branches.
            </p>
            <div className="mt-4 flex items-center gap-6">
              <div className="w-36 h-36 shrink-0 flex items-center justify-center" aria-hidden="true">
                {totalDistCount === 0 ? (
                  <div className="w-28 h-28 rounded-full border-[10px] border-line flex flex-col items-center justify-center text-center">
                    <span className="text-lg font-semibold tabular-nums text-ink">0</span>
                    <span className="text-[10px] text-muted">enterprises</span>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.distribution}
                        dataKey="count"
                        nameKey="name"
                        innerRadius={36}
                        outerRadius={60}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {data.distribution.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="flex-1 space-y-3">
                {data.distribution.map((d, idx) => (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() =>
                      navigate(
                        idx === 0
                          ? '/platform/enterprises/holding-groups'
                          : '/platform/enterprises/single-enterprises'
                      )
                    }
                    className="w-full text-left flex items-center justify-between py-1.5 hover:text-accent transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-ink">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {d.name}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-ink">{d.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="bg-surface border border-line rounded-2xl p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-editorial text-2xl text-ink">Subscription overview</h2>
                <p className="text-xs text-muted mt-0.5">Active enterprise counts by subscription tier.</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/platform/subscriptions')}
                className="text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                All plans
              </button>
            </div>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.planDistribution} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: any) => [`${value} enterprises`, 'Subscribers']}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#D65D38" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 pt-3 border-t border-line flex items-center justify-between text-xs text-muted">
              <span>Annual recurring platform value</span>
              <span className="font-semibold text-ink tabular-nums">
                {formatCurrency(
                  data.planDistribution.reduce((acc, p) => acc + (p.annualRevenue || 0), 0)
                )}
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* Recent Platform Changes Table */}
      <section className="bg-surface border border-line rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-line flex items-center justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl text-ink">Recent platform changes</h2>
            <p className="text-xs text-muted mt-0.5">
              Immutable audit trail of enterprise, access control, and security events.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/platform/audit-logs')}
            className="text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
          >
            Open Audit Logs
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                <th className="py-3 px-6">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Resource</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-6 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {data.recentChanges.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-6 text-center text-xs text-muted">
                    No platform changes recorded yet. Events will appear here as you create enterprises, brands, and administrators.
                  </td>
                </tr>
              ) : (
                data.recentChanges.map((row) => (
                  <tr key={row.id} className="hover:bg-elevated/50 transition-colors">
                    <td className="py-3 px-6">
                      <div className="font-medium text-ink">{row.actorName}</div>
                      <div className="text-xs text-muted">{row.actorRole}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink">{row.action}</td>
                    <td className="py-3 px-4 text-xs text-ink">
                      {row.resource}
                      {row.enterpriseName && (
                        <span className="text-muted"> · {row.enterpriseName}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-muted tabular-nums whitespace-nowrap">
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <StatusIndicator status={row.result} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ============================================================
// DEDICATED FULL-PAGE OPERATIONAL ATTENTION QUEUE (/platform/attention)
// ============================================================

const ATTENTION_CATEGORY_LABELS: Record<OperationalAttentionItem['category'], string> = {
  suspension: 'Suspensions',
  capacity: 'Capacity',
  billing: 'Billing',
  unassigned: 'Unassigned Roles',
  design_approval: 'Brand Designs',
  linking_request: 'Linking Requests',
  invitation: 'Invitations',
  venue_branch: 'Branches & Venues',
};

export const OperationalAttentionPage: React.FC = () => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [items, setItems] = useState<OperationalAttentionItem[]>([]);
  const [summary, setSummary] = useState<{ critical: number; warning: number; info: number }>({
    critical: 0,
    warning: 0,
    info: 0,
  });
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearingUnassigned, setClearingUnassigned] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | OperationalAttentionItem['category']>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');

  const handleClearUnassigned = async (singleItem?: OperationalAttentionItem) => {
    setClearingUnassigned(true);
    try {
      let body: any = { clearAll: true, scopeTypes: ['enterprise', 'brand', 'branch'] };
      if (singleItem) {
        let scopeType: 'enterprise' | 'brand' | 'branch' = 'enterprise';
        let scopeId = '';
        if (singleItem.id.startsWith('att-una-ent-')) {
          scopeType = 'enterprise';
          scopeId = singleItem.id.replace('att-una-ent-', '');
        } else if (singleItem.id.startsWith('att-una-brand-')) {
          scopeType = 'brand';
          scopeId = singleItem.id.replace('att-una-brand-', '');
        } else if (singleItem.id.startsWith('att-una-branch-')) {
          scopeType = 'branch';
          scopeId = singleItem.id.replace('att-una-branch-', '');
        }
        if (scopeId) {
          body = { items: [{ scopeType, scopeId }] };
        }
      }
      const res = await apiRequest<{ clearedCount: number }>('/administrators/unassigned-scopes/clear', {
        method: 'POST',
        body,
      });
      pushToast('success', 'Unassigned alerts cleared', `Cleared ${res.clearedCount} unassigned item(s).`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Unable to clear unassigned alerts', err?.message);
    } finally {
      setClearingUnassigned(false);
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        items: OperationalAttentionItem[];
        totalCount: number;
        summary: { critical: number; warning: number; info: number };
        lastUpdatedAt: string;
      }>('/platform/operational-attention');
      setItems(res.items || []);
      setSummary(res.summary || { critical: 0, warning: 0, info: 0 });
      setLastUpdatedAt(res.lastUpdatedAt);
    } catch (err: any) {
      setError(err?.message || 'Unable to load operational attention list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [dataVersion]);

  const filtered = items.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
    if (enterpriseTypeFilter !== 'all' && item.enterpriseType !== enterpriseTypeFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      (item.enterpriseName || '').toLowerCase().includes(q)
    );
  });

  if (loading) return <SkeletonRows rows={6} />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/platform/dashboard')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={15} />
          Back to Platform Dashboard
        </button>
        {lastUpdatedAt && (
          <span className="text-xs text-muted tabular-nums">Updated {formatDateTime(lastUpdatedAt)}</span>
        )}
      </div>

      <PageHeader
        kicker="Platform Operations"
        title="Operations Needing Attention"
        subtitle="Full platform queue covering suspended entities, capacity ceilings, billing renewals, unassigned admin roles, pending brand designs, linking requests, and onboarding invitations."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {items.some((i) => i.category === 'unassigned') && (
              <button
                type="button"
                disabled={clearingUnassigned}
                onClick={() => handleClearUnassigned()}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-muted hover:text-danger hover:border-danger/40 cursor-pointer disabled:opacity-50"
              >
                <SolarIcon name="trash-bin-trash" size={15} />
                Clear all unassigned ({items.filter((i) => i.category === 'unassigned').length})
              </button>
            )}
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer"
            >
              <SolarIcon name="refresh" size={15} />
              Refresh Queue
            </button>
          </div>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Total Operations Flagged</p>
          <p className="mt-1 font-editorial text-3xl text-ink tabular-nums">{items.length}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Critical Issues</p>
          <p className="mt-1 font-editorial text-3xl text-danger tabular-nums">{summary.critical}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Capacity & Status Warnings</p>
          <p className="mt-1 font-editorial text-3xl text-warning tabular-nums">{summary.warning}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Pending Reviews & Unassigned</p>
          <p className="mt-1 font-editorial text-3xl text-accent tabular-nums">{summary.info}</p>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
            categoryFilter === 'all'
              ? 'bg-ink text-surface'
              : 'bg-surface border border-line text-muted hover:text-ink'
          }`}
        >
          All ({items.length})
        </button>
        {(Object.keys(ATTENTION_CATEGORY_LABELS) as Array<OperationalAttentionItem['category']>).map((cat) => {
          const count = items.filter((i) => i.category === cat).length;
          if (count === 0) return null;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-accent text-white'
                  : 'bg-surface border border-line text-muted hover:text-ink'
              }`}
            >
              {ATTENTION_CATEGORY_LABELS[cat]} ({count})
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <SolarIcon name="magnifer" size={16} className="text-muted absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search enterprise, brand, branch, or reason..."
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-elevated border border-line text-xs text-ink focus:outline-none focus:border-accent"
          />
        </div>
        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as any)}
          className="h-10 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Pending Review</option>
        </select>
        <select
          aria-label="Filter by enterprise type"
          value={enterpriseTypeFilter}
          onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
          className="h-10 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
        >
          <option value="all">All Enterprise Types</option>
          <option value="holding_group">Holding Groups</option>
          <option value="single_enterprise">Single Enterprises</option>
        </select>
      </div>

      {/* Full Attention Table */}
      <div className="bg-surface border border-line rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-elevated border border-line flex items-center justify-center text-success">
              <SolarIcon name="check-circle" active size={22} />
            </div>
            <p className="text-sm font-semibold text-ink">No matching operations require attention</p>
            <p className="text-xs text-muted">Adjust your filters or check back as platform activity updates.</p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="p-5 hover:bg-elevated/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                        item.severity === 'critical'
                          ? 'bg-danger/15 text-danger'
                          : item.severity === 'warning'
                          ? 'bg-warning/15 text-warning'
                          : 'bg-accent/15 text-accent'
                      }`}
                    >
                      {item.severity === 'info' ? 'Review' : item.severity}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-elevated border border-line text-[11px] font-medium text-ink">
                      {ATTENTION_CATEGORY_LABELS[item.category]}
                    </span>
                    {item.enterpriseType && (
                      <span className="text-[11px] text-muted">
                        {item.enterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                      </span>
                    )}
                    <span className="text-[11px] text-muted tabular-nums">
                      · {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-ink">{item.title}</div>
                  <p className="text-xs text-muted leading-relaxed">{item.description}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <StatusIndicator status={item.status} />
                  {item.category === 'unassigned' && (
                    <button
                      type="button"
                      title="Clear this unassigned alert"
                      disabled={clearingUnassigned}
                      onClick={() => handleClearUnassigned(item)}
                      className="px-2.5 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-muted hover:text-danger hover:border-danger/40 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(item.actionRoute)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{item.actionLabel}</span>
                    <SolarIcon name="arrow-right" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
